import { connect, mongoose } from "../config/database";
import { config } from "../config/env";
import { initRealtime } from "../services/realtime.service";
import { app } from "./app";
console.log("Connecting to MongoDB and initializing the database...");
try {
  await connect();
  console.log("MongoDB is ready.");
} catch (error: unknown) {
  const failure = error as { name?: string; code?: string | number };
  console.error("Database startup failed.", {
    type: failure.name ?? "Error",
    code: failure.code ?? null,
  });
  console.error(
    "Check MONGODB_URI, DNS settings, and the Atlas network access list. The API has not started.",
  );
  await mongoose.disconnect();
  process.exit(1);
}
const server = app.listen(config.PORT, () =>
  console.log(
    `Gym API listening at http://localhost:${config.PORT}; health: /health/live; API: /api/v1`,
  ),
);
initRealtime(server);
server.on("error", (error: NodeJS.ErrnoException) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${config.PORT} is already in use. Stop the existing server or change PORT in .env.`
      : `HTTP server failed: ${error.code ?? error.name}`,
  );
  void mongoose.disconnect().finally(() => process.exit(1));
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  });
