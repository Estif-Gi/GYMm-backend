import { id, model } from "./schema.factory";
export const TrainerMemberAssignment = model(
  "TrainerMemberAssignment",
  { gymId: id, trainerGymUserId: id, memberGymUserId: id, assignedBy: id },
  [[{ gymId: 1, trainerGymUserId: 1, memberGymUserId: 1 }, { unique: true }]],
);
