import { describe, expect, it } from "vitest";
import { columnStats, computeStanding, coveredWeight, theoryOnly, embedded } from "../src";

const cfg = theoryOnly();
// 12 students, all with I1..I3 + CAT1. Raw marks: I1,I2,I3 /10 ; CAT1 /50
const rows = Array.from({ length: 12 }, (_, i) => [5 + (i % 5), 5 + ((i + 1) % 5), 4 + (i % 6), 20 + i * 2]);
const codes = ["I1", "I2", "I3", "CAT1"];
const base = { cfg, codes, mode: "relative" as const, minPeers: 10 };
const own = (r: number[]) => Object.fromEntries(codes.map((c, i) => [c, r[i]!]));

describe("coveredWeight", () => {
  it("sums the weights of the chosen assessments", () => expect(coveredWeight(cfg, codes)).toBeCloseTo(45, 9));
  it("applies component weights for embedded courses", () => {
    expect(coveredWeight(embedded("3:1"), ["I1", "LAB1"])).toBeCloseTo(0.75 * 10 + 0.25 * 10, 9);
  });
});

describe("computeStanding", () => {
  it("withholds everything below the minimum peer count", () => {
    const r = computeStanding({ ...base, own: own(rows[0]!), peerRows: rows.slice(0, 9) });
    expect(r).toEqual({ available: false, reason: "too_few_peers", n: 9, minPeers: 10 });
  });
  it("reports no_marks when the caller has entered nothing", () => {
    expect(computeStanding({ ...base, codes: [], own: {}, peerRows: rows })).toMatchObject({ available: false, reason: "no_marks" });
  });
  it("scales to the covered weight so a perfect partial score is 100", () => {
    const perfect = [10, 10, 10, 50];
    const r = computeStanding({ ...base, own: own(perfect), peerRows: [...rows, perfect] });
    expect(r.available && r.yourScaled).toBeCloseTo(100, 9);
  });
  it("percentile is high for the top student and low for the bottom one, z-score has the right sign", () => {
    const top = rows[11]!, bottom = rows[0]!;
    const t = computeStanding({ ...base, own: own(top), peerRows: rows });
    const b = computeStanding({ ...base, own: own(bottom), peerRows: rows });
    if (!t.available || !b.available) throw new Error("unavailable");
    expect(t.percentile).toBeGreaterThan(b.percentile);
    expect(t.zScore!).toBeGreaterThan(0); expect(b.zScore!).toBeLessThan(0);
    expect(t.n).toBe(12); expect(t.confidence).toBe("low");
  });
  it("ties are counted half: identical students sit at the 50th percentile", () => {
    const same = Array.from({ length: 10 }, () => [8, 8, 8, 40]);
    const r = computeStanding({ ...base, own: own(same[0]!), peerRows: same });
    if (!r.available) throw new Error("unavailable");
    expect(r.percentile).toBe(50); expect(r.zScore).toBeNull(); expect(r.sd).toBe(0);
  });
  it("absolute mode grades on the configured cutoffs, not the class", () => {
    const r = computeStanding({ ...base, mode: "absolute", own: own([10, 10, 10, 50]), peerRows: [...rows, [10, 10, 10, 50]] });
    if (!r.available) throw new Error("unavailable");
    expect(r.estimatedGrade).toBe("S");
  });
  it("does not mutate or expose peer rows in the result", () => {
    const r = computeStanding({ ...base, own: own(rows[3]!), peerRows: rows });
    expect(JSON.stringify(r)).not.toMatch(/peerRows/);
  });
});

describe("columnStats", () => {
  it("withholds below the threshold and gives percent stats above it", () => {
    expect(columnStats("CAT1", 50, [40, 30], 10)).toEqual({ code: "CAT1", available: false, n: 2 });
    const s = columnStats("CAT1", 50, Array.from({ length: 10 }, (_, i) => 20 + i), 10, 40);
    expect(s).toMatchObject({ available: true, n: 10, mean: 24.5, classMeanPercent: 49, yourPercent: 80 });
  });
});
