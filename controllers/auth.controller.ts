import { randomBytes } from "node:crypto";
import { z } from "zod";
import { transaction } from "../config/database";
import { AccountInvitation } from "../model/account-invitation.model";
import { AuthSession } from "../model/auth-session.model";
import { GymUser } from "../model/gym-user.model";
import { Gym } from "../model/gym.model";
import { User } from "../model/user.model";
import { audit } from "../services/audit.service";
import { emitGymEvent } from "../services/realtime.service";
import { cookie, cookieOptions, issue } from "../services/session.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { loginSchema, phoneSchema, profileSchema } from "../validators/common.validator";
import { hash, signed, token } from "../services/token.service";
export const signup = wrap(async (req, res) => {
  const b = profileSchema
    .extend({ login: phoneSchema, password: z.string().min(12).max(128) })
    .parse(req.body);
  const { password, ...fields } = b;
  const user = await User.create({
    ...fields,
    phone: b.login,
    passwordHash: await Bun.password.hash(password, {
      algorithm: "argon2id",
    }),
  });
  res.status(201).json(await issue(user, res));
});
export const login = wrap(async (req, res) => {
  const b = z
    .object({ login: loginSchema, password: z.string().max(128) })
    .strict()
    .parse(req.body);
  const u = await User.findOne({ login: b.login });
  assert(
    u &&
      u.status === "ACTIVE" &&
      u.loginEnabled !== false &&
      (await Bun.password.verify(b.password, u.passwordHash)),
    401,
    "INVALID_CREDENTIALS",
  );
  await User.updateOne(
    { _id: u._id },
    { $set: { lastLoginAt: new Date(), lastSeenAt: new Date() } },
  );
  res.json(await issue(u, res));
});
export const refresh = wrap(async (req, res) => {
  const raw = req.cookies.refresh;
  assert(typeof raw === "string", 401, "REFRESH_REQUIRED");
  const next = token();
  let user: any;
  let sid = "";
  let invitedGymId = "";
  await transaction(async (session) => {
    const old = await AuthSession.findOneAndUpdate(
      {
        tokenHash: hash(raw),
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { revokedAt: new Date(), lastUsedAt: new Date() } },
      { new: true, session },
    );
    assert(old, 401, "REFRESH_REVOKED");
    user = await User.findOne({ _id: old.userId, status: "ACTIVE" }).session(
      session,
    );
    assert(user, 401, "ACCOUNT_INACTIVE");
    const [s] = await AuthSession.create(
      [
        {
          userId: user._id,
          tokenHash: hash(next),
          expiresAt: new Date(Date.now() + 30 * 86400000),
        },
      ],
      { session },
    );
    sid = String(s!._id);
  });
  cookie(res, next);
  res.json({
    accessToken: await signed({ sub: String(user._id), sid }, "access", 900),
  });
});
export const logout = wrap(async (req, res) => {
  if (typeof req.cookies.refresh === "string")
    await AuthSession.updateOne(
      { tokenHash: hash(req.cookies.refresh) },
      { $set: { revokedAt: new Date() } },
    );
  res.clearCookie("refresh", cookieOptions()).status(204).end();
});
export const redeemInvitation = wrap(async (req, res) => {
  const b = z
    .object({
      token: z.string().min(32),
      expectedRole: z.enum(["MEMBER", "CASHIER", "TRAINER"]),
      login: loginSchema,
      password: z.string().min(12).max(128),
      displayName: z.string().min(1).max(100).optional(),
    })
    .strict()
    .parse(req.body);
  let user: any;
  let invitedGymId = "";
  await transaction(async (session) => {
    const invite = await AccountInvitation.findOneAndUpdate(
      {
        tokenHash: hash(b.token),
        login: b.login,
        redeemedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { redeemedAt: new Date() } },
      { new: true, session },
    );
    assert(invite, 400, "INVALID_INVITATION");
    assert(invite.roles.includes(b.expectedRole), 400, "INVITATION_ROLE_MISMATCH");
    assert(
      await Gym.exists({ _id: invite.gymId, active: true }).session(session),
      403,
      "GYM_INACTIVE",
    );
    assert(
      await GymUser.exists({
        gymId: invite.gymId,
        userId: invite.invitedBy,
        status: "ACTIVE",
        roles: {
          $in:
            invite.roles.includes("MEMBER") && invite.roles.length === 1
              ? ["OWNER", "CASHIER"]
              : ["OWNER"],
        },
      }).session(session),
      403,
      "INVITER_REVOKED",
    );
    assert(
      await User.exists({ _id: invite.invitedBy, status: "ACTIVE" }).session(
        session,
      ),
      403,
      "INVITER_REVOKED",
    );
    user = await User.findOne({ login: b.login }).session(session);
    if (user) {
      if (user.loginEnabled === false) {
        assert(user.status === "ACTIVE" && user.platformRole === "USER" && b.expectedRole === "MEMBER", 401, "IDENTITY_VERIFICATION_FAILED");
        user.passwordHash = await Bun.password.hash(b.password, { algorithm: "argon2id" });
        user.loginEnabled = true;
        await user.save({ session });
      } else {
        assert(user.status === "ACTIVE" && (await Bun.password.verify(b.password, user.passwordHash)), 401, "IDENTITY_VERIFICATION_FAILED");
      }
    } else {
      assert(b.displayName, 400, "DISPLAY_NAME_REQUIRED");
      [user] = await User.create(
        [
          {
            login: b.login,
            phone: b.login,
            displayName: b.displayName,
            passwordHash: await Bun.password.hash(b.password, {
              algorithm: "argon2id",
            }),
          },
        ],
        { session },
      );
    }
    const current = await GymUser.findOne({
      gymId: invite.gymId,
      userId: user._id,
    }).session(session);
    // Invitations must not revive previously revoked staff privileges.
    // An owner must explicitly reactivate an existing inactive gym link.
    assert(
      current?.status !== "INACTIVE",
      409,
      "GYM_ACCESS_REACTIVATION_REQUIRED",
    );
    const allRoles = [...new Set([...(current?.roles ?? []), ...invite.roles])];
    await GymUser.updateOne(
      { gymId: invite.gymId, userId: user._id },
      {
        $set: {
          roles: allRoles,
          status: "ACTIVE",
          ...(allRoles.includes("MEMBER") && !current?.memberNumber
            ? { memberNumber: randomBytes(6).toString("hex").toUpperCase() }
            : {}),
        },
      },
      { upsert: true, session },
    );
    invitedGymId = String(invite.gymId);
    await audit(
      user._id,
      "INVITATION_REDEEMED",
      "AccountInvitation",
      invite._id,
      invite.gymId,
      session,
    );
  });
  if (invitedGymId) {
    emitGymEvent(invitedGymId, "member:updated", { userId: String(user._id) }, "staff");
  }
  res.json(await issue(user, res));
});
