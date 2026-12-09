import { ceilSafe, mean, popSd } from "./numeric";
import type {
  AbsoluteBoundaries, Boundaries, Grade, GradingResult, RelativeBoundaries,
} from "./types";

export const DEFAULT_ABSOLUTE_CUTOFFS = { S: 90, A: 80, B: 70, C: 60, D: 50, E: 40 } as const;
const S_MIN_SPECIAL = 80;

/** Exact VIT relative grading. Input: FINAL aggregates (any decimals) of the complete cohort. */
export function relativeBoundaries(aggregates: number[]): RelativeBoundaries {
  if (aggregates.length === 0) throw new Error("empty cohort");
  const scores = aggregates.map(ceilSafe);
  const n = scores.length;
  const mu = mean(scores);
  const sd = popSd(scores);

  const cutoffs = {
    A: ceilSafe(mu + 0.5 * sd),
    B: ceilSafe(mu - 0.5 * sd),
    C: ceilSafe(mu - 1.0 * sd),
    D: ceilSafe(mu - 1.5 * sd),
    E: ceilSafe(mu - 2.0 * sd),
  };

  const s0 = mu + 1.5 * sd;
  const s0Int = ceilSafe(s0);
  const inNormalRange = s0 >= 90 && s0 <= 100;
  const someoneReachesNormal = scores.some((x) => x >= s0Int);

  if (inNormalRange && someoneReachesNormal) {
    return {
      mode: "relative", n, mean: mu, sd, cutoffs, sNormalRaw: s0, specialS: false,
      sCutoff: s0Int, sEligibleCount: scores.filter((x) => x >= s0Int).length,
    };
  }

  // Special allocation: top K (ties included), but never below 80.
  const k = Math.min(3, ceilSafe(0.05 * n));
  const sorted = [...scores].sort((a, b) => b - a);
  const kth = sorted[Math.min(k, n) - 1]!;
  const threshold = Math.max(kth, S_MIN_SPECIAL);
  const eligible = scores.filter((x) => x >= threshold).length;
  return {
    mode: "relative", n, mean: mu, sd, cutoffs, sNormalRaw: s0, specialS: true,
    sCutoff: eligible > 0 ? threshold : undefined, sEligibleCount: eligible, sRankLimitK: k,
  };
}

export function absoluteBoundaries(
  cutoffs: AbsoluteBoundaries["cutoffs"] = { ...DEFAULT_ABSOLUTE_CUTOFFS },
): AbsoluteBoundaries {
  return { mode: "absolute", cutoffs };
}

export function gradeFor(score: number, b: Boundaries): Grade {
  const x = ceilSafe(score);
  if (b.mode === "absolute") {
    const c = b.cutoffs;
    return x >= c.S ? "S" : x >= c.A ? "A" : x >= c.B ? "B" : x >= c.C ? "C" : x >= c.D ? "D" : x >= c.E ? "E" : "F";
  }
  if (b.sCutoff !== undefined && x >= b.sCutoff) return "S";
  const c = b.cutoffs;
  return x >= c.A ? "A" : x >= c.B ? "B" : x >= c.C ? "C" : x >= c.D ? "D" : x >= c.E ? "E" : "F";
}

export function gradeCohort(
  aggregates: number[],
  mode: "relative" | "absolute",
  absoluteCutoffs?: AbsoluteBoundaries["cutoffs"],
): GradingResult {
  const boundaries: Boundaries =
    mode === "relative" ? relativeBoundaries(aggregates) : absoluteBoundaries(absoluteCutoffs);
  const scores = aggregates.map(ceilSafe);
  return { boundaries, scores, grades: scores.map((s) => gradeFor(s, boundaries)) };
}
