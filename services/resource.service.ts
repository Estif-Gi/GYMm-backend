import * as db from "../model/index";
import { assert } from "../utils/api-error";
import { subject } from "./gym-user.service";
export async function validateRefs(
  kind: string,
  gymId: string,
  b: any,
  gym: any,
) {
  if (b.currency) assert(b.currency === gym.currency, 400, "CURRENCY_MISMATCH");
  if (kind === "sessions") {
    for (const id of b.trainerGymUserIds) await subject(gymId, id, "TRAINER");
    if (b.sectionId)
      assert(
        await db.Section.exists({ _id: b.sectionId, gymId, status: "ACTIVE" }),
        400,
        "INVALID_SECTION",
      );
  }
  const images =
    kind === "catalog"
      ? b.imageAssetIds
      : kind === "workouts"
        ? b.steps.map((s: any) => s.imageAssetId).filter(Boolean)
        : [];
  for (const id of images)
    assert(
      await db.MediaAsset.exists({
        _id: id,
        gymId,
        category: kind === "catalog" ? "CATALOG" : "WORKOUT",
        ...(kind === "catalog" && b.visibility === "PUBLIC"
          ? { visibility: "PUBLIC", state: "PUBLISHED" }
          : {}),
      }),
      400,
      "INVALID_IMAGE",
    );
}
