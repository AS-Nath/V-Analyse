import { Schema, model, Types } from "mongoose";

export const User = model("User", new Schema({
  googleSub: { type: String, required: true, unique: true },   // stable Google account id
  email: { type: String, required: true, unique: true, lowercase: true },
  name: { type: String, required: true },
  picture: String,
  role: { type: String, enum: ["student", "admin"], default: "student" },
  lastLoginAt: Date,
}, { timestamps: true }));

export const Faculty = model("Faculty", new Schema({ name: { type: String, required: true } }));

const AssessmentSchema = new Schema({
  code: { type: String, required: true },
  component: { type: String, enum: ["theory", "lab"], required: true },
  maxMark: { type: Number, required: true, min: 0 },
  weight: { type: Number, required: true, min: 0 },
  held: { type: Boolean, default: false },
}, { _id: false });

/** course + faculty + slot + semester uniquely identifies a class */
const CohortSchema = new Schema({
  courseCode: { type: String, required: true, uppercase: true },
  courseTitle: String,
  facultyId: { type: Schema.Types.ObjectId, ref: "Faculty", required: true },
  slot: { type: String, required: true, uppercase: true },
  semester: { type: String, required: true },            // e.g. "Winter 2026-27"
  courseType: { type: String },                          // e.g. "Theory Only" | "Lab Only" | "Embedded Theory" | "Embedded Lab"
  gradingMode: { type: String, enum: ["relative", "absolute"], required: true },
  componentWeights: { theory: Number, lab: Number },     // fractions summing to 1
  assessments: { type: [AssessmentSchema], required: true },
  absoluteCutoffs: { S: Number, A: Number, B: Number, C: Number, D: Number, E: Number },
  rosterVerified: { type: Boolean, default: false },
  rosterSize: Number,
  configVersion: { type: Number, default: 1 },
  configAudit: [{ at: Date, by: { type: Schema.Types.ObjectId, ref: "User" }, change: String }],
}, { timestamps: true });
CohortSchema.index({ courseCode: 1, facultyId: 1, slot: 1, semester: 1, courseType: 1 }, { unique: true });
export const Cohort = model("Cohort", CohortSchema);

export const Enrollment = model("Enrollment", (() => {
  const s = new Schema({
    cohortId: { type: Schema.Types.ObjectId, ref: "Cohort", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  }, { timestamps: true });
  s.index({ cohortId: 1, userId: 1 }, { unique: true });
  return s;
})());

/** One doc per (cohort, user, assessment). A missing doc = not submitted (never zero). */
export const Mark = model("Mark", (() => {
  const s = new Schema({
    cohortId: { type: Schema.Types.ObjectId, ref: "Cohort", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    code: { type: String, required: true },
    rawMark: { type: Number, required: true, min: 0 },
    revisions: [{ rawMark: Number, at: Date }],            // audit trail
  }, { timestamps: true });
  s.index({ cohortId: 1, userId: 1, code: 1 }, { unique: true });
  return s;
})());

export const PredictionRun = model("PredictionRun", new Schema({
  cohortId: { type: Schema.Types.ObjectId, ref: "Cohort", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User" },
  modelName: String, configVersion: Number,
  assumptions: Schema.Types.Mixed, results: Schema.Types.Mixed,
}, { timestamps: true }));

export type Id = Types.ObjectId;
