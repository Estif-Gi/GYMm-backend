import { id, str, model } from "./schema.factory";
export const TrainerDailySend = model(
  "TrainerDailySend",
  { gymId: id, trainerGymUserId: id, localDate: str, notificationId: id },
  [[{ gymId: 1, trainerGymUserId: 1, localDate: 1 }, { unique: true }]],
);
