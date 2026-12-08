import { id, str, visibility, model } from "./schema.factory";
export const MembershipPlan = model(
  "MembershipPlan",
  {
    gymId: id,
    name: str,
    description: String,
    priceMinor: Number,
    currency: str,
    durationUnit: { type: String, enum: ["DAY", "MONTH"] },
    durationCount: Number,
    visibility,
    active: { type: Boolean, default: true },
  },
  [[{ gymId: 1, _id: 1 }]],
);
