import { describe, expect, it } from "vitest";
import { embedded, finalAggregate, scenarioSummary, theoryOnly, labOnly } from "../src";

const sub = { I1: 8, I2: 9, I3: 7, CAT1: 42 };

describe("aggregation", () => {
  it("current standing matches the dashboard example (36.6)", () => {
    expect(finalAggregate(theoryOnly(), sub)).toBeCloseTo(36.6, 9);
  });
  it("max potential = 91.6 and what-if CAT2 40/50 adds 12", () => {
    const s = scenarioSummary(theoryOnly(), sub, { CAT2: 40 });
    expect(s.current).toBeCloseTo(36.6);
    expect(s.withHypothetical).toBeCloseTo(48.6);
    expect(s.maxPotential).toBeCloseTo(88.6);
    expect(scenarioSummary(theoryOnly(), sub).maxPotential).toBeCloseTo(91.6);
  });
  it("rejects overriding submitted marks, unknown codes, out-of-range", () => {
    expect(() => finalAggregate(theoryOnly(), sub, { CAT1: 50 })).toThrow();
    expect(() => finalAggregate(theoryOnly(), { XYZ: 1 })).toThrow();
    expect(() => finalAggregate(theoryOnly(), {}, { CAT2: 51 })).toThrow();
  });
  it("embedded 3:1 and 1:1 combine components", () => {
    const m = { I1: 10, I2: 10, I3: 10, CAT1: 50, CAT2: 50, FAT: 100, ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`LAB${i + 1}`, 5])) };
    expect(finalAggregate(embedded("3:1"), m)).toBeCloseTo(0.75 * 100 + 0.25 * 50);
    expect(finalAggregate(embedded("1:1"), m)).toBeCloseTo(75);
  });
  it("lab-only max is 100 and 37/50 CAT keeps 11.1 precision", () => {
    expect(finalAggregate(labOnly(), {}, {}, "max")).toBeCloseTo(100);
    expect(finalAggregate(theoryOnly(), { CAT1: 37 })).toBeCloseTo(11.1);
  });
});
