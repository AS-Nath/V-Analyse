import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { signSession } from "../src/auth/session.ts";
import type { UserRecord, UserStore } from "../src/auth/store.ts";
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
  { id: id(3), email: "b@vitstudent.ac.in", name: "B", role: "student" },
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

const COHORT = { courseCode: "bcse101e", facultyName: "Dr. Rao", slot: "a1+tA1", semester: "Winter 2026-27", courseType: "theory" };
let app: any, data: ReturnType<typeof memData>, boss: any, a: any, b: any;
beforeEach(() => {
  data = memData();
  app = createApp({ cfg, store, data, verify: async () => { throw new Error("unused"); } });
  boss = as(app, 1); a = as(app, 2); b = as(app, 3);
});
async function makeCohort() { return (await boss.post("/api/admin/cohorts", COHORT)).body.cohort.id as string; }

describe("admin cohort creation", () => {
  it("creates a theory cohort from the template and normalises case", async () => {
    const r = await boss.post("/api/admin/cohorts", COHORT);
    expect(r.status).toBe(201);
    expect(r.body.cohort).toMatchObject({ courseCode: "BCSE101E", slot: "A1+TA1", componentWeights: { theory: 1 } });
    expect(r.body.cohort.assessments.map((x: any) => x.code)).toEqual(["I1", "I2", "I3", "CAT1", "CAT2", "FAT"]);
  });
  it("embedded needs a ratio and applies 3:1 weights", async () => {
    expect((await boss.post("/api/admin/cohorts", { ...COHORT, courseType: "embedded" })).status).toBe(400);
    const r = await boss.post("/api/admin/cohorts", { ...COHORT, courseType: "embedded", embeddedRatio: "3:1" });
    expect(r.body.cohort.componentWeights).toEqual({ theory: 0.75, lab: 0.25 });
    expect(r.body.cohort.assessments).toHaveLength(16);
  });
  it("409s a duplicate course+faculty+slot+semester (faculty match is case-insensitive)", async () => {
    await makeCohort();
    expect((await boss.post("/api/admin/cohorts", { ...COHORT, facultyName: "DR. RAO" })).status).toBe(409);
  });
  it("is admin-only", async () => {
    expect((await a.post("/api/admin/cohorts", COHORT)).status).toBe(403);
    expect((await request(app).post("/api/admin/cohorts").set("Origin", O).send(COHORT)).status).toBe(401);
  });
  it("rejects bad input and non-descending absolute cutoffs", async () => {
    expect((await boss.post("/api/admin/cohorts", { ...COHORT, courseCode: "x y" })).status).toBe(400);
    const bad = await boss.post("/api/admin/cohorts", { ...COHORT, gradingMode: "absolute", absoluteCutoffs: { S: 80, A: 90, B: 70, C: 60, D: 50, E: 40 } });
    expect(bad.status).toBe(400);
  });
});

describe("finding and joining a cohort", () => {
  it("filters by course code and slot, and exposes no student data", async () => {
    await makeCohort();
    const r = await a.get("/api/cohorts?courseCode=bcse101e&slot=a1%2Bta1");
    expect(r.body.cohorts).toHaveLength(1);
    expect((await a.get("/api/cohorts?slot=B1")).body.cohorts).toHaveLength(0);
  });
  it("enrolment is idempotent", async () => {
    const c = await makeCohort();
    expect((await a.post(`/api/cohorts/${c}/enroll`)).status).toBe(200);
    expect((await a.post(`/api/cohorts/${c}/enroll`)).status).toBe(200);
    expect(await data.enrollmentCount(c)).toBe(1);
    expect((await a.get(`/api/cohorts/${c}`)).body.enrolled).toBe(true);
    expect((await b.get(`/api/cohorts/${c}`)).body.enrolled).toBe(false);
  });
  it("404s unknown or malformed cohort ids", async () => {
    expect((await a.post(`/api/cohorts/nope/enroll`)).status).toBe(404);
  });
});

