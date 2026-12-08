import express, { Router } from "express";

import {
  uploadMedia,
  publishMedia,
  readMedia,
} from "../controllers/media.controller";
const router = Router();
router.post(
  "/gyms/:gymId/media",
  express.raw({
    type: ["image/png", "image/jpeg", "image/webp"],
    limit: "5mb",
  }),
  uploadMedia,
);
router.post("/gyms/:gymId/media/:id/publish", publishMedia);
router.get("/gyms/:gymId/media/:id", readMedia);
export default router;
