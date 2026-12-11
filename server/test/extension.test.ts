import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { signSession } from "../src/auth/session.ts";
import type { UserRecord, UserStore } from "../src/auth/store.ts";
import { memData } from "./memData.ts";

const require = createRequire(import.meta.url);
const parser = require("../../extension/parser.js") as {
  parseVtopMarks: (doc: Document) => { semester: string | null; courses: any[] };
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, "../../../fixtures");

function buildVtopMarksHtml(opts: {
  semesterValue: string;
  semesterLabel: string;
  studentRegNo: string;
  courses: {
    slNo: number;
    classNbr: string;
    code: string;
    title: string;
    type: string;
    system: string;
    faculty: string;
    slot: string;
    mode: string;
    marks: { slNo: number; title: string; max: string; weightPct: string; status: string; scored: string; weightMark: string }[];
  }[];
}) {
  const courseRows = opts.courses.map((c) => {
    const innerRows = c.marks.map((m) => `
      <tr class="tableContent-level1">
        <td>${m.slNo}</td>
        <td>${m.title}</td>
        <td>${m.max}</td>
        <td>${m.weightPct}</td>
        <td>${m.status}</td>
        <td>${m.scored}</td>
        <td>${m.weightMark}</td>
      </tr>`).join("");

    return `
      <tr class="tableContent">
        <td>${c.slNo}</td>
        <td>${c.classNbr}</td>
        <td>${c.code}</td>
        <td>${c.title}</td>
        <td>${c.type}</td>
        <td>${c.system}</td>
        <td>${c.faculty}</td>
        <td>${c.slot}</td>
        <td>${c.mode}</td>
      </tr>
      <tr class="tableContent">
        <td colspan="9">
          <table class="customTable-level1">
            <thead>
              <tr class="tableHeader-level1">
                <th>Sl.No.</th>
                <th>Mark Title</th>
                <th>Max. Mark</th>
                <th>Weightage %</th>
                <th>Status</th>
                <th>Scored Mark</th>
                <th>Weightage Mark</th>
              </tr>
            </thead>
            <tbody>${innerRows}</tbody>
          </table>
        </td>
      </tr>`;
  }).join("");

  return `<!DOCTYPE html>
  <html>
    <body>
      <input type="hidden" id="authorizedIDX" value="${opts.studentRegNo}" />
      <nav><span>${opts.studentRegNo} (STUDENT)</span><span>Jane Doe</span></nav>
      <select id="semesterSubId">
        <option value="">-- Choose Semester --</option>
        <option value="${opts.semesterValue}" selected>${opts.semesterLabel}</option>
      </select>
      <div id="fixedTableContainer">
        <table class="customTable">
          <thead>
            <tr class="tableHeader">
              <th>Sl.No.</th>
              <th>ClassNbr</th>
              <th>Course Code</th>
              <th>Course Title</th>
              <th>Course Type</th>
              <th>Course System</th>
              <th>Faculty</th>
              <th>Slot</th>
              <th>Course Mode</th>
            </tr>
          </thead>
          <tbody>${courseRows}</tbody>
        </table>
      </div>
    </body>
  </html>`;
}

