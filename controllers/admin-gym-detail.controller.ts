import { gymOwnerLogins } from "../services/gym-login.service";
import { DateTime } from "luxon";
import { z } from "zod";
import * as db from "../model";
import { transaction } from "../config/database";
import { clean, gymView } from "../serializers";
import { audit } from "../services/audit.service";
import { storage } from "../services/storage.service";
import { oid } from "../validators/common.validator";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { page } from "../utils/pagination";

async function context(req: any) {
  const gym = await db.Gym.findById(oid.parse(req.params.gymId));
  assert(gym, 404, "GYM_NOT_FOUND");
  const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(req.query.month ?? DateTime.now().setZone(gym.timezone).toFormat("yyyy-MM"));
  const start = DateTime.fromISO(month + "-01", { zone: gym.timezone });
  assert(start.isValid, 400, "INVALID_MONTH");
  return { gym, month, start: start.toJSDate(), end: start.plus({ months: 1 }).toJSDate() };
}
export const gymOverview = wrap(async (req, res) => {
  const {gym, month, start, end} = await context(req);
  const [roles, payments, covered, sessions, visits] = await Promise.all([
    db.GymUser.aggregate([{ $match: { gymId: gym._id } }, { $unwind: "$roles" }, { $group: { _id: "$roles", total: { $sum: 1 }, active: { $sum: { $cond: [{ $eq: ["$status", "ACTIVE"] }, 1, 0] } } } }]),
    db.Payment.aggregate([{ $match: { gymId: gym._id, status: "RECORDED", receivedAt: { $gte: start, $lt: end } } }, { $group: { _id: null, amountMinor: { $sum: "$amountMinor" }, count: { $sum: 1 }, members: { $addToSet: "$memberGymUserId" } } }]),
    db.MembershipTerm.distinct("memberGymUserId", { gymId: gym._id, canceledAt: null, startAt: { $lt: end }, endAt: { $gt: start } }),
    db.ExerciseSession.countDocuments({ gymId: gym._id, startsAt: { $gte: start, $lt: end } }),
    db.Attendance.countDocuments({ gymId: gym._id, checkedInAt: { $gte: start, $lt: end } }),
  ]);
  const ownerLogin = (await gymOwnerLogins([gym._id])).get(String(gym._id)) ?? { lastOwnerLoginAt: null, lastOwnerLoginName: null };
  res.json({ gym: { ...gymView(gym), ...ownerLogin, active: gym.active, published: gym.published, ownerPermissions: gym.ownerPermissions ?? {} }, month, roles, payments: { amountMinor: payments[0]?.amountMinor ?? 0, count: payments[0]?.count ?? 0, paidMembers: payments[0]?.members.length ?? 0 }, coveredMembers: covered.length, sessions, visits });
});
const kinds = z.enum(["members", "trainers", "cashiers", "owners", "payments", "sessions", "attendance", "plans", "workouts", "catalog", "invitations", "audit"]);
export const gymRecords = wrap(async (req, res) => {
  const { gym, start, end } = await context(req);
  const kind = kinds.parse(req.params.kind);
  const p = page(req.query);
  const filter: any = { gymId: gym._id };
  const roles: Record<string, string> = { members: "MEMBER", trainers: "TRAINER", cashiers: "CASHIER", owners: "OWNER" };
  const models: Record<string, any> = { payments: db.Payment, sessions: db.ExerciseSession, attendance: db.Attendance, plans: db.MembershipPlan, workouts: db.WorkoutGuide, catalog: db.MerchandiseItem, invitations: db.AccountInvitation, audit: db.AuditEvent };
  const monthlyPayments = { gymId: gym._id, status: "RECORDED", receivedAt: { $gte: start, $lt: end } };
  if (roles[kind]) {
    filter.roles = roles[kind];
    const search = z.string().max(100).optional().parse(req.query.search);
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const users = await db.User.find({ $or: [{ displayName: { $regex: escaped, $options: "i" } }, { login: { $regex: escaped, $options: "i" } }] }).select("_id");
      filter.userId = { $in: users.map(u => u._id) };
    }
    const payment = z.enum(["all", "paid", "unpaid", "covered"]).default("all").parse(req.query.payment);
    if (kind === "members" && payment !== "all") {
      const ids = payment === "covered" ? await db.MembershipTerm.distinct("memberGymUserId", { gymId: gym._id, canceledAt: null, startAt: { $lt: end }, endAt: { $gt: start } }) : await db.Payment.distinct("memberGymUserId", monthlyPayments);
      filter._id = { [payment === "unpaid" ? "$nin" : "$in"]: ids };
    }
  } else {
    const dateField = ({payments:"receivedAt",sessions:"startsAt",attendance:"checkedInAt",audit:"timestamp",invitations:"createdAt"} as Record<string,string>)[kind];
    if (dateField) filter[dateField] = { $gte: start, $lt: end };
  }
  const Model = roles[kind] ? db.GymUser : models[kind];
  const [rows, total] = await Promise.all([Model.find({ $and: [filter, p.filter] }).select("-tokenHash").sort({_id:1}).limit(p.limit+1), Model.countDocuments(filter)]);
  const visible = rows.slice(0,p.limit);
  const ids = visible.flatMap((r:any) => [r.userId, r.recordedBy, r.senderUserId, r.actorUserId, r.invitedBy].filter(Boolean));
  const linkedIds = visible.flatMap((r:any)=>[r.memberGymUserId,r.subjectGymUserId,...(r.trainerGymUserIds??[])].filter(Boolean));
  const links = await db.GymUser.find({ gymId:gym._id, _id:{$in:linkedIds} }).select("userId");
  const users = await db.User.find({_id:{$in:[...ids,...links.map(l=>l.userId)]}}).select("displayName login status lastLoginAt");
  const names = new Map(users.map(u=>[String(u._id),{name:u.displayName,phone:u.login,accountStatus:u.status,lastLoginAt:u.lastLoginAt??null}]));
  const linkedNames = new Map(links.map(l=>[String(l._id),names.get(String(l.userId))?.name]));
  const memberIds = roles[kind] ? visible.map((r:any)=>r._id) : [];
  const paid = await db.Payment.aggregate([{$match:{...monthlyPayments,memberGymUserId:{$in:memberIds}}},{$group:{_id:"$memberGymUserId",amountMinor:{$sum:"$amountMinor"},payments:{$sum:1}}}]);
  const terms = await db.MembershipTerm.find({gymId:gym._id,memberGymUserId:{$in:memberIds},canceledAt:null,startAt:{$lt:end},endAt:{$gt:start}}).select("memberGymUserId");
  res.json({total, nextCursor:rows.length>p.limit?String(visible.at(-1)._id):null, items:visible.map((r:any)=>({ ...clean(r), ...(roles[kind]?names.get(String(r.userId)):{}), memberName:linkedNames.get(String(r.memberGymUserId??r.subjectGymUserId)), recordedByName:names.get(String(r.recordedBy))?.name, trainerNames:(r.trainerGymUserIds??[]).map((id:any)=>linkedNames.get(String(id))??String(id)), ...(kind==="members"?{paidThisMonth:paid.some(x=>String(x._id)===String(r._id)),paidAmountMinor:paid.find(x=>String(x._id)===String(r._id))?.amountMinor??0,coveredThisMonth:terms.some(t=>String(t.memberGymUserId)===String(r._id))}:{}) })) });
});
export const controlGymRecord = wrap(async (req,res)=>{
  const {gym}=await context(req);
  const kind=z.enum(["members","trainers","cashiers","sessions"]).parse(req.params.kind);
  const id=oid.parse(req.params.id);
  const status=z.object({status: kind==="sessions"?z.enum(["DRAFT","PUBLISHED","CANCELED"]):z.enum(["ACTIVE","INACTIVE"])}).strict().parse(req.body).status;
  const role=({members:"MEMBER",trainers:"TRAINER",cashiers:"CASHIER"} as Record<string,string>)[kind];
  const result=await transaction(async session=>{
    const Model=kind==="sessions"?db.ExerciseSession:db.GymUser;
    const row=await Model.findOneAndUpdate({_id:id,gymId:gym._id,...(role?{roles:role}:{})},{$set:{status}},{new:true,session,runValidators:true});
    assert(row,404,"RECORD_NOT_FOUND");
    await audit(req.actor._id,"ADMIN_GYM_RECORD_UPDATED",kind,id,gym._id,session,{status});
    return clean(row);
  });
  res.json(result);
});
export const adminProof = wrap(async(req,res)=>{
  const gymId=oid.parse(req.params.gymId);
  const asset=await db.MediaAsset.findOne({_id:oid.parse(req.params.id),gymId,category:"PROOF"});
  assert(asset,404,"ASSET_NOT_FOUND");
  res.set("Cache-Control","private, no-store").type(asset.contentType).send(await storage.get(asset.storageKey));
});
