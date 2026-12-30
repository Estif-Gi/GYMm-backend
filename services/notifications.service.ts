import { DateTime } from "luxon";
import webpush from "web-push";
import { config } from "../config/env";
import { Gym } from "../model/gym.model";
import { GymUser } from "../model/gym-user.model";
import { User } from "../model/user.model";
import { MembershipTerm } from "../model/membership-term.model";
import { Notification } from "../model/notification.model";
import { NotificationRecipient } from "../model/notification-recipient.model";
import { TrainerDailySend } from "../model/trainer-daily-send.model";
import { TrainerMemberAssignment } from "../model/trainer-member-assignment.model";
import { PushSubscription } from "../model/push-subscription.model";
import { transaction } from "../config/database";
import { assert } from "../utils/api-error";
import { membershipState } from "./membership.service";
import { emitUserEvent } from "./realtime.service";
import { localDate } from "../utils/date";
import { subject } from "./gym-user.service";
import { notificationSchema } from "../validators/notifications.validator";
export async function sendMessage(
  gym: any,
  gu: any,
  actor: any,
  input: unknown,
) {
  const b = notificationSchema.parse(input);
  const trainer = !gu.roles.includes("OWNER");
  assert(!trainer || !b.memberGymUserIds, 400, "TRAINER_AUDIENCE_AUTOMATIC");
  let recipientUserIds: string[] = [];
  const result = await transaction(async (session) => {
    let members: any[];
    if (trainer) {
      const assignments = await TrainerMemberAssignment.find({
        gymId: gym._id,
        trainerGymUserId: gu._id,
      }).session(session);
      members = await GymUser.find({
        _id: { $in: assignments.map((a) => a.memberGymUserId) },
        gymId: gym._id,
        roles: "MEMBER",
        status: "ACTIVE",
      }).session(session);
      const active = [];
      for (const m of members)
        if (
          (await membershipState(gym, m._id, new Date(), session)).active &&
          (await User.exists({ _id: m.userId, status: "ACTIVE" }).session(
            session,
          ))
        )
          active.push(m);
      members = active;
    } else {
      assert(b.memberGymUserIds, 400, "RECIPIENTS_REQUIRED");
      members = [];
      for (const id of new Set(b.memberGymUserIds))
        members.push(await subject(String(gym._id), id, "MEMBER", session));
    }
    assert(members.length, 400, "NO_ELIGIBLE_RECIPIENTS");
    const [n] = await Notification.create(
      [
        {
          gymId: gym._id,
          senderUserId: actor._id,
          type: trainer ? "TRAINER_MESSAGE" : "OWNER_MESSAGE",
          title: b.title,
          body: b.body,
          audience: { count: members.length },
        },
      ],
      { session },
    );
    if (trainer)
      await TrainerDailySend.create(
        [
          {
            gymId: gym._id,
            trainerGymUserId: gu._id,
            localDate: localDate(new Date(), gym.timezone),
            notificationId: n!._id,
          },
        ],
        { session },
      );
    await NotificationRecipient.create(
      members.map((m) => ({
        gymId: gym._id,
        notificationId: n!._id,
        userId: m.userId,
      })),
      { session },
    );
    recipientUserIds = members.map((m) => String(m.userId));
    return { id: n!._id, recipientCount: members.length };
  });
  for (const uid of recipientUserIds) {
    emitUserEvent(uid, "notification:new", { gymId: String(gym._id) });
  }
  return result;
}
export async function expiryReminders(now = new Date()) {
  let created = 0;
  for await (const gym of Gym.find({ active: true }).cursor()) {
    const threshold = DateTime.fromJSDate(now, { zone: gym.timezone })
      .plus({ days: gym.reminderLeadDays })
      .toJSDate();
    const ids = await MembershipTerm.distinct("memberGymUserId", {
      gymId: gym._id,
      canceledAt: null,
      endAt: { $gt: now, $lte: threshold },
    });
    for (const id of ids) {
      try {
        await transaction(async (session) => {
          const member = await GymUser.findOneAndUpdate(
            { _id: id, gymId: gym._id, status: "ACTIVE" },
            { $inc: { revision: 1 } },
            { new: true, session },
          );
          if (!member) return;
          const state = await membershipState(gym, id, now, session);
          if (state.status !== "EXPIRING_SOON") return;
          const key = `expiry:${id}:${new Date(state.endAt).toISOString()}:${gym.reminderLeadDays}`;
          if (
            await Notification.exists({
              gymId: gym._id,
              dedupeKey: key,
            }).session(session)
          )
            return;
          const owners = await GymUser.find({
            gymId: gym._id,
            roles: "OWNER",
            status: "ACTIVE",
          }).session(session);
          const activeOwners = await User.find({
            _id: { $in: owners.map((o) => o.userId) },
            status: "ACTIVE",
          }).session(session);
          if (!activeOwners.length) return;
          const [n] = await Notification.create(
            [
              {
                gymId: gym._id,
                type: "EXPIRY",
                title: "Membership expiring",
                body: `Member ${member.memberNumber} expires at ${new Date(state.endAt).toISOString()}.`,
                audience: { memberGymUserId: id },
                dedupeKey: key,
              },
            ],
            { session },
          );
          await NotificationRecipient.create(
            activeOwners.map((o) => ({
              gymId: gym._id,
              notificationId: n!._id,
              userId: o._id,
            })),
            { session },
          );
          created++;
        });
      } catch (e: any) {
        if (e.code !== 11000) throw e;
      }
    }
  }
  return created;
}
export async function deliverPush() {
  if (!config.VAPID_PUBLIC_KEY || !config.VAPID_PRIVATE_KEY)
    return { enabled: false };
  webpush.setVapidDetails(
    config.VAPID_SUBJECT,
    config.VAPID_PUBLIC_KEY,
    config.VAPID_PRIVATE_KEY,
  );
  let count = 0;
  for (let i = 0; i < 100; i++) {
    const now = new Date();
    const recipient = await NotificationRecipient.findOneAndUpdate(
      {
        pushState: "PENDING",
        nextAttemptAt: { $lte: now },
        $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }],
      },
      { $set: { leaseUntil: new Date(Date.now() + 300000) } },
      { new: true },
    );
    if (!recipient) break;
    let retry = false;
    try {
      const user = await User.exists({
        _id: recipient.userId,
        status: "ACTIVE",
      });
      const n = await Notification.findOne({
        _id: recipient.notificationId,
        gymId: recipient.gymId,
      });
      const subs = user
        ? await PushSubscription.find({
            userId: recipient.userId,
            revokedAt: null,
          })
        : [];
      for (const s of subs) {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: s.keys },
            JSON.stringify({
              title: n?.title,
              body: n?.body,
              notificationId: String(n?._id),
            }),
            { timeout: 10000 },
          );
        } catch (e: any) {
          if (e.statusCode === 404 || e.statusCode === 410)
            await PushSubscription.updateOne(
              { _id: s._id, userId: recipient.userId },
              { $set: { revokedAt: new Date() } },
            );
          else retry = true;
        }
      }
      const attempts = recipient.attempts + 1;
      await NotificationRecipient.updateOne(
        { _id: recipient._id },
        {
          $set: {
            pushState:
              retry && attempts < 8
                ? "PENDING"
                : subs.length && !retry
                  ? "DELIVERED"
                  : "SKIPPED",
            attempts,
            nextAttemptAt: new Date(
              Date.now() + Math.min(86400000, 2 ** attempts * 60000),
            ),
            leaseUntil: null,
          },
        },
      );
      count++;
    } catch {
      await NotificationRecipient.updateOne(
        { _id: recipient._id },
        {
          $set: {
            leaseUntil: null,
            nextAttemptAt: new Date(Date.now() + 60000),
          },
          $inc: { attempts: 1 },
        },
      );
    }
  }
  return { enabled: true, count };
}
