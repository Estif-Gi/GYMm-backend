import { randomUUID } from "node:crypto";
import { z } from "zod";
import { all } from "../constants/roles";
import { scoped } from "../middleware/gym-access.middleware";
import * as db from "../model/index";
import { clean } from "../serializers/index";
import { membershipState } from "../services/membership.service";
import { imageType, storage } from "../services/storage.service";
import { optimizeImage } from "../services/image.service";
import { assert } from "../utils/api-error";
import { wrap } from "../utils/async-handler";
import { oid } from "../validators/common.validator";
export const uploadMedia = wrap(async (req, res) => {
  const { gymId, gu } = await scoped(req, ["OWNER", "CASHIER"]);
  const category = z
    .enum(["PROOF", "CATALOG", "WORKOUT"])
    .parse(req.query.category);
  assert(
    category === "PROOF" || gu.roles.includes("OWNER"),
    403,
    "OWNER_REQUIRED",
  );
  assert(Buffer.isBuffer(req.body), 400, "RAW_IMAGE_REQUIRED");
  const type = imageType(req.body);
  assert(
    req.get("content-type")?.split(";")[0] === type,
    400,
    "CONTENT_TYPE_MISMATCH",
  );
  const data = await optimizeImage(req.body);
  const key = storage.newKey(randomUUID());
  const secureUrl = await storage.put(key, data, "image/webp");
  try {
    const asset = await db.MediaAsset.create({
      gymId,
      category,
      storageKey: key,
      ...(secureUrl ? { secureUrl } : {}),
      contentType: "image/webp",
      size: data.length,
      uploader: req.actor._id,
      visibility: "PRIVATE",
      state: "READY",
    });
    res.status(201).json(clean(asset));
  } catch (e) {
    await storage.remove(key).catch(() => {});
    throw e;
  }
});
export const publishMedia = wrap(async (req, res) => {
  const { gymId } = await scoped(req, ["OWNER"]);
  const asset = await db.MediaAsset.findOneAndUpdate(
    { _id: oid.parse(req.params.id), gymId, category: "CATALOG" },
    { $set: { visibility: "PUBLIC", state: "PUBLISHED" } },
    { new: true },
  );
  assert(asset, 404, "CATALOG_ASSET_NOT_FOUND");
  res.json(clean(asset));
});
export const readMedia = wrap(async (req, res) => {
  const { gymId, gu, gym } = await scoped(req, all);
  const asset = await db.MediaAsset.findOne({
    _id: oid.parse(req.params.id),
    gymId,
  });
  assert(asset, 404, "ASSET_NOT_FOUND");
  if (!gu.roles.includes("OWNER")) {
    if (asset.category === "PROOF")
      assert(
        gu.roles.includes("CASHIER") &&
          String(asset.uploader) === String(req.actor._id),
        403,
        "PROOF_ACCESS_DENIED",
      );
    else if (asset.category === "WORKOUT") {
      assert(
        gu.roles.includes("MEMBER") &&
          (await membershipState(gym, gu._id)).active &&
          (await db.WorkoutGuide.exists({
            gymId,
            "steps.imageAssetId": asset._id,
            status: "PUBLISHED",
            visibility: "PUBLIC",
          })),
        403,
        "WORKOUT_ACCESS_DENIED",
      );
    } else
      assert(
        asset.state === "PUBLISHED" &&
          (await db.MerchandiseItem.exists({
            gymId,
            imageAssetIds: asset._id,
            visibility: "PUBLIC",
            active: true,
          })),
        403,
        "ASSET_PRIVATE",
      );
  }
  res
    .set("Cache-Control", "private, no-store")
    .type(asset.contentType)
    .send(await storage.get(asset.storageKey));
});