const FALL_DOM_HTML = buildVtopMarksHtml({
  semesterValue: "VL20252601",
  semesterLabel: "Fall Semester 2025-26",
  studentRegNo: "25BIT0374",
  courses: [
    {
      slNo: 1,
      classNbr: "VL2025260100101",
      code: "BMAT202L",
      title: "Probability and Statistics",
      type: "Theory Only",
      system: "CAL",
      faculty: "Dr. Ananya Rao",
      slot: "A1+TA1",
      mode: "General",
      marks: [
        { slNo: 1, title: "CAT - I", max: "50", weightPct: "15", status: "Present", scored: "41.5", weightMark: "12.45" },
        { slNo: 2, title: "CAT - II", max: "50", weightPct: "15", status: "Absent", scored: "Absent", weightMark: "0" },
        { slNo: 3, title: "Digital Assignment - I", max: "10", weightPct: "10", status: "Present", scored: "9", weightMark: "9" },
        { slNo: 4, title: "Quiz - I", max: "10", weightPct: "10", status: "Present", scored: "8", weightMark: "8" },
        { slNo: 5, title: "Quiz - II", max: "10", weightPct: "10", status: "Yet to be uploaded", scored: "-", weightMark: "-" },
        { slNo: 6, title: "FAT", max: "100", weightPct: "40", status: "", scored: "", weightMark: "" },
      ],
    },
    {
      slNo: 2,
      classNbr: "VL2025260100202",
      code: "BCSE103E",
      title: "Computer Programming: Java",
      type: "Embedded Theory",
      system: "CAL",
      faculty: "Dr. Vikram Patel",
      slot: "B1+TB1",
      mode: "General",
      marks: [
        { slNo: 1, title: "CAT - I", max: "50", weightPct: "15", status: "Present", scored: "38", weightMark: "11.4" },
        { slNo: 2, title: "CAT - II", max: "50", weightPct: "15", status: "Present", scored: "44", weightMark: "13.2" },
        { slNo: 3, title: "Digital Assignment - I", max: "10", weightPct: "10", status: "Present", scored: "9.5", weightMark: "9.5" },
        { slNo: 4, title: "Digital Assignment - II", max: "10", weightPct: "10", status: "Present", scored: "10", weightMark: "10" },
        { slNo: 5, title: "Quiz - I", max: "10", weightPct: "10", status: "Present", scored: "8", weightMark: "8" },
        { slNo: 6, title: "FAT", max: "100", weightPct: "40", status: "Present", scored: "82", weightMark: "32.8" },
      ],
    },
    {
      slNo: 3,
      classNbr: "VL2025260100203",
      code: "BCSE103E",
      title: "Computer Programming: Java",
      type: "Embedded Lab",
      system: "CAL",
      faculty: "Dr. Vikram Patel",
      slot: "L31+L32",
      mode: "General",
      marks: [
        { slNo: 1, title: "Lab Assessment 1", max: "10", weightPct: "20", status: "Present", scored: "9", weightMark: "18" },
        { slNo: 2, title: "Lab Assessment 2", max: "10", weightPct: "20", status: "Present", scored: "10", weightMark: "20" },
        { slNo: 3, title: "Lab Assessment 3", max: "10", weightPct: "20", status: "Present", scored: "8.5", weightMark: "17" },
        { slNo: 4, title: "Lab FAT", max: "50", weightPct: "40", status: "Present", scored: "45", weightMark: "36" },
      ],
    },
    {
      slNo: 4,
      classNbr: "VL2025260100304",
      code: "BSTS102P",
      title: "Quantitative Skills Practice II",
      type: "Lab Only",
      system: "CAL",
      faculty: "Prof. Meera Iyer",
      slot: "L11+L12",
      mode: "General",
      marks: [
        { slNo: 1, title: "Assessment 1", max: "10", weightPct: "30", status: "Present", scored: "9", weightMark: "27" },
        { slNo: 2, title: "Assessment 2", max: "10", weightPct: "30", status: "Present", scored: "8", weightMark: "24" },
        { slNo: 3, title: "Lab FAT", max: "50", weightPct: "40", status: "Yet to be uploaded", scored: "--", weightMark: "--" },
      ],
    },
  ],
});

const WINTER_DOM_HTML = buildVtopMarksHtml({
  semesterValue: "VL20252605",
  semesterLabel: "Winter Semester 2025-26",
  studentRegNo: "25BIT0374",
  courses: [
    {
      slNo: 1,
      classNbr: "VL2025260500401",
      code: "BCSE204L",
      title: "Design and Analysis of Algorithms",
      type: "Theory Only",
      system: "CAL",
      faculty: "Dr. Karthik S",
      slot: "C1+TC1",
      mode: "General",
      marks: [
        { slNo: 1, title: "CAT - I", max: "50", weightPct: "15", status: "Present", scored: "40", weightMark: "12" },
        { slNo: 2, title: "CAT - II", max: "50", weightPct: "15", status: "Present", scored: "42", weightMark: "12.6" },
      ],
    },
    {
      slNo: 2,
      classNbr: "VL2025260500402",
      code: "BCSE204P",
      title: "Design and Analysis of Algorithms Lab",
      type: "Lab Only",
      system: "CAL",
      faculty: "Dr. Karthik S",
      slot: "L43+L44",
      mode: "General",
      marks: [
        { slNo: 1, title: "Lab Assessment 1", max: "10", weightPct: "25", status: "Present", scored: "9.5", weightMark: "23.75" },
        { slNo: 2, title: "Lab FAT", max: "50", weightPct: "40", status: "Present", scored: "43", weightMark: "34.4" },
      ],
    },
  ],
});

