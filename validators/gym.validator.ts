import { z } from "zod";
import { oid, themeSchema } from "./common.validator";
const text = z.string().max(2000),
  name = z.string().min(1).max(120);
const money = z.number().int().nonnegative().safe();
const visibility = z.enum(["PUBLIC", "PRIVATE"]).default("PRIVATE");
export const trainerProfileSchema = z
  .object({
    displayName: name,
    bio: text.optional(),
    specialties: z.array(z.string().max(80)).max(20).default([]),
  })
  .strict();
export const gymSchema = z
  .object({
    name,
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(80),
    description: text.optional(),
    location: text.optional(),
    timezone: z
      .string()
      .refine((v) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      })
      .optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    openingHours: z
      .array(
        z
          .object({
            day: z.number().int().min(0).max(6),
            opens: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
            closes: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
          })
          .strict(),
      )
      .max(21)
      .optional(),
    published: z.boolean().optional(),
    reminderLeadDays: z.number().int().min(0).max(90).optional(),
    theme: themeSchema.optional(),
  })
  .strict();
export const sectionSchema = z
  .object({
    name,
    description: text.optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  })
  .strict();
export const planSchema = z
  .object({
    name,
    description: text.optional(),
    priceMinor: money,
    currency: z.string().regex(/^[A-Z]{3}$/),
    durationUnit: z.enum(["DAY", "MONTH"]),
    durationCount: z.number().int().min(1).max(365),
    visibility,
    active: z.boolean().default(true),
  })
  .strict();
export const destinationSchema = z
  .object({
    type: z.enum(["CASH", "BANK_ACCOUNT"]),
    label: name,
    bankName: name.optional(),
    maskedReference: z
      .string()
      .regex(/^\*{4,}\d{0,4}$/)
      .optional(),
    active: z.boolean().default(true),
  })
  .strict()
  .refine(
    (b) => b.type === "CASH" || !!(b.bankName && b.maskedReference),
    "Bank name and masked reference required",
  );
export const sessionSchema = z
  .object({
    title: name,
    description: text.optional(),
    sectionId: oid.optional(),
    trainerGymUserIds: z.array(oid).max(20).default([]),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    status: z.enum(["DRAFT", "PUBLISHED", "CANCELED"]).default("DRAFT"),
  })
  .strict()
  .refine(
    (b) => new Date(b.endsAt) > new Date(b.startsAt),
    "End must be later than start",
  );
export const catalogSchema = z
  .object({
    name,
    description: text.optional(),
    priceMinor: money,
    currency: z.string().regex(/^[A-Z]{3}$/),
    imageAssetIds: z.array(oid).max(10).default([]),
    visibility,
    active: z.boolean().default(true),
  })
  .strict();
export const workoutSchema = z
  .object({
    title: name,
    description: text.optional(),
    steps: z
      .array(
        z
          .object({
            instructions: z.string().min(1).max(4000),
            imageAssetId: oid.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
    visibility,
    status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
  })
  .strict();
