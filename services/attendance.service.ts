import { Attendance } from "../model/attendance.model";
import { assert } from "../utils/api-error";
import { subject } from "./gym-user.service";
import { membershipState } from "./membership.service";
import { localDate } from "../utils/date";
import { verify } from "./token.service";
import { clean } from "../serializers/index";
import { emitGymEvent, emitUserEvent } from "./realtime.service";
import { attendanceSchema } from "../validators/attendance.validator";
export async function checkIn(gym: any, actor: any, input: unknown) {
  const b = attendanceSchema.parse(input);
  let subjectId: string, type: string;
  let method = "MANUAL";
  if ("qrToken" in b) {
    const c = await verify(b.qrToken, "attendance");
    assert(
      c.gymId === String(gym._id) &&
        typeof c.sub === "string" &&
        ["MEMBER", "TRAINER"].includes(String(c.subjectType)),
      403,
      "QR_SCOPE_INVALID",
    );
    subjectId = c.sub;
    type = String(c.subjectType);
    method = "QR";
  } else {
    subjectId = b.subjectGymUserId;
    type = b.subjectType;
  }
  const gu = await subject(String(gym._id), subjectId, type);
  if (type === "MEMBER")
    assert(
      (await membershipState(gym, gu._id)).active,
      403,
      "MEMBERSHIP_INACTIVE",
    );
  const now = new Date();
  const key = {
    gymId: gym._id,
    subjectGymUserId: gu._id,
    subjectType: type,
    localDate: localDate(now, gym.timezone),
  };
  try {
    const created = clean(
      await Attendance.create({
        ...key,
        checkedInAt: now,
        recordedBy: actor._id,
        method,
      }),
    );
    emitGymEvent(
      String(gym._id),
      "attendance:checked_in",
      {
        subjectGymUserId: String(gu._id),
        subjectType: type,
        method,
      },
      "staff",
    );
    emitUserEvent(String(gu.userId), "attendance:checked_in", {
      gymId: String(gym._id),
    });
    return created;
  } catch (e: any) {
    if (e.code === 11000) assert(false, 409, "ALREADY_CHECKED_IN_TODAY");
    throw e;
  }
}
