import type { RequestHandler } from "express";
import { safeRouter } from "../util/safeRouter.ts";
import { z } from "zod";
import { DEFAULT_ABSOLUTE_CUTOFFS, embedded, labOnly, theoryOnly, type CourseConfig } from "@cohort/engine";
import { requireAdmin } from "../auth/middleware.ts";
import type { CohortRecord, DataStore } from "../data/store.ts";

export const toCourseConfig = (c: CohortRecord): CourseConfig => ({ assessments: c.assessments, componentWeights: c.componentWeights });

const Cutoffs = z.object({ S: z.number(), A: z.number(), B: z.number(), C: z.number(), D: z.number(), E: z.number() })
  .refine((c) => c.S > c.A && c.A > c.B && c.B > c.C && c.C > c.D && c.D > c.E && c.E >= 0, "cutoffs must be strictly descending");

const CreateCohort = z.object({
  courseCode: z.string().trim().min(2).max(12).regex(/^[A-Za-z0-9]+$/).transform((s) => s.toUpperCase()),
  courseTitle: z.string().trim().max(120).optional(),
  facultyName: z.string().trim().min(2).max(120),
  slot: z.string().trim().min(1).max(12).regex(/^[A-Za-z0-9+]+$/).transform((s) => s.toUpperCase()),
  semester: z.string().trim().min(3).max(40),
  courseType: z.enum(["theory", "lab", "embedded"]),
  embeddedRatio: z.enum(["3:1", "1:1"]).optional(),
  gradingMode: z.enum(["relative", "absolute"]).default("relative"),
  absoluteCutoffs: Cutoffs.optional(),
}).refine((b) => b.courseType !== "embedded" || b.embeddedRatio, { message: "embeddedRatio required for embedded courses", path: ["embeddedRatio"] });

const Filter = z.object({
  courseCode: z.string().trim().max(12).optional(), slot: z.string().trim().max(12).optional(),
  semester: z.string().trim().max(40).optional(), faculty: z.string().trim().max(120).optional(),
});

const MarkBody = z.object({ rawMark: z.number().finite() });

/** What a student may see about a cohort: its configuration and a headcount, never anyone else's data. */
const publicCohort = (c: CohortRecord) => ({
  id: c.id, courseCode: c.courseCode, courseTitle: c.courseTitle, facultyName: c.facultyName, slot: c.slot,
  semester: c.semester, ...(c.courseType ? { courseType: c.courseType } : {}),
  gradingMode: c.gradingMode, componentWeights: c.componentWeights, assessments: c.assessments,
});

export function makeCohortRouter(requireAuth: RequestHandler, data: DataStore) {
  const r = safeRouter();

  // ---- admin: create a class from a template -------------------------------------------------
  r.post("/admin/cohorts", requireAuth, requireAdmin, async (req, res) => {
    const b = CreateCohort.safeParse(req.body);
    if (!b.success) return res.status(400).json({ error: "bad request", issues: b.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
    const t = b.data;
    const cfg = t.courseType === "theory" ? theoryOnly() : t.courseType === "lab" ? labOnly() : embedded(t.embeddedRatio!);
    const created = await data.createCohort({
      courseCode: t.courseCode, courseTitle: t.courseTitle, facultyName: t.facultyName, slot: t.slot, semester: t.semester,
      gradingMode: t.gradingMode, componentWeights: cfg.componentWeights, assessments: cfg.assessments,
      ...(t.gradingMode === "absolute" && { absoluteCutoffs: t.absoluteCutoffs ?? { ...DEFAULT_ABSOLUTE_CUTOFFS } }),
    });
    if (created === "duplicate") return res.status(409).json({ error: "cohort already exists" });
    res.status(201).json({ cohort: publicCohort(created) });
  });

  // ---- students: find a class, join it ------------------------------------------------------
  r.get("/cohorts", requireAuth, async (req, res) => {
    const f = Filter.safeParse(req.query);
    if (!f.success) return res.status(400).json({ error: "bad request" });
    res.json({ cohorts: (await data.listCohorts(f.data, 50)).map(publicCohort) });
  });

  // Declared before /cohorts/:cohortId so "mine" is not read as an id. Own enrolments and own mark counts only.
  r.get("/cohorts/mine", requireAuth, async (req, res) => {
    const rows = await data.listEnrolled(req.userId!);
    res.json({ cohorts: await Promise.all(rows.map(async (c) => ({ ...publicCohort(c), marksEntered: (await data.listOwnMarks(c.id, req.userId!)).length }))) });
  });

  r.get("/cohorts/:cohortId", requireAuth, async (req, res) => {
    const c = await data.getCohort(String(req.params.cohortId));
    if (!c) return res.status(404).json({ error: "not found" });
    res.json({ cohort: publicCohort(c), enrolled: await data.isEnrolled(c.id, req.userId!) });
  });

  r.post("/cohorts/:cohortId/enroll", requireAuth, async (req, res) => {
    const c = await data.getCohort(String(req.params.cohortId));
    if (!c) return res.status(404).json({ error: "not found" });
    await data.enroll(c.id, req.userId!);
    res.status(200).json({ enrolled: true });
  });

  // ---- students: their own marks only ---------------------------------------------------------
  r.get("/cohorts/:cohortId/marks", requireAuth, async (req, res) => {
    const c = await data.getCohort(String(req.params.cohortId));
    if (!c) return res.status(404).json({ error: "not found" });
    if (!(await data.isEnrolled(c.id, req.userId!))) return res.status(403).json({ error: "not enrolled" });
    res.json({ marks: await data.listOwnMarks(c.id, req.userId!) });
  });

  r.put("/cohorts/:cohortId/marks/:code", requireAuth, async (req, res) => {
    const body = MarkBody.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "bad request" });
    const c = await data.getCohort(String(req.params.cohortId));
    if (!c) return res.status(404).json({ error: "not found" });
    if (!(await data.isEnrolled(c.id, req.userId!))) return res.status(403).json({ error: "not enrolled" });
    const spec = c.assessments.find((a) => a.code === req.params.code);
    if (!spec) return res.status(404).json({ error: "unknown assessment" });
    const { rawMark } = body.data;
    if (rawMark < 0 || rawMark > spec.maxMark) return res.status(422).json({ error: `${spec.code} must be between 0 and ${spec.maxMark}` });
    const { mark, outcome } = await data.upsertOwnMark(c.id, req.userId!, spec.code, rawMark);
    res.status(outcome === "created" ? 201 : 200).json({ mark, outcome });
  });

  return r;
}
