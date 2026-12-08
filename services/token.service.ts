import { randomBytes, createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { config } from "../config/env";
import { assert } from "../utils/api-error";
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export async function signed(
  payload: Record<string, unknown>,
  purpose: string,
  seconds: number,
) {
  return new SignJWT({ ...payload, purpose })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("gym-api")
    .setAudience(purpose)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + seconds)
    .sign(config.secret);
}
export async function verify(value: string, purpose: string) {
  try {
    return (
      await jwtVerify(value, config.secret, {
        algorithms: ["HS256"],
        issuer: "gym-api",
        audience: purpose,
      })
    ).payload;
  } catch {
    assert(false, 401, "INVALID_TOKEN");
  }
}
