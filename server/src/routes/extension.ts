import type { RequestHandler } from "express";
import { z } from "zod";
import type { AssessmentSpec, ComponentKind } from "@cohort/engine";
import { safeRouter } from "../util/safeRouter.ts";
import type { DataStore } from "../data/store.ts";

const AssessmentIn = z.object({
  title: z.string().trim().min(1).max(120),
  maxMark: z.number().finite().positive().nullable(),
  weightagePct: z.number().finite().min(0).max(100).nullable(),
  status: z.string().trim().max(60).optional().default(""),
  absent: z.boolean().optional().default(false),
  scoredMark: z.number().finite().min(0).nullable(),
  weightageMark: z.number().finite().min(0).nullable().optional(),
});

const CourseIn = z.object({
  classNbr: z.string().trim().max(40).optional().default(""),
  courseCode: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()),
  courseTitle: z.string().trim().max(160).optional().default(""),
  courseType: z.string().trim().min(2).max(40),
  slot: z.string().trim().max(40).optional().default(""),
  faculty: z.string().trim().max(120).optional().default(""),
  assessments: z.array(AssessmentIn),
});

const SyncBody = z.object({
  semester: z.string().trim().min(2).max(60),
  courses: z.array(CourseIn).min(1).max(40),
});

function classifyCourseType(raw: string): {
  courseType: string;
  component: ComponentKind;
  componentWeights: Partial<Record<ComponentKind, number>>;
} {
  const t = raw.trim();
  if (/embedded.*lab/i.test(t)) {
    return { courseType: "Embedded Lab", component: "lab", componentWeights: { lab: 1 } };
  }
  if (/embedded.*theory/i.test(t)) {
    return { courseType: "Embedded Theory", component: "theory", componentWeights: { theory: 1 } };
  }
  if (/lab/i.test(t) || /^(ela|lo)$/i.test(t)) {
    return { courseType: "Lab Only", component: "lab", componentWeights: { lab: 1 } };
  }
  return { courseType: "Theory Only", component: "theory", componentWeights: { theory: 1 } };
}

const ROMAN: Record<string, string> = {
  I: "1", II: "2", III: "3", IV: "4", V: "5",
  VI: "6", VII: "7", VIII: "8", IX: "9", X: "10",
};

function toAssessmentCode(title: string, component: ComponentKind, used: Set<string>): string {
  const clean = title.trim().replace(/\s+/g, " ");
  let base = "";

  if (component === "theory") {
    if (/^(?:cat|continuous\s*assessment\s*test)\s*[-–:]?\s*(1|i)\b/i.test(clean)) base = "CAT1";
    else if (/^(?:cat|continuous\s*assessment\s*test)\s*[-–:]?\s*(2|ii)\b/i.test(clean)) base = "CAT2";
    else if (/^(?:theory\s*)?(?:fat|final\s*assessment\s*test)\b/i.test(clean)) base = "FAT";
  } else {
    if (/^(?:lab\s*)?(?:fat|final\s*assessment\s*test)\b/i.test(clean)) base = "LABFAT";
  }

  if (!base) {
    let normalized = clean
      .replace(/\bdigital\s+assignment\b/gi, "DA")
      .replace(/\blab\s+assessment\b/gi, "LAB")
      .replace(/\bassessment\b/gi, component === "lab" ? "LAB" : "ASSESSMENT")
      .replace(/\bquiz\b/gi, "QUIZ")
      .replace(/\b([IVX]+)\b/gi, (m) => ROMAN[m.toUpperCase()] ?? m)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "");
    base = normalized.slice(0, 20) || (component === "lab" ? "LABITEM" : "THEORYITEM");
  }

  let code = base;
  let suffix = 2;
  while (used.has(code)) {
    code = `${base}_${suffix++}`;
  }
  used.add(code);
  return code;
}

export function makeExtensionRouter(requireExtensionAuth: RequestHandler, data: DataStore) {
  const r = safeRouter();

  r.post("/sync-marks", requireExtensionAuth, async (req, res) => {
    const parsed = SyncBody.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "invalid sync payload",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }

    if (!data.upsertSyncedCohort) {
      return res.status(500).json({ error: "sync store not configured" });
    }

    const { semester, courses } = parsed.data;
    const userId = req.userId!;
    const seenCourseKeys = new Set<string>();

    let coursesSynced = 0;
    let marksCreated = 0;
    let marksUpdated = 0;
    let marksUnchanged = 0;
    const syncedCourses: {
      cohortId: string;
      courseCode: string;
      courseType: string;
      slot: string;
      facultyName: string;
      marksCreated: number;
      marksUpdated: number;
      marksUnchanged: number;
    }[] = [];

    for (const item of courses) {
      const { courseType, component, componentWeights } = classifyCourseType(item.courseType);
      const slot = (item.slot || "NIL").toUpperCase();
      const facultyName = (item.faculty || "Unknown Faculty").trim();
      const uniqueKey = `${item.courseCode}|${courseType}|${slot}|${facultyName.toLowerCase()}|${semester}`;
      if (seenCourseKeys.has(uniqueKey)) continue;
      seenCourseKeys.add(uniqueKey);

      const usedCodes = new Set<string>();
      const assessments: AssessmentSpec[] = [];
      const pendingMarks: { code: string; rawMark: number }[] = [];

      for (const a of item.assessments) {
        if (a.maxMark === null || a.maxMark <= 0) continue;
        const code = toAssessmentCode(a.title, component, usedCodes);
        const weight = a.weightagePct ?? 0;
        assessments.push({ code, component, maxMark: a.maxMark, weight });

        if (!a.absent && a.scoredMark !== null && a.scoredMark >= 0 && a.scoredMark <= a.maxMark) {
          pendingMarks.push({ code, rawMark: a.scoredMark });
        }
      }

      if (assessments.length === 0) continue;

      const cohort = await data.upsertSyncedCohort({
        courseCode: item.courseCode,
        ...(item.courseTitle ? { courseTitle: item.courseTitle } : {}),
        facultyName,
        slot,
        semester,
        courseType,
        gradingMode: "relative",
        componentWeights,
        assessments,
      });

      await data.enroll(cohort.id, userId);

      let cCreated = 0;
      let cUpdated = 0;
      let cUnchanged = 0;
      for (const m of pendingMarks) {
        const { outcome } = await data.upsertOwnMark(cohort.id, userId, m.code, m.rawMark);
        if (outcome === "created") cCreated++;
        else if (outcome === "updated") cUpdated++;
        else cUnchanged++;
      }

      coursesSynced++;
      marksCreated += cCreated;
      marksUpdated += cUpdated;
      marksUnchanged += cUnchanged;
      syncedCourses.push({
        cohortId: cohort.id,
        courseCode: cohort.courseCode,
        courseType,
        slot: cohort.slot,
        facultyName: cohort.facultyName,
        marksCreated: cCreated,
        marksUpdated: cUpdated,
        marksUnchanged: cUnchanged,
      });
    }

    res.status(200).json({
      ok: true,
      semester,
      summary: { coursesSynced, marksCreated, marksUpdated, marksUnchanged },
      courses: syncedCourses,
    });
  });

  return r;
}
