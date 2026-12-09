import { mulberry32 } from "@cohort/engine";

export interface DemoSpec { code: string; maxMark: number; /** chance a student has entered it (0..1) */ coverage: number }

/**
 * Synthetic class for local development: each student has a latent ability, and every mark is that ability plus noise,
 * so results are correlated across assessments like real ones. Deterministic for a given seed.
 */
export function demoStudents(n: number, specs: DemoSpec[], seed = 2026): Record<string, number>[] {
  const rand = mulberry32(seed);
  const normal = () => { let u = 0; while (u === 0) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };
  return Array.from({ length: n }, () => {
    const ability = 0.62 + 0.15 * normal();
    const marks: Record<string, number> = {};
    for (const s of specs) {
      if (rand() > s.coverage) continue;
      const pct = Math.min(1, Math.max(0, ability + 0.08 * normal()));
      marks[s.code] = Math.round(pct * s.maxMark * 2) / 2;          // half-mark resolution
    }
    return marks;
  });
}
