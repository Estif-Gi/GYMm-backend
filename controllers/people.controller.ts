import { z } from "zod";
import QRCode from "qrcode";
import { config } from "../config/env";
import { all } from "../constants/roles";
import { canViewMember, scoped } from "../middleware/gym-access.middleware";
import * as db from "../model/index";
import { gymUserView, trainerView } from "../serializers/index";
import { audit } from "../services/audit.service";
import { membershipState } from "../services/membership.service";
import { hash, token } from "../services/token.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { page } from "../utils/pagination";
import { loginSchema, oid } from "../validators/common.validator";
import * as schemas from "../validators/gym.validator";
export function createInvitationHandler(route: string, role: string) {
  return wrap(async (req, res) => {
    const { gymId } = await scoped(
      req,
      role === "MEMBER" ? ["OWNER", "CASHIER"] : ["OWNER"],
    );
    const b = z.object({ login: loginSchema }).strict().parse(req.body);
    const raw = token();
    const invitation = await db.AccountInvitation.create({
      gymId,
      login: b.login,
      roles: [role],
      tokenHash: hash(raw),
      expiresAt: new Date(Date.now() + 72 * 3600000),
      invitedBy: req.actor._id,
    });
    await audit(
      req.actor._id,
      "INVITATION_CREATED",
      "AccountInvitation",
      invitation._id,
      gymId,
    );
    const base = role === "TRAINER"
      ? config.TRAINER_APP_URL ?? "gym-invite://trainer"
      : role === "CASHIER" ? "https://gym-cashier.vercel.app" : "https://gymm-member-frontend.vercel.app";
    const link = new URL("/invitation", base);
    link.hash = new URLSearchParams({ token: raw, login: b.login, role }).toString();
    res.status(202).json({
      invitationQrCode: await QRCode.toDataURL(link.href, {
        width: 400, margin: 4, errorCorrectionLevel: "M",
      }),
      status: "PENDING",
      invitationId: invitation._id,
      expiresAt: invitation.expiresAt,
    });
  });
}
export function createDirectoryHandler(route: string, role: string) {
  return wrap(async (req, res) => {
    const { gymId, gu } = await scoped(
      req,
      role === "MEMBER" ? ["OWNER", "CASHIER", "TRAINER"] : ["OWNER"],
    );
    let filter: any = { gymId, roles: role };
    if (!gu.roles.some((r: string) => ["OWNER", "CASHIER"].includes(r))) {
      const assignments = await db.TrainerMemberAssignment.find({
        gymId,
        trainerGymUserId: gu._id,
      });
      filter._id = { $in: assignments.map((a) => a.memberGymUserId) };
    }
    const p = page(req.query);
    const rows = await db.GymUser.find({ $and: [filter, p.filter] })
      .sort({ _id: 1 })
      .limit(p.limit + 1);
    const items = [];
    for (const row of rows.slice(0, p.limit)) {
      const user = await db.User.findById(row.userId);
      items.push({
        ...gymUserView(row),
        profile: user
          ? { displayName: user.displayName, phone: user.phone }
          : null,
        ...(role === "MEMBER"
          ? { membership: await membershipState(req.gym, row._id) }
          : {}),
      });
    }
    res.json({
      items,
      nextCursor: rows.length > p.limit ? String(rows[p.limit - 1]!._id) : null,
    });
  });
}
export function createAccessUpdateHandler(route: string, role: string) {
  return wrap(async (req, res) => {
    const { gymId } = await scoped(req, ["OWNER"]);
    const b = z
      .object({ status: z.enum(["ACTIVE", "INACTIVE"]) })
      .strict()
      .parse(req.body);
    const gu = await db.GymUser.findOne({
      _id: oid.parse(req.params.id),
      gymId,
      roles: role,
    });
    assert(gu, 404, "SUBJECT_NOT_FOUND");
    assert(!gu.roles.includes("OWNER"), 403, "OWNER_MANAGED_BY_PLATFORM");
    gu.status = b.status;
    await gu.save();
    await audit(
      req.actor._id,
      "GYM_ACCESS_CHANGED",
      "GymUser",
      gu._id,
      gymId,
      undefined,
      b,
    );
    res.json(gymUserView(gu));
  });
}
export const getMember = wrap(async (req, res) => {
  await scoped(req, all);
  const id = oid.parse(req.params.id);
  await canViewMember(req, id);
  const gu = await db.GymUser.findOne({
    _id: id,
    gymId: req.gym._id,
    roles: "MEMBER",
  });
  assert(gu, 404, "MEMBER_NOT_FOUND");
  res.json({
    ...gymUserView(gu),
    membership: await membershipState(req.gym, id),
  });
});
export const updateTrainerProfile = wrap(async (req, res) => {
  const { gymId, gu } = await scoped(req, ["TRAINER"]);
  const profile = schemas.trainerProfileSchema.parse(req.body);
  await db.GymUser.updateOne(
    { _id: gu._id, gymId },
    { $set: { trainerProfile: profile } },
  );
  res.json(profile);
});
export const updatePublicTrainerProfile = wrap(async (req, res) => {
  const { gymId } = await scoped(req, ["OWNER"]);
  const b = z
    .object({
      trainerProfile: schemas.trainerProfileSchema,
      trainerVisible: z.boolean(),
    })
    .strict()
    .parse(req.body);
  const gu = await db.GymUser.findOneAndUpdate(
    { _id: oid.parse(req.params.id), gymId, roles: "TRAINER" },
    { $set: b },
    { new: true },
  );
  assert(gu, 404, "TRAINER_NOT_FOUND");
  res.json(trainerView(gu));
});
