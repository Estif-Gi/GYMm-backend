import { id, mixed, model } from "./schema.factory";
export const MembershipTerm = model(
  "MembershipTerm",
  {
    gymId: id,
    memberGymUserId: id,
    planId: id,
    planSnapshot: mixed,
    startAt: Date,
    endAt: Date,
    canceledAt: Date,
    sourcePaymentId: id,
  },
  [
    [{ gymId: 1, memberGymUserId: 1, endAt: -1 }],
    [{ sourcePaymentId: 1 }, { unique: true }],
  ],
);
