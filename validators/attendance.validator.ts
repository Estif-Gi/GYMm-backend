import { z } from "zod";

import { oid } from "./common.validator";

export const attendanceSchema = z.union([
  z.object({ qrToken: z.string().max(2000) }).strict(),
  z
    .object({
      subjectGymUserId: oid,
      subjectType: z.enum(["MEMBER", "TRAINER"]),
    })
    .strict(),
]);
