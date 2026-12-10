import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { signSession } from "../src/auth/session.ts";
import type { UserRecord, UserStore } from "../src/auth/store.ts";
import request from "supertest";
import { memData } from "./memData.ts";

const cfg = loadConfig({
  GOOGLE_CLIENT_ID: "cid", SESSION_SECRET: "x".repeat(40), ALLOWED_EMAIL_DOMAINS: "vitstudent.ac.in",
  ADMIN_EMAILS: "boss@vitstudent.ac.in", CLIENT_ORIGINS: "http://localhost:5173",
} as any);
const O = "http://localhost:5173";
const id = (n: number) => String(n).padStart(24, "0");
const users: UserRecord[] = [
  { id: id(1), email: "boss@vitstudent.ac.in", name: "Boss", role: "admin" },
  { id: id(2), email: "a@vitstudent.ac.in", name: "A", role: "student" },
];
const store: UserStore = {
  async upsertGoogleUser() { throw new Error("unused"); },
  async findById(i) { return users.find((u) => u.id === i) ?? null; },
};
const ck = (n: number) => `ca_session=${signSession(id(n), cfg)}`;
const as = (app: any, n: number) => ({
  get: (u: string) => request(app).get(u).set("Cookie", ck(n)),
  post: (u: string, b: object = {}) => request(app).post(u).set("Cookie", ck(n)).set("Origin", O).send(b),
  put: (u: string, b: object) => request(app).put(u).set("Cookie", ck(n)).set("Origin", O).send(b),
});

const COHORT = { courseCode: "BCSE301", facultyName: "Dr. Rao", slot: "A1", semester: "Winter 2026-27", courseType: "theory" };
let data: ReturnType<typeof memData>;
beforeEach(() => { data = memData(); });

/** A class of `peers` synthetic submitters plus the caller (2nd from the top), who has I1-I3 + CAT1. */
async function setup(mode: "relative" | "absolute" = "relative", peers = 20, code = "BCSE301") {
  const app = createApp({ cfg: { ...cfg, minPeers: 5 }, store, data, verify: async () => { throw new Error("x"); } });
  const c = (await as(app, 1).post("/api/admin/cohorts", { ...COHORT, courseCode: code, gradingMode: mode })).body.cohort.id as string;
  const me = as(app, 2);
  await me.post(`/api/cohorts/${c}/enroll`);
  for (const [k, v] of [["I1", 8], ["I2", 9], ["I3", 7], ["CAT1", 42]] as const) await me.put(`/api/cohorts/${c}/marks/${k}`, { rawMark: v });
  for (let i = 0; i < peers; i++) for (const [k, v] of [["I1", 4 + (i % 6)], ["I2", 3 + (i % 7)], ["I3", 5 + (i % 5)], ["CAT1", 20 + i]] as const) {
    await data.enroll(c, `p${i}`); await data.upsertOwnMark(c, `p${i}`, k, v);
  }
  return { me, c };
}

describe("GET /standing with the silent-student slider", () => {
  it("is exactly the old behaviour when the slider is absent or zero", async () => {
    const { me, c } = await setup();
    const none = (await me.get(`/api/cohorts/${c}/standing`)).body, zero = (await me.get(`/api/cohorts/${c}/standing?lowShare=0&classSize=80`)).body;
    expect(none.standing.silent).toBeUndefined();
    expect(zero.standing).toEqual(none.standing);
  });
  it("a bigger class with a low-scoring silent group lowers the class mean and cutoffs, and raises your percentile", async () => {
    const { me, c } = await setup();
    const base = (await me.get(`/api/cohorts/${c}/standing`)).body.standing;
    const r = await me.get(`/api/cohorts/${c}/standing?lowShare=0.6&classSize=60`);
    expect(r.status).toBe(200);
    const s = r.body.standing;
    expect(s).toMatchObject({ available: true, n: 21, modelledN: 60, silent: { classSize: 60, silentCount: 39, lowCount: 23, typicalCount: 16 } });
    expect(s.mean).toBeLessThan(base.mean);
    expect(s.boundaries.cutoffs.B).toBeLessThan(base.boundaries.cutoffs.B);
    expect(s.percentile).toBeGreaterThanOrEqual(base.percentile);
    expect(s.unadjusted).toMatchObject({ mean: base.mean, percentile: base.percentile, estimatedGrade: base.estimatedGrade });
    expect(r.body.notice).toMatch(/modelled, not real data/);
  });
  it("defaults the class size to the number who joined", async () => {
    const { me, c } = await setup();
    const r = (await me.get(`/api/cohorts/${c}/standing?lowShare=0.5`)).body;
    expect(r.standing.silent.classSize).toBe(r.enrolled);
  });
  it("rejects nonsense and exposes no synthetic or peer data", async () => {
    const { me, c } = await setup();
    expect((await me.get(`/api/cohorts/${c}/standing?lowShare=2`)).status).toBe(400);
    expect((await me.get(`/api/cohorts/${c}/standing?lowShare=0.5&classSize=-4`)).status).toBe(400);
    const raw = JSON.stringify((await me.get(`/api/cohorts/${c}/standing?lowShare=0.5&classSize=60`)).body);
    for (const k of ["synthetic", "peerRows", "p0", "userId"]) expect(raw).not.toContain(k);
  });
  it("cannot be used to get around the minimum-peers threshold", async () => {
    const { me, c } = await setup("relative", 2);
    const r = await me.get(`/api/cohorts/${c}/standing?lowShare=0.5&classSize=500`);
    expect(r.body.standing).toMatchObject({ available: false, reason: "too_few_peers", n: 3 });
  });
});

