import type { AssessmentSpec, ComponentKind } from "@cohort/engine";

export interface User { id: string; email: string; name: string; picture?: string; role: "student" | "admin" }
export interface Cohort {
  id: string; courseCode: string; courseTitle?: string; facultyName: string; slot: string; semester: string; courseType?: string;
  gradingMode: "relative" | "absolute";
  componentWeights: Partial<Record<ComponentKind, number>>; assessments: AssessmentSpec[];
}
export interface MyCohort extends Cohort { marksEntered: number }
export interface Mark { code: string; rawMark: number; revisionCount: number }

/** Your assumption about students who haven't submitted: lowShare is 0..1; classSize defaults server-side to the number who joined. */
export interface SilentAssumption { lowShare: number; classSize?: number }
export interface SilentSummary { classSize: number; lowShare: number; silentCount: number; lowCount: number; typicalCount: number }

export interface Standing {
  available: true; codes: string[]; coveredWeight: number; n: number; modelledN: number; yourScaled: number; mean: number; sd: number;
  zScore: number | null; percentile: number; estimatedGrade: string; confidence: "low" | "moderate" | "good";
  boundaries: { mode: "relative"; cutoffs: Record<string, number>; sCutoff?: number; specialS: boolean } | { mode: "absolute"; cutoffs: Record<string, number> };
  silent?: SilentSummary;
  unadjusted?: { mean: number; sd: number; percentile: number; estimatedGrade: string };
}
export interface StandingWithheld { available: false; reason: "no_marks" | "too_few_peers"; n: number; minPeers: number }
export interface Column { code: string; available: boolean; n: number; mean?: number; classMeanPercent?: number; yourPercent?: number }
export interface StandingResponse { standing: Standing | StandingWithheld; columns: Column[]; minPeers: number; enrolled: number; notice: string }

export interface AssessmentNeed { code: string; maxMark: number; weight: number; fullPoints: number; rawAtUniform: number | null; minRawIfOthersFull: number | null }
export interface TargetResponse {
  grade: string; cutoff: number; source: "manual" | "absolute" | "class"; basis?: { n: number; confidence: string; modelledN?: number; silentNote?: string }; assumption: string;
  plan: { target: number; current: number; remainingMax: number; needed: number; status: "achieved" | "possible" | "impossible"; uniformPercent: number | null; assessments: AssessmentNeed[] };
  sensitivity: { cutoffShift: number; cutoff: number; status: "achieved" | "possible" | "impossible"; uniformPercent: number | null; needed: number }[];
}

export interface Quantiles { p10: number; p50: number; p90: number }
export interface SimulationResponse {
  result: {
    runs: number; gradeProbabilities: Record<string, number>; atLeast: Record<string, number>; mostLikely: string;
    yourFinal: Quantiles; cutoffs: Record<string, Quantiles & { definedShare: number }>;
  };
  n: number; modelledN: number; confidence: "low" | "moderate" | "good"; solo: boolean; silent?: SilentSummary;
  assumptions: { rho: number; myExpectedPercent: number | null; remaining: { code: string; source: "class data" | "assumed" }[]; text: string };
}

export interface NewClass {
  courseCode: string; courseTitle?: string; facultyName: string; slot: string; semester: string;
  courseType: "theory" | "lab" | "embedded"; embeddedRatio?: "3:1" | "1:1";
  gradingMode: "relative" | "absolute"; absoluteCutoffs?: Record<"S" | "A" | "B" | "C" | "D" | "E", number>;
}

export class ApiError extends Error { constructor(public status: number, msg: string, public issues: { path: string; message: string }[] = []) { super(msg); } }

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method, credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error ?? `HTTP ${r.status}`, data.issues ?? []);
  return data as T;
}

/** Only a positive lowShare means "adjust"; otherwise nothing is sent and the server behaves as before. */
const silentFields = (s?: SilentAssumption) => (s && s.lowShare > 0 ? { lowShare: s.lowShare, ...(s.classSize !== undefined && { classSize: s.classSize }) } : {});

export const api = {
  me: () => call<{ user: User }>("GET", "/api/auth/me"),
  google: (credential: string) => call<{ user: User }>("POST", "/api/auth/google", { credential }),
  extensionToken: () => call<{ token: string; expiresInDays: number; email: string }>("POST", "/api/auth/extension-token"),
  logout: () => call<unknown>("POST", "/api/auth/logout"),
  search: (q: Record<string, string>) =>
    call<{ cohorts: Cohort[] }>("GET", "/api/cohorts?" + new URLSearchParams(Object.entries(q).filter(([, v]) => v))),
  mine: () => call<{ cohorts: MyCohort[] }>("GET", "/api/cohorts/mine"),
  cohort: (id: string) => call<{ cohort: Cohort; enrolled: boolean }>("GET", `/api/cohorts/${id}`),
  enroll: (id: string) => call<unknown>("POST", `/api/cohorts/${id}/enroll`),
  marks: (id: string) => call<{ marks: Mark[] }>("GET", `/api/cohorts/${id}/marks`),
  standing: (id: string, silent?: SilentAssumption) => {
    const q = new URLSearchParams(Object.entries(silentFields(silent)).map(([k, v]) => [k, String(v)])).toString();
    return call<StandingResponse>("GET", `/api/cohorts/${id}/standing${q ? "?" + q : ""}`);
  },
  target: (id: string, grade: string, cutoff?: number, silent?: SilentAssumption) =>
    call<TargetResponse>("POST", `/api/cohorts/${id}/target`, { grade, ...(cutoff !== undefined && { cutoff }), ...silentFields(silent) }),
  simulate: (id: string, rho: number, myExpectedPercent?: number, silent?: SilentAssumption) =>
    call<SimulationResponse>("POST", `/api/cohorts/${id}/simulate`, { rho, runs: 5000, ...(myExpectedPercent !== undefined && { myExpectedPercent }), ...silentFields(silent) }),
  createClass: (c: NewClass) => call<{ cohort: Cohort }>("POST", "/api/admin/cohorts", c),
  saveMark: (id: string, code: string, rawMark: number) =>
    call<{ mark: Mark; outcome: string }>("PUT", `/api/cohorts/${id}/marks/${code}`, { rawMark }),
};