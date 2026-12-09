import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { checkClaims, type GoogleClaims } from "../src/auth/claims.ts";
import { loadConfig } from "../src/config.ts";
import { signSession } from "../src/auth/session.ts";
import type { UserRecord, UserStore } from "../src/auth/store.ts";

const cfg = loadConfig({
  GOOGLE_CLIENT_ID: "cid", SESSION_SECRET: "x".repeat(40),
  ALLOWED_EMAIL_DOMAINS: "vitstudent.ac.in", ADMIN_EMAILS: "boss@vitstudent.ac.in",
  CLIENT_ORIGINS: "http://localhost:5173",
} as any);
const ORIGIN = "http://localhost:5173";

const good: GoogleClaims = { sub: "g1", email: "A.Student2024@vitstudent.ac.in", email_verified: true, hd: "vitstudent.ac.in", name: "A Student" };

function memStore(): UserStore & { users: Map<string, UserRecord> } {
  const users = new Map<string, UserRecord>();
  return {
    users,
    async upsertGoogleUser(p) {
      const rec = { id: users.get(p.sub)?.id ?? String(users.size + 1).padStart(24, "0"), email: p.email, name: p.name, picture: p.picture, role: p.role };
      users.set(p.sub, rec); return rec;
    },
    async findById(id) { return [...users.values()].find((u) => u.id === id) ?? null; },
  };
}
const appWith = (claims: GoogleClaims | Error, store = memStore()) =>
  ({ store, app: createApp({ cfg, store, verify: async () => { if (claims instanceof Error) throw claims; return claims; } }) });
const TOKEN = "t".repeat(30);

describe("checkClaims", () => {
  it("accepts a verified VIT Workspace account and lowercases the email", () => {
    const r = checkClaims(good, cfg);
    expect(r).toMatchObject({ ok: true, email: "a.student2024@vitstudent.ac.in" });
  });
  it("rejects gmail", () => expect(checkClaims({ ...good, email: "x@gmail.com", hd: undefined }, cfg)).toEqual({ ok: false, reason: "domain_not_allowed" }));
  it("rejects lookalike domains", () => {
    expect(checkClaims({ ...good, email: "x@vitstudent.ac.in.evil.com" }, cfg).ok).toBe(false);
    expect(checkClaims({ ...good, email: "x@evilvitstudent.ac.in" }, cfg).ok).toBe(false);
  });
  it("rejects unverified email", () => expect(checkClaims({ ...good, email_verified: false }, cfg)).toEqual({ ok: false, reason: "email_unverified" }));
  it("rejects a matching email without the hd claim (non-Workspace account)", () =>
    expect(checkClaims({ ...good, hd: undefined }, cfg)).toEqual({ ok: false, reason: "not_workspace_account" }));
  it("rejects hd that differs from the email domain", () =>
    expect(checkClaims({ ...good, hd: "other.edu" }, cfg).ok).toBe(false));
  it("rejects missing sub/email", () => expect(checkClaims({ ...good, sub: undefined }, cfg)).toEqual({ ok: false, reason: "missing_claims" }));
});

describe("POST /api/auth/google", () => {
  it("signs in, sets an httpOnly session cookie, and /me works with it", async () => {
    const { app } = appWith(good);
    const agent = request.agent(app);
    const r = await agent.post("/api/auth/google").set("Origin", ORIGIN).send({ credential: TOKEN });
    expect(r.status).toBe(200);
    expect(r.body.user.role).toBe("student");
    expect(String(r.headers["set-cookie"])).toMatch(/ca_session=.*HttpOnly.*SameSite=Lax/i);
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("a.student2024@vitstudent.ac.in");
  });
  it("grants admin only to allow-listed emails", async () => {
    const { app } = appWith({ ...good, email: "boss@vitstudent.ac.in" });
    const r = await request(app).post("/api/auth/google").set("Origin", ORIGIN).send({ credential: TOKEN });
    expect(r.body.user.role).toBe("admin");
  });
  it("403s non-VIT accounts and sets no cookie", async () => {
    const { app } = appWith({ ...good, email: "x@gmail.com", hd: undefined });
    const r = await request(app).post("/api/auth/google").set("Origin", ORIGIN).send({ credential: TOKEN });
    expect(r.status).toBe(403);
    expect(r.headers["set-cookie"]).toBeUndefined();
  });
  it("401s when Google verification fails", async () => {
    const { app } = appWith(new Error("bad signature"));
    const r = await request(app).post("/api/auth/google").set("Origin", ORIGIN).send({ credential: TOKEN });
    expect(r.status).toBe(401);
  });
  it("rejects cross-origin and origin-less POSTs", async () => {
    const { app } = appWith(good);
    expect((await request(app).post("/api/auth/google").set("Origin", "https://evil.com").send({ credential: TOKEN })).status).toBe(403);
    expect((await request(app).post("/api/auth/google").send({ credential: TOKEN })).status).toBe(403);
  });
  it("400s a malformed body", async () => {
    const { app } = appWith(good);
    expect((await request(app).post("/api/auth/google").set("Origin", ORIGIN).send({})).status).toBe(400);
  });
});

describe("sessions", () => {
  it("401s with no cookie, a garbage cookie, or a token signed with another secret", async () => {
    const { app } = appWith(good);
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Cookie", "ca_session=garbage")).status).toBe(401);
    const forged = signSession("1".padStart(24, "0"), { ...cfg, sessionSecret: "y".repeat(40) });
    expect((await request(app).get("/api/auth/me").set("Cookie", `ca_session=${forged}`)).status).toBe(401);
  });
  it("401s a valid token whose user no longer exists", async () => {
    const { app } = appWith(good);
    const t = signSession("9".padStart(24, "0"), cfg);
    expect((await request(app).get("/api/auth/me").set("Cookie", `ca_session=${t}`)).status).toBe(401);
  });
  it("logout clears the cookie", async () => {
    const { app } = appWith(good);
    const r = await request(app).post("/api/auth/logout").set("Origin", ORIGIN);
    expect(String(r.headers["set-cookie"])).toMatch(/ca_session=;/);
  });
  it("protects the what-if route", async () => {
    const { app } = appWith(good);
    const r = await request(app).post("/api/cohorts/abc/whatif").set("Origin", ORIGIN).send({ hypothetical: {} });
    expect(r.status).toBe(401);
  });
});
