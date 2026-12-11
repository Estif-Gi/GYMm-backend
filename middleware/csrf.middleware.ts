import type { RequestHandler } from "express";
import { config } from "../config/env";
export const csrfProtection: RequestHandler = (req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    if (origin && !config.origins.includes(origin)) {
      res.status(403).json({ error: "ORIGIN_DENIED" });
      return;
    }
    if (
      req.get("sec-fetch-site") === "cross-site" &&
      (!origin || !config.origins.includes(origin))
    ) {
      res.status(403).json({ error: "CSRF_DENIED" });
      return;
    }
    if (
      req.path.startsWith("/api/v1/auth/") &&
      req.headers.cookie &&
      !origin &&
      req.get("x-csrf-protection") !== "1"
    ) {
      res.status(403).json({ error: "CSRF_HEADER_REQUIRED" });
      return;
    }
  }
  next();
};
