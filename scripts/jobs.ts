import { connect, mongoose } from "../config/database";
import {
  expiryReminders,
  deliverPush,
} from "../services/notifications.service";
await connect();
try {
  console.log({
    remindersCreated: await expiryReminders(),
    push: await deliverPush(),
  });
} finally {
  await mongoose.disconnect();
}
