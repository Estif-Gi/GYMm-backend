import { v2 as cloudinary } from "cloudinary";
import { connect, mongoose } from "../config/database";
import { config } from "../config/env";
import { Payment } from "../model/payment.model";
import { MediaAsset } from "../model/media-asset.model";
cloudinary.config({ cloud_name: config.CLOUDINARY_CLOUD_NAME, api_key: config.CLOUDINARY_API_KEY, api_secret: config.CLOUDINARY_API_SECRET, secure: true });
await connect();
let updated = 0, unavailable = 0;
try {
  for await (const payment of Payment.find({ proofAssetId: { $type: "objectId" } }).cursor()) {
    const asset = await MediaAsset.findOne({ _id: payment.proofAssetId, gymId: payment.gymId, category: "PROOF" });
    if (!asset?.storageKey?.startsWith("cloudinary:")) { unavailable++; continue; }
    let secureUrl = asset.secureUrl;
    if (!secureUrl) {
      try {
        const resource = await cloudinary.api.resource("gym/" + asset.storageKey.slice("cloudinary:".length), { resource_type: "image", type: "authenticated" });
        secureUrl = resource.secure_url;
      } catch { unavailable++; continue; }
    }
    if (!secureUrl) { unavailable++; continue; }
    if (payment.proofUrl === secureUrl && asset.secureUrl === secureUrl) continue;
    if (process.argv.includes("--apply")) {
      await MediaAsset.updateOne({ _id: asset._id }, { $set: { secureUrl } });
      await Payment.updateOne({ _id: payment._id }, { $set: { proofUrl: secureUrl } });
    }
    updated++;
  }
  console.log(JSON.stringify({ applied: process.argv.includes("--apply"), payments: updated, unavailable }));
} finally { await mongoose.disconnect(); }
