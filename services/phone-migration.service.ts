import { phoneSchema } from "../validators/common.validator";

export function planPhoneMigration(users: { _id: unknown; login: string; phone?: string }[], overrides: Record<string, string> = {}) {
  const changes: { id: string; oldLogin: string; login: string }[] = [];
  const problems: { userId: string; reason: string }[] = [];
  const owners = new Map<string, string>();
  const ids = new Set(users.map(u => String(u._id)));
  for (const id of Object.keys(overrides)) {
    if (!ids.has(id)) problems.push({ userId: id, reason: "Unknown user ID in phone mapping" });
  }
  for (const user of users) {
    const id = String(user._id);
    const parsed = phoneSchema.safeParse(overrides[id] ?? (phoneSchema.safeParse(user.login).success ? user.login : user.phone));
    if (!parsed.success) {
      problems.push({ userId: id, reason: "Missing valid international phone number" });
      continue;
    }
    const previous = owners.get(parsed.data);
    if (previous) problems.push({ userId: id, reason: `Phone number also assigned to user ${previous}` });
    owners.set(parsed.data, id);
    if (user.login !== parsed.data) changes.push({ id, oldLogin: user.login, login: parsed.data });
  }
  // Do not permit swapping existing phone identities through migration.
  for (const change of changes) {
    const existing = users.find(u => u.login === change.login && String(u._id) !== change.id);
    if (existing) problems.push({ userId: change.id, reason: "Target login is already in use" });
  }
  return { changes, problems };
}
