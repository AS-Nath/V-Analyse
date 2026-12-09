/**
 * Local development only: creates a DEMO101 class with synthetic students so the dashboard has data.
 *   npm run seed            create (idempotent)
 *   npm run seed -- --clean remove everything this script created
 * Synthetic users have @seed.invalid emails and can never sign in (not a VIT domain, no Google account).
 */
import mongoose from "mongoose";
import { THEORY } from "@cohort/engine";
import { Cohort, Enrollment, Mark, User } from "../src/models/index.ts";
import { mongoDataStore } from "../src/data/mongoStore.ts";
import { demoStudents } from "../src/seed/demo.ts";

if (process.env.NODE_ENV === "production") { console.error("Refusing to seed with NODE_ENV=production."); process.exit(1); }
const COUNT = 40;
const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/cohort_analytics";
await mongoose.connect(uri);
const seedUsers = () => User.find({ googleSub: /^seed:/ }).select("_id").lean();

if (process.argv.includes("--clean")) {
  const ids = (await seedUsers()).map((u) => u._id);
  const marks = await Mark.deleteMany({ userId: { $in: ids } });
  const enr = await Enrollment.deleteMany({ userId: { $in: ids } });
  const users = await User.deleteMany({ _id: { $in: ids } });
  const demo = await Cohort.deleteMany({ courseCode: "DEMO101", semester: "Demo semester" });
  console.log(`Removed ${users.deletedCount} users, ${enr.deletedCount} enrolments, ${marks.deletedCount} marks, ${demo.deletedCount} class.`);
} else {
  const cohort = await mongoDataStore.createCohort({
    courseCode: "DEMO101", courseTitle: "Demo course (synthetic data)", facultyName: "Demo Faculty", slot: "A1", semester: "Demo semester",
    gradingMode: "relative", componentWeights: { theory: 1 }, assessments: THEORY,
  });
  const cohortId = cohort === "duplicate" ? String((await Cohort.findOne({ courseCode: "DEMO101", semester: "Demo semester" }).lean())!._id) : cohort.id;
  const coverage: Record<string, number> = { I1: 1, I2: 1, I3: 0.95, CAT1: 0.9, CAT2: 0.6 };     // FAT and later: nobody yet
  const specs = THEORY.filter((a) => a.code in coverage).map((a) => ({ code: a.code, maxMark: a.maxMark, coverage: coverage[a.code]! }));
  const students = demoStudents(COUNT, specs);
  let n = 0;
  for (const [i, marks] of students.entries()) {
    const u = await User.findOneAndUpdate({ googleSub: `seed:${i}` },
      { $set: { email: `seed${i}@seed.invalid`, name: `Synthetic ${i}`, role: "student" } }, { upsert: true, new: true }).lean();
    const uid = String(u!._id);
    await mongoDataStore.enroll(cohortId, uid);
    for (const [code, raw] of Object.entries(marks)) { await mongoDataStore.upsertOwnMark(cohortId, uid, code, raw); n++; }
  }
  console.log(`Seeded DEMO101 with ${COUNT} synthetic students and ${n} marks. Sign in, search "DEMO101", and open it.`);
}
await mongoose.disconnect();
