import { useEffect, useState } from "react";
import { api, ApiError, type Cohort, type NewClass } from "./api";

const GRADES = ["S", "A", "B", "C", "D", "E"] as const;
const DEFAULT_CUTOFFS = { S: 90, A: 80, B: 70, C: 60, D: 50, E: 40 };
const empty = { courseCode: "", courseTitle: "", facultyName: "", slot: "", semester: "" };

export function Admin({ onOpen }: { onOpen: (id: string) => void }) {
  const [f, setF] = useState(empty);
  const [courseType, setType] = useState<NewClass["courseType"]>("theory");
  const [ratio, setRatio] = useState<"3:1" | "1:1">("3:1");
  const [mode, setMode] = useState<NewClass["gradingMode"]>("relative");
  const [cut, setCut] = useState<Record<string, string>>(Object.fromEntries(GRADES.map((g) => [g, String(DEFAULT_CUTOFFS[g])])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [issues, setIssues] = useState<{ path: string; message: string }[]>([]);
  const [made, setMade] = useState<Cohort | null>(null);
  const [recent, setRecent] = useState<Cohort[]>([]);
  const refresh = () => api.search({}).then((r) => setRecent(r.cohorts)).catch(() => {});
  useEffect(() => { refresh(); }, []);

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const bad = (path: string) => issues.some((i) => i.path === path);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(""); setIssues([]); setMade(null);
    const body: NewClass = {
      courseCode: f.courseCode, ...(f.courseTitle.trim() && { courseTitle: f.courseTitle }), facultyName: f.facultyName, slot: f.slot, semester: f.semester,
      courseType, ...(courseType === "embedded" && { embeddedRatio: ratio }), gradingMode: mode,
      ...(mode === "absolute" && { absoluteCutoffs: Object.fromEntries(GRADES.map((g) => [g, Number(cut[g])])) as NewClass["absoluteCutoffs"] }),
    };
    try { setMade((await api.createClass(body)).cohort); setF({ ...empty, semester: f.semester, facultyName: "" }); refresh(); }
    catch (x) {
      if (x instanceof ApiError && x.status === 409) setErr("That class already exists (same course, faculty, slot and semester).");
      else if (x instanceof ApiError && x.issues.length) { setIssues(x.issues); setErr("Please fix the highlighted fields."); }
      else setErr((x as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <section>
      <h2>Create a class</h2>
      <p className="muted small">A class is one course taught by one faculty in one slot in one semester. Students find and join it by those details. The assessment list and weights come from the template; marks can't be edited by admins.</p>
      <form className="card" onSubmit={submit}>
        <div className="grid2">
          <label>Course code<input className={bad("courseCode") ? "bad" : ""} value={f.courseCode} onChange={set("courseCode")} placeholder="BCSE101E" required /></label>
          <label>Course title (optional)<input value={f.courseTitle} onChange={set("courseTitle")} placeholder="Data Structures" /></label>
          <label>Faculty<input className={bad("facultyName") ? "bad" : ""} value={f.facultyName} onChange={set("facultyName")} placeholder="Dr. Rao" required /></label>
          <label>Slot<input className={bad("slot") ? "bad" : ""} value={f.slot} onChange={set("slot")} placeholder="A1+TA1" required /></label>
          <label>Semester<input className={bad("semester") ? "bad" : ""} value={f.semester} onChange={set("semester")} placeholder="Winter 2026-27" required /></label>
          <label>Course type
            <select value={courseType} onChange={(e) => setType(e.target.value as NewClass["courseType"])}>
              <option value="theory">Theory only</option><option value="lab">Lab only</option><option value="embedded">Embedded (theory + lab)</option></select></label>
          {courseType === "embedded" && <label>Theory : lab weighting
            <select value={ratio} onChange={(e) => setRatio(e.target.value as "3:1" | "1:1")}><option value="3:1">3 : 1</option><option value="1:1">1 : 1</option></select></label>}
          <label>Grading
            <select value={mode} onChange={(e) => setMode(e.target.value as NewClass["gradingMode"])}><option value="relative">Relative (mean and SD)</option><option value="absolute">Absolute (fixed cutoffs)</option></select></label>
        </div>
        {mode === "absolute" && (
          <div style={{ marginTop: 12 }}>
            <div className="small muted">Minimum final marks for each grade (must descend from S to E)</div>
            <div className="row" style={{ margin: "6px 0 0" }}>{GRADES.map((g) => (
              <label key={g} style={{ minWidth: 70, flex: "0 1 80px" }}>{g}<input inputMode="decimal" value={cut[g]} onChange={(e) => setCut({ ...cut, [g]: e.target.value })} /></label>))}</div>
          </div>
        )}
        {err && <p className="error">{err}</p>}
        {issues.length > 0 && <ul className="small error">{issues.map((i, k) => <li key={k}>{i.path || "form"}: {i.message}</li>)}</ul>}
        <div style={{ marginTop: 14 }}><button disabled={busy}>{busy ? "Creating…" : "Create class"}</button></div>
      </form>

      {made && (
        <div className="card ok" style={{ marginTop: 12 }}>
          <strong>Created {made.courseCode}</strong> · {made.facultyName} · Slot {made.slot} · {made.semester}
          <div className="small muted">{made.assessments.length} assessments from the {courseType} template.</div>
          <button style={{ marginTop: 8 }} onClick={() => onOpen(made.id)}>Open it</button>
        </div>
      )}

      <h3 style={{ marginTop: 28 }}>Existing classes</h3>
      {recent.length === 0 ? <p className="muted small">None yet.</p> : (
        <ul className="list">{recent.map((c) => (
          <li key={c.id} className="card"><div><strong>{c.courseCode}</strong> {c.courseTitle && <span className="muted">· {c.courseTitle}</span>}
            <div className="small muted">{c.facultyName} · Slot {c.slot} · {c.semester} · {c.gradingMode}</div></div>
            <button className="ghost" onClick={() => onOpen(c.id)}>Open</button></li>))}</ul>
      )}
    </section>
  );
}
