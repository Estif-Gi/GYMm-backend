import { all } from "../constants/roles";
import { scoped } from "../middleware/gym-access.middleware";
import * as db from "../model/index";
import { gymView } from "../serializers/index";
import { audit } from "../services/audit.service";
import { wrap } from "../utils/async-handler";
import { themeSchema } from "../validators/common.validator";
import * as schemas from "../validators/gym.validator";
export const updateGymProfile = wrap(async (req, res) => {
  const { gymId } = await scoped(req, ["OWNER"]);
  const b = schemas.gymSchema
    .omit({ slug: true, currency: true })
    .partial()
    .parse(req.body);
  const gym = await db.Gym.findOneAndUpdate(
    { _id: gymId },
    { $set: b },
    { new: true },
  );
  await audit(req.actor._id, "GYM_PROFILE_UPDATED", "Gym", gymId, gymId);
  res.json(gymView(gym));
});
export const getGymTheme = wrap(async (req, res) => {
  await scoped(req, all);
  res.json(req.gym.theme);
});
export const updateGymTheme = wrap(async (req, res) => {
  const { gymId } = await scoped(req, ["OWNER"]);
  const theme = themeSchema.parse(req.body);
  await db.Gym.updateOne({ _id: gymId }, { $set: { theme } });
  await audit(req.actor._id, "THEME_UPDATED", "Gym", gymId, gymId);
  res.json(theme);
});
