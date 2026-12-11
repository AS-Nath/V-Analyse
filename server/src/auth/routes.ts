import { Router } from "express";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import type { Config } from "../config.ts";
import { checkClaims, type GoogleClaims } from "./claims.ts";
import { SESSION_COOKIE, cookieOptions, signExtensionToken, signSession } from "./session.ts";
import { isAllowedDomainEmail } from "./middleware.ts";
import type { UserStore } from "./store.ts";

/** Verifies signature, issuer, audience and expiry of a Google ID token; returns its claims. */
export type IdTokenVerifier = (idToken: string) => Promise<GoogleClaims>;

export function googleVerifier(cfg: Config): IdTokenVerifier {
  const client = new OAuth2Client(cfg.googleClientId);
  return async (idToken) => {
    const ticket = await client.verifyIdToken({ idToken, audience: cfg.googleClientId });
    return (ticket.getPayload() ?? {}) as GoogleClaims;
  };
}

const REASON_MESSAGE: Record<string, string> = {
  domain_not_allowed: "Please sign in with your VIT student account.",
  not_workspace_account: "Please sign in with your VIT student account.",
  email_unverified: "Your Google email is not verified.",
  missing_claims: "Sign-in failed.",
};

export function createAuthRouter(deps: {
  cfg: Config; store: UserStore; verify: IdTokenVerifier; requireAuth: any;
}) {
  const { cfg, store, verify, requireAuth } = deps;
  const r = Router();

  r.post("/google", async (req, res) => {
    const body = z.object({ credential: z.string().min(20).max(4096) }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "bad request" });

    let claims: GoogleClaims;
    try { claims = await verify(body.data.credential); }
    catch { return res.status(401).json({ error: "invalid Google token" }); }

    const check = checkClaims(claims, cfg);
    if (!check.ok) return res.status(403).json({ error: REASON_MESSAGE[check.reason] });

    const user = await store.upsertGoogleUser({
      sub: check.sub, email: check.email, name: check.name, picture: check.picture,
      role: cfg.adminEmails.has(check.email) ? "admin" : "student",
    });
    res.cookie(SESSION_COOKIE, signSession(user.id, cfg), cookieOptions(cfg));
    res.json({ user: { id: user.id, email: user.email, name: user.name, picture: user.picture, role: user.role } });
  });

  r.get("/me", requireAuth, (req, res) => {
    const u = req.user!;
    res.json({ user: { id: u.id, email: u.email, name: u.name, picture: u.picture, role: u.role } });
  });

  r.post("/extension-token", requireAuth, (req, res) => {
    const u = req.user!;
    if (!isAllowedDomainEmail(u.email, cfg)) {
      return res.status(403).json({ error: "Please sign in with your VIT student account." });
    }
    const token = signExtensionToken(u.id, u.email, cfg);
    res.json({ token, expiresInDays: 30, email: u.email });
  });

  r.post("/logout", (_req, res) => {
    const { maxAge: _m, ...opts } = cookieOptions(cfg);
    res.clearCookie(SESSION_COOKIE, opts);
    res.json({ ok: true });
  });

  return r;
}
