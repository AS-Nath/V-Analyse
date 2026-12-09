import { describe, expect, it } from "vitest";
import { demoStudents } from "../src/seed/demo.ts";

const specs = [{ code: "I1", maxMark: 10, coverage: 1 }, { code: "CAT1", maxMark: 50, coverage: 0.5 }];
describe("demoStudents", () => {
  it("is deterministic per seed", () => {
    expect(demoStudents(20, specs, 1)).toEqual(demoStudents(20, specs, 1));
    expect(demoStudents(20, specs, 1)).not.toEqual(demoStudents(20, specs, 2));
  });
  it("keeps every mark within 0..max and on half-mark steps", () => {
    for (const s of demoStudents(200, specs)) for (const [c, v] of Object.entries(s)) {
      const max = c === "I1" ? 10 : 50;
      expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(max); expect((v * 2) % 1).toBe(0);
    }
  });
  it("respects coverage and never invents assessments", () => {
    const xs = demoStudents(400, specs);
    expect(xs.every((s) => "I1" in s)).toBe(true);
    const share = xs.filter((s) => "CAT1" in s).length / xs.length;
    expect(share).toBeGreaterThan(0.4); expect(share).toBeLessThan(0.6);
    expect(xs.every((s) => Object.keys(s).every((k) => ["I1", "CAT1"].includes(k)))).toBe(true);
  });
  it("marks are correlated across assessments (a strong student stays strong)", () => {
    const xs = demoStudents(600, [{ code: "A", maxMark: 100, coverage: 1 }, { code: "B", maxMark: 100, coverage: 1 }]);
    const a = xs.map((s) => s.A!), b = xs.map((s) => s.B!);
    const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length;
    const cov = a.reduce((s, v, i) => s + (v - ma) * (b[i]! - mb), 0);
    const r = cov / Math.sqrt(a.reduce((s, v) => s + (v - ma) ** 2, 0) * b.reduce((s, v) => s + (v - mb) ** 2, 0));
    expect(r).toBeGreaterThan(0.6);
  });
});
