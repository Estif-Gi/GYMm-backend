import { gymOwnerLogins } from "../services/gym-login.service";
import { z } from "zod";
import { transaction } from "../config/database";
import { AuditEvent } from "../model/audit-event.model";
import { GymUser } from "../model/gym-user.model";
import { Gym } from "../model/gym.model";
import { PlatformLock } from "../model/platform-lock.model";
import { User } from "../model/user.model";
import { adminUserView, clean, gymView } from "../serializers/index";
import { audit } from "../services/audit.service";
import { updateUser } from "../services/platform.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { page } from "../utils/pagination";
import {
  loginSchema,
  oid,
  profileSchema,
} from "../validators/common.validator";
import { gymSchema } from "../validators/gym.validator";
import { ownerPermissionsSchema } from "../services/owner-permissions.service";
export const listUsers = wrap(async (req, res) => {
  const p = page(req.query);
  const rows = await User.find(p.filter)
    .sort({ _id: 1 })
    .limit(p.limit + 1);
  res.json({
    items: rows.slice(0, p.limit).map(adminUserView),
    nextCursor: rows.length > p.limit ? String(rows[p.limit - 1]!._id) : null,
  });
});
export const createUser = wrap(async (req, res) => {
  const b = profileSchema
    .extend({
      login: loginSchema,
      password: z.string().min(12).max(128),
      platformRole: z.enum(["USER", "SUPER_ADMIN"]).default("USER"),
    })
    .parse(req.body);
  const { password, ...fields } = b;
  const user = await transaction(async (session) => {
    await PlatformLock.updateOne(
      { key: "admins" },
      { $inc: { revision: 1 } },
      { session },
    );
    const [u] = await User.create(
      [
        {
          ...fields,
          phone: b.login,
          passwordHash: await Bun.password.hash(password, {
            algorithm: "argon2id",
          }),
        },
      ],
      { session },
    );
    await audit(
      req.actor._id,
      "USER_CREATED",
      "User",
      u!._id,
      undefined,
      session,
    );
    return u;
  });
  res.status(201).json(adminUserView(user));
});
export const updatePlatformUser = wrap(async (req, res) =>
  res.json(await updateUser(req.actor, oid.parse(req.params.id), req.body)),
);
export const listPlatformGyms = wrap(async (req, res) => {
  const p = page(req.query);
  const rows = await Gym.find(p.filter)
    .sort({ _id: 1 })
    .limit(p.limit + 1);
  const ownerLogins = await gymOwnerLogins(rows.slice(0, p.limit).map(g => g._id));
  res.json({
    items: rows.slice(0, p.limit).map((g) => ({
      ...gymView(g),
      ...(ownerLogins.get(String(g._id)) ?? { lastOwnerLoginAt: null, lastOwnerLoginName: null }),
      active: g.active,
      published: g.published,
      ownerPermissions: g.ownerPermissions ?? {},
    })),
    nextCursor: rows.length > p.limit ? String(rows[p.limit - 1]!._id) : null,
  });
});
export const provisionGym = wrap(async (req, res) => {
  const b = gymSchema.extend({ ownerUserId: oid, ownerPermissions: ownerPermissionsSchema.optional() }).parse(req.body);
  const { ownerUserId, ...fields } = b;
  const gym = await transaction(async (session) => {
    assert(
      await User.exists({ _id: ownerUserId, status: "ACTIVE" }).session(
        session,
      ),
      404,
      "OWNER_NOT_FOUND",
    );
    const [g] = await Gym.create([fields], { session });
    await GymUser.create(
      [{ gymId: g!._id, userId: ownerUserId, roles: ["OWNER"] }],
      { session },
    );
    await audit(
      req.actor._id,
      "GYM_PROVISIONED",
      "Gym",
      g!._id,
      g!._id,
      session,
    );
    return g;
  });
  res.status(201).json(gymView(gym));
});
export const updatePlatformGym = wrap(async (req, res) => {
  const id = oid.parse(req.params.id);
  const b = gymSchema
    .omit({ currency: true })
    .partial()
    .extend({ active: z.boolean().optional(), ownerPermissions: ownerPermissionsSchema.optional() })
    .parse(req.body);
  const g = await transaction(async (session) => {
    const gym = await Gym.findOneAndUpdate(
      { _id: id },
      { $set: b },
      { new: true, session },
    );
    assert(gym, 404, "GYM_NOT_FOUND");
    await audit(req.actor._id, "GYM_UPDATED", "Gym", id, id, session);
    return gym;
  });
  res.json({ ...gymView(g), active: g.active, published: g.published, ownerPermissions: g.ownerPermissions ?? {} });
});
export const assignOwner = wrap(async (req, res) => {
  const id = oid.parse(req.params.id);
  const b = z
    .object({ userId: oid, active: z.boolean().default(true) })
    .strict()
    .parse(req.body);
  await transaction(async (session) => {
    assert(
      await Gym.exists({ _id: id }).session(session),
      404,
      "GYM_NOT_FOUND",
    );
    assert(
      await User.exists({ _id: b.userId, status: "ACTIVE" }).session(session),
      404,
      "USER_NOT_FOUND",
    );
    if (b.active)
      await GymUser.updateOne(
        { gymId: id, userId: b.userId },
        { $addToSet: { roles: "OWNER" }, $set: { status: "ACTIVE" } },
        { upsert: true, session },
      );
    else
      await GymUser.updateOne(
        { gymId: id, userId: b.userId },
        { $pull: { roles: "OWNER" } },
        { session },
      );
    await audit(
      req.actor._id,
      "OWNER_ASSIGNMENT_CHANGED",
      "User",
      b.userId,
      id,
      session,
      { active: b.active },
    );
  });
  res.status(204).end();
});
export const listAuditEvents = wrap(async (req, res) => {
  const p = page(req.query);
  const rows = await AuditEvent.find(p.filter)
    .sort({ _id: 1 })
    .limit(p.limit + 1);
  res.json({
    items: rows.slice(0, p.limit).map(clean),
    nextCursor: rows.length > p.limit ? String(rows[p.limit - 1]!._id) : null,
  });
});
