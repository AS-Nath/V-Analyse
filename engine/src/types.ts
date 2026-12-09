export type Grade = "S" | "A" | "B" | "C" | "D" | "E" | "F";
export type ComponentKind = "theory" | "lab";

export interface AssessmentSpec {
  code: string;          // "I1", "CAT1", "FAT", "LAB3" ...
  component: ComponentKind;
  maxMark: number;       // raw maximum
  weight: number;        // points contributed to the component aggregate (component totals 100)
}

export interface CourseConfig {
  assessments: AssessmentSpec[];
  /** Fractions summing to 1. Theory-only: {theory:1}. Embedded 3:1 -> {theory:.75, lab:.25}. */
  componentWeights: Partial<Record<ComponentKind, number>>;
}

/** Raw marks keyed by assessment code. A missing key means "not available", NEVER zero. */
export type Marks = Record<string, number>;

export interface RelativeBoundaries {
  mode: "relative";
  n: number;
  mean: number;
  sd: number;               // population SD
  cutoffs: { A: number; B: number; C: number; D: number; E: number };
  sNormalRaw: number;       // S0 = mean + 1.5 sd
  specialS: boolean;
  /** Integer score a student needs for S (undefined if nobody can get S). */
  sCutoff: number | undefined;
  sEligibleCount: number;
  sRankLimitK?: number;
}

export interface AbsoluteBoundaries {
  mode: "absolute";
  cutoffs: { S: number; A: number; B: number; C: number; D: number; E: number };
}
export type Boundaries = RelativeBoundaries | AbsoluteBoundaries;

export interface GradingResult {
  boundaries: Boundaries;
  /** Parallel to the (ceilinged) input scores. */
  scores: number[];
  grades: Grade[];
}
