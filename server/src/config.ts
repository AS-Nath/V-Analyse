import { z } from "zod";

const csv = (s: string | undefined) =>
  (s ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

const Env = z.object({
  GOOGLE_CLIENT_ID: z.string().min(1),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  ALLOWED_EMAIL_DOMAINS: z.string().default("vitstudent.ac.in"),
  ADMIN_EMAILS: z.string().default(""),
  CLIENT_ORIGINS: z.string().default("http://localhost:5173"),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(7),
  MIN_PEERS: z.coerce.number().int().min(2).default(10),
  NODE_ENV: z.string().default("development"),
});

export interface Config {
  googleClientId: string;
  sessionSecret: string;
  allowedDomains: string[];
  adminEmails: Set<string>;
  clientOrigins: string[];
  sessionTtlDays: number;
  secureCookies: boolean;
  /** Minimum students that must be in a comparison before any class statistic is shown. */
  minPeers: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = Env.parse(env);
  const allowedDomains = csv(e.ALLOWED_EMAIL_DOMAINS);
  if (allowedDomains.length === 0) throw new Error("ALLOWED_EMAIL_DOMAINS must not be empty");
  return {
    googleClientId: e.GOOGLE_CLIENT_ID,
    sessionSecret: e.SESSION_SECRET,
    allowedDomains,
    adminEmails: new Set(csv(e.ADMIN_EMAILS)),
    clientOrigins: csv(e.CLIENT_ORIGINS).map((o) => o.replace(/\/$/, "")),
    sessionTtlDays: e.SESSION_TTL_DAYS,
    minPeers: e.MIN_PEERS,
    secureCookies: e.NODE_ENV === "production",
  };
}
