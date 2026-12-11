import { useEffect, useState } from "react";
import { api, type MyCohort, type User } from "./api";
import { accent, Tile } from "./ui";

/** Estimated grade per course (null = not enough class data yet). */
function useGrades(mine: MyCohort[] | null) {
  const [g, setG] = useState<Record<string, string | null>>({});
  const key = (mine ?? []).map((c) => `${c.id}:${c.marksEntered}`).join(",");
  useEffect(() => {
    let live = true;
    (mine ?? []).forEach((c) => api.standing(c.id).then((r) => live && setG((p) => ({ ...p, [c.id]: r.standing.available ? r.standing.estimatedGrade : null }))).catch(() => {}));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return g;
}

function CourseGrid({ mine, onOpen, onFind }: { mine: MyCohort[]; onOpen: (id: string) => void; onFind: () => void }) {
  const grades = useGrades(mine);
  if (mine.length === 0) return <div className="card empty">You haven’t joined a class yet. <button className="link" onClick={onFind}>Find a class →</button></div>;
  return (
    <div className="cgrid">{mine.map((c, i) => (
      <button key={c.id} className={`course acc-${accent(i)}`} onClick={() => onOpen(c.id)}>
        <div className="top"><div><span className="pill">{c.courseCode}</span><div className="name" style={{ marginTop: 10 }}>{c.courseTitle ?? c.courseCode}</div><div className="small muted">{c.facultyName} · {c.slot}</div></div>
          <div className="gl">{grades[c.id] ?? "–"}<small>ESTIMATED NOW</small></div></div>
        <div><div className="small muted" style={{ marginBottom: 6 }}>Assessments {c.marksEntered}/{c.assessments.length}</div><div className="prog"><i style={{ width: `${(c.marksEntered / Math.max(1, c.assessments.length)) * 100}%` }} /></div></div>
      </button>))}</div>
  );
}

export function Home({ user, mine, onOpen, onFind }: { user: User; mine: MyCohort[] | null; onOpen: (id: string) => void; onFind: () => void }) {
  const first = (user.name || user.email).split(/\s+/)[0];
  const entered = (mine ?? []).reduce((s, c) => s + c.marksEntered, 0), total = (mine ?? []).reduce((s, c) => s + c.assessments.length, 0);
  const grades = useGrades(mine);
  const date = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).toUpperCase();
  return (
    <>
      <div className="hero"><div>
        <span className="badge">✦ {date}</span>
        <h1>{entered > 0 ? <>Hey {first}, you’re<br />making progress!</> : <>Hey {first},<br />ready to start?</>}</h1>
        <p>Add your latest marks and we’ll show you exactly where you stand.</p>
        <button className="lime" onClick={onFind}>+ Find a Class →</button></div>
        <div className="art">＝✦</div></div>
      <div className="tiles">
        <Tile tone="blue" label="Enrolled courses" value={String(mine?.length ?? "–")} sub="Joined so far" />
        <Tile tone="orange" label="Assessments added" value={mine ? `${entered} / ${total}` : "–"} sub={`${total - entered} marks still missing`} />
        <Tile tone="lime" label="Courses with an estimate" value={mine ? `${Object.values(grades).filter(Boolean).length} / ${mine.length}` : "–"} sub="Needs enough classmates" />
      </div>
      <div className="pagehead"><h2>My Courses</h2><p>Let’s see where you stand.</p></div>
      {mine ? <CourseGrid mine={mine} onOpen={onOpen} onFind={onFind} /> : <p className="muted">Loading…</p>}
    </>
  );
}

export function MyCourses({ mine, onOpen, onFind }: { mine: MyCohort[] | null; onOpen: (id: string) => void; onFind: () => void }) {
  return (<><div className="pagehead"><h1>My Courses</h1><p>Pick one to see your analytics.</p></div>{mine ? <CourseGrid mine={mine} onOpen={onOpen} onFind={onFind} /> : <p className="muted">Loading…</p>}</>);
}
