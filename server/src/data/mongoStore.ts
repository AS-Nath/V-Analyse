import { Types } from "mongoose";
import { Cohort, Enrollment, Faculty, Mark } from "../models/index.ts";
import type { CohortRecord, DataStore, MarkRecord } from "./store.ts";

const validId = (id: string) => Types.ObjectId.isValid(id) && /^[a-f\d]{24}$/i.test(id);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toCohort = (c: any, facultyName: string): CohortRecord => ({
  id: String(c._id), courseCode: c.courseCode, courseTitle: c.courseTitle, facultyName,
  slot: c.slot, semester: c.semester, ...(c.courseType ? { courseType: c.courseType } : {}), gradingMode: c.gradingMode,
  componentWeights: { ...(c.componentWeights?.theory != null && { theory: c.componentWeights.theory }),
                      ...(c.componentWeights?.lab != null && { lab: c.componentWeights.lab }) },
  assessments: c.assessments.map((a: any) => ({ code: a.code, component: a.component, maxMark: a.maxMark, weight: a.weight })),
  ...(c.absoluteCutoffs?.S != null && { absoluteCutoffs: { S: c.absoluteCutoffs.S, A: c.absoluteCutoffs.A, B: c.absoluteCutoffs.B,
    C: c.absoluteCutoffs.C, D: c.absoluteCutoffs.D, E: c.absoluteCutoffs.E } }),
});
const toMark = (m: any): MarkRecord => ({
  code: m.code, rawMark: m.rawMark, updatedAt: m.updatedAt, revisionCount: m.revisions?.length ?? 0,
});
const isDup = (e: any) => e?.code === 11000;

async function withFaculty(rows: any[]): Promise<CohortRecord[]> {
  const ids = [...new Set(rows.map((r) => String(r.facultyId)))];
  const fac = await Faculty.find({ _id: { $in: ids } }).lean();
  const names = new Map(fac.map((f) => [String(f._id), f.name]));
  return rows.map((r) => toCohort(r, names.get(String(r.facultyId)) ?? "Unknown"));
}

