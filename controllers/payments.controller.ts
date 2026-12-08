import { z } from "zod";
import { all } from "../constants/roles";
import { canViewMember, scoped } from "../middleware/gym-access.middleware";
import * as db from "../model/index";
import { clean } from "../serializers/index";
import { list } from "../services/list.service";
import { recordPayment, voidPayment } from "../services/payments.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { oid } from "../validators/common.validator";
export const createPayment = wrap(async (req, res) => {
  await scoped(req, ["OWNER", "CASHIER"]);
  res
    .status(201)
    .json(
      await recordPayment(
        req.gym,
        req.actor,
        req.body,
        req.get("Idempotency-Key") ?? "",
      ),
    );
});
export const listPayments = wrap(async (req, res) => {
  const { gymId } = await scoped(req, ["OWNER"]);
  res.json(await list(db.Payment, { gymId }, req.query));
});
export const getPayment = wrap(async (req, res) => {
  const { gymId, gu } = await scoped(req, ["OWNER", "CASHIER"]);
  const p = await db.Payment.findOne({
    _id: oid.parse(req.params.id),
    gymId,
    ...(!gu.roles.includes("OWNER") ? { recordedBy: req.actor._id } : {}),
  });
  assert(p, 404, "PAYMENT_NOT_FOUND");
  res.json(clean(p));
});
export const voidRecordedPayment = wrap(async (req, res) => {
  await scoped(req, ["OWNER"]);
  const b = z
    .object({ reason: z.string().min(3).max(500) })
    .strict()
    .parse(req.body);
  res.json(
    await voidPayment(req.gym, req.actor, oid.parse(req.params.id), b.reason),
  );
});
export const listMembershipTerms = wrap(async (req, res) => {
  const { gymId } = await scoped(req, all);
  const id = oid.parse(req.query.memberGymUserId);
  await canViewMember(req, id);
  res.json(
    await list(db.MembershipTerm, { gymId, memberGymUserId: id }, req.query),
  );
});
