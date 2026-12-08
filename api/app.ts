import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { mongoose } from "../config/database";
import { config } from "../config/env";
import { csrfProtection } from "../middleware/csrf.middleware";
import { errorHandler } from "../middleware/error.middleware";
import { notFound } from "../middleware/not-found.middleware";
import { admin } from "../routes/admin.routes";
import { authRouter } from "../routes/auth.routes";
import { api } from "../routes/index";
export const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  const startedAt = Date.now();

  res.on("finish", () => {
    console.log(
      `${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startedAt}ms`,
    );
  });

  next();
});
app.use(helmet());
app.use(
  cors({
    origin: (origin, cb) =>
      cb(null, !origin || config.origins.includes(origin)),
    credentials: true,
  }),
);
app.use(csrfProtection);
app.use(express.json({ limit: "256kb" }));
app.use(cookieParser());
app.get("/", (_req, res) => {
  res.json({
    name: "Multi-gym API",
    version: "1.0.0",
    apiBase: "/api/v1",
    health: "/health/live",
    readiness: "/health/ready",
    publicGyms: "/api/v1/gyms",
  });
});
app.get("/health/live", (_req, res) => res.json({ status: "ok" }));
app.get("/health/ready", async (_req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) throw new Error();
    await mongoose.connection.db!.admin().ping();
    res.json({ status: "ready" });
  } catch {
    res.status(503).json({ status: "not_ready" });
  }
});
app.use(
  "/api/v1",
  rateLimit({
    windowMs: 60000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
app.use(
  "/api/v1/auth",
  rateLimit({
    windowMs: 15 * 60000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
  authRouter,
);
app.use("/api/v1/admin", admin);
app.use("/api/v1", api);
app.use(notFound);
app.use(errorHandler);