export const mongoDataStore: DataStore = {
  async createCohort(c) {
    const name = c.facultyName.trim();
    // Case-insensitive find-or-create so "Dr. X" and "dr. x" don't split a cohort in two.
    let fac = await Faculty.findOne({ name: new RegExp(`^${esc(name)}$`, "i") });
    if (!fac) fac = await Faculty.create({ name });
    const { facultyName: _f, ...rest } = c;
    try {
      const doc = await Cohort.create({ ...rest, facultyId: fac._id });
      return toCohort(doc.toObject(), fac.name);
    } catch (e) {
      if (isDup(e)) return "duplicate";
      throw e;
    }
  },

  async upsertSyncedCohort(c) {
    const name = c.facultyName.trim();
    let fac = await Faculty.findOne({ name: new RegExp(`^${esc(name)}$`, "i") });
    if (!fac) fac = await Faculty.create({ name });
    const key = {
      courseCode: c.courseCode.toUpperCase(),
      facultyId: fac._id,
      slot: c.slot.toUpperCase(),
      semester: c.semester,
      courseType: c.courseType,
    };
    const existing = await Cohort.findOne(key);
    if (!existing) {
      const created = await mongoDataStore.createCohort(c);
      if (created !== "duplicate") return created;
      const raced = await Cohort.findOne(key).lean();
      if (raced) return toCohort(raced, fac.name);
      throw new Error("cohort upsert conflict");
    }
    const existingSpecs = existing!.assessments.map((a: any) => ({
      code: String(a.code), component: a.component, maxMark: Number(a.maxMark), weight: Number(a.weight),
    }));
    const byCode = new Map(existingSpecs.map((a) => [a.code, a]));
    let changed = false;
    for (const incoming of c.assessments) {
      if (!byCode.has(incoming.code)) {
        existingSpecs.push(incoming);
        byCode.set(incoming.code, incoming);
        changed = true;
      }
    }
    if (c.courseTitle && !existing!.courseTitle) {
      existing!.courseTitle = c.courseTitle;
      changed = true;
    }
    if (changed) {
      existing!.set("assessments", existingSpecs);
      await existing!.save();
    }
    return toCohort(existing!.toObject(), fac.name);
  },

  async listCohorts(f, limit) {
    const q: Record<string, unknown> = {};
    if (f.courseCode) q.courseCode = f.courseCode.toUpperCase();
    if (f.slot) q.slot = f.slot.toUpperCase();
    if (f.semester) q.semester = f.semester;
    if (f.faculty) {
      const fac = await Faculty.find({ name: new RegExp(esc(f.faculty), "i") }).select("_id").lean();
      q.facultyId = { $in: fac.map((x) => x._id) };
    }
    return withFaculty(await Cohort.find(q).sort({ courseCode: 1, slot: 1 }).limit(limit).lean());
  },

  async getCohort(id) {
    if (!validId(id)) return null;
    const c = await Cohort.findById(id).lean();
    return c ? (await withFaculty([c]))[0]! : null;
  },

  async enroll(cohortId, userId) {
    try { await Enrollment.updateOne({ cohortId, userId }, { $setOnInsert: { cohortId, userId } }, { upsert: true }); }
    catch (e) { if (!isDup(e)) throw e; }          // concurrent double-click
  },
  async listEnrolled(userId) {
    const ids = (await Enrollment.find({ userId }).select("cohortId").lean()).map((e) => e.cohortId);
    return withFaculty(await Cohort.find({ _id: { $in: ids } }).sort({ courseCode: 1, slot: 1 }).lean());
  },
  async isEnrolled(cohortId, userId) { return !!(await Enrollment.exists({ cohortId, userId })); },
  enrollmentCount(cohortId) { return Enrollment.countDocuments({ cohortId }); },

  async listOwnMarks(cohortId, userId) {
    return (await Mark.find({ cohortId, userId }).sort({ code: 1 }).lean()).map(toMark);
  },

  async upsertOwnMark(cohortId, userId, code, rawMark) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await Mark.findOne({ cohortId, userId, code }).lean();
      if (!cur) {
        try {
          const doc = await Mark.create({ cohortId, userId, code, rawMark, revisions: [] });
          return { mark: toMark(doc.toObject()), outcome: "created" };
        } catch (e) { if (isDup(e)) continue; throw e; }   // lost a race: retry as update
      }
      if (cur.rawMark === rawMark) return { mark: toMark(cur), outcome: "unchanged" };
      // Optimistic concurrency: only update if the value is still the one we read.
      const doc = await Mark.findOneAndUpdate(
        { _id: cur._id, rawMark: cur.rawMark },
        { $set: { rawMark }, $push: { revisions: { rawMark: cur.rawMark, at: new Date() } } },
        { new: true },
      ).lean();
      if (doc) return { mark: toMark(doc), outcome: "updated" };
    }
    throw new Error("could not save mark, please retry");
  },

  async completeRows(cohortId, codes) {
    if (codes.length === 0) return [];
    const groups = await Mark.aggregate([
      { $match: { cohortId: new Types.ObjectId(cohortId), code: { $in: codes } } },
      { $group: { _id: "$userId", marks: { $push: { code: "$code", rawMark: "$rawMark" } }, n: { $sum: 1 } } },
      { $match: { n: codes.length } },
      { $limit: 20000 },
    ]);
    return groups.map((g: any) => {
      const by = new Map<string, number>(g.marks.map((m: any) => [m.code, m.rawMark]));
      return codes.map((c) => by.get(c)!);
    });
  },

  async markColumn(cohortId, code) {
    return (await Mark.find({ cohortId, code }).select("rawMark -_id").limit(20000).lean()).map((m) => m.rawMark);
  },
};