describe("extension parser.js", () => {
  it("parses Theory Only, Lab Only, Embedded Theory, and Embedded Lab cleanly with missing and Absent marks", () => {
    const dom = new JSDOM(FALL_DOM_HTML);
    const parsed = parser.parseVtopMarks(dom.window.document);

    expect(parsed.semester).toBe("Fall Semester 2025-26");
    expect(parsed.courses).toHaveLength(4);
    expect(parsed.courses.map((c) => c.courseType)).toEqual([
      "Theory Only",
      "Embedded Theory",
      "Embedded Lab",
      "Lab Only",
    ]);

    const math = parsed.courses[0]!;
    expect(math).toMatchObject({
      classNbr: "VL2025260100101",
      courseCode: "BMAT202L",
      courseTitle: "Probability and Statistics",
      courseType: "Theory Only",
      faculty: "Dr. Ananya Rao",
      slot: "A1+TA1",
    });
    expect(math.assessments[0]).toMatchObject({ title: "CAT - I", maxMark: 50, weightagePct: 15, scoredMark: 41.5, absent: false });
    expect(math.assessments[1]).toMatchObject({ title: "CAT - II", status: "Absent", scoredMark: null, absent: true });
    expect(math.assessments[4]).toMatchObject({ title: "Quiz - II", scoredMark: null, absent: false });
    expect(math.assessments[5]).toMatchObject({ title: "FAT", scoredMark: null, absent: false });

    const embTheory = parsed.courses[1]!;
    const embLab = parsed.courses[2]!;
    expect(embTheory.courseCode).toBe("BCSE103E");
    expect(embLab.courseCode).toBe("BCSE103E");
    expect(embTheory.slot).toBe("B1+TB1");
    expect(embLab.slot).toBe("L31+L32");
    expect(embLab.assessments).toHaveLength(4);

    // Ensure zero PII (student regNo or name) appears in parsed output
    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain("25BIT0374");
    expect(serialized).not.toContain("Jane Doe");
  });

  it("parses Winter Semester VTOP Marks DOM accurately", () => {
    const dom = new JSDOM(WINTER_DOM_HTML);
    const parsed = parser.parseVtopMarks(dom.window.document);

    expect(parsed.semester).toBe("Winter Semester 2025-26");
    expect(parsed.courses).toHaveLength(2);
    expect(parsed.courses[0]).toMatchObject({
      classNbr: "VL2025260500401",
      courseCode: "BCSE204L",
      courseType: "Theory Only",
      slot: "C1+TC1",
    });
    expect(parsed.courses[1]).toMatchObject({
      classNbr: "VL2025260500402",
      courseCode: "BCSE204P",
      courseType: "Lab Only",
      slot: "L43+L44",
    });
  });

  it("safely parses saved vtop-fall-sem.html and vtop-winter-sem.html shells without throwing or leaking PII", () => {
    for (const file of ["vtop-fall-sem.html", "vtop-winter-sem.html"]) {
      const fullPath = path.join(FIXTURES_DIR, file);
      const html = fs.readFileSync(fullPath, "utf8");
      const dom = new JSDOM(html);
      const parsed = parser.parseVtopMarks(dom.window.document);
      expect(Array.isArray(parsed.courses)).toBe(true);
      expect(JSON.stringify(parsed)).not.toContain("25BIT0374");
    }
  });

  it("ignores VTOP Home and Attendance tables and returns 0 courses", () => {
    const homeAndAttendanceHtml = `<!DOCTYPE html>
    <html>
      <body>
        <div class="card">
          <h5>CURRENT SEMESTER COURSE REGISTRATION DETAILS</h5>
          <span>WINSEM2026-27</span>
          <table class="customTable">
            <thead>
              <tr class="tableHeader">
                <th>#</th>
                <th>Code - Course Name</th>
                <th>Type</th>
                <th>Attendance</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              <tr class="tableContent">
                <td>1</td>
                <td>BACSE108 - Mathematical Foundations of Quantum Technologies</td>
                <td>TH</td>
                <td>100.0</td>
                <td>Excellent - Keep going</td>
              </tr>
              <tr class="tableContent">
                <td>2</td>
                <td>BAITE202 - Database Information Systems</td>
                <td>ELA</td>
                <td>100.0</td>
                <td>Excellent - Keep going</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="card">
          <table class="customTable">
            <thead>
              <tr>
                <th>Sl.No.</th>
                <th>Course Code</th>
                <th>Course Type</th>
                <th>Faculty</th>
                <th>Slot</th>
                <th>Attended</th>
                <th>Total Classes</th>
                <th>Percentage</th>
                <th>Debar</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>1</td>
                <td>BAITE301</td>
                <td>ETH</td>
                <td>Dr. Test</td>
                <td>A1+TA1</td>
                <td>24</td>
                <td>30</td>
                <td>80%</td>
                <td>Permitted</td>
              </tr>
            </tbody>
          </table>
        </div>
      </body>
    </html>`;

    const dom = new JSDOM(homeAndAttendanceHtml);
    const parsed = parser.parseVtopMarks(dom.window.document);
    expect(parsed.courses).toEqual([]);
  });

  it("rejects outer course rows whose nested table lacks Mark Title / Max. Mark / Weightage % / Scored Mark headers", () => {
    const wrongNestedHtml = `<!DOCTYPE html>
    <html>
      <body>
        <table class="customTable">
          <thead>
            <tr>
              <th>Sl.No.</th>
              <th>ClassNbr</th>
              <th>Course Code</th>
              <th>Course Title</th>
              <th>Course Type</th>
              <th>Faculty</th>
              <th>Slot</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>1</td>
              <td>VL2025260500999</td>
              <td>BAITE301</td>
              <td>Machine Learning</td>
              <td>Embedded Theory</td>
              <td>Dr. X</td>
              <td>A1+TA1</td>
            </tr>
            <tr>
              <td colspan="7">
                <table class="customTable-level1">
                  <thead>
                    <tr>
                      <th>Sl.No.</th>
                      <th>Date</th>
                      <th>Attended</th>
                      <th>Total Classes</th>
                      <th>Percentage</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td>1</td><td>11-Dec-2026</td><td>1</td><td>1</td><td>100</td></tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>`;

    const dom = new JSDOM(wrongNestedHtml);
    const parsed = parser.parseVtopMarks(dom.window.document);
    expect(parsed.courses).toEqual([]);
  });
});

