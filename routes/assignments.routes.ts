import { Router } from "express";

import {
  createAssignment,
  listAssignments,
  deleteAssignment,
} from "../controllers/assignments.controller";

const router = Router();
router.post("/gyms/:gymId/assignments", createAssignment);
router.get("/gyms/:gymId/assignments", listAssignments);
router.delete("/gyms/:gymId/assignments/:id", deleteAssignment);
export default router;
