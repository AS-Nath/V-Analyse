import type { RequestHandler } from "express";
import { safeRouter } from "../util/safeRouter.ts";
import { z } from "zod";
import { absoluteBoundaries, columnStats, computeStanding, confidenceFor, coveredWeight, finalAggregate, planTarget, scenarioSummary, simulate, targetFromCutoff, type Grade, type RemainingAssessment } from "@cohort/engine";
import rateLimit from "express-rate-limit";
import type { Config } from "../config.ts";
import type { DataStore } from "../data/store.ts";
import { toCourseConfig } from "./cohorts.ts";

/** Student sees ONLY their own marks + derived numbers. Other students' rows are never returned. */
export function makeStandingRouter(requireAuth: RequestHandler, data: DataStore, cfg: Config) {
  const router = safeRouter();
  router.post("/cohorts/:cohortId/whatif", requireAuth, async (req, res) => {
    const body = z.object({ hypothetical: z.record(z.number()) }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "bad request" });

    const cohort = await data.getCohort(String(req.params.cohortId));
    if (!cohort) return res.status(404).json({ error: "not found" });
    if (!(await data.isEnrolled(cohort.id, req.userId!))) return res.status(403).json({ error: "not enrolled" });

    const rows = await data.listOwnMarks(cohort.id, req.userId!);
    const submitted = Object.fromEntries(rows.map((r) => [r.code, r.rawMark]));
    try {
      res.json({ submitted, ...scenarioSummary(toCourseConfig(cohort), submitted, body.data.hypothetical) });
    } catch (e) {
      res.status(422).json({ error: (e as Error).message });
    }
  });

  /**
   * Class statistics + your estimated standing. Only summary numbers leave the server. Two privacy rules:
   *  - nothing is shown for a comparison smaller than cfg.minPeers;
   *  - you only see class statistics for assessments you have entered yourself.
   * Min/max are never returned, since they would identify individuals.
   */
  router.get("/cohorts/:cohortId/standing", requireAuth, async (req, res) => {
    const cohort = await data.getCohort(String(req.params.cohortId));
    if (!cohort) return res.status(404).json({ error: "not found" });
    if (!(await data.isEnrolled(cohort.id, req.userId!))) return res.status(403).json({ error: "not enrolled" });

    const rows = await data.listOwnMarks(cohort.id, req.userId!);
    const own = Object.fromEntries(rows.map((r) => [r.code, r.rawMark]));
    const codes = cohort.assessments.map((a) => a.code).filter((c) => c in own);
    const course = toCourseConfig(cohort);

    const peerRows = await data.completeRows(cohort.id, codes);
    const standing = computeStanding({
      cfg: course, codes, own, peerRows, mode: cohort.gradingMode,
      absoluteCutoffs: cohort.absoluteCutoffs, minPeers: cfg.minPeers,
    });
    const columns = await Promise.all(cohort.assessments.filter((a) => a.code in own).map(async (a) =>
      columnStats(a.code, a.maxMark, await data.markColumn(cohort.id, a.code), cfg.minPeers, own[a.code])));

    res.json({
      standing, columns, minPeers: cfg.minPeers, enrolled: await data.enrollmentCount(cohort.id),
      notice: "Estimated from marks submitted by students in this class, not official VIT records. Students who choose to submit may not be representative of everyone.",
    });
  });

  /**
   * Required marks for a target grade. The cutoff comes from (in order): the caller's manual `cutoff`,
   * the absolute grading table, or the class's current relative cutoffs. For relative grading we assume the
   * class keeps roughly its present spread, so the cutoff (on the /100 scale) stays where it is now; the
   * response also shows what happens if it moves by +/-5 points.
   */
  router.post("/cohorts/:cohortId/target", requireAuth, async (req, res) => {
    const body = z.object({
      grade: z.enum(["S", "A", "B", "C", "D", "E"]),
      cutoff: z.number().min(1).max(100).optional(),
    }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "bad request" });
    const { grade, cutoff: manual } = body.data;

    const cohort = await data.getCohort(String(req.params.cohortId));
    if (!cohort) return res.status(404).json({ error: "not found" });
    if (!(await data.isEnrolled(cohort.id, req.userId!))) return res.status(403).json({ error: "not enrolled" });

    const rows = await data.listOwnMarks(cohort.id, req.userId!);
    const own = Object.fromEntries(rows.map((r) => [r.code, r.rawMark]));
    const course = toCourseConfig(cohort);

    let cutoff: number | undefined = manual, source: "manual" | "absolute" | "class" = "manual";
    let basis: { n: number; confidence: string } | undefined;
    if (cutoff === undefined && cohort.gradingMode === "absolute") {
      cutoff = absoluteBoundaries(cohort.absoluteCutoffs).cutoffs[grade]; source = "absolute";
    } else if (cutoff === undefined) {
      const codes = cohort.assessments.map((a) => a.code).filter((c) => c in own);
      const st = computeStanding({ cfg: course, codes, own, peerRows: await data.completeRows(cohort.id, codes),
        mode: "relative", minPeers: cfg.minPeers });
      if (!st.available) return res.status(409).json({ error: "needs_cutoff", reason: st.reason, n: st.n, minPeers: st.minPeers });
      const b = st.boundaries;
      cutoff = grade === "S" ? (b.mode === "relative" ? b.sCutoff : undefined) : b.cutoffs[grade as Exclude<Grade, "S" | "F">];
      source = "class"; basis = { n: st.n, confidence: st.confidence };
      if (cutoff === undefined) return res.status(409).json({ error: "no_s_cutoff", reason: "Nobody currently qualifies for S under the class numbers; enter a cutoff manually." });
    }

    const at = (c: number) => planTarget(course, own, targetFromCutoff(c));
    res.json({
      grade, cutoff, source, ...(basis && { basis }),
      plan: at(cutoff!),
      sensitivity: [-5, 0, 5].map((d) => {
        const p = at(Math.min(100, Math.max(1, cutoff! + d)));
        return { cutoffShift: d, cutoff: cutoff! + d, status: p.status, uniformPercent: p.uniformPercent, needed: p.needed };
      }),
      assumption: source === "class"
        ? "Assumes the class keeps roughly its current spread, so the cutoff stays near where it is today. Real cutoffs move as everyone's remaining marks come in."
        : source === "absolute" ? "Absolute grading: the cutoff is fixed." : "Using the cutoff you entered.",
    });
  });

  /**
   * Monte Carlo grade probabilities. Remaining assessments are simulated for everyone in the comparison group and the
   * relative cutoffs are recomputed in every run. Only summary probabilities/ranges leave the server.
   */
  const heavy = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: true, legacyHeaders: false });
  router.post("/cohorts/:cohortId/simulate", heavy, requireAuth, async (req, res) => {
    const body = z.object({
      rho: z.number().min(0).max(0.95).default(0.6),
      myExpectedPercent: z.number().min(0).max(100).optional(),
      runs: z.number().int().min(200).max(10000).default(3000),
      seed: z.number().int().optional(),
    }).safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ error: "bad request" });
    const { rho, myExpectedPercent, seed } = body.data;

    const cohort = await data.getCohort(String(req.params.cohortId));
    if (!cohort) return res.status(404).json({ error: "not found" });
    if (!(await data.isEnrolled(cohort.id, req.userId!))) return res.status(403).json({ error: "not enrolled" });

    const rows = await data.listOwnMarks(cohort.id, req.userId!);
    const own = Object.fromEntries(rows.map((r) => [r.code, r.rawMark]));
    const codes = cohort.assessments.map((a) => a.code).filter((c) => c in own);
    if (codes.length === 0) return res.status(409).json({ error: "no_marks", reason: "Enter at least one mark first." });
    const course = toCourseConfig(cohort);
    const absolute = cohort.gradingMode === "absolute";

    // Peer sample: students who entered everything you have. Remove ONE row equal to yours (that is you).
    let peerRows = await data.completeRows(cohort.id, codes);
    const mine = codes.map((c) => own[c]!);
    const at = peerRows.findIndex((r) => r.every((v, i) => v === mine[i]));
    if (at >= 0) peerRows = [...peerRows.slice(0, at), ...peerRows.slice(at + 1)];
    const nPeers = peerRows.length + 1;
    const solo = absolute && nPeers < cfg.minPeers;      // absolute grading doesn't need a class to define cutoffs
    if (nPeers < cfg.minPeers && !solo)
      return res.status(409).json({ error: "too_few_peers", n: nPeers, minPeers: cfg.minPeers });

    const covered = coveredWeight(course, codes);
    const asMarks = (row: number[]) => Object.fromEntries(codes.map((c, i) => [c, row[i]!]));
    const banked = (row: number[]) => finalAggregate(course, asMarks(row));
    const peerBanked = solo ? [] : peerRows.map(banked);
    const myBanked = finalAggregate(course, own);
    const fracs = [...peerBanked, myBanked].map((b) => b / covered);          // performance so far, 0..1
    const aBar = solo ? myBanked / covered : fracs.reduce((a, b) => a + b, 0) / fracs.length;
    const aSd = solo ? 0 : Math.sqrt(fracs.reduce((a, b) => a + (b - aBar) ** 2, 0) / fracs.length);
    const zOf = (b: number) => (aSd < 0.03 ? 0 : (b / covered - aBar) / aSd);

    const remainingSpecs = cohort.assessments.filter((a) => !(a.code in own));
    const sources: { code: string; source: "class data" | "assumed" }[] = [];
    const remaining: RemainingAssessment[] = [];
    for (const a of remainingSpecs) {
      const col = solo ? [] : await data.markColumn(cohort.id, a.code);
      const fullPoints = finalAggregate(course, {}, { [a.code]: a.maxMark });
      if (col.length >= cfg.minPeers) {
        const pct = col.map((v) => v / a.maxMark), mu = pct.reduce((x, y) => x + y, 0) / pct.length;
        const sd = Math.sqrt(pct.reduce((x, y) => x + (y - mu) ** 2, 0) / pct.length);
        remaining.push({ code: a.code, fullPoints, mu, sigma: Math.max(sd, 0.05) });
        sources.push({ code: a.code, source: "class data" });
      } else {
        remaining.push({ code: a.code, fullPoints, mu: aBar, sigma: Math.max(aSd, 0.1) });
        sources.push({ code: a.code, source: "assumed" });
      }
    }

    // Bound the work: peers x remaining x runs.
    const work = (peerBanked.length + 1) * (remaining.length + 1);
    const runs = Math.max(200, Math.min(body.data.runs, Math.floor(5_000_000 / Math.max(1, work))));

    const result = simulate({
      peerBanked, peerZ: peerBanked.map(zOf),
      own: { banked: myBanked, z: zOf(myBanked), ...(myExpectedPercent !== undefined && { expectedPercent: myExpectedPercent / 100 }) },
      remaining, mode: cohort.gradingMode, absoluteCutoffs: cohort.absoluteCutoffs, rho, runs, ...(seed !== undefined && { seed }),
    });
    res.json({
      result, n: nPeers, confidence: confidenceFor(nPeers), solo,
      assumptions: { rho, myExpectedPercent: myExpectedPercent ?? null, remaining: sources,
        text: "Simulated from marks students chose to submit, assuming remaining assessments resemble class data where there is enough of it and your class's performance so far where there isn't. Students who submit may be stronger than average, so real cutoffs can be lower or higher. Not an official prediction." },
    });
  });
  return router;
}
