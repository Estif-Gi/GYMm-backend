import { errorDetails } from "../utils/error-details";
import { writeFile, readFile, unlink } from "node:fs/promises";
import { ensureDirectory } from "../utils/filesystem";
import path from "node:path";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { config } from "../config/env";
import { ApiError, assert } from "../utils/api-error";
cloudinary.config({ cloud_name: config.CLOUDINARY_CLOUD_NAME,
  api_key: config.CLOUDINARY_API_KEY, api_secret: config.CLOUDINARY_API_SECRET, secure: true });
const cloudKey = (key: string) => `gym/${key.slice("cloudinary:".length)}`;
const s3 = new S3Client({
  region: config.S3_REGION,
  endpoint: config.S3_ENDPOINT,
  forcePathStyle: !!config.S3_ENDPOINT,
});
function file(key: string) {
  assert(/^[a-f\d-]+$/.test(key));
  return path.resolve(config.STORAGE_ROOT, key);
}
export const storage = {
  newKey(id: string) { return config.STORAGE_DRIVER === "cloudinary" ? `cloudinary:${id}` : id; },
  async put(key: string, data: Buffer, type: string) {
    if (key.startsWith("cloudinary:")) {
      const result = await new Promise<UploadApiResponse>((resolve, reject) => {
        cloudinary.uploader.upload_stream({ public_id: cloudKey(key), resource_type: "image",
          type: "authenticated", format: "webp", overwrite: false },
          (error, result) => {
            if (error) {
              console.error("CLOUDINARY_UPLOAD_FAILED", errorDetails(error, [config.CLOUDINARY_API_KEY, config.CLOUDINARY_API_SECRET]));
              reject(new ApiError(502, "MEDIA_STORAGE_UNAVAILABLE"));
            } else if (result) {
              resolve(result);
            } else {
              console.error("CLOUDINARY_UPLOAD_EMPTY_RESPONSE");
              reject(new ApiError(502, "MEDIA_STORAGE_UNAVAILABLE"));
            }
          }).end(data);
      });
      return result.secure_url;
    }
    if (config.STORAGE_DRIVER === "s3")
      await s3.send(
        new PutObjectCommand({
          Bucket: config.S3_BUCKET,
          Key: key,
          Body: data,
          ContentType: type,
        }),
      );
    else {
      await ensureDirectory(config.STORAGE_ROOT);
      await writeFile(file(key), data, { flag: "wx" });
    }
  },
  async get(key: string) {
    if (key.startsWith("cloudinary:")) {
      const url = cloudinary.utils.private_download_url(cloudKey(key), "webp", {
        resource_type: "image", type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 60 });
      const response = await fetch(url);
      assert(response.ok, 502, "MEDIA_STORAGE_UNAVAILABLE");
      return Buffer.from(await response.arrayBuffer());
    }
    if (config.STORAGE_DRIVER === "s3") {
      const r = await s3.send(
        new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: key }),
      );
      return Buffer.from(await r.Body!.transformToByteArray());
    }
    return readFile(file(key));
  },
  async remove(key: string) {
    if (key.startsWith("cloudinary:")) {
      await cloudinary.uploader.destroy(cloudKey(key), { resource_type: "image", type: "authenticated", invalidate: true });
      return;
    }
    if (config.STORAGE_DRIVER === "s3")
      await s3.send(
        new DeleteObjectCommand({ Bucket: config.S3_BUCKET, Key: key }),
      );
    else await unlink(file(key));
  },
};
export function imageType(data: Buffer) {
  assert(
    data.length > 12 && data.length <= 5 * 1024 * 1024,
    400,
    "IMAGE_SIZE_INVALID",
  );
  if (
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (data[0] === 255 && data[1] === 216 && data[2] === 255)
    return "image/jpeg";
  if (
    data.toString("ascii", 0, 4) === "RIFF" &&
    data.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  assert(false, 400, "UNSUPPORTED_IMAGE_SIGNATURE");
}
