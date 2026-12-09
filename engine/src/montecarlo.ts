import { gradeFor, absoluteBoundaries, relativeBoundaries } from "./grading";
import type { AbsoluteBoundaries, Grade } from "./types";

export const GRADE_ORDER: Grade[] = ["S", "A", "B", "C", "D", "E", "F"];

/** How the not-yet-held assessments are modelled. Percentages are fractions of the assessment maximum (0..1). */
export interface RemainingAssessment {
  code: string;
  /** Final-course points this assessment adds at full marks. */
  fullPoints: number;
  /** Class mean and spread for this assessment (fractions). */
  mu: number;
  sigma: number;
}

export interface SimulationInput {
  /** Banked final points of every student in the comparison (the user EXCLUDED). */
  peerBanked: number[];
  /** Each peer's standardised performance so far: (their scaled % - class mean) / class SD. Same order as peerBanked. */
  peerZ: number[];
  own: { banked: number; z: number; /** Expected fraction on what's left; undefined = regress from own record. */ expectedPercent?: number };
  remaining: RemainingAssessment[];
  mode: "relative" | "absolute";
  absoluteCutoffs?: AbsoluteBoundaries["cutoffs"];
  /** Correlation between a student's results on different assessments (0..1). */
  rho: number;
  runs: number;
  seed?: number;
}

export interface Quantiles { p10: number; p50: number; p90: number }
export interface SimulationResult {
  runs: number;
  /** Probability of each grade, sums to 1. */
  gradeProbabilities: Record<Grade, number>;
  /** P(final grade is at least this good). */
  atLeast: Record<Grade, number>;
  mostLikely: Grade;
  /** Your final aggregate (out of 100) across runs. */
  yourFinal: Quantiles;
  /** Cutoff for each grade across runs (relative mode; the fixed table in absolute mode). S can be absent in some runs. */
  cutoffs: Partial<Record<Exclude<Grade, "F">, Quantiles & { definedShare: number }>>;
}

// ---- small deterministic RNG so results are reproducible and testable ----
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function normal(rand: () => number): number {
  let u = 0; while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
function quantile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}
const qs = (xs: number[]): Quantiles => { const s = [...xs].sort((a, b) => a - b); return { p10: quantile(s, 0.1), p50: quantile(s, 0.5), p90: quantile(s, 0.9) }; };

/**
 * Monte Carlo over the rest of the term. Each run draws every student's remaining marks, forms final aggregates,
 * recomputes the grade boundaries from scratch (so the cutoffs move run to run), and records the user's grade.
 * A student's result on a remaining assessment is mu + sigma * (rho * z + sqrt(1-rho^2) * noise), clamped to 0..1,
 * where z is how far above or below the class they have been so far - this is what correlates assessments.
 */
export function simulate(inp: SimulationInput): SimulationResult {
  const { peerBanked, peerZ, own, remaining, rho, mode } = inp;
  if (peerBanked.length !== peerZ.length) throw new Error("peerBanked and peerZ must align");
  if (!(rho >= 0 && rho <= 1)) throw new RangeError("rho must be within 0..1");
  const runs = Math.max(1, Math.floor(inp.runs));
  const rand = mulberry32(inp.seed ?? 12345);
  const noiseSd = Math.sqrt(1 - rho * rho);

  const n = peerBanked.length + 1;
  const agg = new Array<number>(n);
  const counts: Record<Grade, number> = { S: 0, A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 };
  const yours: number[] = [];
  const cut: Record<string, number[]> = { S: [], A: [], B: [], C: [], D: [], E: [] };
  const absB = mode === "absolute" ? absoluteBoundaries(inp.absoluteCutoffs) : undefined;

  for (let r = 0; r < runs; r++) {
    for (let i = 0; i < n - 1; i++) {
      let pts = peerBanked[i]!;
      for (const a of remaining) pts += clamp01(a.mu + a.sigma * (rho * peerZ[i]! + noiseSd * normal(rand))) * a.fullPoints;
      agg[i] = pts;
    }
    let mine = own.banked;
    for (const a of remaining) {
      const pct = own.expectedPercent !== undefined
        ? own.expectedPercent + a.sigma * noiseSd * normal(rand)
        : a.mu + a.sigma * (rho * own.z + noiseSd * normal(rand));
      mine += clamp01(pct) * a.fullPoints;
    }
    agg[n - 1] = mine;
    yours.push(mine);

    const b = absB ?? relativeBoundaries(agg);
    counts[gradeFor(mine, b)]++;
    if (b.mode === "relative") {
      for (const g of ["A", "B", "C", "D", "E"] as const) cut[g]!.push(b.cutoffs[g]);
      if (b.sCutoff !== undefined) cut.S!.push(b.sCutoff);
    }
  }

  const gradeProbabilities = Object.fromEntries(GRADE_ORDER.map((g) => [g, counts[g] / runs])) as Record<Grade, number>;
  const atLeast = {} as Record<Grade, number>;
  let acc = 0;
  for (const g of GRADE_ORDER) { acc += gradeProbabilities[g]; atLeast[g] = Math.min(1, acc); }
  const mostLikely = GRADE_ORDER.reduce((best, g) => (gradeProbabilities[g] > gradeProbabilities[best] ? g : best), "F" as Grade);

  const cutoffs: SimulationResult["cutoffs"] = {};
  if (absB && absB.mode === "absolute") {
    for (const g of ["S", "A", "B", "C", "D", "E"] as const) cutoffs[g] = { p10: absB.cutoffs[g], p50: absB.cutoffs[g], p90: absB.cutoffs[g], definedShare: 1 };
  } else {
    for (const g of ["S", "A", "B", "C", "D", "E"] as const) {
      const v = cut[g]!;
      if (v.length > 0) cutoffs[g] = { ...qs(v), definedShare: v.length / runs };
    }
  }
  return { runs, gradeProbabilities, atLeast, mostLikely, yourFinal: qs(yours), cutoffs };
}
