import { id, str, model } from "./schema.factory";
export const PaymentDestination = model(
  "PaymentDestination",
  {
    gymId: id,
    type: { type: String, enum: ["CASH", "BANK_ACCOUNT"] },
    label: str,
    bankName: String,
    maskedReference: String,
    active: { type: Boolean, default: true },
  },
  [[{ gymId: 1, _id: 1 }]],
);
