import { Router } from "express";

import {
  createPayment,
  listPayments,
  getPayment,
  voidRecordedPayment,
  listMembershipTerms,
} from "../controllers/payments.controller";

const router = Router();
router.post("/gyms/:gymId/payments", createPayment);
router.get("/gyms/:gymId/payments", listPayments);
router.get("/gyms/:gymId/payments/:id", getPayment);
router.post("/gyms/:gymId/payments/:id/void", voidRecordedPayment);
router.get("/gyms/:gymId/membership-terms", listMembershipTerms);
export default router;
