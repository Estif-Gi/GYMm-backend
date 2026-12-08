import { str, model } from "./schema.factory";
export const PlatformLock = model(
  "PlatformLock",
  { key: str, revision: { type: Number, default: 0 } },
  [[{ key: 1 }, { unique: true }]],
);
