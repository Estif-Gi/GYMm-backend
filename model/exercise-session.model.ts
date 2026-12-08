import { Schema } from "mongoose";

import { id, optId, str, status, model } from "./schema.factory";
export const ExerciseSession = model(
  "ExerciseSession",
  {
    gymId: id,
    title: str,
    description: String,
    sectionId: optId,
    trainerGymUserIds: [Schema.Types.ObjectId],
    startsAt: Date,
    endsAt: Date,
    status: {
      type: String,
      enum: ["DRAFT", "PUBLISHED", "CANCELED"],
      default: "DRAFT",
    },
  },
  [[{ gymId: 1, startsAt: 1, _id: 1 }]],
);
