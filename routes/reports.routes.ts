import { Router } from "express";

import {
  getAnalyticsReport,
  getPaymentReport,
  getExpiryReport,
  getAttendanceReport,
} from "../controllers/reports.controller";

const router = Router();
router.get("/gyms/:gymId/reports/payments", getPaymentReport);
router.get("/gyms/:gymId/reports/expiry", getExpiryReport);
router.get("/gyms/:gymId/reports/attendance", getAttendanceReport);
router.get("/gyms/:gymId/reports/analytics", getAnalyticsReport);
export default router;
