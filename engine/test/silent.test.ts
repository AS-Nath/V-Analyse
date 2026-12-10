import { describe, expect, it } from "vitest";
import { computeStanding, invNormCdf, mean, popSd, silentCounts, silentScores, theoryOnly } from "../src";

describe("invNormCdf", () => {
  it("matches known quantiles", () => {
    expect(invNormCdf(0.5)).toBeCloseTo(0, 9);
    expect(invNormCdf(0.975)).toBeCloseTo(1.959964, 5);
    expect(invNormCdf(0.8413447)).toBeCloseTo(1, 4);
    expect(invNormCdf(0.001)).toBeCloseTo(-3.090232, 5);
  });
  it("is antisymmetric and monotone, and rejects 0 and 1", () => {
    for (const p of [0.01, 0.1, 0.3, 0.49]) expect(invNormCdf(1 - p)).toBeCloseTo(-invNormCdf(p), 9);
    let prev = -Infinity;
    for (let i = 1; i < 100; i++) { const x = invNormCdf(i / 100); expect(x).toBeGreaterThan(prev); prev = x; }
    expect(() => invNormCdf(0)).toThrow(); expect(() => invNormCdf(1)).toThrow();
  });
});

describe("silentCounts", () => {
  it("splits the non-submitters by the share, and never goes negative", () => {
    expect(silentCounts(20, { classSize: 60, lowShare: 0.25 })).toMatchObject({ silentCount: 40, lowCount: 10, typicalCount: 30 });
    expect(silentCounts(20, { classSize: 10, lowShare: 0.5 })).toMatchObject({ silentCount: 0, lowCount: 0, typicalCount: 0 });
    expect(silentCounts(20, { classSize: 60, lowShare: 7 }).lowCount).toBe(40);       // share is clamped to 0..1
  });
});

describe("silentScores", () => {
  const observed = Array.from({ length: 30 }, (_, i) => 55 + (i % 10) * 3);          // mean ~ 68, tight-ish
  it("produces classSize - observed stand-ins, all inside the scale", () => {
    const m = silentScores(observed, { classSize: 80, lowShare: 0.4 });
    expect(m.synthetic).toHaveLength(50);
    expect(m.synthetic.every((x) => x >= 0 && x <= 100)).toBe(true);
  });
  it("with lowShare 0 the stand-ins resemble the submitters", () => {
    const m = silentScores(observed, { classSize: 100, lowShare: 0 });
    expect(mean(m.synthetic)).toBeCloseTo(mean(observed), 0);
    expect(popSd(m.synthetic)).toBeGreaterThan(0.85 * popSd(observed));
  });
  it("the low group sits well below the submitters", () => {
    const m = silentScores(observed, { classSize: 80, lowShare: 1 });
    expect(mean(m.synthetic)).toBeLessThan(mean(observed) - popSd(observed));
  });
  it("is deterministic, reveals no observed value, and returns nothing when nobody is silent", () => {
    const a = silentScores(observed, { classSize: 80, lowShare: 0.3 }), b = silentScores(observed, { classSize: 80, lowShare: 0.3 });
    expect(a.synthetic).toEqual(b.synthetic);
    expect(a.synthetic.some((x) => observed.includes(x))).toBe(false);
    expect(silentScores(observed, { classSize: 30, lowShare: 1 }).synthetic).toEqual([]);
  });
  it("respects the scale's lower bound", () => {
    const poor = Array.from({ length: 15 }, (_, i) => 5 + i);
    expect(Math.min(...silentScores(poor, { classSize: 60, lowShare: 1 }).synthetic)).toBe(0);
  });
});

describe("computeStanding with a silent-student assumption", () => {
  const cfg = theoryOnly();
  const codes = ["I1", "I2", "I3", "CAT1"];
  const rows = Array.from({ length: 30 }, (_, i) => [5 + (i % 5), 5 + ((i + 1) % 5), 4 + (i % 6), 20 + (i % 15) * 2]);
  const base = { cfg, codes, mode: "relative" as const, minPeers: 10, peerRows: rows };
  const own = Object.fromEntries(codes.map((c, i) => [c, rows[14]![i]!]));
  const get = (silent?: { classSize: number; lowShare: number }, extra: object = {}) => {
    const r = computeStanding({ ...base, own, ...(silent && { silent }), ...extra });
    if (!r.available) throw new Error("unavailable");
    return r;
  };

  it("is unchanged when no assumption is given", () => {
    const r = get();
    expect(r.silent).toBeUndefined(); expect(r.unadjusted).toBeUndefined(); expect(r.modelledN).toBe(r.n);
  });
  it("more silent low students lowers the class mean and cutoffs, and raises your percentile", () => {
    const none = get({ classSize: 60, lowShare: 0 }), some = get({ classSize: 60, lowShare: 0.5 }), most = get({ classSize: 60, lowShare: 1 });
    expect(some.mean).toBeLessThan(none.mean); expect(most.mean).toBeLessThan(some.mean);
    expect(some.boundaries.cutoffs.A).toBeLessThanOrEqual(none.boundaries.cutoffs.A);
    expect(most.boundaries.cutoffs.B).toBeLessThan(none.boundaries.cutoffs.B);
    expect(most.percentile).toBeGreaterThan(none.percentile);
  });
  it("reports real n separately from the modelled population, and the unadjusted numbers", () => {
    const r = get({ classSize: 60, lowShare: 0.5 });
    expect(r.n).toBe(30); expect(r.modelledN).toBe(60);
    expect(r.silent).toMatchObject({ classSize: 60, silentCount: 30, lowCount: 15, typicalCount: 15 });
    expect(r.unadjusted).toEqual({ mean: get().mean, sd: get().sd, percentile: get().percentile, estimatedGrade: get().estimatedGrade });
    expect(JSON.stringify(r)).not.toContain("synthetic");
  });
  it("a class no bigger than the submitters changes nothing", () => {
    const r = get({ classSize: 25, lowShare: 1 });
    expect(r.modelledN).toBe(30); expect(r.mean).toBeCloseTo(get().mean, 9);
  });
  it("still withholds below minPeers: synthetic students never satisfy the privacy threshold", () => {
    const r = computeStanding({ ...base, peerRows: rows.slice(0, 9), own, silent: { classSize: 200, lowShare: 0.5 } });
    expect(r).toMatchObject({ available: false, reason: "too_few_peers", n: 9 });
  });
  it("absolute grading keeps its fixed cutoffs", () => {
    const a = get({ classSize: 60, lowShare: 1 }, { mode: "absolute" }), b = get(undefined, { mode: "absolute" });
    expect(a.boundaries).toEqual(b.boundaries); expect(a.estimatedGrade).toBe(b.estimatedGrade);
  });
});