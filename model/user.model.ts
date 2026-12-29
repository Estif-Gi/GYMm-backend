import { str, status, model } from "./schema.factory";
export const User = model(
  "User",
  {
    login: str,
    displayName: str,
    phone: String,
    bio: String,
    passwordHash: str,
    loginEnabled: { type: Boolean, default: true },
    status,
    platformRole: {
      type: String,
      enum: ["USER", "SUPER_ADMIN"],
      default: "USER",
    },
    lastLoginAt: Date,
    lastSeenAt: Date,
  },
  [[{ login: 1 }, { unique: true }]],
);
