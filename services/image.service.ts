import sharp from "sharp";
import { assert } from "../utils/api-error";
import { imageType } from "./storage.service";

export async function optimizeImage(input: Buffer) {
  imageType(input);
  try {
    return await sharp(input, { limitInputPixels: 40_000_000, failOn: "error" })
      .rotate()
      .resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78, effort: 6 })
      .toBuffer();
  } catch {
    assert(false, 400, "INVALID_IMAGE");
  }
}
