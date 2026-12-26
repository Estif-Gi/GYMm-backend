import { GymUser } from "../model/gym-user.model";
import { User } from "../model/user.model";
export async function gymOwnerLogins(gymIds: unknown[]) {
  const links = await GymUser.find({ gymId: { $in: gymIds }, roles: "OWNER", status: "ACTIVE" }).select("gymId userId");
  const users = await User.find({ _id: { $in: links.map(l => l.userId) }, lastLoginAt: { $type: "date" } }).select("displayName lastLoginAt");
  const byUser = new Map(users.map(u => [String(u._id), u]));
  const result = new Map<string, { lastOwnerLoginAt: Date; lastOwnerLoginName: string }>();
  for (const link of links) {
    const user = byUser.get(String(link.userId));
    if (!user) continue;
    const key = String(link.gymId);
    const previous = result.get(key);
    if (!previous || +user.lastLoginAt > +previous.lastOwnerLoginAt)
      result.set(key, { lastOwnerLoginAt: user.lastLoginAt, lastOwnerLoginName: user.displayName });
  }
  return result;
}
