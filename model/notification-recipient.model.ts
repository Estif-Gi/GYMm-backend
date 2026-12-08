import { id, model } from "./schema.factory";
export const NotificationRecipient = model(
  "NotificationRecipient",
  {
    gymId: id,
    notificationId: id,
    userId: id,
    readAt: Date,
    pushState: {
      type: String,
      enum: ["PENDING", "DELIVERED", "SKIPPED"],
      default: "PENDING",
    },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    leaseUntil: Date,
  },
  [
    [{ notificationId: 1, userId: 1 }, { unique: true }],
    [{ userId: 1, _id: 1 }],
    [{ pushState: 1, nextAttemptAt: 1 }],
  ],
);
