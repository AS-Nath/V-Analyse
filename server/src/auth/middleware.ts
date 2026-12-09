import type { NextFunction, Request, Response } from "express";
import type { Config } from "../config.ts";
import { SESSION_COOKIE, readSession } from "./session.ts";
import type { UserRecord, UserStore } from "./store.ts";

declare module "express-serve-static-core" {
  interface Request { userId?: string; user?: UserRecord }
}

/** Loads the user on every request so deleted users / revoked admins lose access immediately. */
export function makeRequireAuth(cfg: Config, store: UserStore) {
  return async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const id = readSession(req.cookies?.[SESSION_COOKIE], cfg);
    if (!id) return res.status(401).json({ error: "unauthenticated" });
    try {
      const user = await store.findById(id);
      if (!user) return res.status(401).json({ error: "unauthenticated" });
      req.userId = user.id;
      req.user = user;
      next();
    } catch (e) { next(e); }
  };
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "forbidden" });
  next();
}

/**
 * CSRF defence for cookie auth: reject state-changing requests whose Origin isn't ours.
 * Combined with SameSite=Lax and JSON-only bodies this closes the usual cross-site paths.
 */
export function makeOriginGuard(cfg: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.header("origin");
    if (!origin || !cfg.clientOrigins.includes(origin.replace(/\/$/, ""))) {
      return res.status(403).json({ error: "bad origin" });
    }
    next();
  };
}
