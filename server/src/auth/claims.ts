import type { Config } from "../config.ts";

/** The subset of Google ID-token claims we rely on. */
export interface GoogleClaims {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  hd?: string;
  name?: string;
  picture?: string;
}

export type ClaimCheck =
  | { ok: true; sub: string; email: string; name: string; picture?: string }
  | { ok: false; reason: "missing_claims" | "email_unverified" | "domain_not_allowed" | "not_workspace_account" };

/**
 * Decide whether a Google identity may sign in. The signature/audience/expiry of the token
 * are checked separately by google-auth-library; this is the institutional-account policy.
 *
 * We require BOTH the email domain and the `hd` (hosted domain) claim. `hd` is only present
 * for accounts managed by that Google Workspace domain, so it stops a non-Workspace Google
 * account that merely registered an @vitstudent.ac.in address from getting in.
 */
export function checkClaims(c: GoogleClaims, cfg: Pick<Config, "allowedDomains">): ClaimCheck {
  if (!c.sub || !c.email) return { ok: false, reason: "missing_claims" };
  if (c.email_verified !== true) return { ok: false, reason: "email_unverified" };
  const email = c.email.toLowerCase();
  const domain = email.split("@")[1] ?? "";
  if (!cfg.allowedDomains.includes(domain)) return { ok: false, reason: "domain_not_allowed" };
  if ((c.hd ?? "").toLowerCase() !== domain) return { ok: false, reason: "not_workspace_account" };
  return { ok: true, sub: c.sub, email, name: c.name ?? email.split("@")[0]!, picture: c.picture };
}
