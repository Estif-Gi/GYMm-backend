import { id, optId, str, status, visibility, model } from "./schema.factory";
export const WorkoutGuide = model(
  "WorkoutGuide",
  {
    gymId: id,
    title: str,
    description: String,
    steps: [{ instructions: String, imageAssetId: optId }],
    visibility,
    status: { type: String, enum: ["DRAFT", "PUBLISHED"], default: "DRAFT" },
  },
  [[{ gymId: 1, _id: 1 }]],
);
