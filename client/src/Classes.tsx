import { useState } from "react";
import { api, type Cohort } from "./api";

export function Classes({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState({ courseCode: "", slot: "", faculty: "" });
  const [rows, setRows] = useState<Cohort[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { setRows((await api.search(q)).cohorts); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  async function join(c: Cohort) {
    try { await api.enroll(c.id); onOpen(c.id); } catch (x) { setErr((x as Error).message); }
  }

  return (
    <section>
      <h2>Find your class</h2>
      <form className="row" onSubmit={search}>
        <label>Course code<input value={q.courseCode} onChange={(e) => setQ({ ...q, courseCode: e.target.value })} placeholder="BCSE101E" /></label>
        <label>Slot<input value={q.slot} onChange={(e) => setQ({ ...q, slot: e.target.value })} placeholder="A1+TA1" /></label>
        <label>Faculty<input value={q.faculty} onChange={(e) => setQ({ ...q, faculty: e.target.value })} placeholder="name contains…" /></label>
        <button disabled={busy}>{busy ? "Searching…" : "Search"}</button>
      </form>
      {err && <p className="error">{err}</p>}
      {rows && rows.length === 0 && <p className="muted">No matching class yet. Classes are created by an admin; ask for yours to be added.</p>}
      <ul className="list">
        {rows?.map((c) => (
          <li key={c.id} className="card">
            <div><strong>{c.courseCode}</strong> {c.courseTitle && <span className="muted">· {c.courseTitle}</span>}
              <div className="small muted">{c.facultyName} · Slot {c.slot} · {c.semester}</div></div>
            <button onClick={() => join(c)}>Open</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
