import { DateTime } from "luxon";
import { MembershipTerm } from "../model/membership-term.model";
export async function membershipState(
  gym: any,
  memberId: unknown,
  now = new Date(),
  session?: any,
) {
  const terms = await MembershipTerm.find({
    gymId: gym._id,
    memberGymUserId: memberId,
    canceledAt: null,
  })
    .sort({ startAt: 1 })
    .session(session ?? null);
  let end: Date | undefined;
  for (const t of terms) {
    if (t.startAt <= now && t.endAt > now) end = t.endAt;
    else if (end && +t.startAt === +end) end = t.endAt;
  }
  const threshold = DateTime.fromJSDate(now, { zone: gym.timezone })
    .plus({ days: gym.reminderLeadDays })
    .toJSDate();
  return {
    status: end
      ? end <= threshold
        ? "EXPIRING_SOON"
        : "ACTIVE"
      : terms.length
        ? "EXPIRED"
        : "NO_MEMBERSHIP",
    endAt: end ?? terms.at(-1)?.endAt ?? null,
    active: !!end,
  };
}
