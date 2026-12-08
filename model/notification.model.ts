import { id, optId, str, mixed, model } from "./schema.factory";
export const Notification = model(
  "Notification",
  {
    gymId: id,
    senderUserId: optId,
    type: {
      type: String,
      enum: ["OWNER_MESSAGE", "TRAINER_MESSAGE", "EXPIRY"],
    },
    title: str,
    body: str,
    audience: mixed,
    dedupeKey: String,
  },
  [
    [
      { gymId: 1, dedupeKey: 1 },
      {
        unique: true,
        partialFilterExpression: { dedupeKey: { $type: "string" } },
      },
    ],
  ],
);
