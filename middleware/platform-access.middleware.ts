import type { NextFunction, Request, Response } from "express";
import { assert } from "../utils/api-error";
export const requireSuperAdmin = (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    assert(
      req.actor.platformRole === "SUPER_ADMIN",
      403,
      "PLATFORM_ADMIN_REQUIRED",
    );
    next();
  } catch (e) {
    next(e);
  }
};
