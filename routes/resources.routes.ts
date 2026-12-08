import { Router } from "express";

import * as db from "../model/index";

import * as schemas from "../validators/gym.validator";

import {
  createResourceHandler,
  createResourceUpdateHandler,
  createResourceListHandler,
} from "../controllers/resources.controller";

const router = Router();
const resources = [
  ["sections", db.Section, schemas.sectionSchema],
  ["plans", db.MembershipPlan, schemas.planSchema],
  ["payment-destinations", db.PaymentDestination, schemas.destinationSchema],
  ["sessions", db.ExerciseSession, schemas.sessionSchema],
  ["catalog", db.MerchandiseItem, schemas.catalogSchema],
  ["workouts", db.WorkoutGuide, schemas.workoutSchema],
] as const;
for (const [route, model, schema] of resources) {
  router.post(
    `/gyms/:gymId/${route}`,
    createResourceHandler(route, model, schema),
  );
  router.put(
    `/gyms/:gymId/${route}/:id`,
    createResourceUpdateHandler(route, model, schema),
  );
  router.get(
    `/gyms/:gymId/${route}`,
    createResourceListHandler(route, model, schema),
  );
}
export default router;
