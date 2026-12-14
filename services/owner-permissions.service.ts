import { z } from "zod";

export const ownerPermissionsSchema = z.object({
  settings: z.boolean(), members: z.boolean(), staff: z.boolean(),
  attendance: z.boolean(), payments: z.boolean(), resources: z.boolean(),
  media: z.boolean(), notifications: z.boolean(), reports: z.boolean(),
}).strict().partial();
export function ownerCapability(path: string) {
  const section = path.match(/\/gyms\/[^/]+\/([^/?]+)/)?.[1];
  if (!section) return undefined;
  return ({ profile: "settings", theme: "settings", members: "members",
    trainers: "staff", cashiers: "staff", assignments: "staff", attendance: "attendance",
    payments: "payments", "membership-terms": "payments", "payment-destinations": "payments",
    sections: "resources", plans: "resources", sessions: "resources", catalog: "resources", workouts: "resources",
    media: "media", notifications: "notifications", reports: "reports" } as Record<string, string>)[section];
}
