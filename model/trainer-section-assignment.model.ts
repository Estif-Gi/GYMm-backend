import { id, model } from "./schema.factory";
export const TrainerSectionAssignment = model(
  "TrainerSectionAssignment",
  { gymId: id, trainerGymUserId: id, sectionId: id },
  [[{ gymId: 1, trainerGymUserId: 1, sectionId: 1 }, { unique: true }]],
);
