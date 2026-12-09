import { finalAggregate } from "./aggregation";
import type { CourseConfig, Marks } from "./types";

/**
 * VIT ceilings the final aggregate before grading, so a cutoff c is met by any score strictly above c-1.
 * We aim a hair above that boundary rather than at c itself, so "what you need" is not overstated by up to a point.
 */
export const targetFromCutoff = (cutoff: number) => cutoff - 1 + 0.01;

export interface AssessmentNeed {
  code: string; maxMark: number; weight: number;
  /** Final-course points this assessment adds at full marks. */
  fullPoints: number;
  /** Raw mark needed here if you score the same percentage on every remaining assessment. */
  rawAtUniform: number | null;
  /** Least raw mark you could get away with here if every OTHER remaining assessment is full marks (null = impossible even so). */
  minRawIfOthersFull: number | null;
}

export interface TargetPlan {
  target: number;            // final aggregate aimed for
  current: number;           // final points banked so far
  remainingMax: number;      // final points still available
  needed: number;            // points still to earn (<= 0 means already there)
  status: "achieved" | "possible" | "impossible";
  /** Uniform percentage of the remaining weight needed (0..100+, >100 means impossible). */
  uniformPercent: number | null;
  assessments: AssessmentNeed[];
}

const EPS = 1e-9;

export function planTarget(cfg: CourseConfig, submitted: Marks, target: number): TargetPlan {
  const current = finalAggregate(cfg, submitted);
  const remainingMax = finalAggregate(cfg, submitted, {}, "max") - current;
  const needed = target - current;
  const status = needed <= EPS ? "achieved" : needed > remainingMax + EPS ? "impossible" : "possible";
  const uniform = remainingMax > EPS ? Math.max(0, needed) / remainingMax * 100 : null;

  const assessments: AssessmentNeed[] = cfg.assessments.filter((a) => !(a.code in submitted)).map((a) => {
    const fullPoints = finalAggregate(cfg, submitted, { [a.code]: a.maxMark }) - current;
    const fromOthers = remainingMax - fullPoints;
    const stillNeededHere = Math.max(0, needed - fromOthers);
    return {
      code: a.code, maxMark: a.maxMark, weight: a.weight, fullPoints,
      rawAtUniform: uniform === null || fullPoints <= EPS ? null : (uniform / 100) * a.maxMark,
      minRawIfOthersFull: stillNeededHere > fullPoints + EPS || fullPoints <= EPS ? null : (stillNeededHere / fullPoints) * a.maxMark,
    };
  });
  return { target, current, remainingMax, needed, status, uniformPercent: uniform, assessments };
}
