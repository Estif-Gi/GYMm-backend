import { z } from "zod";
import { all } from "../constants/roles";
import { scoped } from "../middleware/gym-access.middleware";
import * as db from "../model/index";
import { gymUserView, gymView, userView } from "../serializers/index";
import { list } from "../services/list.service";
import { membershipState } from "../services/membership.service";
import { signed } from "../services/token.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { page } from "../utils/pagination";
import { oid, profileSchema } from "../validators/common.validator";
import { localDate } from "../utils/date";
export const getProfile = wrap(async (req, res) =>
  res.json(userView(req.actor)),
);
export const updateProfile = wrap(async (req, res) => {
  const b = profileSchema.partial().parse(req.body);
  res.json(
    userView(
      await db.User.findOneAndUpdate(
        { _id: req.actor._id },
        { $set: b },
        { new: true },
      ),
    ),
  );
});
export const getMyGyms = wrap(async (req, res) =>
  res.json(
    await list(db.GymUser, { userId: req.actor._id }, req.query, gymUserView),
  ),
);
export const getGymBootstrap = wrap(async (req, res) => {
  const gymId = oid.parse(req.params.gymId);
  const gu = await db.GymUser.findOne({ gymId, userId: req.actor._id });
  const gym = await db.Gym.findById(gymId);
  assert(gu && gym, 403, "GYM_ACCESS_DENIED");
  res.json({
    gym: { ...gymView(gym), ...(gu.roles.includes("OWNER") ? { ownerPermissions: gym.ownerPermissions ?? {} } : {}) },
    access: gymUserView(gu),
    membership: await membershipState(gym, gu._id),
  });
});
export const getMyMembershipTerms = wrap(async (req, res) => {
  const gymId = oid.parse(req.params.gymId);
  const gu = await db.GymUser.findOne({ gymId, userId: req.actor._id });
  assert(gu, 403, "GYM_ACCESS_DENIED");
  res.json(
    await list(
      db.MembershipTerm,
      { gymId, memberGymUserId: gu._id },
      req.query,
    ),
  );
});
export const getMyAttendance = wrap(async (req, res) => {
  const gymId = oid.parse(req.params.gymId);
  const gu = await db.GymUser.findOne({ gymId, userId: req.actor._id });
  assert(gu, 403, "GYM_ACCESS_DENIED");
  res.json(
    await list(db.Attendance, { gymId, subjectGymUserId: gu._id }, req.query),
  );
});
export const generateAttendanceQr = wrap(async (req, res) => {
  const { gym, gu } = await scoped(req, all);
  const b = z
    .object({ subjectType: z.enum(["MEMBER", "TRAINER"]) })
    .strict()
    .parse(req.body);
  assert(gu.roles.includes(b.subjectType), 403, "ROLE_REQUIRED");
  if (b.subjectType === "MEMBER")
    assert(
      (await membershipState(gym, gu._id)).active,
      403,
      "MEMBERSHIP_INACTIVE",
    );
  assert(!(await db.Attendance.exists({ gymId: gym._id, subjectGymUserId: gu._id,
    subjectType: b.subjectType, localDate: localDate(new Date(), gym.timezone) })),
    409, "ALREADY_CHECKED_IN_TODAY");
  res.json({
    token: await signed(
      {
        sub: String(gu._id),
        gymId: String(gym._id),
        subjectType: b.subjectType,
      },
      "attendance",
      120,
    ),
    expiresIn: 120,
  });
});
export const getMyNotifications = wrap(async (req, res) => {
  const p = page(req.query);
  const rows = await db.NotificationRecipient.find({
    userId: req.actor._id,
    ...p.filter,
  })
    .sort({ _id: 1 })
    .limit(p.limit + 1);
  const items = [];
  for (const r of rows.slice(0, p.limit)) {
    const n = await db.Notification.findOne({
      _id: r.notificationId,
      gymId: r.gymId,
    });
    if (n)
      items.push({
        id: r._id,
        gymId: r.gymId,
        readAt: r.readAt,
        title: n.title,
        body: n.body,
        type: n.type,
        createdAt: n.createdAt,
      });
  }
  res.json({
    items,
    nextCursor: rows.length > p.limit ? String(rows[p.limit - 1]!._id) : null,
  });
});
export const markNotificationRead = wrap(async (req, res) => {
  const r = await db.NotificationRecipient.findOneAndUpdate(
    { _id: oid.parse(req.params.id), userId: req.actor._id },
    { $set: { readAt: new Date() } },
    { new: true },
  );
  assert(r, 404, "NOTIFICATION_NOT_FOUND");
  res.json({ id: r._id, readAt: r.readAt });
});
export const subscribeToPush = wrap(async (req, res) => {
  const b = z
    .object({
      endpoint: z
        .url()
        .max(2048)
        .refine((v) => {
          const u = new URL(v);
          return (
            u.protocol === "https:" &&
            !u.username &&
            !u.password &&
            ([
              "fcm.googleapis.com",
              "updates.push.services.mozilla.com",
              "web.push.apple.com",
            ].includes(u.hostname) ||
              u.hostname.endsWith(".notify.windows.com"))
          );
        }),
      keys: z
        .object({
          p256dh: z.string().regex(/^[\w-]{80,100}$/),
          auth: z.string().regex(/^[\w-]{20,30}$/),
        })
        .strict(),
    })
    .strict()
    .parse(req.body);
  const s = await db.PushSubscription.findOneAndUpdate(
    { userId: req.actor._id, endpoint: b.endpoint },
    { $set: { keys: b.keys, revokedAt: null } },
    { new: true, upsert: true },
  );
  res.status(201).json({ id: s._id });
});
export const unsubscribeFromPush = wrap(async (req, res) => {
  await db.PushSubscription.updateOne(
    { _id: oid.parse(req.params.id), userId: req.actor._id },
    { $set: { revokedAt: new Date() } },
  );
  res.status(204).end();
});
