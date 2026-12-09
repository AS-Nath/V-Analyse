import { finalAggregate } from "./aggregation";
import { gradeFor, absoluteBoundaries, relativeBoundaries } from "./grading";
import { mean, popSd } from "./numeric";
import type { AbsoluteBoundaries, Boundaries, CourseConfig, Grade, Marks } from "./types";

export type Confidence = "low" | "moderate" | "good";

export interface StandingResult {
  available: true;
  /** Assessments both you and the compared peers have entered. */
  codes: string[];
  /** Weight (out of 100 final points) those assessments cover. */
  coveredWeight: number;
  /** Students compared, you included. */
  n: number;
  /** Everyone's score is rescaled to /100 of the covered weight so partial totals are comparable. */
  yourScaled: number;
  mean: number;
  sd: number;
  zScore: number | null;
  /** Share of compared students scoring below you, ties counted half. 0..100, whole numbers. */
  percentile: number;
  estimatedGrade: Grade;
  boundaries: Boundaries;
  confidence: Confidence;
}
export interface StandingWithheld { available: false; reason: "no_marks" | "too_few_peers"; n: number; minPeers: number }

export function confidenceFor(n: number): Confidence { return n < 25 ? "low" : n < 50 ? "moderate" : "good"; }

/** Weight covered by a set of assessments, i.e. the final aggregate if they were all full marks. */
export function coveredWeight(cfg: CourseConfig, codes: string[]): number {
  const full: Marks = {};
  for (const s of cfg.assessments) if (codes.includes(s.code)) full[s.code] = s.maxMark;
  return finalAggregate(cfg, full);
}

/**
 * "If the semester ended with only these assessments, where would I stand?"
 * `peerRows` are anonymous raw-mark rows (aligned with `codes`) of students who entered ALL of `codes`,
 * and must include the caller's own row. Nothing here can identify a peer.
 */
export function computeStanding(opts: {
  cfg: CourseConfig; codes: string[]; own: Marks; peerRows: number[][];
  mode: "relative" | "absolute"; absoluteCutoffs?: AbsoluteBoundaries["cutoffs"]; minPeers: number;
}): StandingResult | StandingWithheld {
  const { cfg, codes, own, peerRows, mode, minPeers } = opts;
  if (codes.length === 0) return { available: false, reason: "no_marks", n: 0, minPeers };
  if (peerRows.length < minPeers) return { available: false, reason: "too_few_peers", n: peerRows.length, minPeers };

  const covered = coveredWeight(cfg, codes);
  const scale = (m: Marks) => (finalAggregate(cfg, m) / covered) * 100;
  const scores = peerRows.map((row) => scale(Object.fromEntries(codes.map((c, i) => [c, row[i]!]))));
  const mine = scale(own);

  const mu = mean(scores), sd = popSd(scores);
  const below = scores.filter((s) => s < mine - 1e-9).length, ties = scores.filter((s) => Math.abs(s - mine) <= 1e-9).length;
  const boundaries = mode === "relative" ? relativeBoundaries(scores) : absoluteBoundaries(opts.absoluteCutoffs);
  return {
    available: true, codes, coveredWeight: covered, n: scores.length, yourScaled: mine, mean: mu, sd,
    zScore: sd > 1e-9 ? (mine - mu) / sd : null,
    percentile: Math.round(((below + ties / 2) / scores.length) * 100),
    estimatedGrade: gradeFor(mine, boundaries), boundaries, confidence: confidenceFor(scores.length),
  };
}

export interface ColumnStats { code: string; available: boolean; n: number; mean?: number; sd?: number; yourPercent?: number; classMeanPercent?: number }

/** Per-assessment class statistics, as a percentage of the assessment maximum. Withheld below minPeers. */
export function columnStats(code: string, maxMark: number, values: number[], minPeers: number, own?: number): ColumnStats {
  if (values.length < minPeers) return { code, available: false, n: values.length };
  const pct = values.map((v) => (v / maxMark) * 100);
  return {
    code, available: true, n: values.length, mean: mean(values), sd: popSd(values),
    classMeanPercent: mean(pct), ...(own !== undefined && { yourPercent: (own / maxMark) * 100 }),
  };
}
