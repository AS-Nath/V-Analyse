import jwt from "jsonwebtoken";
import type { CookieOptions } from "express";
import type { Config } from "../config.ts";

export const SESSION_COOKIE = "ca_session";

export function signSession(userId: string, cfg: Config): string {
  return jwt.sign({ purpose: "session" }, cfg.sessionSecret, {
    algorithm: "HS256", subject: userId, expiresIn: `${cfg.sessionTtlDays}d`,
  });
}

/** Returns the user id, or null for anything invalid/expired/tampered. */
export function readSession(token: string | undefined, cfg: Config): string | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, cfg.sessionSecret, { algorithms: ["HS256"] });
    if (typeof p !== "object" || typeof p.sub !== "string") return null;
    if ("purpose" in p && p.purpose === "extension_sync") return null;
    return p.sub;
  } catch { return null; }
}

export function signExtensionToken(userId: string, email: string, cfg: Config): string {
  return jwt.sign({ purpose: "extension_sync", email }, cfg.sessionSecret, {
    algorithm: "HS256", subject: userId, expiresIn: "30d",
  });
}

export function readExtensionToken(token: string | undefined, cfg: Config): { userId: string; email?: string } | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, cfg.sessionSecret, { algorithms: ["HS256"] });
    if (typeof p !== "object" || p.purpose !== "extension_sync" || typeof p.sub !== "string") return null;
    return { userId: p.sub, email: typeof p.email === "string" ? p.email : undefined };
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
