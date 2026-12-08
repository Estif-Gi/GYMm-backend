import { z } from "zod";

import { oid } from "./common.validator";

export const notificationSchema = z
  .object({
    title: z.string().min(1).max(120),
    body: z.string().min(1).max(4000),
    memberGymUserIds: z.array(oid).min(1).max(100).optional(),
  })
  .strict();
