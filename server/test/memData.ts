import type { CohortRecord, DataStore, MarkRecord } from "../src/data/store.ts";

export function memData(): DataStore & { rawMarks: Map<string, any> } {
  const cohorts = new Map<string, CohortRecord>();
  const enrollments = new Set<string>();
  const marks = new Map<string, { rawMark: number; revisions: number[]; updatedAt: Date }>();
  const key = (...p: string[]) => p.join("|");
  const rec = (code: string, m: { rawMark: number; revisions: number[]; updatedAt: Date }): MarkRecord =>
    ({ code, rawMark: m.rawMark, updatedAt: m.updatedAt, revisionCount: m.revisions.length });
  return {
    rawMarks: marks,
    async createCohort(c) {
      const dup = [...cohorts.values()].some((x) => x.courseCode === c.courseCode && x.facultyName.toLowerCase() === c.facultyName.toLowerCase() && x.slot === c.slot && x.semester === c.semester && (x.courseType ?? "") === (c.courseType ?? ""));
      if (dup) return "duplicate";
      const r = { ...c, id: String(cohorts.size + 1).padStart(24, "a") };
      cohorts.set(r.id, r); return r;
    },
    async upsertSyncedCohort(c) {
      const existing = [...cohorts.values()].find((x) =>
        x.courseCode === c.courseCode.toUpperCase() &&
        x.facultyName.toLowerCase() === c.facultyName.trim().toLowerCase() &&
        x.slot === c.slot.toUpperCase() &&
        x.semester === c.semester &&
        (x.courseType ?? "") === (c.courseType ?? "")
      );
      if (!existing) {
        const r = { ...c, courseCode: c.courseCode.toUpperCase(), slot: c.slot.toUpperCase(), facultyName: c.facultyName.trim(), id: String(cohorts.size + 1).padStart(24, "a") };
        cohorts.set(r.id, r);
        return r;
      }
      const seen = new Set(existing.assessments.map((a) => a.code));
      for (const a of c.assessments) {
        if (!seen.has(a.code)) {
          existing.assessments.push(a);
          seen.add(a.code);
        }
      }
      if (c.courseTitle && !existing.courseTitle) existing.courseTitle = c.courseTitle;
      return existing;
    },
    async listCohorts(f) {
      return [...cohorts.values()].filter((c) =>
        (!f.courseCode || c.courseCode === f.courseCode.toUpperCase()) && (!f.slot || c.slot === f.slot.toUpperCase()) &&
        (!f.semester || c.semester === f.semester) && (!f.faculty || c.facultyName.toLowerCase().includes(f.faculty.toLowerCase())));
    },
    async getCohort(id) { return cohorts.get(id) ?? null; },
    async enroll(c, u) { enrollments.add(key(c, u)); },
    async listEnrolled(u) { return [...cohorts.values()].filter((c) => enrollments.has(key(c.id, u))); },
    async isEnrolled(c, u) { return enrollments.has(key(c, u)); },
    async enrollmentCount(c) { return [...enrollments].filter((e) => e.startsWith(c + "|")).length; },
    async listOwnMarks(c, u) {
      return [...marks].filter(([k]) => k.startsWith(key(c, u) + "|")).map(([k, m]) => rec(k.split("|")[2]!, m));
    },
    async completeRows(c, codes) {
      const users = new Set([...marks.keys()].filter((k) => k.startsWith(c + "|")).map((k) => k.split("|")[1]!));
      return [...users].filter((u) => codes.every((code) => marks.has(key(c, u, code)))).map((u) => codes.map((code) => marks.get(key(c, u, code))!.rawMark));
    },
    async markColumn(c, code) {
      return [...marks].filter(([k]) => k.startsWith(c + "|") && k.endsWith("|" + code)).map(([, m]) => m.rawMark);
    },
    async upsertOwnMark(c, u, code, raw) {
      const k = key(c, u, code), cur = marks.get(k);
      if (!cur) { const m = { rawMark: raw, revisions: [], updatedAt: new Date() }; marks.set(k, m); return { mark: rec(code, m), outcome: "created" }; }
      if (cur.rawMark === raw) return { mark: rec(code, cur), outcome: "unchanged" };
      cur.revisions.push(cur.rawMark); cur.rawMark = raw; cur.updatedAt = new Date();
      return { mark: rec(code, cur), outcome: "updated" };
    },
  };
}
