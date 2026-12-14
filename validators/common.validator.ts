import { z } from "zod";

export const oid = z.string().regex(/^[a-f\d]{24}$/i);
export const phoneSchema = z.string().trim().transform(value => value.replace(/[\s()-]/g, ""))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "Use a phone number with country code, e.g. +254712345678"));
export const loginSchema = z.union([phoneSchema, z.string().trim().toLowerCase().email().max(254)]);
export const roles = z.enum(["OWNER", "CASHIER", "TRAINER", "MEMBER"]);
export const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
export const themeSchema = z
  .object({ primary: hex, secondary: hex, accent: hex, background: hex })
  .strict();
export const profileSchema = z
  .object({
    displayName: z.string().min(1).max(100),
    phone: z.string().max(40).optional(),
    bio: z.string().max(1000).optional(),
  })
  .strict();
export const pageSchema = z.object({
  after: oid.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
