import { scoped } from "../middleware/gym-access.middleware";
import { sendMessage } from "../services/notifications.service";
import { wrap } from "../utils/async-handler";
export const createAnnouncement = wrap(async (req, res) => {
  await scoped(req, ["OWNER", "TRAINER"]);
  res
    .status(201)
    .json(await sendMessage(req.gym, req.membership, req.actor, req.body));
});
