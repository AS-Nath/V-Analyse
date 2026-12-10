import { mean, popSd } from "./numeric";

/**
 * Students who did not submit are not a random sample of the class: the ones who fear their result are
 * disproportionately the ones who did badly. This module lets the caller state how many of them they believe
 * are far below average and builds a synthetic, anonymous stand-in for them.
 *
 * The stand-ins are NOT real data and carry no information about any individual: they are evenly spaced quantile
 * points of two normal distributions fitted to the aggregate mean/SD of the real submissions.
 *   - "typical" silent students   ~ Normal(mean, sd)                                (same as submitters)
 *   - "far below average" students ~ Normal(mean - LOW_OFFSET_SD * sd, LOW_SPREAD_SD * sd)
 * Using quantile points instead of random draws keeps every result deterministic and testable.
 */

/** How far below the submitters' mean the "far below average" group sits, in submitter SDs. */
export const LOW_OFFSET_SD = 1.5;
/** Spread of the "far below average" group, in submitter SDs. */
export const LOW_SPREAD_SD = 0.5;
/** SD is floored at this fraction of the scale so a very tight cluster of submitters can't make the low group vanish. */
export const MIN_SPREAD_FRACTION = 0.05;

export interface SilentSpec {
  /** Rough size of the whole class, submitters included. */
  classSize: number;
  /** Fraction (0..1) of the students who did NOT submit who are far below average. */
  lowShare: number;
}

export interface SilentSummary {
  classSize: number;
  lowShare: number;
  /** classSize - submitters, never negative. */
  silentCount: number;
  /** Silent students modelled as far below average. */
  lowCount: number;
  /** Silent students modelled as resembling the submitters. */
  typicalCount: number;
}

export interface SilentModel extends SilentSummary {
  /** Synthetic scores of the silent students only (the observed ones are not included). */
  synthetic: number[];
}

/** Inverse of the standard normal CDF (Acklam's rational approximation, relative error ~1e-9). */
export function invNormCdf(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError("p must be strictly between 0 and 1");
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  if (p > 1 - pLow) return -invNormCdf(1 - p);
  const q = p - 0.5, r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) /
    (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/** Evenly spaced quantile points of Normal(loc, scale), clamped to [min, max]. */
function normalPoints(count: number, loc: number, scale: number, min: number, max: number): number[] {
  return Array.from({ length: count }, (_, i) => Math.min(max, Math.max(min, loc + scale * invNormCdf((i + 0.5) / count))));
}

/** How many silent students there are and how they split. Pure arithmetic, no data needed. */
export function silentCounts(observed: number, spec: SilentSpec): SilentSummary {
  const classSize = Math.max(0, Math.floor(spec.classSize));
  const lowShare = Math.min(1, Math.max(0, spec.lowShare));
  const silentCount = Math.max(0, classSize - observed);
  const lowCount = Math.round(silentCount * lowShare);
  return { classSize, lowShare, silentCount, lowCount, typicalCount: silentCount - lowCount };
}

/**
 * Synthetic scores for the students who didn't submit, given the scores of those who did.
 * `bounds` is the scale the scores live on (0..100 for scaled standing; 0..coveredWeight for banked points).
 */
export function silentScores(observed: number[], spec: SilentSpec, bounds: { min: number; max: number } = { min: 0, max: 100 }): SilentModel {
  const summary = silentCounts(observed.length, spec);
  if (summary.silentCount === 0 || observed.length === 0) return { ...summary, synthetic: [] };

  const mu = mean(observed);
  const sd = popSd(observed);
  const spread = Math.max(sd, MIN_SPREAD_FRACTION * (bounds.max - bounds.min));
  const typical = normalPoints(summary.typicalCount, mu, spread, bounds.min, bounds.max);
  const low = normalPoints(summary.lowCount, mu - LOW_OFFSET_SD * spread, LOW_SPREAD_SD * spread, bounds.min, bounds.max);
  return { ...summary, synthetic: [...typical, ...low] };
}