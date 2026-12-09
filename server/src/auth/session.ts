import jwt from "jsonwebtoken";
import type { CookieOptions } from "express";
import type { Config } from "../config.ts";

export const SESSION_COOKIE = "ca_session";

export function signSession(userId: string, cfg: Config): string {
  return jwt.sign({}, cfg.sessionSecret, {
    algorithm: "HS256", subject: userId, expiresIn: `${cfg.sessionTtlDays}d`,
  });
}

/** Returns the user id, or null for anything invalid/expired/tampered. */
export function readSession(token: string | undefined, cfg: Config): string | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, cfg.sessionSecret, { algorithms: ["HS256"] });
    return typeof p === "object" && typeof p.sub === "string" ? p.sub : null;
  } catch { return null; }
}

export function cookieOptions(cfg: Config): CookieOptions {
  return {
    httpOnly: true,            // not readable by page JS, so XSS can't exfiltrate it
    sameSite: "lax",
    secure: cfg.secureCookies,
    path: "/",
    maxAge: cfg.sessionTtlDays * 24 * 3600 * 1000,
  };
}