describe("mark entry", () => {
  let c: string;
  beforeEach(async () => { c = await makeCohort(); await a.post(`/api/cohorts/${c}/enroll`); });

  it("requires enrolment", async () => {
    expect((await b.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 40 })).status).toBe(403);
    expect((await b.get(`/api/cohorts/${c}/marks`)).status).toBe(403);
  });
  it("creates, then updates with a revision, and reports unchanged for same value", async () => {
    expect((await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 40 })).body).toMatchObject({ outcome: "created", mark: { rawMark: 40, revisionCount: 0 } });
    expect((await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 44 })).body).toMatchObject({ outcome: "updated", mark: { rawMark: 44, revisionCount: 1 } });
    expect((await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 44 })).body.outcome).toBe("unchanged");
    expect((await a.get(`/api/cohorts/${c}/marks`)).body.marks).toHaveLength(1);
  });
  it("rejects out-of-range, non-numeric, and unknown-assessment marks (0 is valid)", async () => {
    expect((await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 51 })).status).toBe(422);
    expect((await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: -1 })).status).toBe(422);
    expect((await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: "40" })).status).toBe(400);
    expect((await a.put(`/api/cohorts/${c}/marks/XYZ`, { rawMark: 5 })).status).toBe(404);
    expect((await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 0 })).status).toBe(201);
  });
  it("never shows one student another student's marks", async () => {
    await b.post(`/api/cohorts/${c}/enroll`);
    await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 49 });
    await b.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 12 });
    expect((await a.get(`/api/cohorts/${c}/marks`)).body.marks.map((m: any) => m.rawMark)).toEqual([49]);
    expect((await b.get(`/api/cohorts/${c}/marks`)).body.marks.map((m: any) => m.rawMark)).toEqual([12]);
    const whatif = await b.post(`/api/cohorts/${c}/whatif`, { hypothetical: {} });
    expect(JSON.stringify(whatif.body)).not.toContain("49");
  });
  it("is CSRF-guarded", async () => {
    const r = await request(app).put(`/api/cohorts/${c}/marks/CAT1`).set("Cookie", ck(2)).send({ rawMark: 40 });
    expect(r.status).toBe(403);
  });
});

describe("end to end: the dashboard example through the HTTP API", () => {
  it("8/9/7 internals + 42/50 CAT1 => 36.6; CAT2 40/50 => 48.6; max 91.6", async () => {
    const c = await makeCohort();
    await a.post(`/api/cohorts/${c}/enroll`);
    for (const [code, v] of [["I1", 8], ["I2", 9], ["I3", 7], ["CAT1", 42]] as const) await a.put(`/api/cohorts/${c}/marks/${code}`, { rawMark: v });
    const r = await a.post(`/api/cohorts/${c}/whatif`, { hypothetical: { CAT2: 40 } });
    expect(r.status).toBe(200);
    expect(r.body.current).toBeCloseTo(36.6, 9);
    expect(r.body.withHypothetical).toBeCloseTo(48.6, 9);
    expect(r.body.maxPotential).toBeCloseTo(88.6, 9);   // best case *given* CAT2 = 40/50
    const open = await a.post(`/api/cohorts/${c}/whatif`, { hypothetical: {} });
    expect(open.body.maxPotential).toBeCloseTo(91.6, 9); // everything remaining at full marks
    expect((await a.post(`/api/cohorts/${c}/whatif`, { hypothetical: { CAT1: 50 } })).status).toBe(422);
    expect((await b.post(`/api/cohorts/${c}/whatif`, { hypothetical: {} })).status).toBe(403);
  });
});

