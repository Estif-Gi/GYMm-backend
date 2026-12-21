import { z } from "zod";
import { connect, mongoose, transaction } from "../config/database";
import { User } from "../model/user.model";
import { PlatformLock } from "../model/platform-lock.model";
import { assert } from "../utils/api-error";
import { loginSchema } from "../validators/common.validator";
import { audit } from "../services/audit.service";
const input = z
  .object({
    BOOTSTRAP_LOGIN: loginSchema,
    BOOTSTRAP_PASSWORD: z.string().min(16).max(128),
  })
  .parse(process.env);
await connect();
try {
  await transaction(async (session) => {
    await PlatformLock.updateOne(
      { key: "admins" },
      { $inc: { revision: 1 } },
      { session },
    );
    assert(
      (await User.countDocuments({ platformRole: "SUPER_ADMIN" }).session(
        session,
      )) === 0,
      409,
      "BOOTSTRAP_ALREADY_COMPLETED",
    );
    const [u] = await User.create(
      [
        {
          login: input.BOOTSTRAP_LOGIN,
          phone: input.BOOTSTRAP_LOGIN,
          displayName: "Platform administrator",
          passwordHash: await Bun.password.hash(input.BOOTSTRAP_PASSWORD, {
            algorithm: "argon2id",
          }),
          platformRole: "SUPER_ADMIN",
        },
      ],
      { session },
    );
    await audit(
      u!._id,
      "PLATFORM_BOOTSTRAPPED",
      "User",
      u!._id,
      undefined,
      session,
    );
  });
  console.log(
    "First super admin provisioned. Remove bootstrap credentials from the environment.",
  );
} finally {
  await mongoose.disconnect();
}