describe("POST /target with the slider", () => {
  it("lowers the class-derived cutoff, so less is needed", async () => {
    const { me, c } = await setup();
    const base = (await me.post(`/api/cohorts/${c}/target`, { grade: "B" })).body;
    const adj = (await me.post(`/api/cohorts/${c}/target`, { grade: "B", lowShare: 0.7, classSize: 70 })).body;
    expect(adj.source).toBe("class");
    expect(adj.cutoff).toBeLessThan(base.cutoff);
    expect(adj.plan.needed).toBeLessThan(base.plan.needed);
    expect(adj.basis).toMatchObject({ n: 21, modelledN: 70 });
    expect(adj.assumption).toMatch(/modelled/);
  });
  it("is ignored for a manual cutoff and for absolute grading", async () => {
    const { me, c } = await setup();
    expect((await me.post(`/api/cohorts/${c}/target`, { grade: "B", cutoff: 60, lowShare: 0.9, classSize: 90 })).body).toMatchObject({ source: "manual", cutoff: 60 });
    const abs = await setup("absolute", 20, "BCSE302");
    expect((await abs.me.post(`/api/cohorts/${abs.c}/target`, { grade: "B", lowShare: 0.9, classSize: 90 })).body).toMatchObject({ source: "absolute", cutoff: 70 });
  });
});

describe("POST /simulate with the slider", () => {
  const sim = (u: any, c: string, b: object = {}) => u.post(`/api/cohorts/${c}/simulate`, { runs: 600, seed: 7, ...b });
  it("a low-scoring silent group pulls the grade cutoffs down and your odds up", async () => {
    const { me, c } = await setup();
    const base = (await sim(me, c)).body, adj = (await sim(me, c, { lowShare: 0.8, classSize: 70 })).body;
    expect(base.silent).toBeUndefined();
    expect(adj).toMatchObject({ n: 21, modelledN: 70, silent: { silentCount: 49, lowCount: 39 } });
    expect(adj.result.cutoffs.B.p50).toBeLessThan(base.result.cutoffs.B.p50);
    expect(adj.result.atLeast.B).toBeGreaterThanOrEqual(base.result.atLeast.B);
    expect(adj.assumptions.text).toMatch(/modelled/);
    for (const k of ["synthetic", "peerBanked", "p0", "userId"]) expect(JSON.stringify(adj)).not.toContain(k);
  });
  it("stays reproducible with a seed", async () => {
    const { me, c } = await setup();
    const a = (await sim(me, c, { lowShare: 0.5, classSize: 60 })).body.result, b = (await sim(me, c, { lowShare: 0.5, classSize: 60 })).body.result;
    expect(a).toEqual(b);
  });
  it("has no effect under absolute grading", async () => {
    const { me, c } = await setup("absolute");
    const base = (await sim(me, c)).body, adj = (await sim(me, c, { lowShare: 1, classSize: 90 })).body;
    expect(adj.silent).toBeUndefined();
    expect(adj.result).toEqual(base.result);
  });
  it("validates the new fields", async () => {
    const { me, c } = await setup();
    expect((await sim(me, c, { lowShare: -0.1 })).status).toBe(400);
    expect((await sim(me, c, { lowShare: 0.5, classSize: 5000 })).status).toBe(400);
  });
});