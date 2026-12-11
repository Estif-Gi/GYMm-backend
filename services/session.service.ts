import { config } from "../config/env";
import { AuthSession } from "../model/auth-session.model";
import { userView } from "../serializers/index";
import { token } from "./token.service";
import { hash } from "./token.service";
import { signed } from "./token.service";
export function cookieOptions() {
  const isProd = config.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? ("none" as const) : ("strict" as const),
    path: "/api/v1/auth",
  };
}
export function cookie(res: any, value: string) {
  res.cookie("refresh", value, {
    ...cookieOptions(),
    maxAge: 30 * 86400000,
  });
}
export async function issue(user: any, res: any) {
  const raw = token();
  const s = await AuthSession.create({
    userId: user._id,
    tokenHash: hash(raw),
    expiresAt: new Date(Date.now() + 30 * 86400000),
  });
  cookie(res, raw);
  return {
    accessToken: await signed(
      { sub: String(user._id), sid: String(s._id) },
      "access",
      3600,
    ),
    user: userView(user),
  };
}
