import { describe, expect, it } from "vitest";
import { gradeCohort, simulate, GRADE_ORDER, type SimulationInput } from "../src";

// 30 peers with banked points spread 15..44 (banked + 55 remaining never exceeds 100), z-scores consistent with that spread.
const peerBanked = Array.from({ length: 30 }, (_, i) => 15 + i);
const m = peerBanked.reduce((a, b) => a + b, 0) / peerBanked.length, sd = Math.sqrt(peerBanked.reduce((a, b) => a + (b - m) ** 2, 0) / peerBanked.length);
const peerZ = peerBanked.map((b) => (b - m) / sd);
const remaining = [{ code: "CAT2", fullPoints: 15, mu: 0.6, sigma: 0.15 }, { code: "FAT", fullPoints: 40, mu: 0.6, sigma: 0.15 }];
const base: SimulationInput = { peerBanked, peerZ, own: { banked: 30, z: 0.1 }, remaining, mode: "relative", rho: 0.6, runs: 1500, seed: 7 };

describe("simulate", () => {
  it("probabilities sum to 1 and atLeast is cumulative", () => {
    const r = simulate(base);
    expect(GRADE_ORDER.reduce((a, g) => a + r.gradeProbabilities[g], 0)).toBeCloseTo(1, 9);
    expect(r.atLeast.F).toBeCloseTo(1, 9);
    expect(r.atLeast.S).toBeCloseTo(r.gradeProbabilities.S, 9);
  });
  it("is reproducible for a seed and differs across seeds", () => {
    expect(simulate(base)).toEqual(simulate(base));
    expect(simulate({ ...base, seed: 8 }).yourFinal.p50).not.toBe(simulate(base).yourFinal.p50);
  });
  it("a strong student is far more likely to get a high grade than a weak one", () => {
    const strong = simulate({ ...base, own: { banked: 44, z: 1.8 } });
    const weak = simulate({ ...base, own: { banked: 15, z: -1.8 } });
    expect(strong.atLeast.A).toBeGreaterThan(0.6);
    expect(weak.atLeast.A).toBeLessThan(0.1);
    expect(strong.yourFinal.p50).toBeGreaterThan(weak.yourFinal.p50);
  });
  it("with nothing remaining it reproduces the deterministic grade exactly", () => {
    const own = { banked: 35, z: 0.5 };
    const r = simulate({ ...base, remaining: [], own, runs: 50 });
    const g = gradeCohort([...peerBanked, own.banked], "relative");
    const expected = g.grades[g.grades.length - 1]!;
    expect(r.gradeProbabilities[expected]).toBe(1);
    expect(r.cutoffs.A!.p10).toBe(r.cutoffs.A!.p90);                    // no uncertainty left
  });
  it("cutoffs move between runs when the future is uncertain", () => {
    const r = simulate(base);
    expect(r.cutoffs.A!.p90).toBeGreaterThan(r.cutoffs.A!.p10);
  });
  it("absolute mode uses fixed cutoffs", () => {
    const r = simulate({ ...base, mode: "absolute", own: { banked: 40, z: 1 }, runs: 300 });
    expect(r.cutoffs.A).toMatchObject({ p10: 80, p50: 80, p90: 80 });
    expect(r.yourFinal.p90).toBeLessThanOrEqual(100);
  });
  it("an optimistic personal expectation raises the final score", () => {
    const lo = simulate({ ...base, own: { ...base.own, expectedPercent: 0.4 } });
    const hi = simulate({ ...base, own: { ...base.own, expectedPercent: 0.9 } });
    expect(hi.yourFinal.p50).toBeGreaterThan(lo.yourFinal.p50 + 10);
  });
  it("higher correlation keeps the ranking more stable", () => {
    const own = { banked: 43, z: 1.6 };
    const spread = (rho: number) => { const r = simulate({ ...base, own, rho }); return r.atLeast.A; };
    expect(spread(0.95)).toBeGreaterThanOrEqual(spread(0.0) - 0.05);
  });
  it("validates inputs", () => {
    expect(() => simulate({ ...base, rho: 1.5 })).toThrow(RangeError);
    expect(() => simulate({ ...base, peerZ: [0] })).toThrow();
  });
});
