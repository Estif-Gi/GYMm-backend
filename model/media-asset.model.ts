import { id, str, visibility, model } from "./schema.factory";
export const MediaAsset = model(
  "MediaAsset",
  {
    gymId: id,
    category: { type: String, enum: ["PROOF", "CATALOG", "WORKOUT"] },
    storageKey: str,
    secureUrl: String,
    contentType: str,
    size: Number,
    uploader: id,
    visibility,
    state: { type: String, enum: ["READY", "PUBLISHED"], default: "READY" },
  },
  [[{ gymId: 1, _id: 1 }]],
);
