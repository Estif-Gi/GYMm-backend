import type { Request } from "express";
import { GymUser } from "../model/gym-user.model";
import { Gym } from "../model/gym.model";
import { TrainerMemberAssignment } from "../model/trainer-member-assignment.model";
import { assert } from "../utils/api-error";
import { oid } from "../validators/common.validator";
import { ownerCapability } from "../services/owner-permissions.service";
export async function scoped(req: Request, permitted: string[]) {
  const gymId = oid.parse(req.params.gymId);
  const gym = await Gym.findOne({ _id: gymId, active: true });
  assert(gym, 404, "GYM_NOT_FOUND");
  const gu = await GymUser.findOne({
    gymId,
    userId: req.actor._id,
    status: "ACTIVE",
  });
  assert(
    gu && gu.roles.some((r: string) => permitted.includes(r)),
    403,
    "GYM_ACCESS_DENIED",
  );
  const capability = ownerCapability(req.originalUrl);
  if (gu.roles.includes("OWNER") && capability)
    assert(gym.ownerPermissions?.[capability] !== false, 403, "OWNER_PERMISSION_DENIED");
  req.gym = gym;
  req.membership = gu;
  return { gym, gu, gymId };
}
export async function canViewMember(req: Request, id: string) {
  if (
    req.membership.roles.some((r: string) => ["OWNER", "CASHIER"].includes(r))
  )
    return;
  if (String(req.membership._id) === id) return;
  assert(
    req.membership.roles.includes("TRAINER") &&
      (await TrainerMemberAssignment.exists({
        gymId: req.gym._id,
        trainerGymUserId: req.membership._id,
        memberGymUserId: id,
      })),
    403,
    "MEMBER_ACCESS_DENIED",
  );
}
