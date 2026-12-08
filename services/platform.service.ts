import { z } from "zod";
import { User } from "../model/user.model";
import { PlatformLock } from "../model/platform-lock.model";
import { AuthSession } from "../model/auth-session.model";
import { transaction } from "../config/database";
import { assert } from "../utils/api-error";
import { profileSchema } from "../validators/common.validator";
import { audit } from "./audit.service";
import { adminUserView } from "../serializers/index";
export async function updateUser(actor: any, id: string, input: unknown) {
  const b = profileSchema
    .partial()
    .extend({
      status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
      platformRole: z.enum(["USER", "SUPER_ADMIN"]).optional(),
    })
    .parse(input);
  return transaction(async (session) => {
    await PlatformLock.updateOne(
      { key: "admins" },
      { $inc: { revision: 1 } },
      { session },
    );
    const u = await User.findById(id).session(session);
    assert(u, 404, "USER_NOT_FOUND");
    if (
      u.platformRole === "SUPER_ADMIN" &&
      u.status === "ACTIVE" &&
      (b.platformRole === "USER" || b.status === "INACTIVE")
    )
      assert(
        (await User.countDocuments({
          platformRole: "SUPER_ADMIN",
          status: "ACTIVE",
        }).session(session)) > 1,
        409,
        "LAST_SUPER_ADMIN",
      );
    Object.assign(u, b);
    await u.save({ session });
    if (b.status === "INACTIVE")
      await AuthSession.updateMany(
        { userId: u._id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { session },
      );
    await audit(actor._id, "USER_UPDATED", "User", u._id, undefined, session, {
      status: b.status,
      platformRole: b.platformRole,
    });
    return adminUserView(u);
  });
}
