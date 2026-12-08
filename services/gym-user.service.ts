import { GymUser } from "../model/gym-user.model";
import { User } from "../model/user.model";
import { oid } from "../validators/common.validator";
import { assert } from "../utils/api-error";
export async function subject(
  gymId: string,
  id: string,
  role?: string,
  session?: any,
) {
  const gu = await GymUser.findOne({
    _id: oid.parse(id),
    gymId,
    status: "ACTIVE",
    ...(role ? { roles: role } : {}),
  }).session(session ?? null);
  assert(gu, 404, "SUBJECT_NOT_FOUND");
  assert(
    await User.exists({ _id: gu.userId, status: "ACTIVE" }).session(
      session ?? null,
    ),
    403,
    "ACCOUNT_INACTIVE",
  );
  return gu;
}
