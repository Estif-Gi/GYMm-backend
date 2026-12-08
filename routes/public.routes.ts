import { Router } from "express";

import {
  searchGyms,
  getPublicGym,
  getPublicCatalog,
  getPublicMedia,
} from "../controllers/public.controller";

const router = Router();
router.get("/gyms", searchGyms);
router.get("/gyms/:gymId/public", getPublicGym);
router.get("/gyms/:gymId/catalog/public", getPublicCatalog);
router.get("/gyms/:gymId/media/:id/public", getPublicMedia);
export default router;
