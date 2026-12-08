import { id, str, model } from "./schema.factory";
export const AuthSession = model(
  "AuthSession",
  {
    userId: id,
    tokenHash: str,
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    lastUsedAt: Date,
  },
  [
    [{ tokenHash: 1 }, { unique: true }],
    [{ expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ],
);
