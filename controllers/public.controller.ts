import { z } from "zod";
import * as db from "../model/index";
import { clean, gymView, trainerView } from "../serializers/index";
import { list } from "../services/list.service";
import { storage } from "../services/storage.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { oid } from "../validators/common.validator";
export const searchGyms = wrap(async (req, res) => {
  const q = z
    .object({ search: z.string().max(80).optional() })
    .parse(req.query);
  const escaped = q.search?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  res.json(
    await list(
      db.Gym,
      {
        published: true,
        active: true,
        ...(escaped ? { name: { $regex: escaped, $options: "i" } } : {}),
      },
      req.query,
      gymView,
    ),
  );
});
export const getPublicGym = wrap(async (req, res) => {
  const gymId = oid.parse(req.params.gymId);
  const gym = await db.Gym.findOne({
    _id: gymId,
    published: true,
    active: true,
  });
  assert(gym, 404, "GYM_NOT_FOUND");
  const publicTrainers = await db.GymUser.find({
    gymId,
    roles: "TRAINER",
    status: "ACTIVE",
    trainerVisible: true,
  })
    .sort({ _id: 1 })
    .limit(100);
  const activeTrainerUsers = await db.User.distinct("_id", {
    _id: { $in: publicTrainers.map((t) => t.userId) },
    status: "ACTIVE",
  });
  const activeIds = new Set(activeTrainerUsers.map(String));
  res.json({
    ...gymView(gym),
    trainers: publicTrainers
      .filter((t) => activeIds.has(String(t.userId)))
      .map(trainerView),
    plans: (
      await db.MembershipPlan.find({
        gymId,
        visibility: "PUBLIC",
        active: true,
      }).limit(100)
    ).map(clean),
  });
});
export const getPublicCatalog = wrap(async (req, res) => {
  const gymId = oid.parse(req.params.gymId);
  assert(
    await db.Gym.exists({ _id: gymId, published: true, active: true }),
    404,
    "GYM_NOT_FOUND",
  );
  res.json(
    await list(
      db.MerchandiseItem,
      { gymId, visibility: "PUBLIC", active: true },
      req.query,
    ),
  );
});
export const getPublicMedia = wrap(async (req, res) => {
  const gymId = oid.parse(req.params.gymId);
  assert(
    await db.Gym.exists({ _id: gymId, published: true, active: true }),
    404,
    "GYM_NOT_FOUND",
  );
  const asset = await db.MediaAsset.findOne({
    _id: oid.parse(req.params.id),
    gymId,
    category: "CATALOG",
    visibility: "PUBLIC",
    state: "PUBLISHED",
  });
  assert(asset, 404, "ASSET_NOT_FOUND");
  assert(
    await db.MerchandiseItem.exists({
      gymId,
      imageAssetIds: asset._id,
      visibility: "PUBLIC",
      active: true,
    }),
    404,
    "ASSET_NOT_PUBLISHED",
  );
  res.type(asset.contentType).send(await storage.get(asset.storageKey));
});
