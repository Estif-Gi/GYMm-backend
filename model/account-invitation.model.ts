import { id, model, str } from "./schema.factory";
export const AccountInvitation = model(
  "AccountInvitation",
  {
    gymId: id,
    login: str,
    roles: { type: [String], enum: ["OWNER", "CASHIER", "TRAINER", "MEMBER"] },
    tokenHash: str,
    expiresAt: Date,
    redeemedAt: Date,
    invitedBy: id,
  },
  [[{ tokenHash: 1 }, { unique: true }], [{ gymId: 1, login: 1 }]],
);
