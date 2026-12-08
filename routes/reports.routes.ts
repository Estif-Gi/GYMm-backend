import { Router } from "express";

import {
  getPaymentReport,
  getExpiryReport,
  getAttendanceReport,
} from "../controllers/reports.controller";

const router = Router();
router.get("/gyms/:gymId/reports/payments", getPaymentReport);
router.get("/gyms/:gymId/reports/expiry", getExpiryReport);
router.get("/gyms/:gymId/reports/attendance", getAttendanceReport);
export default router;
