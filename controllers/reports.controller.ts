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
