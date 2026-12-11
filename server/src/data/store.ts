import type { AssessmentSpec, ComponentKind } from "@cohort/engine";

export interface CohortRecord {
  id: string;
  courseCode: string;
  courseTitle?: string;
  facultyName: string;
  slot: string;
  semester: string;
  courseType?: string;
  gradingMode: "relative" | "absolute";
  componentWeights: Partial<Record<ComponentKind, number>>;
  assessments: AssessmentSpec[];
  absoluteCutoffs?: { S: number; A: number; B: number; C: number; D: number; E: number };
}

export type NewCohort = Omit<CohortRecord, "id">;

export interface MarkRecord {
  code: string;
  rawMark: number;
  updatedAt: Date;
  revisionCount: number;
}

export interface CohortFilter { courseCode?: string; slot?: string; semester?: string; faculty?: string }

/**
 * Persistence boundary. Every method that touches marks takes the caller's userId and can only
 * return that user's rows: there is deliberately no "all marks for a cohort" method here.
 * Aggregate statistics over other students will get their own method (counts/summary only).
 */
export interface DataStore {
  createCohort(c: NewCohort): Promise<CohortRecord | "duplicate">;
  upsertSyncedCohort?(c: NewCohort): Promise<CohortRecord>;
  listCohorts(f: CohortFilter, limit: number): Promise<CohortRecord[]>;
  getCohort(id: string): Promise<CohortRecord | null>;
  enroll(cohortId: string, userId: string): Promise<void>;          // idempotent
  isEnrolled(cohortId: string, userId: string): Promise<boolean>;
  /** Cohorts this user has joined (their own list only). */
  listEnrolled(userId: string): Promise<CohortRecord[]>;
  enrollmentCount(cohortId: string): Promise<number>;
  listOwnMarks(cohortId: string, userId: string): Promise<MarkRecord[]>;
  /** Upsert with audit trail: a changed value pushes the previous value onto revisions. */
  upsertOwnMark(cohortId: string, userId: string, code: string, rawMark: number):
    Promise<{ mark: MarkRecord; outcome: "created" | "updated" | "unchanged" }>;

  /**
   * ANONYMOUS aggregate inputs for the statistics engine. Rows carry no user id and are never returned
   * by any route; they are consumed server-side and reduced to summary numbers.
   * completeRows: raw marks (aligned with `codes`) of every user who has entered ALL of `codes`.
   */
  completeRows(cohortId: string, codes: string[]): Promise<number[][]>;
  /** Every submitted raw mark for one assessment, anonymous. */
  markColumn(cohortId: string, code: string): Promise<number[]>;
}
