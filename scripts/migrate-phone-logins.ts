import { readFile } from "node:fs/promises";
import { z } from "zod";
import { connect, mongoose, transaction } from "../config/database";
import { User } from "../model/user.model";
import { planPhoneMigration } from "../services/phone-migration.service";
import { assert } from "../utils/api-error";

const args = process.argv.slice(2);
const fileIndex = args.indexOf("--mapping");
const overrides = fileIndex < 0 ? {} : z.record(z.string(), z.string()).parse(
  JSON.parse(await readFile(args[fileIndex + 1]!, "utf8")),
);
await connect();
try {
  const users = await User.find().select("login phone").lean();
  const plan = planPhoneMigration(users as any, overrides);
  console.log(JSON.stringify({ users: users.length, accountsToMigrate: plan.changes.length, problems: plan.problems }, null, 2));
  if (plan.problems.length) {
    console.error("No accounts changed. Supply a JSON mapping of user IDs to unique international phone numbers using --mapping <file>.");
    process.exitCode = 1;
  } else if (args.includes("--apply")) {
    await transaction(async session => {
      for (const change of plan.changes) {
        const result = await User.updateOne({ _id: change.id, login: change.oldLogin },
          { $set: { login: change.login, phone: change.login } }, { session });
        assert(result.matchedCount === 1, 409, "ACCOUNT_CHANGED_DURING_MIGRATION");
      }
    });
    console.log(`Migrated ${plan.changes.length} accounts. Passwords and affiliations preserved.`);
  } else console.log("Dry run only. Add --apply after reviewing the result.");
} finally {
  await mongoose.disconnect();
}
