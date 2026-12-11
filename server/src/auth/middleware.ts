import type { NextFunction, Request, Response } from "express";
import type { Config } from "../config.ts";
import { SESSION_COOKIE, readExtensionToken, readSession } from "./session.ts";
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

export function isAllowedExtensionOrigin(origin: string | undefined): boolean {
  return Boolean(origin && /^chrome-extension:\/\/[a-z0-9_-]+$/i.test(origin.replace(/\/$/, "")));
}

export function isAllowedDomainEmail(email: string, cfg: Config): boolean {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  return cfg.allowedDomains.includes(domain);
}

/** Authenticates Chrome Extension sync requests using a Bearer Sync Token tied to a VIT user. */
export function makeRequireExtensionAuth(cfg: Config, store: UserStore) {
  return async function requireExtensionAuth(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.header("authorization") ?? "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    const parsed = readExtensionToken(token, cfg);
    if (!parsed) return res.status(401).json({ error: "invalid or missing sync token" });
    try {
      const user = await store.findById(parsed.userId);
      if (!user || !isAllowedDomainEmail(user.email, cfg)) {
        return res.status(403).json({ error: "sync token is not bound to an allowed VIT student account" });
      }
      req.userId = user.id;
      req.user = user;
      next();
    } catch (e) { next(e); }
  };
}

/** Enables CORS for Chrome extension origins (and configured client origins) on /api/extension routes. */
export function makeExtensionCors(cfg: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.header("origin")?.replace(/\/$/, "");
    if (origin && (isAllowedExtensionOrigin(origin) || cfg.clientOrigins.includes(origin))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }
    if (req.method === "OPTIONS") return res.status(204).end();
    next();
  };
}

/**
 * CSRF defence for cookie auth: reject state-changing requests whose Origin isn't ours.
 * Combined with SameSite=Lax and JSON-only bodies this closes the usual cross-site paths.
 * Extension endpoints use Bearer token auth (never cookies) and allow chrome-extension://* origins.
 */
export function makeOriginGuard(cfg: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.header("origin")?.replace(/\/$/, "");
    if (req.path.startsWith("/api/extension")) {
      if (origin && !isAllowedExtensionOrigin(origin) && !cfg.clientOrigins.includes(origin)) {
        return res.status(403).json({ error: "bad origin" });
      }
      if (!origin && !/^Bearer\s+/i.test(req.header("authorization") ?? "")) {
        return res.status(403).json({ error: "bad origin" });
      }
      return next();
    }
    if (!origin || !cfg.clientOrigins.includes(origin)) {
      return res.status(403).json({ error: "bad origin" });
    }
    next();
  };
}
