import { all } from "../constants/roles";
import { scoped } from "../middleware/gym-access.middleware";
import { clean } from "../serializers/index";
import { audit } from "../services/audit.service";
import { list } from "../services/list.service";
import { membershipState } from "../services/membership.service";
import { validateRefs } from "../services/resource.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { oid } from "../validators/common.validator";
export function createResourceHandler(route: string, model: any, schema: any) {
  return wrap(async (req, res) => {
    const { gymId, gym } = await scoped(req, ["OWNER"]);
    const b = schema.parse(req.body);
    await validateRefs(route, gymId, b, gym);
    const record = await model.create({ ...b, gymId });
    await audit(
      req.actor._id,
      `${route.toUpperCase()}_CREATED`,
      model.modelName,
      record._id,
      gymId,
    );
    res.status(201).json(clean(record));
  });
}
export function createResourceUpdateHandler(
  route: string,
  model: any,
  schema: any,
) {
  return wrap(async (req, res) => {
    const { gymId, gym } = await scoped(req, ["OWNER"]);
    const b = schema.parse(req.body);
    await validateRefs(route, gymId, b, gym);
    const record = await model.findOneAndUpdate(
      { _id: oid.parse(req.params.id), gymId },
      { $set: b },
      { new: true },
    );
    assert(record, 404, "RECORD_NOT_FOUND");
    await audit(
      req.actor._id,
      `${route.toUpperCase()}_UPDATED`,
      model.modelName,
      record._id,
      gymId,
    );
    res.json(clean(record));
  });
}
export function createResourceListHandler(
  route: string,
  model: any,
  schema: any,
) {
  return wrap(async (req, res) => {
    const permitted =
      route === "payment-destinations" ? ["OWNER", "CASHIER"] : all;
    const { gymId, gu, gym } = await scoped(req, permitted);
    const filter: any = { gymId };
    const owner = gu.roles.includes("OWNER");
    const staff = owner || gu.roles.includes("CASHIER");
    if (!owner) {
      if (route === "plans")
        Object.assign(filter, {
          active: true,
          ...(!staff ? { visibility: "PUBLIC" } : {}),
        });
      if (route === "payment-destinations") filter.active = true;
      if (route === "catalog")
        Object.assign(filter, { visibility: "PUBLIC", active: true });
      if (route === "sessions") {
        if (!staff && gu.roles.includes("TRAINER"))
          filter.trainerGymUserIds = gu._id;
        else if (!staff) {
          assert(
            (await membershipState(gym, gu._id)).active,
            403,
            "MEMBERSHIP_INACTIVE",
          );
          filter.status = "PUBLISHED";
        }
      }
      if (route === "workouts") {
        assert(
          gu.roles.includes("MEMBER") &&
            (await membershipState(gym, gu._id)).active,
          403,
          "MEMBERSHIP_INACTIVE",
        );
        Object.assign(filter, { status: "PUBLISHED", visibility: "PUBLIC" });
      }
    }
    res.json(await list(model, filter, req.query));
  });
}
