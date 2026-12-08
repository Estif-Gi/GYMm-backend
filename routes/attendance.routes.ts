import { Router } from "express";

import {
  recordAttendance,
  listAttendance,
} from "../controllers/attendance.controller";

const router = Router();
router.post("/gyms/:gymId/attendance", recordAttendance);
router.get("/gyms/:gymId/attendance", listAttendance);
export default router;
