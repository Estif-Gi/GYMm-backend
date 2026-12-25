import { gymOverview, gymRecords, controlGymRecord, adminProof } from "../controllers/admin-gym-detail.controller";
import { requireSuperAdmin } from "../middleware/platform-access.middleware";
import { Router } from "express";

import { auth } from "../middleware/auth.middleware";

import {
  listUsers,
  createUser,
  updatePlatformUser,
  listPlatformGyms,
  provisionGym,
  updatePlatformGym,
  assignOwner,
  listAuditEvents,
} from "../controllers/admin.controller";
export const admin = Router();
admin.use(auth);
admin.use(requireSuperAdmin);
admin.get("/users", listUsers);
admin.post("/users", createUser);
admin.patch("/users/:id", updatePlatformUser);
admin.get("/gyms", listPlatformGyms);
admin.post("/gyms", provisionGym);
admin.patch("/gyms/:id", updatePlatformGym);
admin.put("/gyms/:id/owners", assignOwner);
admin.get("/audit-events", listAuditEvents);

admin.get("/gyms/:gymId/overview", gymOverview);
admin.get("/gyms/:gymId/records/:kind", gymRecords);
admin.patch("/gyms/:gymId/records/:kind/:id", controlGymRecord);
admin.get("/gyms/:gymId/proofs/:id", adminProof);
