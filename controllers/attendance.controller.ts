import { all } from "../constants/roles";
import { canViewMember, scoped } from "../middleware/gym-access.middleware";
import * as db from "../model/index";
import { checkIn } from "../services/attendance.service";
import { list } from "../services/list.service";
import { wrap } from "../utils/async-handler";
import { oid } from "../validators/common.validator";
export const recordAttendance = wrap(async (req, res) => {
  await scoped(req, ["OWNER", "CASHIER"]);
  res.json(await checkIn(req.gym, req.actor, req.body));
});
export const listAttendance = wrap(async (req, res) => {
  const { gymId, gu } = await scoped(req, all);
  const id = req.query.subjectGymUserId
    ? oid.parse(req.query.subjectGymUserId)
    : String(gu._id);
  await canViewMember(req, id);
  res.json(
    await list(db.Attendance, { gymId, subjectGymUserId: id }, req.query),
  );
});
