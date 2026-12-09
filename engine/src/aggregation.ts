import type { AssessmentSpec, ComponentKind, CourseConfig, Marks } from "./types";

export type FillPolicy = "none" | "max";

function contribution(spec: AssessmentSpec, raw: number): number {
  if (!Number.isFinite(raw) || raw < 0 || raw > spec.maxMark) {
    throw new RangeError(`${spec.code}: ${raw} is outside 0..${spec.maxMark}`);
  }
  return (raw / spec.maxMark) * spec.weight;
}

export function componentAggregate(
  specs: AssessmentSpec[], submitted: Marks, hypothetical: Marks = {}, fill: FillPolicy = "none",
): number {
  let total = 0;
  for (const s of specs) {
    if (s.code in submitted) total += contribution(s, submitted[s.code]!);
    else if (s.code in hypothetical) total += contribution(s, hypothetical[s.code]!);
    else if (fill === "max") total += s.weight;
  }
  return total;
}

function validate(cfg: CourseConfig, submitted: Marks, hypothetical: Marks) {
  const known = new Set(cfg.assessments.map((a) => a.code));
  for (const k of [...Object.keys(submitted), ...Object.keys(hypothetical)]) {
    if (!known.has(k)) throw new Error(`Unknown assessment: ${k}`);
  }
  for (const k of Object.keys(hypothetical)) {
    if (k in submitted) throw new Error(`Cannot simulate an already-submitted assessment: ${k}`);
  }
}

/** Final course aggregate (unrounded). fill="max" gives the full-marks upper bound. */
export function finalAggregate(
  cfg: CourseConfig, submitted: Marks, hypothetical: Marks = {}, fill: FillPolicy = "none",
): number {
  validate(cfg, submitted, hypothetical);
  let total = 0;
  for (const kind of Object.keys(cfg.componentWeights) as ComponentKind[]) {
    const w = cfg.componentWeights[kind] ?? 0;
    const specs = cfg.assessments.filter((a) => a.component === kind);
    total += w * componentAggregate(specs, submitted, hypothetical, fill);
  }
  return Math.round(total * 1e9) / 1e9;
}

export function scenarioSummary(cfg: CourseConfig, submitted: Marks, hypothetical: Marks = {}) {
  return {
    current: finalAggregate(cfg, submitted),
    withHypothetical: finalAggregate(cfg, submitted, hypothetical),
    maxPotential: finalAggregate(cfg, submitted, hypothetical, "max"),
  };
}
