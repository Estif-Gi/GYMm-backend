import { Router } from "express";

import {
  updateGymProfile,
  getGymTheme,
  updateGymTheme,
} from "../controllers/gyms.controller";

const router = Router();
router.patch("/gyms/:gymId/profile", updateGymProfile);
router.get("/gyms/:gymId/theme", getGymTheme);
router.put("/gyms/:gymId/theme", updateGymTheme);
export default router;