describe("GET /standing", () => {
  const cfg3 = { ...cfg, minPeers: 3 };
  async function classOf(n: number, extra: (i: number) => Record<string, number> = () => ({})) {
    // n synthetic students enrolled straight into the store, each with I1 and CAT1 (+ extras)
    const c = await makeCohort();
    for (let i = 0; i < n; i++) {
      const uid = `student-${i}`;
      await data.enroll(c, uid);
      await data.upsertOwnMark(c, uid, "I1", 4 + (i % 7));
      await data.upsertOwnMark(c, uid, "CAT1", 20 + i * 2);
      for (const [code, v] of Object.entries(extra(i))) await data.upsertOwnMark(c, uid, code, v);
    }
    return c;
  }
  const mk = (min: number) => { const ap = createApp({ cfg: { ...cfg, minPeers: min }, store, data, verify: async () => { throw new Error("x"); } }); return as(ap, 2); };

  it("requires enrolment and auth", async () => {
    const c = await classOf(5);
    expect((await mk(3).get(`/api/cohorts/${c}/standing`)).status).toBe(403);
    expect((await request(app).get(`/api/cohorts/${c}/standing`)).status).toBe(401);
  });
  it("withholds all class statistics below the threshold", async () => {
    const c = await classOf(5);
    const me = mk(10); await me.post(`/api/cohorts/${c}/enroll`);
    await me.put(`/api/cohorts/${c}/marks/I1`, { rawMark: 9 });
    const r = await me.get(`/api/cohorts/${c}/standing`);
    expect(r.body.standing).toMatchObject({ available: false, reason: "too_few_peers", n: 6 });
    expect(r.body.columns[0]).toEqual({ code: "I1", available: false, n: 6 });
  });
  it("returns summary numbers only, and only for assessments you entered yourself", async () => {
    const c = await classOf(8, (i) => ({ CAT2: 10 + i }));
    const me = mk(3); await me.post(`/api/cohorts/${c}/enroll`);
    await me.put(`/api/cohorts/${c}/marks/I1`, { rawMark: 9 });
    await me.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 44 });
    const r = await me.get(`/api/cohorts/${c}/standing`);
    expect(r.status).toBe(200);
    expect(r.body.standing).toMatchObject({ available: true, n: 9, codes: ["I1", "CAT1"], coveredWeight: 25 });
    expect(r.body.columns.map((x: any) => x.code)).toEqual(["I1", "CAT1"]);      // no CAT2: you haven't entered it
    expect(r.body.standing.percentile).toBeGreaterThanOrEqual(50);
    const raw = JSON.stringify(r.body);
    for (const k of ["peerRows", "student-", "userId", "\"min\"", "\"max\""]) expect(raw).not.toContain(k);
  });
  it("compares only against students who entered the same assessments", async () => {
    const c = await classOf(8, (i) => (i < 4 ? { CAT2: 30 } : {}));
    const me = mk(3); await me.post(`/api/cohorts/${c}/enroll`);
    for (const [k, v] of [["I1", 9], ["CAT1", 44], ["CAT2", 41]] as const) await me.put(`/api/cohorts/${c}/marks/${k}`, { rawMark: v });
    expect((await me.get(`/api/cohorts/${c}/standing`)).body.standing).toMatchObject({ available: true, n: 5, codes: ["I1", "CAT1", "CAT2"] });
  });
});

describe("POST /target", () => {
  const post = (u: any, c: string, b: object) => u.post(`/api/cohorts/${c}/target`, b);
  async function joined(min: number, gradingMode: "relative" | "absolute" = "relative") {
    const ap = createApp({ cfg: { ...cfg, minPeers: min }, store, data, verify: async () => { throw new Error("x"); } });
    const adm = as(ap, 1), me = as(ap, 2);
    const c = (await adm.post("/api/admin/cohorts", { ...COHORT, gradingMode })).body.cohort.id as string;
    await me.post(`/api/cohorts/${c}/enroll`);
    for (const [k, v] of [["I1", 8], ["I2", 9], ["I3", 7], ["CAT1", 42]] as const) await me.put(`/api/cohorts/${c}/marks/${k}`, { rawMark: v });
    return { me, c };
  }
  it("absolute grading uses the fixed cutoff, no peers needed", async () => {
    const { me, c } = await joined(10, "absolute");
    const r = await post(me, c, { grade: "A" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ source: "absolute", cutoff: 80, plan: { status: "possible" } });
    expect(r.body.plan.needed).toBeCloseTo(79.01 - 36.6, 6);
    expect(r.body.sensitivity.map((s: any) => s.cutoffShift)).toEqual([-5, 0, 5]);
  });
  it("relative grading with too few peers asks for a manual cutoff, which then works", async () => {
    const { me, c } = await joined(10);
    const r = await post(me, c, { grade: "A" });
    expect(r.status).toBe(409); expect(r.body).toMatchObject({ error: "needs_cutoff", reason: "too_few_peers" });
    const m = await post(me, c, { grade: "A", cutoff: 75 });
    expect(m.body).toMatchObject({ source: "manual", cutoff: 75 });
  });
  it("relative grading derives the cutoff from the class when enough peers exist", async () => {
    const { me, c } = await joined(3);
    for (let i = 0; i < 6; i++) for (const [k, v] of [["I1", 5 + i], ["I2", 4 + i], ["I3", 6], ["CAT1", 25 + 3 * i]] as const) {
      await data.enroll(c, `p${i}`); await data.upsertOwnMark(c, `p${i}`, k, v);
    }
    const r = await post(me, c, { grade: "B" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ source: "class", basis: { n: 7 } });
    expect(typeof r.body.cutoff).toBe("number");
    expect(JSON.stringify(r.body)).not.toContain("p0");
  });
  it("validates input and enforces enrolment", async () => {
    const { me, c } = await joined(3, "absolute");
    expect((await post(me, c, { grade: "Z" })).status).toBe(400);
    expect((await post(me, c, { grade: "A", cutoff: 500 })).status).toBe(400);
    const other = as(createApp({ cfg, store, data, verify: async () => { throw new Error("x"); } }), 3);
    expect((await post(other, c, { grade: "A" })).status).toBe(403);
  });
});

