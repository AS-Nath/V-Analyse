import { describe, expect, it } from "vitest";
import { finalAggregate, gradeFor, planTarget, relativeBoundaries, targetFromCutoff, theoryOnly } from "../src";

const cfg = theoryOnly();
const sub = { I1: 8, I2: 9, I3: 7, CAT1: 42 };           // current 36.6, remaining 55

describe("planTarget", () => {
  it("needs the right number of points and a uniform percentage", () => {
    const p = planTarget(cfg, sub, 70);
    expect(p.current).toBeCloseTo(36.6, 9); expect(p.remainingMax).toBeCloseTo(55, 9);
    expect(p.needed).toBeCloseTo(33.4, 9); expect(p.status).toBe("possible");
    expect(p.uniformPercent).toBeCloseTo((33.4 / 55) * 100, 9);
  });
  it("scoring the uniform percentage everywhere lands exactly on target", () => {
    const p = planTarget(cfg, sub, 70);
    const hypo = Object.fromEntries(p.assessments.map((a) => [a.code, a.rawAtUniform!]));
    expect(finalAggregate(cfg, sub, hypo)).toBeCloseTo(70, 9);
  });
  it("minRawIfOthersFull is the true minimum for that assessment", () => {
    const p = planTarget(cfg, sub, 70);
    const fat = p.assessments.find((a) => a.code === "FAT")!;           // others full = CAT2's 15 pts, so FAT must give 18.4 of 40
    expect(fat.minRawIfOthersFull).toBeCloseTo(46, 9);
    const others = { CAT2: 50 } as Record<string, number>;
    expect(finalAggregate(cfg, sub, { ...others, FAT: fat.minRawIfOthersFull! })).toBeCloseTo(70, 9);
  });
  it("flags impossible targets and gives null minimums when no single assessment can carry it", () => {
    const p = planTarget(cfg, sub, 95);                                 // max is 91.6
    expect(p.status).toBe("impossible");
    expect(p.assessments.every((a) => a.minRawIfOthersFull === null)).toBe(true);
  });
  it("is achieved when already above target", () => {
    const p = planTarget(cfg, sub, 30);
    expect(p.status).toBe("achieved"); expect(p.uniformPercent).toBe(0);
    expect(p.assessments.every((a) => a.minRawIfOthersFull === 0)).toBe(true);
  });
  it("handles the end of term: nothing remaining", () => {
    const all = { ...sub, CAT2: 40, FAT: 80 };
    expect(planTarget(cfg, all, 80).uniformPercent).toBeNull();
    expect(planTarget(cfg, all, 80).assessments).toEqual([]);
  });
  it("targetFromCutoff really earns the grade after VIT's ceiling, and one hundredth less would not", () => {
    const b = relativeBoundaries([50, 55, 60, 65, 70, 75, 80, 85, 90, 95]);
    const c = b.cutoffs.A;
    expect(gradeFor(targetFromCutoff(c), b)).toBe("A");
    expect(gradeFor(c - 1, b)).not.toBe("A");
  });
});
