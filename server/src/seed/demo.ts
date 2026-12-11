import { invNormCdf, mulberry32, type AssessmentSpec, type ComponentKind } from "@cohort/engine";

/**
 * Synthetic classes modelled on two real VIT embedded courses (theory + lab). The point of the demo is the
 * "students who haven't submitted" slider, so the data has to contain the thing the slider corrects for:
 * the students who submit are NOT a random sample of the class. Stronger students are more likely to submit,
 * so the submitted data looks better than the real class, and the slider is what pulls it back.
 *
 * Everything here is deterministic for a given seed, and nothing is a real student's mark.
 */

/** Share of the course grade that comes from the theory part. 0.75 = a 3:1 embedded course. Flip to 0.5 for 1:1. */
export const THEORY_SHARE = 0.75;

export interface ModelledAssessment extends AssessmentSpec {
  /** Average score as a fraction of maxMark, before calibration. */
  mean: number;
  /** Spread of that score as a fraction of maxMark, before calibration. */
  sd: number;
  /** How strongly the score follows overall ability (0 = pure luck, 1 = perfectly consistent). */
  rho: number;
  /** Marks are given in multiples of this. */
  step: number;
}

export interface CourseProfile {
  courseCode: string;
  courseTitle: string;
  facultyName: string;
  slot: string;
  /** Students in the real class. The viewer counts as one of them, so we seed this minus one. */
  classStrength: number;
  assessments: ModelledAssessment[];
  /** Shift and scale applied to the theory scores so the whole-course aggregate lands on the real mean/SD. */
  calibration: { shift: number; scale: number };
  /** Makes the weak tail longer than the strong one (1 = symmetric). Real marks are capped at 100, so they skew left. */
  lowTailStretch: number;
  /** The real class's published numbers, kept so the tests can check the seed against them. */
  real: { mean: number; sd: number; cutoffs: { S: number; A: number; B: number; C: number; D: number; E: number } };
  /** Seed chosen so this particular sample lands very close to the real mean and SD. */
  seed: number;
}

type Row = [code: string, maxMark: number, weight: number, mean: number, sd: number, rho: number, step: number];
const rows = (component: ComponentKind, r: Row[]): ModelledAssessment[] =>
  r.map(([code, maxMark, weight, mean, sd, rho, step]) => ({ code, component, maxMark, weight, mean, sd, rho, step }));

/** Same structure as the engine's THEORY template: case study, two quizzes, two CATs, FAT. */
const theoryRows = (m: { case: number; q1: number; q2: number; cat1: number; cat2: number; fat: number }, fatSd: number) =>
  rows("theory", [
    ["I1", 10, 10, m.case, 0.09, 0.30, 0.5],
    ["I2", 10, 10, m.q1, 0.17, 0.50, 0.5],
    ["I3", 10, 10, m.q2, 0.15, 0.50, 0.5],
    ["CAT1", 50, 15, m.cat1, 0.14, 0.65, 0.5],
    ["CAT2", 50, 15, m.cat2, 0.14, 0.65, 0.5],
    ["FAT", 100, 40, m.fat, fatSd, 0.80, 1],
  ]);

/** OS: a strict evaluator, so a tight class (mean 74.57, SD 6.11) with a low S cutoff. */
export const OS: CourseProfile = {
  courseCode: "DEMOOS", courseTitle: "Operating Systems (synthetic data, tight class)", facultyName: "Demo Faculty A", slot: "A1+TA1",
  classStrength: 70,
  assessments: [
    ...theoryRows({ case: 0.9, q1: 0.72, q2: 0.78, cat1: 0.66, cat2: 0.68, fat: 0.6 }, 0.13),
    ...rows("lab", [
      ["LAB1", 10, 10, 0.96, 0.07, 0.35, 0.5], ["LAB2", 10, 10, 0.97, 0.06, 0.35, 0.5],
      ["LAB3", 10, 10, 0.97, 0.06, 0.35, 0.5], ["LAB4", 10, 10, 0.97, 0.06, 0.35, 0.5],
      ["LAB5", 20, 20, 0.95, 0.08, 0.35, 0.5], ["LABFAT", 50, 40, 0.91, 0.08, 0.40, 1],
    ]),
  ],
  calibration: { shift: -0.0023, scale: 0.8067 }, lowTailStretch: 1.0,
  real: { mean: 74.57, sd: 6.11, cutoffs: { S: 84, A: 78, B: 72, C: 68, D: 65, E: 50 } },
  seed: 9,
};

