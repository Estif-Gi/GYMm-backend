import { id, status, mixed, model } from "./schema.factory";
export const GymUser = model(
  "GymUser",
  {
    gymId: id,
    userId: id,
    roles: { type: [String], enum: ["OWNER", "CASHIER", "TRAINER", "MEMBER"] },
    status,
    memberNumber: String,
    joinedAt: { type: Date, default: Date.now },
    trainerProfile: mixed,
    trainerVisible: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
  },
  [
    [{ gymId: 1, userId: 1 }, { unique: true }],
    [
      { gymId: 1, memberNumber: 1 },
      {
        unique: true,
        partialFilterExpression: { memberNumber: { $type: "string" } },
      },
    ],
    [{ userId: 1, _id: 1 }],
  ],
);