describe("POST /simulate", () => {
  const sim = (u: any, c: string, b: object = {}) => u.post(`/api/cohorts/${c}/simulate`, { runs: 400, seed: 1, ...b });
  const mkApp = (min: number) => createApp({ cfg: { ...cfg, minPeers: min }, store, data, verify: async () => { throw new Error("x"); } });
  async function setup(min: number, peers: number, mode: "relative" | "absolute" = "relative", code = "BCSE101E") {
    const ap = mkApp(min), adm = as(ap, 1), me = as(ap, 2);
    const c = (await adm.post("/api/admin/cohorts", { ...COHORT, courseCode: code, gradingMode: mode })).body.cohort.id as string;
    await me.post(`/api/cohorts/${c}/enroll`);
    for (const [k, v] of [["I1", 8], ["I2", 9], ["I3", 7], ["CAT1", 42]] as const) await me.put(`/api/cohorts/${c}/marks/${k}`, { rawMark: v });
    for (let i = 0; i < peers; i++) for (const [k, v] of [["I1", 4 + (i % 6)], ["I2", 3 + (i % 7)], ["I3", 5 + (i % 5)], ["CAT1", 20 + i]] as const) {
      await data.enroll(c, `p${i}`); await data.upsertOwnMark(c, `p${i}`, k, v);
    }
    return { me, c };
  }
  it("returns grade probabilities that sum to one, and nothing identifying", async () => {
    const { me, c } = await setup(5, 20);
    const r = await sim(me, c);
    expect(r.status).toBe(200);
    const p = r.body.result.gradeProbabilities;
    expect(Object.values(p).reduce((a: number, b: any) => a + b, 0)).toBeCloseTo(1, 9);
    expect(r.body).toMatchObject({ n: 21, solo: false });
    expect(r.body.assumptions.remaining.map((x: any) => x.source)).toEqual(["assumed", "assumed"]);
    for (const k of ["p0", "peerBanked", "userId", "student-"]) expect(JSON.stringify(r.body)).not.toContain(k);
  });
  it("is reproducible with a seed", async () => {
    const { me, c } = await setup(5, 20);
    expect((await sim(me, c)).body.result).toEqual((await sim(me, c)).body.result);
  });
  it("a high personal expectation beats a low one", async () => {
    const { me, c } = await setup(5, 20);
    const lo = (await sim(me, c, { myExpectedPercent: 30 })).body.result.yourFinal.p50;
    const hi = (await sim(me, c, { myExpectedPercent: 95 })).body.result.yourFinal.p50;
    expect(hi).toBeGreaterThan(lo + 10);
  });
  it("withholds relative simulations below the peer threshold, but absolute grading still works solo", async () => {
    const rel = await setup(10, 3);
    expect((await sim(rel.me, rel.c)).body).toMatchObject({ error: "too_few_peers", n: 4 });
    const abs = await setup(10, 0, "absolute", "BCSE200");
    const r = await sim(abs.me, abs.c);
    expect(r.status).toBe(200); expect(r.body.solo).toBe(true);
    expect(r.body.result.cutoffs.A.p50).toBe(80);
  });
  it("validates input, needs marks, enforces enrolment", async () => {
    const { me, c } = await setup(5, 20);
    expect((await sim(me, c, { rho: 2 })).status).toBe(400);
    expect((await sim(me, c, { runs: 5 })).status).toBe(400);
    const ap = mkApp(5), c2 = (await as(ap, 1).post("/api/admin/cohorts", { ...COHORT, courseCode: "BCSE102E" })).body.cohort.id;
    const fresh = as(ap, 3); await fresh.post(`/api/cohorts/${c2}/enroll`);
    expect((await sim(fresh, c2)).status).toBe(409);
    expect((await sim(as(ap, 3), c)).status).toBe(403);
  });
});

describe("my classes", () => {
  it("lists only the caller's own enrolments, with their own mark count", async () => {
    const c = await makeCohort();
    await a.post(`/api/cohorts/${c}/enroll`); await a.put(`/api/cohorts/${c}/marks/CAT1`, { rawMark: 40 });
    const mine = await a.get("/api/cohorts/mine");
    expect(mine.status).toBe(200);
    expect(mine.body.cohorts).toHaveLength(1);
    expect(mine.body.cohorts[0]).toMatchObject({ id: c, courseCode: "BCSE101E", marksEntered: 1 });
    expect((await b.get("/api/cohorts/mine")).body.cohorts).toEqual([]);
    expect((await request(app).get("/api/cohorts/mine")).status).toBe(401);
  });
});
