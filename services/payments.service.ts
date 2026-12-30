import { GymUser } from "../model/gym-user.model";
import { MembershipPlan } from "../model/membership-plan.model";
import { MembershipTerm } from "../model/membership-term.model";
import { PaymentDestination } from "../model/payment-destination.model";
import { Payment } from "../model/payment.model";
import { MediaAsset } from "../model/media-asset.model";
import { transaction } from "../config/database";
import { assert } from "../utils/api-error";
import { subject } from "./gym-user.service";
import { addDuration } from "../utils/date";
import { audit } from "./audit.service";
import { hash } from "./token.service";
import { clean } from "../serializers/index";
import { emitGymEvent, emitUserEvent } from "./realtime.service";
import { paymentSchema } from "../validators/payments.validator";
export async function recordPayment(
  gym: any,
  actor: any,
  input: unknown,
  key: string,
) {
  const b = paymentSchema.parse(input);
  assert(key && key.length <= 128, 400, "IDEMPOTENCY_KEY_REQUIRED");
  const requestHash = hash(JSON.stringify(b));
  const replay = async () => {
    const p = await Payment.findOne({ gymId: gym._id, idempotencyKey: key });
    if (p) {
      assert(p.requestHash === requestHash, 409, "IDEMPOTENCY_CONFLICT");
      return clean(p);
    }
    return null;
  };
  const existing = await replay();
  if (existing) return existing;
  try {
    let memberUserId = "";
    const result = await transaction(async (session) => {
      const gu = await subject(String(gym._id), b.memberGymUserId, "MEMBER", session);
      memberUserId = String(gu.userId);
      await GymUser.updateOne(
        { _id: b.memberGymUserId, gymId: gym._id },
        { $inc: { revision: 1 } },
        { session },
      );
      const plan = await MembershipPlan.findOne({
        _id: b.planId,
        gymId: gym._id,
        active: true,
      }).session(session);
      const dest = await PaymentDestination.findOne({
        _id: b.destinationId,
        gymId: gym._id,
        active: true,
      }).session(session);
      assert(plan && dest, 404, "PLAN_OR_DESTINATION_NOT_FOUND");
      assert(
        b.amountMinor === plan.priceMinor && plan.currency === gym.currency,
        400,
        "AMOUNT_OR_CURRENCY_MISMATCH",
      );
      assert(
        dest.type !== "BANK_ACCOUNT" || b.proofAssetId,
        400,
        "BANK_PROOF_REQUIRED",
      );
      const proof = b.proofAssetId ? await MediaAsset.findOne({
        _id: b.proofAssetId, gymId: gym._id, category: "PROOF",
        state: "READY", uploader: actor._id,
      }).session(session) : null;
      if (b.proofAssetId) assert(proof, 403, "PROOF_ACCESS_DENIED");
      const now = new Date();
      const last = await MembershipTerm.findOne({
        gymId: gym._id,
        memberGymUserId: b.memberGymUserId,
        canceledAt: null,
      })
        .sort({ endAt: -1 })
        .session(session);
      const start = last && last.endAt > now ? last.endAt : now;
      const snapshot = {
        id: String(plan._id),
        name: plan.name,
        priceMinor: plan.priceMinor,
        currency: plan.currency,
        durationUnit: plan.durationUnit,
        durationCount: plan.durationCount,
      };
      const { planId, ...paymentFields } = b;
      const [payment] = await Payment.create(
        [
          {
            ...paymentFields,
            ...(proof?.secureUrl ? { proofUrl: proof.secureUrl } : {}),
            gymId: gym._id,
            planSnapshot: snapshot,
            destinationSnapshot: {
              type: dest.type,
              label: dest.label,
              bankName: dest.bankName,
              maskedReference: dest.maskedReference,
            },
            currency: plan.currency,
            receivedAt: now,
            recordedBy: actor._id,
            idempotencyKey: key,
            requestHash,
          },
        ],
        { session },
      );
      await MembershipTerm.create(
        [
          {
            gymId: gym._id,
            memberGymUserId: b.memberGymUserId,
            planId: plan._id,
            planSnapshot: snapshot,
            startAt: start,
            endAt: addDuration(
              start,
              plan.durationUnit,
              plan.durationCount,
              gym.timezone,
            ),
            sourcePaymentId: payment!._id,
          },
        ],
        { session },
      );
      await audit(
        actor._id,
        "PAYMENT_RECORDED",
        "Payment",
        payment!._id,
        gym._id,
        session,
      );
      return clean(payment);
    });
    emitGymEvent(
      String(gym._id),
      "payment:recorded",
      { memberGymUserId: b.memberGymUserId, paymentId: String(result._id ?? result.id ?? "") },
      "staff",
    );
    if (memberUserId) {
      emitUserEvent(memberUserId, "membership:updated", { gymId: String(gym._id) });
    }
    return result;
  } catch (e: any) {
    if (e.code === 11000) {
      const p = await replay();
      if (p) return p;
    }
    throw e;
  }
}
export async function voidPayment(
  gym: any,
  actor: any,
  id: string,
  reason: string,
) {
  let memberUserId = "";
  const result = await transaction(async (session) => {
    const p = await Payment.findOne({ _id: id, gymId: gym._id }).session(
      session,
    );
    assert(p, 404, "PAYMENT_NOT_FOUND");
    assert(p.status === "RECORDED", 409, "ALREADY_VOID");
    const gu = await GymUser.findOneAndUpdate(
      { _id: p.memberGymUserId, gymId: gym._id },
      { $inc: { revision: 1 } },
      { session },
    );
    if (gu) memberUserId = String(gu.userId);
    const term = await MembershipTerm.findOne({
      gymId: gym._id,
      sourcePaymentId: p._id,
      canceledAt: null,
    }).session(session);
    assert(term, 409, "TERM_NOT_FOUND");
    assert(
      !(await MembershipTerm.exists({
        gymId: gym._id,
        memberGymUserId: p.memberGymUserId,
        canceledAt: null,
        startAt: { $gte: term.endAt },
      }).session(session)),
      409,
      "DEPENDENT_RENEWAL",
    );
    term.canceledAt = new Date();
    await term.save({ session });
    p.status = "VOID";
    p.voidReason = reason;
    p.voidedAt = new Date();
    p.voidedBy = actor._id;
    await p.save({ session });
    await audit(actor._id, "PAYMENT_VOID", "Payment", p._id, gym._id, session, {
      reason,
    });
    return clean(p);
  });
  emitGymEvent(
    String(gym._id),
    "payment:voided",
    { paymentId: id },
    "staff",
  );
  if (memberUserId) {
    emitUserEvent(memberUserId, "membership:updated", { gymId: String(gym._id) });
  }
  return result;
}
