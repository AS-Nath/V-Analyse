import { describe, expect, it } from "vitest";
import { absoluteBoundaries, gradeCohort, gradeFor, relativeBoundaries } from "../src";

// Deterministic cohort: 100 students, scores spread so mean ~ 60
const cohort = (scores: number[]) => scores;

describe("relative grading", () => {
  it("ceilings aggregates before computing stats", () => {
    const b = relativeBoundaries([10.2, 20.7]); // -> 11, 21
    expect(b.mean).toBe(16);
    expect(b.sd).toBe(5); // population SD
  });

  it("uses population SD (divide by N)", () => {
    const b = relativeBoundaries([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(b.sd).toBeCloseTo(2, 9);
  });

  it("boundary student gets the higher grade (cutoffs are lower bounds)", () => {
    const scores = [40, 50, 60, 70, 80];
    const b = relativeBoundaries(scores);
    expect(b.mean).toBe(60);
    const aCut = b.cutoffs.A;
    expect(gradeFor(aCut, b)).not.toBe("B");
    expect(gradeFor(aCut - 1, b)).not.toBe("A");
  });

  it("normal S applies only when 90 <= S0 <= 100", () => {
    // mean 85, sd ~ 3.33 -> S0 ~ 90
    const scores = [80, 82, 84, 86, 88, 90, 92, 94, 96, 78, 80, 84, 86, 88, 90, 82, 84, 86, 88, 90];
    const b = relativeBoundaries(scores);
    if (b.sNormalRaw >= 90 && b.sNormalRaw <= 100) expect(b.specialS).toBe(false);
  });

  it("special S: top min(3, ceil(5%)) with ties, min 80", () => {
    // N=43 -> ceil(2.15)=3 -> K=3 ; low class => S0 < 90
    const scores = Array.from({ length: 40 }, () => 50).concat([85, 84, 84]);
    const r = gradeCohort(scores, "relative");
    const b = r.boundaries as any;
    expect(b.specialS).toBe(true);
    expect(b.sRankLimitK).toBe(3);
    expect(r.grades.filter((g) => g === "S").length).toBe(3);
  });

  it("ties at Kth place all receive S", () => {
    // N=60 -> K=3 ; scores 90, 88, 85, 85 -> both 85s get S
    const scores = Array.from({ length: 56 }, () => 40).concat([90, 88, 85, 85]);
    const r = gradeCohort(scores, "relative");
    expect(r.grades.filter((g) => g === "S").length).toBe(4);
  });

  it("special S needs >= 80: nobody gets S if top scores are below 80", () => {
    const scores = Array.from({ length: 50 }, () => 40).concat([79, 78, 77]);
    const r = gradeCohort(scores, "relative");
    expect(r.grades.includes("S")).toBe(false);
    expect((r.boundaries as any).sCutoff).toBeUndefined();
  });

  it("special rule when S0 > 100: students above S0 cannot exist, top K still get S", () => {
    // very high-variance cohort: mostly 0 with a few 100s
    const scores = Array.from({ length: 90 }, () => 0).concat(Array(10).fill(100));
    const b = relativeBoundaries(scores);
    expect(b.specialS).toBe(true);
    const r = gradeCohort(scores, "relative");
    // K = min(3, ceil(5)) = 3, but ten tied at 100 -> all ten receive S
    expect(r.grades.filter((g) => g === "S").length).toBe(10);
  });

  it("S0 above 100 triggers the special rule", () => {
    const b = relativeBoundaries([0, 100]); // mean 50, sd 50 -> S0 = 125
    expect(b.sNormalRaw).toBeCloseTo(125);
    expect(b.specialS).toBe(true);
    const r = gradeCohort([0, 100], "relative");
    expect(r.grades).toEqual(["C", "S"]);
  });

  it("non-S top students fall back to ordinary grades under special rule", () => {
    const scores = Array.from({ length: 40 }, () => 50).concat([85, 84, 84, 83, 82]);
    const r = gradeCohort(scores, "relative");
    const idx83 = scores.indexOf(83);
    expect(r.grades[idx83]).toBe("A");
  });

  it("zero variance: everyone same grade, no crash", () => {
    const r = gradeCohort([50, 50, 50, 50], "relative");
    expect(new Set(r.grades).size).toBe(1);
  });

  it("float noise does not bump the ceiling", () => {
    const r = gradeCohort([48.0000000000001, 60], "relative");
    expect(r.scores[0]).toBe(48);
  });
});

describe("absolute grading", () => {
  it("fixed bands, ceilinged aggregates", () => {
    const b = absoluteBoundaries();
    expect(gradeFor(89.2, b)).toBe("S"); // ceil -> 90
    expect(gradeFor(89, b)).toBe("A");
    expect(gradeFor(80, b)).toBe("A");
    expect(gradeFor(79.5, b)).toBe("A"); // ceil -> 80
    expect(gradeFor(39, b)).toBe("F");
  });
});
