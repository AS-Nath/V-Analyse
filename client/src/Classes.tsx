import { useEffect, useMemo, useState } from "react";
import { api, type Cohort, type MyCohort } from "./api";
import { accent } from "./ui";

const LIMIT = 50;   // the API returns at most 50 classes per request

export function Classes({ mine, query, onOpen, onJoined }: { mine: MyCohort[] | null; query: string; onOpen: (id: string) => void; onJoined: () => void }) {
  const [all, setAll] = useState<Cohort[] | null>(null);
  const [text, setText] = useState(query);
  const [f, setF] = useState({ faculty: "", slot: "", semester: "" });
  const [err, setErr] = useState("");
  useEffect(() => setText(query), [query]);
  useEffect(() => { api.search({}).then((r) => setAll(r.cohorts)).catch((e) => setErr(e.message)); }, []);

  const joined = useMemo(() => new Set((mine ?? []).map((c) => c.id)), [mine]);
  const opts = (k: "facultyName" | "slot" | "semester") => [...new Set((all ?? []).map((c) => c[k]))].sort();
  const rows = (all ?? []).filter((c) => {
    const t = text.trim().toLowerCase();
    return (!t || [c.courseCode, c.courseTitle ?? "", c.facultyName, c.slot, c.semester].some((s) => s.toLowerCase().includes(t)))
      && (!f.faculty || c.facultyName === f.faculty) && (!f.slot || c.slot === f.slot) && (!f.semester || c.semester === f.semester);
  });
  async function join(c: Cohort) { try { await api.enroll(c.id); onJoined(); onOpen(c.id); } catch (x) { setErr((x as Error).message); } }
  const sel = (k: keyof typeof f, label: string, values: string[]) => (
    <select value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-label={label}><option value="">{label}</option>{values.map((v) => <option key={v}>{v}</option>)}</select>);

  return (
    <>
      <div><div className="findhero"><span className="badge pill">✦ YOUR NEXT CLASS IS WAITING</span><h1 style={{ marginTop: 14 }}>Find your classroom.</h1><p>Join your course cohort as easily as joining a playlist.</p></div>
        <div className="bigsearch"><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by course code, name or faculty…" aria-label="Search classes" /></div></div>
      <div className="filters">{sel("faculty", "Faculty", opts("facultyName"))}{sel("slot", "Slot", opts("slot"))}{sel("semester", "Semester", opts("semester"))}</div>
      {err && <p className="error">{err}</p>}
      {all && rows.length === 0 && <p className="muted">No matching class yet. Classes are created by an admin; ask for yours to be added.</p>}
      {all && all.length >= LIMIT && <p className="small muted">Showing the first {LIMIT} classes. Use the search box or filters to narrow down.</p>}
      <div className="cgrid">{rows.map((c, i) => (
        <div key={c.id} className={`fcard acc-${accent(i)}`}>
          <div className="code">{c.courseCode}</div><div style={{ fontWeight: 700 }}>{c.courseTitle ?? "—"}</div>
          <div className="small muted">{c.facultyName}</div>
          <div><span className="pill soft">{c.slot}</span> <span className="pill soft">{c.semester}</span></div>
          <div className="ft"><span className="small muted">{c.gradingMode === "relative" ? "Relative" : "Absolute"} grading</span>
            {joined.has(c.id) ? <button className="ghost" onClick={() => onOpen(c.id)}>✓ Enrolled · Open</button> : <button className="lime" onClick={() => join(c)}>Join Class →</button>}</div>
        </div>))}</div>
    </>
  );
}
