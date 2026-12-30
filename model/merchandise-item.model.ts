import { Schema } from "mongoose";

import { id, str, visibility, model } from "./schema.factory";
export const MerchandiseItem = model(
  "MerchandiseItem",
  {
    gymId: id,
    name: str,
    description: String,
    priceMinor: Number,
    currency: str,
    imageAssetIds: [Schema.Types.ObjectId],
    imageUrls: [String],
    visibility,
    active: { type: Boolean, default: true },
  },
  [[{ gymId: 1, _id: 1 }]],
);
