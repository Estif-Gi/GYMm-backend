import { id, str, mixed, model } from "./schema.factory";
export const PushSubscription = model(
  "PushSubscription",
  { userId: id, endpoint: str, keys: mixed, revokedAt: Date },
  [[{ userId: 1, endpoint: 1 }, { unique: true }]],
);
