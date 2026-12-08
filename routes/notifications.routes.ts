import { Router } from "express";

import { createAnnouncement } from "../controllers/notifications.controller";

const router = Router();
router.post("/gyms/:gymId/notifications", createAnnouncement);
export default router;