describe("extension sync API + idempotent upsert", () => {
  const cfg = loadConfig({
    GOOGLE_CLIENT_ID: "cid",
    SESSION_SECRET: "x".repeat(40),
    ALLOWED_EMAIL_DOMAINS: "vitstudent.ac.in",
    ADMIN_EMAILS: "",
    CLIENT_ORIGINS: "http://localhost:5173",
    MIN_PEERS: "2",
  } as any);

  const ORIGIN = "http://localhost:5173";
  const EXT_ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
  const users: UserRecord[] = [
    { id: "1".padStart(24, "0"), email: "student1@vitstudent.ac.in", name: "Student One", role: "student" },
    { id: "2".padStart(24, "0"), email: "student2@vitstudent.ac.in", name: "Student Two", role: "student" },
  ];
  const store: UserStore = {
    async upsertGoogleUser() { throw new Error("unused"); },
    async findById(id) { return users.find((u) => u.id === id) ?? null; },
  };

  let app: ReturnType<typeof createApp>;
  let data: ReturnType<typeof memData>;

  beforeEach(() => {
    data = memData();
    app = createApp({ cfg, store, data, verify: async () => { throw new Error("unused"); } });
  });

  async function getSyncToken(userIndex: number) {
    const session = signSession(users[userIndex]!.id, cfg);
    const res = await request(app)
      .post("/api/auth/extension-token")
      .set("Origin", ORIGIN)
      .set("Cookie", `ca_session=${session}`)
      .send({});
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
    return res.body.token as string;
  }

  it("supports chrome-extension://* CORS preflight and rejects extension token as session cookie", async () => {
    const token = await getSyncToken(0);

    const preflight = await request(app)
      .options("/api/extension/sync-marks")
      .set("Origin", EXT_ORIGIN);
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(EXT_ORIGIN);

    // Extension token must not work as ca_session cookie
    const badCookie = await request(app).get("/api/auth/me").set("Cookie", `ca_session=${token}`);
    expect(badCookie.status).toBe(401);

    // Unauthenticated sync is rejected
    const noAuth = await request(app)
      .post("/api/extension/sync-marks")
      .set("Origin", EXT_ORIGIN)
      .send({ semester: "Fall Semester 2025-26", courses: [] });
    expect(noAuth.status).toBe(401);
  });

  it("syncs Theory-only, Lab-only, Embedded Theory, and Embedded Lab without overwriting Embedded Theory, and upserts idempotently", async () => {
    const token1 = await getSyncToken(0);
    const token2 = await getSyncToken(1);

    const dom = new JSDOM(FALL_DOM_HTML);
    const payload = parser.parseVtopMarks(dom.window.document);

    // First sync for student 1
    const first = await request(app)
      .post("/api/extension/sync-marks")
      .set("Origin", EXT_ORIGIN)
      .set("Authorization", `Bearer ${token1}`)
      .send(payload);

    expect(first.status).toBe(200);
    expect(first.headers["access-control-allow-origin"]).toBe(EXT_ORIGIN);
    expect(first.body.summary).toMatchObject({
      coursesSynced: 4,
      marksCreated: 15,
      marksUpdated: 0,
      marksUnchanged: 0,
    });

    const s1Cookie = `ca_session=${signSession(users[0]!.id, cfg)}`;
    const mine1 = await request(app).get("/api/cohorts/mine").set("Cookie", s1Cookie);
    expect(mine1.status).toBe(200);
    expect(mine1.body.cohorts).toHaveLength(4);

    // Verify Embedded Theory and Embedded Lab are distinct entries for BCSE103E
    const embeddedTheory = mine1.body.cohorts.find((c: any) => c.courseCode === "BCSE103E" && c.courseType === "Embedded Theory");
    const embeddedLab = mine1.body.cohorts.find((c: any) => c.courseCode === "BCSE103E" && c.courseType === "Embedded Lab");
    expect(embeddedTheory).toBeDefined();
    expect(embeddedLab).toBeDefined();
    expect(embeddedTheory.id).not.toBe(embeddedLab.id);
    expect(embeddedTheory.componentWeights).toEqual({ theory: 1 });
    expect(embeddedLab.componentWeights).toEqual({ lab: 1 });
    expect(embeddedTheory.marksEntered).toBe(6);
    expect(embeddedLab.marksEntered).toBe(4);

    // Second sync for student 1 with updated mark (BMAT202L CAT1 41.5 -> 45, Quiz II now 9)
    const updatedPayload = structuredClone(payload);
    updatedPayload.courses[0]!.assessments[0]!.scoredMark = 45;
    updatedPayload.courses[0]!.assessments[4]!.scoredMark = 9;
    updatedPayload.courses[0]!.assessments[4]!.status = "Present";

    const second = await request(app)
      .post("/api/extension/sync-marks")
      .set("Origin", EXT_ORIGIN)
      .set("Authorization", `Bearer ${token1}`)
      .send(updatedPayload);

    expect(second.status).toBe(200);
    expect(second.body.summary).toMatchObject({
      coursesSynced: 4,
      marksCreated: 1,
      marksUpdated: 1,
      marksUnchanged: 14,
    });

    // Still only 4 enrolled courses (no duplicate cohorts or enrollments)
    const mineAfter = await request(app).get("/api/cohorts/mine").set("Cookie", s1Cookie);
    expect(mineAfter.body.cohorts).toHaveLength(4);

    const mathCohort = mineAfter.body.cohorts.find((c: any) => c.courseCode === "BMAT202L");
    const mathMarks = await request(app).get(`/api/cohorts/${mathCohort.id}/marks`).set("Cookie", s1Cookie);
    const cat1 = mathMarks.body.marks.find((m: any) => m.code === "CAT1");
    expect(cat1).toMatchObject({ rawMark: 45, revisionCount: 1 });

    // Sync student 2 into the same classes so standing/engine computes class statistics (minPeers = 2)
    const s2Payload = structuredClone(payload);
    s2Payload.courses[0]!.assessments[0]!.scoredMark = 35;
    s2Payload.courses[0]!.assessments[4]!.scoredMark = 7;
    s2Payload.courses[0]!.assessments[4]!.status = "Present";

    const sync2 = await request(app)
      .post("/api/extension/sync-marks")
      .set("Origin", EXT_ORIGIN)
      .set("Authorization", `Bearer ${token2}`)
      .send(s2Payload);
    expect(sync2.status).toBe(200);

    const standing = await request(app).get(`/api/cohorts/${mathCohort.id}/standing`).set("Cookie", s1Cookie);
    expect(standing.status).toBe(200);
    expect(standing.body.standing.available).toBe(true);
    expect(standing.body.standing.n).toBe(2);
    expect(standing.body.standing.yourScaled).toBeGreaterThan(standing.body.standing.mean);
  });

  it("allows a non-admin @vitstudent.ac.in student (not in ADMIN_EMAILS) to generate a token and sync marks into a brand-new cohort", async () => {
    const adminOnlyCfg = loadConfig({
      GOOGLE_CLIENT_ID: "cid",
      SESSION_SECRET: "x".repeat(40),
      ALLOWED_EMAIL_DOMAINS: "vitstudent.ac.in",
      ADMIN_EMAILS: "boss@vitstudent.ac.in",
      CLIENT_ORIGINS: ORIGIN,
      MIN_PEERS: "2",
    } as any);

    const localUsers = new Map<string, UserRecord>();
    const localStore: UserStore = {
      async upsertGoogleUser(p) {
        const rec: UserRecord = {
          id: localUsers.get(p.sub)?.id ?? "9".padStart(24, "0"),
          email: p.email,
          name: p.name,
          picture: p.picture,
          role: p.role,
        };
        localUsers.set(p.sub, rec);
        return rec;
      },
      async findById(id) {
        return [...localUsers.values()].find((u) => u.id === id) ?? null;
      },
    };
    const localData = memData();
    const localApp = createApp({
      cfg: adminOnlyCfg,
      store: localStore,
      data: localData,
      verify: async () => ({
        sub: "non-admin-sub",
        email: "nonadmin.student2025@vitstudent.ac.in",
        email_verified: true,
        hd: "vitstudent.ac.in",
        name: "Regular Student",
      }),
    });

    const agent = request.agent(localApp);
    const signIn = await agent
      .post("/api/auth/google")
      .set("Origin", ORIGIN)
      .send({ credential: "t".repeat(30) });
    expect(signIn.status).toBe(200);
    expect(signIn.body.user.role).toBe("student");

    // Non-admin student cannot hit admin route, confirming they are not admin
    const adminRes = await agent.post("/api/admin/cohorts").set("Origin", ORIGIN).send({
      courseCode: "BCSE101E", facultyName: "Dr. Rao", slot: "A1", semester: "Winter 2025-26", courseType: "theory",
    });
    expect(adminRes.status).toBe(403);

    // Non-admin student CAN generate an extension sync token
    const tokRes = await agent.post("/api/auth/extension-token").set("Origin", ORIGIN).send({});
    expect(tokRes.status).toBe(200);
    const token = tokRes.body.token as string;
    expect(typeof token).toBe("string");

    // Non-admin student CAN sync marks into a brand-new cohort
    const dom = new JSDOM(WINTER_DOM_HTML);
    const payload = parser.parseVtopMarks(dom.window.document);
    const syncRes = await request(localApp)
      .post("/api/extension/sync-marks")
      .set("Origin", EXT_ORIGIN)
      .set("Authorization", `Bearer ${token}`)
      .send(payload);
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.summary).toMatchObject({
      coursesSynced: 2,
      marksCreated: 4,
      marksUpdated: 0,
      marksUnchanged: 0,
    });

    const mine = await agent.get("/api/cohorts/mine");
    expect(mine.status).toBe(200);
    expect(mine.body.cohorts).toHaveLength(2);
  });
});
