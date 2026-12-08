import { z } from "zod";

import { oid } from "./common.validator";

export const paymentSchema = z
  .object({
    memberGymUserId: oid,
    planId: oid,
    destinationId: oid,
    amountMinor: z.number().int().nonnegative().safe(),
    proofAssetId: oid.optional(),
    externalReference: z.string().max(100).optional(),
  })
  .strict();
