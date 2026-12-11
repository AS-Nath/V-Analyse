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
        <div className="top"><div><span className="pill">{c.courseCode}</span>{c.courseType && <span className="pill soft" style={{ marginLeft: 6 }}>{c.courseType}</span>}<div className="name" style={{ marginTop: 10 }}>{c.courseTitle ?? c.courseCode}</div><div className="small muted">{c.facultyName} · {c.slot}</div></div>
          <div className="gl">{grades[c.id] ?? "–"}<small>ESTIMATED NOW</small></div></div>
        <div><div className="small muted" style={{ marginBottom: 6 }}>Assessments {c.marksEntered}/{c.assessments.length}</div><div className="prog"><i style={{ width: `${(c.marksEntered / Math.max(1, c.assessments.length)) * 100}%` }} /></div></div>
      </button>))}</div>
  );
}

function ExtensionSyncCard() {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [token, setToken] = useState("");
  const [err, setErr] = useState("");

  async function copySyncToken() {
    setBusy(true);
    setErr("");
    setCopied(false);
    try {
      const res = await api.extensionToken();
      setToken(res.token);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(res.token);
        setCopied(true);
      }
    } catch (e) {
      setErr((e as Error).message || "Could not generate sync token.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ display: "flex", gap: 16, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 320px" }}>
        <span className="pill soft">✦ CHROME EXTENSION</span>
        <h3 style={{ marginTop: 8 }}>Sync with Chrome Extension</h3>
        <p className="small muted" style={{ margin: "6px 0 0" }}>
          Import your VTOP marks in one click without sharing your name or registration number.
        </p>
        {copied && <p className="small" style={{ color: "#275900", fontWeight: 600, margin: "8px 0 0" }}>Sync token copied to clipboard! Paste it into the V-Analyse extension popup.</p>}
        {token && !copied && (
          <div style={{ marginTop: 8 }}>
            <input readOnly value={token} aria-label="Sync token" onFocus={(e) => e.currentTarget.select()} />
          </div>
        )}
        {err && <p className="small error" style={{ margin: "8px 0 0" }}>{err}</p>}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button type="button" onClick={copySyncToken} disabled={busy}>
          {busy ? "Generating…" : copied ? "✓ Copied Sync Token" : "Copy Sync Token"}
        </button>
      </div>
    </div>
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
      <ExtensionSyncCard />
      <div className="pagehead"><h2>My Courses</h2><p>Let’s see where you stand.</p></div>
      {mine ? <CourseGrid mine={mine} onOpen={onOpen} onFind={onFind} /> : <p className="muted">Loading…</p>}
    </>
  );
}

export function MyCourses({ mine, onOpen, onFind }: { mine: MyCohort[] | null; onOpen: (id: string) => void; onFind: () => void }) {
  return (<><div className="pagehead"><h1>My Courses</h1><p>Pick one to see your analytics.</p></div>{mine ? <CourseGrid mine={mine} onOpen={onOpen} onFind={onFind} /> : <p className="muted">Loading…</p>}</>);
}
