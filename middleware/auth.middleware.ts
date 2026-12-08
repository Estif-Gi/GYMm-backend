import { AuthSession } from "../model/auth-session.model";
import { User } from "../model/user.model";
import { assert } from "../utils/api-error";
import { verify } from "../services/token.service";
export async function auth(req: any, _res: any, next: any) {
  try {
    const bearer = req.headers.authorization;
    assert(
      typeof bearer === "string" && bearer.startsWith("Bearer "),
      401,
      "AUTH_REQUIRED",
    );
    const claims = await verify(bearer.slice(7), "access");
    const user = await User.findOne({ _id: claims.sub, status: "ACTIVE" });
    assert(user, 401, "ACCOUNT_INACTIVE");
    assert(
      await AuthSession.exists({
        _id: claims.sid,
        userId: user._id,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }),
      401,
      "SESSION_REVOKED",
    );
    req.actor = user;
    if (!user.lastSeenAt || Date.now() - +user.lastSeenAt > 300000)
      await User.updateOne(
        { _id: user._id },
        { $set: { lastSeenAt: new Date() } },
      );
    next();
  } catch (e) {
    next(e);
  }
}
