import { config } from "../config/env";
import { errorDetails } from "../utils/error-details";
import express from "express";
import { ZodError } from "zod";
import { ApiError } from "../utils/api-error";
export const errorHandler = (
  err: any,
  req: express.Request,
  res: express.Response,
  _next: express.NextFunction,
) => {
  const errorName = err instanceof Error ? err.name : "UnknownError";
  const errorMessage = errorDetails(err, [config.CLOUDINARY_API_KEY, config.CLOUDINARY_API_SECRET, process.env.JWT_SECRET, process.env.MONGODB_URI]);
  console.error(`[${req.method} ${req.path}] ${errorName}: ${errorMessage}`);

  if (err instanceof ZodError) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      issues: err.issues.map((i) => ({ path: i.path, message: i.message })),
    });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.code });
    return;
  }
  if (err?.code === 11000) {
    res.status(409).json({ error: "DUPLICATE_OR_DAILY_LIMIT" });
    return;
  }
  if (err?.type === "entity.too.large") {
    res.status(413).json({ error: "PAYLOAD_TOO_LARGE" });
    return;
  }
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ error: "INVALID_JSON" });
    return;
  }
  res.status(500).json({ error: "INTERNAL_ERROR" });
};
