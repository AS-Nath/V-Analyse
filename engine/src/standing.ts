import { finalAggregate } from "./aggregation";
import { gradeFor, absoluteBoundaries, relativeBoundaries } from "./grading";
import { mean, popSd } from "./numeric";
import { silentScores, type SilentSpec, type SilentSummary } from "./silent";
import type { AbsoluteBoundaries, Boundaries, CourseConfig, Grade, Marks } from "./types";

export type Confidence = "low" | "moderate" | "good";

export interface StandingResult {
  available: true;
  /** Assessments both you and the compared peers have entered. */
  codes: string[];
  /** Weight (out of 100 final points) those assessments cover. */
  coveredWeight: number;
  /** Real students compared, you included. Synthetic silent students are never counted here. */
  n: number;
  /** Size of the population the statistics below describe: n, plus modelled silent students when `silent` is set. */
  modelledN: number;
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
  /** Present only when the caller supplied a silent-student assumption. */
  silent?: SilentSummary;
  /** The same headline numbers with no silent-student assumption, for comparison. Present only alongside `silent`. */
  unadjusted?: { mean: number; sd: number; percentile: number; estimatedGrade: Grade };
}
export interface StandingWithheld { available: false; reason: "no_marks" | "too_few_peers"; n: number; minPeers: number }

export function confidenceFor(n: number): Confidence { return n < 25 ? "low" : n < 50 ? "moderate" : "good"; }

/** Weight covered by a set of assessments, i.e. the final aggregate if they were all full marks. */
export function coveredWeight(cfg: CourseConfig, codes: string[]): number {
  const full: Marks = {};
  for (const s of cfg.assessments) if (codes.includes(s.code)) full[s.code] = s.maxMark;
  return finalAggregate(cfg, full);
}

/** Mean, SD, percentile, boundaries and grade of `mine` within a population of scaled scores. */
function summarise(pop: number[], mine: number, mode: "relative" | "absolute", cutoffs?: AbsoluteBoundaries["cutoffs"]) {
  const mu = mean(pop), sd = popSd(pop);
  const below = pop.filter((s) => s < mine - 1e-9).length, ties = pop.filter((s) => Math.abs(s - mine) <= 1e-9).length;
  const boundaries = mode === "relative" ? relativeBoundaries(pop) : absoluteBoundaries(cutoffs);
  return {
    mu, sd, boundaries,
    zScore: sd > 1e-9 ? (mine - mu) / sd : null,
    percentile: Math.round(((below + ties / 2) / pop.length) * 100),
    estimatedGrade: gradeFor(mine, boundaries),
  };
}

/**
 * "If the semester ended with only these assessments, where would I stand?"
 * `peerRows` are anonymous raw-mark rows (aligned with `codes`) of students who entered ALL of `codes`,
 * and must include the caller's own row. Nothing here can identify a peer.
 *
 * `silent` (optional) says how many students are in the class and what share of those who did NOT submit are far
 * below average. The statistics, percentile and grade boundaries are then computed over the submitters plus a
 * synthetic stand-in for the silent students (see silent.ts). The minPeers privacy threshold always applies to the
 * real submitters, never to the synthetic ones.
 */
export function computeStanding(opts: {
  cfg: CourseConfig; codes: string[]; own: Marks; peerRows: number[][];
  mode: "relative" | "absolute"; absoluteCutoffs?: AbsoluteBoundaries["cutoffs"]; minPeers: number;
  silent?: SilentSpec;
}): StandingResult | StandingWithheld {
  const { cfg, codes, own, peerRows, mode, minPeers } = opts;
  if (codes.length === 0) return { available: false, reason: "no_marks", n: 0, minPeers };
  if (peerRows.length < minPeers) return { available: false, reason: "too_few_peers", n: peerRows.length, minPeers };

  const covered = coveredWeight(cfg, codes);
  const scale = (m: Marks) => (finalAggregate(cfg, m) / covered) * 100;
  const scores = peerRows.map((row) => scale(Object.fromEntries(codes.map((c, i) => [c, row[i]!]))));
  const mine = scale(own);

  const base = summarise(scores, mine, mode, opts.absoluteCutoffs);
  const model = opts.silent ? silentScores(scores, opts.silent, { min: 0, max: 100 }) : undefined;
  const adj = model && model.synthetic.length > 0 ? summarise([...scores, ...model.synthetic], mine, mode, opts.absoluteCutoffs) : base;
  const silent: SilentSummary | undefined = model && {
    classSize: model.classSize, lowShare: model.lowShare, silentCount: model.silentCount,
    lowCount: model.lowCount, typicalCount: model.typicalCount,
  };

  return {
    available: true, codes, coveredWeight: covered, n: scores.length, modelledN: scores.length + (model?.synthetic.length ?? 0),
    yourScaled: mine, mean: adj.mu, sd: adj.sd, zScore: adj.zScore, percentile: adj.percentile,
    estimatedGrade: adj.estimatedGrade, boundaries: adj.boundaries, confidence: confidenceFor(scores.length),
    ...(silent && {
      silent,
      unadjusted: { mean: base.mu, sd: base.sd, percentile: base.percentile, estimatedGrade: base.estimatedGrade },
    }),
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