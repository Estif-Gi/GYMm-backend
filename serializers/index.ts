export const userView = (u: any) => ({
  id: String(u._id),
  login: u.login,
  displayName: u.displayName,
  phone: u.phone,
  bio: u.bio,
  status: u.status,
});
export const adminUserView = (u: any) => ({
  ...userView(u),
  platformRole: u.platformRole,
  lastLoginAt: u.lastLoginAt,
  lastSeenAt: u.lastSeenAt,
});
export const gymView = (g: any) => ({
  id: String(g._id),
  name: g.name,
  slug: g.slug,
  description: g.description,
  location: g.location,
  timezone: g.timezone,
  currency: g.currency,
  openingHours: g.openingHours,
  reminderLeadDays: g.reminderLeadDays,
  theme: g.theme,
});
export const gymUserView = (g: any) => ({
  id: String(g._id),
  gymId: String(g.gymId),
  userId: String(g.userId),
  roles: g.roles,
  status: g.status,
  memberNumber: g.memberNumber,
  joinedAt: g.joinedAt,
  trainerProfile: g.trainerProfile,
  trainerVisible: g.trainerVisible,
});
export const trainerView = (g: any) => ({
  id: String(g._id),
  displayName: g.trainerProfile?.displayName,
  bio: g.trainerProfile?.bio,
  specialties: g.trainerProfile?.specialties ?? [],
});
export function clean(doc: any) {
  const x = doc.toObject ? doc.toObject() : { ...doc };
  delete x.__v;
  delete x.storageKey;
  delete x.requestHash;
  return x;
}
