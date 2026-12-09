import type { AssessmentSpec, CourseConfig } from "./types";

export const THEORY: AssessmentSpec[] = [
  { code: "I1", component: "theory", maxMark: 10, weight: 10 },
  { code: "I2", component: "theory", maxMark: 10, weight: 10 },
  { code: "I3", component: "theory", maxMark: 10, weight: 10 },
  { code: "CAT1", component: "theory", maxMark: 50, weight: 15 },
  { code: "CAT2", component: "theory", maxMark: 50, weight: 15 },
  { code: "FAT", component: "theory", maxMark: 100, weight: 40 },
];

export const LAB: AssessmentSpec[] = Array.from({ length: 10 }, (_, i) => ({
  code: `LAB${i + 1}`, component: "lab" as const, maxMark: 10, weight: 10,
}));

export const theoryOnly = (): CourseConfig => ({ assessments: THEORY, componentWeights: { theory: 1 } });
export const labOnly = (): CourseConfig => ({ assessments: LAB, componentWeights: { lab: 1 } });
export const embedded = (ratio: "3:1" | "1:1"): CourseConfig => ({
  assessments: [...THEORY, ...LAB],
  componentWeights: ratio === "3:1" ? { theory: 0.75, lab: 0.25 } : { theory: 0.5, lab: 0.5 },
});
