const EPS = 1e-9;
/** Ceiling that is robust to float noise, e.g. 48.00000000001 -> 48, not 49. */
export function ceilSafe(x: number): number {
  return Math.ceil(x - EPS);
}
export function mean(xs: number[]): number {
  if (xs.length === 0) throw new Error("empty cohort");
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
/** Population standard deviation (divide by N). */
export function popSd(xs: number[]): number {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
}
