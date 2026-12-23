import { id, optId, str, status, mixed, model } from "./schema.factory";
export const Payment = model(
  "Payment",
  {
    gymId: id,
    memberGymUserId: id,
    planSnapshot: mixed,
    destinationId: id,
    destinationSnapshot: mixed,
    amountMinor: Number,
    currency: str,
    receivedAt: Date,
    recordedBy: id,
    proofAssetId: optId,
    proofUrl: String,
    externalReference: String,
    idempotencyKey: str,
    requestHash: str,
    status: { type: String, enum: ["RECORDED", "VOID"], default: "RECORDED" },
    voidReason: String,
    voidedAt: Date,
    voidedBy: optId,
  },
  [
    [{ gymId: 1, idempotencyKey: 1 }, { unique: true }],
    [{ gymId: 1, receivedAt: -1, _id: -1 }],
  ],
);
