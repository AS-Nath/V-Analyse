/**
 * Local development only: creates two demo classes modelled on real VIT courses, filled with synthetic students.
 *   npm run seed                    create (idempotent). Final exams (FAT, LABFAT) left empty so there is something to simulate.
 *   npm run seed -- --complete      also fill the final exams, so the full-course grade cutoffs can be seen
 *   npm run seed -- --clean         remove everything this script created (and any marks/enrolments in the demo classes)
 * Synthetic users have @seed.invalid emails and can never sign in (not a VIT domain, no Google account).
 *
 * DEMOOS   Operating Systems: strict evaluator, tight class (mean 74.57, SD 6.11).
 * DEMOOOP  Object-Oriented Programming: lenient evaluator, wide class (mean 73.75, SD 13.29).
 * Each class has 69 synthetic students, so you make 70, the real class size. ALL of them have joined, but only some
 * have entered marks, and the ones who did are skewed towards the stronger students. That is what the
 * "students who haven't submitted" slider is for: at 0% the class looks better than it is.
 */
import mongoose from "mongoose";
import { Cohort, Enrollment, Mark, User } from "../src/models/index.ts";
import { mongoDataStore } from "../src/data/mongoStore.ts";
import { PROFILES, componentWeights, generateClass, specsOf } from "../src/seed/demo.ts";

if (process.env.NODE_ENV === "production") { console.error("Refusing to seed with NODE_ENV=production."); process.exit(1); }
const SEMESTER = "Demo semester";
const DEMO_CODES = ["DEMO101", ...PROFILES.map((p) => p.courseCode)];      // DEMO101 was the original single demo class
const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/cohort_analytics";
await mongoose.connect(uri);

if (process.argv.includes("--clean")) {
  const seedIds = (await User.find({ googleSub: /^seed:/ }).select("_id").lean()).map((u) => u._id);
  const cohortIds = (await Cohort.find({ courseCode: { $in: DEMO_CODES }, semester: SEMESTER }).select("_id").lean()).map((c) => c._id);
  // Demo classes are disposable, so this also removes whatever the person who opened the demo entered there.
  const marks = await Mark.deleteMany({ $or: [{ userId: { $in: seedIds } }, { cohortId: { $in: cohortIds } }] });
  const enr = await Enrollment.deleteMany({ $or: [{ userId: { $in: seedIds } }, { cohortId: { $in: cohortIds } }] });
  const users = await User.deleteMany({ _id: { $in: seedIds } });
  const demo = await Cohort.deleteMany({ _id: { $in: cohortIds } });
  console.log(`Removed ${users.deletedCount} users, ${enr.deletedCount} enrolments, ${marks.deletedCount} marks, ${demo.deletedCount} classes.`);
} else {
  const through = process.argv.includes("--complete") ? "complete" : "midterm";
  for (const p of PROFILES) {
    const created = await mongoDataStore.createCohort({
      courseCode: p.courseCode, courseTitle: p.courseTitle, facultyName: p.facultyName, slot: p.slot, semester: SEMESTER,
      gradingMode: "relative", componentWeights: componentWeights(), assessments: specsOf(p),
    });
    const cohortId = created === "duplicate"
      ? String((await Cohort.findOne({ courseCode: p.courseCode, semester: SEMESTER }).lean())!._id)
      : created.id;

    // Start from a clean slate for the synthetic students, so re-running with a different flag gives exactly that state.
    const stale = (await User.find({ googleSub: new RegExp(`^seed:${p.courseCode}:`) }).select("_id").lean()).map((u) => u._id);
    await Mark.deleteMany({ cohortId, userId: { $in: stale } });

    const students = generateClass(p, { through });
    let marks = 0, submitters = 0;
    for (const [i, s] of students.entries()) {
      const u = await User.findOneAndUpdate({ googleSub: `seed:${p.courseCode}:${i}` },
        { $set: { email: `seed-${p.courseCode.toLowerCase()}-${i}@seed.invalid`, name: `Synthetic ${i + 1}`, role: "student" } },
        { upsert: true, new: true }).lean();
      const uid = String(u!._id);
      await mongoDataStore.enroll(cohortId, uid);                     // everyone has joined; not everyone has entered marks
      const entries = Object.entries(s.entered);
      if (entries.length > 0) submitters++;
      for (const [code, raw] of entries) { await mongoDataStore.upsertOwnMark(cohortId, uid, code, raw); marks++; }
    }
    console.log(`${p.courseCode}: ${students.length} synthetic students joined, ${submitters} have entered marks (${marks} marks in total).`);
  }
  console.log(`\nSign in, search for DEMOOS or DEMOOOP and open one; you become the 70th student.`);
  console.log(through === "midterm"
    ? `Final exams are empty. Enter I1, I2, I3, CAT1, CAT2 (and labs if you like), then drag the slider.`
    : `Everything is filled in, including FAT and LABFAT.`);
}
await mongoose.disconnect();