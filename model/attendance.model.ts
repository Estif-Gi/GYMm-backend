import { id, str, model } from "./schema.factory";
export const Attendance = model(
  "Attendance",
  {
    gymId: id,
    subjectGymUserId: id,
    subjectType: { type: String, enum: ["MEMBER", "TRAINER"] },
    checkedInAt: Date,
    localDate: str,
    recordedBy: id,
    method: { type: String, enum: ["QR", "MANUAL"] },
  },
  [
    [
      { gymId: 1, subjectGymUserId: 1, subjectType: 1, localDate: 1 },
      { unique: true },
    ],
    [{ gymId: 1, _id: 1 }],
    [{ gymId: 1, checkedInAt: 1 }],
  ],
);
