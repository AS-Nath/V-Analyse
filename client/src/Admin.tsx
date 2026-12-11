import { useEffect, useState } from "react";
import { embedded, labOnly, theoryOnly } from "@cohort/engine";
import { api, ApiError, type Cohort, type NewClass } from "./api";
import { accent } from "./ui";

const GRADES = ["S", "A", "B", "C", "D", "E"] as const;
const GRADE_ACC = ["purple", "lime", "blue", "orange", "pink", "grey"];
const DEFAULT_CUTOFFS = { S: 90, A: 80, B: 70, C: 60, D: 50, E: 40 };
const empty = { courseCode: "", courseTitle: "", facultyName: "", slot: "", semester: "" };
const typeOf = (c: Cohort) => (Object.keys(c.componentWeights).length > 1 ? "Embedded" : c.componentWeights.lab ? "Lab" : "Theory");

/** Admins are students too: this lists class details only (no enrolment counts, no marks). */
export function AdminDirectory({ onOpen, onCreate }: { onOpen: (id: string) => void; onCreate: () => void }) {
  const [rows, setRows] = useState<Cohort[]>([]);
  const [q, setQ] = useState("");
  useEffect(() => { api.search({}).then((r) => setRows(r.cohorts)).catch(() => {}); }, []);
  const t = q.trim().toLowerCase();
  const shown = rows.filter((c) => !t || [c.courseCode, c.courseTitle ?? "", c.facultyName, c.slot, c.semester].some((s) => s.toLowerCase().includes(t)));
  return (
    <>
      <div className="row" style={{ alignItems: "center" }}><div className="pagehead grow"><h1>Cohort directory</h1><p>Classes students can find and join.</p></div><button onClick={onCreate}>+ Create Cohort →</button></div>
      <div className="search" style={{ flex: "none", maxWidth: 380 }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search course, faculty or slot…" /></div>
      <div className="card scroll"><table className="dtable">
        <thead><tr><th>Course</th><th>Faculty</th><th>Slot</th><th>Semester</th><th>Type</th><th>Grading</th><th /></tr></thead>
        <tbody>{shown.map((c) => <tr key={c.id}><td>{c.courseCode}</td><td>{c.facultyName}</td><td>{c.slot}</td><td>{c.semester}</td><td>{typeOf(c)}</td><td style={{ textTransform: "capitalize" }}>{c.gradingMode}</td><td><button className="ghost" onClick={() => onOpen(c.id)}>Open</button></td></tr>)}</tbody>
      </table>{shown.length === 0 && <p className="empty">No classes yet.</p>}</div>
      <p className="small muted">Marks, and who has joined, are not visible to administrators.</p>
    </>
  );
}

export function CreateCohort({ onOpen }: { onOpen: (id: string) => void }) {
  const [f, setF] = useState(empty);
  const [courseType, setType] = useState<NewClass["courseType"]>("theory");
  const [ratio, setRatio] = useState<"3:1" | "1:1">("3:1");
  const [mode, setMode] = useState<NewClass["gradingMode"]>("relative");
  const [cut, setCut] = useState<Record<string, string>>(Object.fromEntries(GRADES.map((g) => [g, String(DEFAULT_CUTOFFS[g])])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [issues, setIssues] = useState<{ path: string; message: string }[]>([]);
  const [made, setMade] = useState<Cohort | null>(null);

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const bad = (path: string) => issues.some((i) => i.path === path);

  // Preview of the assessment weights the template will give students (read-only, from the engine templates).
  const cfg = courseType === "theory" ? theoryOnly() : courseType === "lab" ? labOnly() : embedded(ratio);
  const groups: Record<string, number> = {};
  for (const a of cfg.assessments) {
    const k = /^CAT/.test(a.code) ? "CATs" : /^I\d/.test(a.code) ? "Internals" : a.code === "FAT" ? "FAT" : "Labs";
    groups[k] = (groups[k] ?? 0) + a.weight * (cfg.componentWeights[a.component] ?? 0);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(""); setIssues([]); setMade(null);
    const body: NewClass = {
      courseCode: f.courseCode, ...(f.courseTitle.trim() && { courseTitle: f.courseTitle }), facultyName: f.facultyName, slot: f.slot, semester: f.semester,
      courseType, ...(courseType === "embedded" && { embeddedRatio: ratio }), gradingMode: mode,
      ...(mode === "absolute" && { absoluteCutoffs: Object.fromEntries(GRADES.map((g) => [g, Number(cut[g])])) as NewClass["absoluteCutoffs"] }),
    };
    try { setMade((await api.createClass(body)).cohort); setF({ ...empty, semester: f.semester }); }
    catch (x) {
      if (x instanceof ApiError && x.status === 409) setErr("That class already exists (same course, faculty, slot and semester).");
      else if (x instanceof ApiError && x.issues.length) { setIssues(x.issues); setErr("Please fix the highlighted fields."); }
      else setErr((x as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <>
      <div className="pagehead"><h1>Create a new cohort</h1><p>Set the course structure once. Students get a clear, consistent workspace. A class is one course, one faculty, one slot, one semester; the assessment list comes from the template.</p></div>
      <div className="adm">
        <form className="card" onSubmit={submit}>
          <h3>Course details</h3>
          <div className="grid2" style={{ marginTop: 14 }}>
            <label>Course code<input className={bad("courseCode") ? "bad" : ""} value={f.courseCode} onChange={set("courseCode")} placeholder="BCSE101E" required /></label>
            <label>Faculty name<input className={bad("facultyName") ? "bad" : ""} value={f.facultyName} onChange={set("facultyName")} placeholder="Dr. Rao" required /></label>
            <label>Course title (optional)<input value={f.courseTitle} onChange={set("courseTitle")} placeholder="Data Structures" /></label>
            <label>Slot<input className={bad("slot") ? "bad" : ""} value={f.slot} onChange={set("slot")} placeholder="A1+TA1" required /></label>
            <label>Semester<input className={bad("semester") ? "bad" : ""} value={f.semester} onChange={set("semester")} placeholder="Winter 2026-27" required /></label>
          </div>
          <p className="small muted" style={{ marginBottom: 6 }}>Course type</p>
          <div className="chips">{(["theory", "lab", "embedded"] as const).map((t) => <button type="button" key={t} className={"chip" + (courseType === t ? " on" : "")} onClick={() => setType(t)} style={{ textTransform: "capitalize" }}>{t}</button>)}</div>
          {courseType === "embedded" && <><p className="small muted" style={{ marginBottom: 6 }}>Theory : lab weighting</p><div className="chips">{(["3:1", "1:1"] as const).map((r) => <button type="button" key={r} className={"chip" + (ratio === r ? " on" : "")} onClick={() => setRatio(r)}>{r}</button>)}</div></>}
          <p className="small muted" style={{ marginBottom: 6 }}>Grading mode</p>
          <div className="chips">{(["relative", "absolute"] as const).map((m) => <button type="button" key={m} className={"chip" + (mode === m ? " on" : "")} onClick={() => setMode(m)}>{m === "relative" ? "Relative (mean and SD)" : "Absolute (fixed cutoffs)"}</button>)}</div>
          {mode === "absolute" && <>
            <h3 style={{ marginTop: 22 }}>Grade cutoff configuration</h3><p className="small muted">Minimum final marks for each grade (must descend from S to E)</p>
            <div className="cutgrid">{GRADES.map((g, i) => <label key={g} className={`acc-${GRADE_ACC[i]}`}>{g}<input inputMode="decimal" value={cut[g]} onChange={(e) => setCut({ ...cut, [g]: e.target.value })} /></label>)}</div></>}
          {err && <p className="error">{err}</p>}
          {issues.length > 0 && <ul className="small error">{issues.map((i, k) => <li key={k}>{i.path || "form"}: {i.message}</li>)}</ul>}
          <div style={{ marginTop: 20 }}><button disabled={busy}>{busy ? "Creating…" : "Create class"}</button></div>
          {made && <div className="callout" style={{ marginTop: 16 }}><b>Created {made.courseCode}</b>{made.facultyName} · Slot {made.slot} · {made.semester}. <button type="button" className="link" onClick={() => onOpen(made.id)}>Open it →</button></div>}
        </form>
        <aside className="card purple prev">
          <span className="pill">STUDENT PREVIEW</span>
          <div className="code" style={{ marginTop: 14 }}>{f.courseCode.toUpperCase() || "COURSE"}</div>
          <h3>{f.courseTitle || "Course title"}</h3><p className="small">{f.facultyName || "Faculty"} • {f.slot || "Slot"}</p>
          <div className="gm"><span className="small muted">GRADING MODE</span><b>{mode === "relative" ? "Relative" : "Absolute"}</b></div>
          <p className="small" style={{ marginBottom: 4 }}>Assessment weight (% of final)</p>
          {Object.entries(groups).map(([k, v], i) => <div className="pw" key={k}><span>{k}</span><span className={`track acc-${accent(i)}`}><i style={{ width: `${v}%` }} /></span><span>{Math.round(v)}%</span></div>)}
        </aside>
      </div>
    </>
  );
}
