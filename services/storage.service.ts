import { writeFile, readFile, unlink } from "node:fs/promises";
import { ensureDirectory } from "../utils/filesystem";
import path from "node:path";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { config } from "../config/env";
import { assert } from "../utils/api-error";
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
  async put(key: string, data: Buffer, type: string) {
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
    if (config.STORAGE_DRIVER === "s3") {
      const r = await s3.send(
        new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: key }),
      );
      return Buffer.from(await r.Body!.transformToByteArray());
    }
    return readFile(file(key));
  },
  async remove(key: string) {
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
