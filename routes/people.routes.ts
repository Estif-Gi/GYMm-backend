import { Router } from "express";

import {
  registerMember,
  createInvitationHandler,
  createDirectoryHandler,
  createAccessUpdateHandler,
  getMember,
  updateTrainerProfile,
  updatePublicTrainerProfile,
} from "../controllers/people.controller";

const router = Router();
router.post("/gyms/:gymId/members/register", registerMember);
for (const [route, role] of [
  ["members", "MEMBER"],
  ["trainers", "TRAINER"],
  ["cashiers", "CASHIER"],
] as const) {
  router.post(`/gyms/:gymId/${route}`, createInvitationHandler(route, role));
  router.get(`/gyms/:gymId/${route}`, createDirectoryHandler(route, role));
  router.patch(
    `/gyms/:gymId/${route}/:id`,
    createAccessUpdateHandler(route, role),
  );
}
router.get("/gyms/:gymId/members/:id", getMember);
router.patch("/gyms/:gymId/trainer-profile", updateTrainerProfile);
router.put(
  "/gyms/:gymId/trainers/:id/public-profile",
  updatePublicTrainerProfile,
);
export default router;
