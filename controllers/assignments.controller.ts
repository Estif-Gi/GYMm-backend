import { z } from "zod";
import { scoped } from "../middleware/gym-access.middleware";
import * as db from "../model/index";
import { clean } from "../serializers/index";
import { audit } from "../services/audit.service";
import { subject } from "../services/gym-user.service";
import { list } from "../services/list.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { oid } from "../validators/common.validator";
export const createAssignment = wrap(async (req, res) => {
  const { gymId } = await scoped(req, ["OWNER"]);
  const b = z
    .object({
      trainerGymUserId: oid,
      memberGymUserId: oid.optional(),
      sectionId: oid.optional(),
    })
    .strict()
    .refine((b) => !!b.memberGymUserId !== !!b.sectionId)
    .parse(req.body);
  await subject(gymId, b.trainerGymUserId, "TRAINER");
  let assignment;
  if (b.memberGymUserId) {
    await subject(gymId, b.memberGymUserId, "MEMBER");
    assignment = await db.TrainerMemberAssignment.create({
      ...b,
      gymId,
      assignedBy: req.actor._id,
    });
  } else {
    assert(
      await db.Section.exists({ _id: b.sectionId, gymId, status: "ACTIVE" }),
      404,
      "SECTION_NOT_FOUND",
    );
    assignment = await db.TrainerSectionAssignment.create({ ...b, gymId });
  }
  await audit(
    req.actor._id,
    "TRAINER_ASSIGNED",
    "Assignment",
    assignment._id,
    gymId,
  );
  res.status(201).json(clean(assignment));
});
export const listAssignments = wrap(async (req, res) => {
  const { gymId, gu } = await scoped(req, ["OWNER", "TRAINER"]);
  const type = z
    .enum(["member", "section"])
    .default("member")
    .parse(req.query.type);
  res.json(
    await list(
      type === "member"
        ? db.TrainerMemberAssignment
        : db.TrainerSectionAssignment,
      {
        gymId,
        ...(!gu.roles.includes("OWNER") ? { trainerGymUserId: gu._id } : {}),
      },
      req.query,
    ),
  );
});
export const deleteAssignment = wrap(async (req, res) => {
  const { gymId } = await scoped(req, ["OWNER"]);
  const type = z.enum(["member", "section"]).parse(req.query.type);
  const model =
    type === "member"
      ? db.TrainerMemberAssignment
      : db.TrainerSectionAssignment;
  const record = await model.findOneAndDelete({
    _id: oid.parse(req.params.id),
    gymId,
  });
  assert(record, 404, "ASSIGNMENT_NOT_FOUND");
  await audit(
    req.actor._id,
    "ASSIGNMENT_REMOVED",
    "Assignment",
    record._id,
    gymId,
  );
  res.status(204).end();
});