/** OOP: a lenient evaluator, so a wide, top-heavy class (mean 73.75, SD 13.29) with a high S cutoff. */
export const OOP: CourseProfile = {
  courseCode: "DEMOOOP", courseTitle: "Object-Oriented Programming (synthetic data, wide class)", facultyName: "Demo Faculty B", slot: "B1+TB1",
  classStrength: 70,
  assessments: [
    ...theoryRows({ case: 0.9, q1: 0.84, q2: 0.89, cat1: 0.78, cat2: 0.8, fat: 0.6 }, 0.2),
    ...rows("lab", [
      ["LAB1", 10, 10, 0.97, 0.05, 0.35, 0.5], ["LAB2", 10, 10, 0.97, 0.05, 0.35, 0.5], ["LAB3", 10, 10, 0.97, 0.05, 0.35, 0.5],
      ["LAB4", 10, 10, 0.96, 0.06, 0.35, 0.5], ["LAB5", 10, 10, 0.96, 0.06, 0.35, 0.5], ["LAB6", 10, 10, 0.97, 0.05, 0.35, 0.5],
      ["LABFAT", 50, 40, 0.94, 0.07, 0.40, 1],
    ]),
  ],
  calibration: { shift: -0.0353, scale: 1.4121 }, lowTailStretch: 1.25,
  real: { mean: 73.75, sd: 13.29, cutoffs: { S: 93, A: 80, B: 67, C: 60, D: 54, E: 47 } },
  seed: 1,
};

export const PROFILES: CourseProfile[] = [OS, OOP];

export const componentWeights = (): { theory: number; lab: number } => ({ theory: THEORY_SHARE, lab: 1 - THEORY_SHARE });
export const specsOf = (p: CourseProfile): AssessmentSpec[] =>
  p.assessments.map(({ code, component, maxMark, weight }) => ({ code, component, maxMark, weight }));

/** The two final exams: still in the future at the "mid-semester" point. */
export const isFinalExam = (code: string) => code === "FAT" || code === "LABFAT";

export type Kind = "silent" | "full" | "late";
export interface DemoStudent {
  /** Overall ability, in SDs from the class mean. Never stored; used only to explain and test the data. */
  ability: number;
  /** What this student actually scored on everything, including assessments not held yet. */
  truth: Record<string, number>;
  /** What they have entered on the site. Empty for students who haven't submitted anything. */
  entered: Record<string, number>;
  kind: Kind;
}

export interface GenerateOptions {
  /** Students to create. Defaults to the real class strength minus one, leaving a seat for whoever opens the demo. */
  students?: number;
  seed?: number;
  /** "midterm" leaves both final exams empty so there is something left to simulate; "complete" fills everything. */
  through?: "midterm" | "complete";
  /** Overall share of the class that submits anything. Default 0.6. */
  submitRate?: number;
  /** How strongly submitting depends on ability (logistic slope per SD). 0 = random. Default 0.9. */
  selfSelection?: number;
  /** Share of submitters who joined late and skipped the case study and quizzes. Default 0.15. */
  lateShare?: number;
}

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

/** Marks for one student on every assessment, from their ability plus per-assessment noise. */
function scoreStudent(p: CourseProfile, ability: number, normal: () => number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of p.assessments) {
    const isTheory = a.component === "theory";
    const mean = a.mean + (isTheory ? p.calibration.shift : 0);
    const sd = a.sd * (isTheory ? p.calibration.scale : 1);
    const pct = clamp(mean + sd * (a.rho * ability + Math.sqrt(1 - a.rho * a.rho) * normal()), 0, 1);
    out[a.code] = clamp(Math.round((pct * a.maxMark) / a.step) * a.step, 0, a.maxMark);
  }
  return out;
}

export function generateClass(p: CourseProfile, opts: GenerateOptions = {}): DemoStudent[] {
  const n = opts.students ?? p.classStrength - 1;
  const through = opts.through ?? "midterm";
  const submitRate = opts.submitRate ?? 0.6;
  const slope = opts.selfSelection ?? 0.9;
  const lateShare = opts.lateShare ?? 0.15;

  const rand = mulberry32(opts.seed ?? p.seed);
  const normal = () => { let u = 0; while (u === 0) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };

  // Evenly spaced quantiles, shuffled: the class has a clean bell shape whatever the seed, and the seed only decides who is who.
  const z = Array.from({ length: n }, (_, i) => invNormCdf((i + 0.5) / n));
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [z[i], z[j]] = [z[j]!, z[i]!]; }
  const ability = z.map((v) => (v < 0 ? v * p.lowTailStretch : v));

  // Intercept that makes the average submit probability equal submitRate for this slope.
  let lo = -8, hi = 8;
  const meanP = (b0: number) => ability.reduce((s, a) => s + 1 / (1 + Math.exp(-(b0 + slope * a))), 0) / n;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (meanP(mid) < submitRate) lo = mid; else hi = mid; }
  const b0 = (lo + hi) / 2;

  const held = (code: string) => through === "complete" || !isFinalExam(code);
  const early = new Set(["I1", "I2", "I3"]);
  return ability.map((a) => {
    const truth = scoreStudent(p, a, normal);
    const submits = rand() < 1 / (1 + Math.exp(-(b0 + slope * a)));
    const late = submits && rand() < lateShare;
    const kind: Kind = !submits ? "silent" : late ? "late" : "full";
    const entered: Record<string, number> = {};
    if (kind !== "silent") for (const [code, v] of Object.entries(truth)) if (held(code) && !(kind === "late" && early.has(code))) entered[code] = v;
    return { ability: a, truth, entered, kind };
  });
}