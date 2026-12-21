import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const envFiles = [
  resolve(process.cwd(), ".env"),
  resolve(import.meta.dir, "../.env"),
];

for (const envFile of envFiles) {
  if (existsSync(envFile)) {
    try {
      const content = readFileSync(envFile, "utf8");
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eqIdx = line.indexOf("=");
        if (eqIdx !== -1) {
          const key = line.slice(0, eqIdx).trim();
          let val = line.slice(eqIdx + 1).trim();
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1);
          }
          if (!(key in process.env)) {
            process.env[key] = val;
          }
        }
      }
    } catch {}
    break;
  }
}

const env = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().default(3000),
    MONGODB_URI: z
      .string()
      .default(
        "mongodb://127.0.0.1:27017/gym?replicaSet=rs0&directConnection=true",
      ),
    MONGODB_DNS_SERVERS: z.string().optional(),
    JWT_SECRET: z.string().min(32),
    ALLOWED_ORIGINS: z.string().default("http://localhost:5173"),
    DEFAULT_TIMEZONE: z.string().default("Africa/Addis_Ababa"),
    DEFAULT_CURRENCY: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .default("ETB"),
    STORAGE_DRIVER: z.enum(["local", "s3", "cloudinary"]).default("local"),
    MEMBER_APP_URL: z.string().url().default("https://gymm-member-frontend.vercel.app"),
    TRAINER_APP_URL: z.string().url().optional(),
    CASHIER_APP_URL: z.string().url().default("https://gym-cashier.vercel.app"),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    STORAGE_ROOT: z.string().default("./storage"),
    S3_BUCKET: z.string().optional(),
    S3_REGION: z.string().default("us-east-1"),
    S3_ENDPOINT: z.string().optional(),
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().default("mailto:admin@example.com"),
  })
  .parse(process.env);
if (env.STORAGE_DRIVER === "s3" && !env.S3_BUCKET)
  throw new Error("S3_BUCKET required");
if (env.STORAGE_DRIVER === "cloudinary" &&
    (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET))
  throw new Error("Cloudinary credentials required");
if (!Intl.supportedValuesOf("timeZone").includes(env.DEFAULT_TIMEZONE))
  throw new Error("Invalid default timezone");
export const config = {
  ...env,
  origins: env.ALLOWED_ORIGINS.split(",")
    .map((x) => x.trim().replace(/\/+$/, ""))
    .filter(Boolean),
  secret: new TextEncoder().encode(env.JWT_SECRET),
};
