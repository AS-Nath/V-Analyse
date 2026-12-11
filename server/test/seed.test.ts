import { describe, expect, it } from "vitest";
import { ceilSafe, computeStanding, coveredWeight, finalAggregate, mean, popSd, relativeBoundaries } from "@cohort/engine";
import { OOP, OS, PROFILES, componentWeights, generateClass, isFinalExam, specsOf, type CourseProfile } from "../src/seed/demo.ts";

const cfgOf = (p: CourseProfile) => ({ assessments: specsOf(p), componentWeights: componentWeights() });
const finals = (p: CourseProfile) => generateClass(p, { through: "complete" }).map((s) => finalAggregate(cfgOf(p), s.truth));

describe.each(PROFILES)("$courseCode", (p) => {
  it("is deterministic per seed", () => {
    expect(generateClass(p)).toEqual(generateClass(p));
    expect(generateClass(p, { seed: 1000 })).not.toEqual(generateClass(p, { seed: 1001 }));
  });

  it("keeps every mark within 0..max and on the assessment's step", () => {
    for (const s of generateClass(p, { through: "complete", students: 300 })) for (const a of p.assessments) {
      const v = s.truth[a.code]!;
      expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(a.maxMark);
      expect(Math.abs(v / a.step - Math.round(v / a.step))).toBeLessThan(1e-9);
    }
  });

  it("each component's weights add up to 100", () => {
    for (const kind of ["theory", "lab"] as const) expect(p.assessments.filter((a) => a.component === kind).reduce((s, a) => s + a.weight, 0)).toBe(100);
  });

  it("seeds one fewer student than the real class, leaving a seat for whoever opens the demo", () => {
    expect(generateClass(p)).toHaveLength(p.classStrength - 1);
  });

  it("final aggregates match the real class's mean and SD", () => {
    const scores = finals(p).map(ceilSafe);
    expect(Math.abs(mean(scores) - p.real.mean)).toBeLessThan(0.1);
    expect(Math.abs(popSd(scores) - p.real.sd)).toBeLessThan(0.1);
  });

  it("grade cutoffs land within a point of the real ones (S, A, B, C, D)", () => {
    // The engine ceilings cutoffs where VIT's published numbers look rounded to nearest, hence 1 point of slack. E is skipped: the OS class's real E (50) isn't mean - 2 SD.
    const b = relativeBoundaries(finals(p));
    for (const g of ["A", "B", "C", "D"] as const) expect(Math.abs(b.cutoffs[g] - p.real.cutoffs[g])).toBeLessThanOrEqual(1);
    expect(Math.abs(b.sCutoff! - p.real.cutoffs.S)).toBeLessThanOrEqual(1);
  });

  it("midterm leaves both final exams empty; complete fills them for everyone who submits", () => {
    const mid = generateClass(p), full = generateClass(p, { through: "complete" });
    expect(mid.every((s) => Object.keys(s.entered).every((c) => !isFinalExam(c)))).toBe(true);
    expect(full.filter((s) => s.kind !== "silent").every((s) => "FAT" in s.entered && "LABFAT" in s.entered)).toBe(true);
    expect(mid.filter((s) => s.kind === "silent").every((s) => Object.keys(s.entered).length === 0)).toBe(true);
  });

  it("only part of the class submits, and the submitters skew stronger than the silent students", () => {
    const xs = generateClass(p);
    const sub = xs.filter((s) => s.kind !== "silent"), silent = xs.filter((s) => s.kind === "silent");
    expect(sub.length / xs.length).toBeGreaterThan(0.45); expect(sub.length / xs.length).toBeLessThan(0.75);
    expect(mean(sub.map((s) => s.ability))).toBeGreaterThan(mean(silent.map((s) => s.ability)) + 0.5);
  });

  it("enough students enter everything through CAT2 for class statistics to be shown (MIN_PEERS = 10)", () => {
    const codes = p.assessments.filter((a) => !isFinalExam(a.code)).map((a) => a.code);
    expect(generateClass(p).filter((s) => codes.every((c) => c in s.entered)).length).toBeGreaterThanOrEqual(25);
  });
});

describe("the slider demo", () => {
  // A viewer who has entered the five theory assessments held so far.
  const viewer: Record<string, Record<string, number>> = {
    DEMOOS: { I1: 10, I2: 7, I3: 9, CAT1: 40, CAT2: 41 },
    DEMOOOP: { I1: 9, I2: 8.5, I3: 9, CAT1: 45, CAT2: 46 },
  };
  it.each([OS, OOP])("$courseCode: unadjusted stats flatter the class, and a middling slider setting recovers the truth", (p) => {
    const cfg = cfgOf(p), own = viewer[p.courseCode]!, codes = Object.keys(own);
    const cls = generateClass(p);
    const peerRows = [...cls.filter((s) => codes.every((c) => c in s.entered)).map((s) => codes.map((c) => s.entered[c]!)), codes.map((c) => own[c]!)];
    const cov = coveredWeight(cfg, codes);
    const truth = mean(cls.map((s) => (finalAggregate(cfg, Object.fromEntries(codes.map((c) => [c, s.truth[c]!]))) / cov) * 100));

    const at = (lowShare: number) => computeStanding({ cfg, codes, own, peerRows, mode: "relative", minPeers: 10, ...(lowShare > 0 && { silent: { classSize: p.classStrength, lowShare } }) });
    const base = at(0); if (!base.available) throw new Error("withheld");
    expect(base.mean).toBeGreaterThan(truth + 1.5);                       // submitters look better than the real class

    const errs = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((q) => { const r = at(q); if (!r.available) throw new Error("withheld"); return Math.abs(r.mean - truth); });
    expect(Math.min(...errs)).toBeLessThan(0.6);                          // some setting in that range gets within 0.6 points of the truth
    const hi = at(1); if (!hi.available) throw new Error("withheld");
    expect(hi.mean).toBeLessThan(base.mean - 3);                          // and the slider moves the numbers a lot
  });
});