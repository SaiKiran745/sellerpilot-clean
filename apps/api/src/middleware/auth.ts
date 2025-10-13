import { Request, Response, NextFunction } from "express";

/**
 * Very light “auth” for local dev:
 * - prefers x-user-id header
 * - else falls back to DEMO_USER_ID (default "demo-user")
 * - stamps req.userId
 */
const DEMO_USER_ID = process.env.DEMO_USER_ID || "demo-user";

export function devAuth(req: Request, _res: Response, next: NextFunction) {
  const fromHeader = req.header("x-user-id");
  (req as any).userId = (fromHeader && fromHeader.trim()) || DEMO_USER_ID;
  next();
}
