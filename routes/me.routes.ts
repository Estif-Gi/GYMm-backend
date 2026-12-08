import { Router } from "express";

import {
  getProfile,
  updateProfile,
  getMyGyms,
  getGymBootstrap,
  getMyMembershipTerms,
  getMyAttendance,
  generateAttendanceQr,
  getMyNotifications,
  markNotificationRead,
  subscribeToPush,
  unsubscribeFromPush,
} from "../controllers/me.controller";

const router = Router();
router.get("/me", getProfile);
router.patch("/me", updateProfile);
router.get("/me/gyms", getMyGyms);
router.get("/me/gyms/:gymId/bootstrap", getGymBootstrap);
router.get("/me/gyms/:gymId/membership-terms", getMyMembershipTerms);
router.get("/me/gyms/:gymId/attendance", getMyAttendance);
router.post("/me/gyms/:gymId/qr", generateAttendanceQr);
router.get("/me/notifications", getMyNotifications);
router.patch("/me/notifications/:id/read", markNotificationRead);
router.post("/me/push-subscriptions", subscribeToPush);
router.delete("/me/push-subscriptions/:id", unsubscribeFromPush);
export default router;
