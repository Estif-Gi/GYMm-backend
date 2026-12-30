import { DateTime } from "luxon";
import { z } from "zod";
import { scoped } from "../middleware/gym-access.middleware";
import * as db from "../model/index";
import { list } from "../services/list.service";
import { membershipState } from "../services/membership.service";
import { wrap } from "../utils/async-handler";
import { page } from "../utils/pagination";
export const getPaymentReport = wrap(async (req, res) => {
  await scoped(req, ["OWNER"]);
  const q = z
    .object({ from: z.iso.datetime(), to: z.iso.datetime() })
    .refine((b) => new Date(b.to) > new Date(b.from))
    .parse(req.query);
  res.json(
    await db.Payment.aggregate([
      {
        $match: {
          gymId: req.gym._id,
          receivedAt: { $gte: new Date(q.from), $lt: new Date(q.to) },
        },
      },
      {
        $group: {
          _id: { destinationId: "$destinationId", currency: "$currency" },
          grossMinor: { $sum: "$amountMinor" },
          voidedMinor: {
            $sum: {
              $cond: [{ $eq: ["$status", "VOID"] }, "$amountMinor", 0],
            },
          },
        },
      },
      {
        $addFields: {
          netMinor: { $subtract: ["$grossMinor", "$voidedMinor"] },
        },
      },
      { $sort: { "_id.destinationId": 1, "_id.currency": 1 } },
    ]),
  );
});
export const getExpiryReport = wrap(async (req, res) => {
  const { gymId, gym } = await scoped(req, ["OWNER"]);
  const p = page(req.query);
  const rows = await db.GymUser.find({ gymId, roles: "MEMBER", ...p.filter })
    .sort({ _id: 1 })
    .limit(p.limit + 1);
  res.json({
    items: await Promise.all(
      rows.slice(0, p.limit).map(async (r) => ({
        memberGymUserId: r._id,
        memberNumber: r.memberNumber,
        ...(await membershipState(gym, r._id)),
      })),
    ),
    nextCursor: rows.length > p.limit ? String(rows[p.limit - 1]!._id) : null,
  });
});
export const getAttendanceReport = wrap(async (req, res) => {
  const { gymId } = await scoped(req, ["OWNER"]);
  res.json(await list(db.Attendance, { gymId }, req.query));
});

// Bounded, server-side aggregates avoid downloading the entire attendance history.
export const getAnalyticsReport = wrap(async (req, res) => {
  const { gym } = await scoped(req, ["OWNER"]);
  const q = z.object({
    days: z.enum(["7", "30", "90"]).default("30"),
    subjectType: z.enum(["MEMBER", "TRAINER", "ALL"]).default("MEMBER"),
  }).parse(req.query);
  const days = Number(q.days);
  const now = DateTime.now().setZone(gym.timezone);
  const start = now.startOf("day").minus({ days: days - 1 });
  const range = { $gte: start.toJSDate(), $lte: now.toJSDate() };
  const timezone = gym.timezone;
  const [attendance, payments] = await Promise.all([
    db.Attendance.aggregate([
      { $match: { gymId: gym._id, checkedInAt: range,
        ...(q.subjectType === "ALL" ? {} : { subjectType: q.subjectType }) } },
      { $facet: {
        daily: [
          { $group: { _id: { $dateToString: { date: "$checkedInAt", format: "%Y-%m-%d", timezone } }, count: { $sum: 1 } } },
        ],
        hourly: [
          { $group: { _id: { $hour: { date: "$checkedInAt", timezone } }, count: { $sum: 1 } } },
        ],
        unique: [{ $group: { _id: "$subjectGymUserId" } }, { $count: "count" }],
      } },
    ]),
    gym.ownerPermissions?.payments === false ? Promise.resolve(null) : db.Payment.aggregate([
      { $match: { gymId: gym._id, receivedAt: range, status: "RECORDED" } },
      { $group: { _id: { date: { $dateToString: { date: "$receivedAt", format: "%Y-%m-%d", timezone } }, currency: "$currency" },
        amountMinor: { $sum: "$amountMinor" }, count: { $sum: 1 } } },
      { $sort: { "_id.currency": 1, "_id.date": 1 } },
    ]),
  ]);
  const counts = new Map<string, number>((attendance[0]?.daily ?? []).map((r: any) => [r._id, r.count]));
  const hours = new Map<number, number>((attendance[0]?.hourly ?? []).map((r: any) => [r._id, r.count]));
  const daily = Array.from({ length: days }, (_, i) => {
    const date = start.plus({ days: i });
    return { date: date.toISODate()!, count: counts.get(date.toISODate()!) ?? 0, weekday: date.weekday };
  });
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, count: hours.get(hour) ?? 0 }));
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const rows = daily.filter(d => d.weekday === i + 1);
    const count = rows.reduce((sum, d) => sum + d.count, 0);
    return { weekday: i + 1, count, days: rows.length, average: count / rows.length };
  });
  const currencies = [...new Set<string>((payments ?? []).map((r: any) => r._id.currency))];
  res.json({
    timezone, from: start.toISODate(), to: now.toISODate(), generatedAt: now.toISO(),
    days, subjectType: q.subjectType, daily, hourly, weekdays,
    totalCheckIns: daily.reduce((sum, d) => sum + d.count, 0),
    uniqueVisitors: attendance[0]?.unique[0]?.count ?? 0,
    payments: payments === null ? null : currencies.map(currency => {
      const rows = (payments ?? []).filter((r: any) => r._id.currency === currency);
      const byDate = new Map(rows.map((r: any) => [r._id.date, r.amountMinor]));
      return { currency, totalMinor: rows.reduce((sum: number, r: any) => sum + r.amountMinor, 0),
        count: rows.reduce((sum: number, r: any) => sum + r.count, 0),
        daily: daily.map(d => ({ date: d.date, amountMinor: byDate.get(d.date) ?? 0 })) };
    }),
  });
});
