import { useCallback, useEffect, useMemo, useState } from "react";
import { finalAggregate, type ComponentKind } from "@cohort/engine";
import { api, ApiError, type Cohort, type Mark, type SilentAssumption, type StandingResponse, type TargetResponse } from "./api";
import { accent, fmt, fmt1, ordinal, Tile, useDebounced } from "./ui";
import { GoalsTab, MarksTab, ResultsTab, WhatIfTab } from "./tabs";

export type Tab = "overview" | "marks" | "goals" | "whatif" | "chances";
const TAB_LABEL: [Tab, string][] = [["overview", "Overview"], ["marks", "My Marks"], ["goals", "Grade Goals"], ["whatif", "What If?"], ["chances", "Grade Chances"]];
const HEAD: Record<Tab, string> = { overview: "How are you doing?", marks: "Let’s get your marks in.", goals: "What’s your dream grade?", whatif: "What if you ace what’s left?", chances: "What’s your most likely grade?" };
const SUB: Record<Tab, string> = {
  overview: "", marks: "Add what you know, skip what you don’t. Blanks never count as zero.", goals: "Pick a target and turn the remaining maths into a plan.",
  whatif: "Move the numbers around. Your actual marks won’t change.", chances: "Simulated outcomes · estimates, not guarantees.",
};
const ORDER = ["S", "A", "B", "C", "D", "E", "F"];

/** Fetches what-it-takes for a target grade. Shared by Overview ("next move") and Grade Goals. */
export function useTarget(id: string, grade: string, manual: number | undefined, marks: Record<string, Mark>, adj?: SilentAssumption) {
  const [res, setRes] = useState<TargetResponse | null>(null);
  const [need, setNeed] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    setErr("");
    api.target(id, grade, manual, adj).then((r) => { if (live) { setRes(r); setNeed(false); } }).catch((e) => {
      if (!live) return;
      setRes(null);
      if (e instanceof ApiError && e.status === 409) setNeed(true); else setErr(e.message);
    });
    return () => { live = false; };
  }, [id, grade, manual, marks, adj]);
  return { res, need, err };
}

export function Dashboard({ id, tab, onTab, onBack }: { id: string; tab: Tab; onTab: (t: Tab) => void; onBack: () => void }) {
  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [what, setWhat] = useState<Record<string, number>>({});    // hypothetical raw marks, local only
  const [err, setErr] = useState("");
  const [st, setSt] = useState<StandingResponse | null>(null);
  const [goal, setGoal] = useState("A");

  // Assumption about students who haven't submitted. Per user, remembered per class in this browser.
  const [lowPct, setLowPct] = useState(0);              // 0..100, % of non-submitters who are far below average
  const [classSize, setClassSize] = useState("");       // blank = number who joined
  const [restoredFor, setRestoredFor] = useState("");
  const storeKey = `v-analyse:silent:${id}`;
  useEffect(() => {
    let low = 0, size = "";
    try {
      const v = JSON.parse(localStorage.getItem(storeKey) ?? "null");
      if (v && typeof v.lowPct === "number") low = Math.min(100, Math.max(0, Math.round(v.lowPct)));
      if (v && typeof v.classSize === "string") size = v.classSize;
    } catch { /* storage unavailable or corrupt: start from defaults */ }
    setLowPct(low); setClassSize(size); setRestoredFor(storeKey);
  }, [storeKey]);
  useEffect(() => {
    if (restoredFor !== storeKey) return;
    try { localStorage.setItem(storeKey, JSON.stringify({ lowPct, classSize })); } catch { /* ignore */ }
  }, [restoredFor, storeKey, lowPct, classSize]);

  const sizeNum = classSize.trim() === "" ? undefined : Number(classSize);
  const sizeBad = sizeNum !== undefined && (!Number.isInteger(sizeNum) || sizeNum < 1 || sizeNum > 1000);
  const adjKey = useDebounced(lowPct > 0 && !sizeBad ? JSON.stringify({ lowShare: lowPct / 100, ...(sizeNum !== undefined && { classSize: sizeNum }) }) : "", 350);
  const adj = useMemo<SilentAssumption | undefined>(() => (adjKey ? JSON.parse(adjKey) : undefined), [adjKey]);

  const load = useCallback(async () => {
    try {
      const c = await api.cohort(id);
      if (!c.enrolled) await api.enroll(id);
      setCohort(c.cohort);
      setMarks(Object.fromEntries((await api.marks(id)).marks.map((m) => [m.code, m])));
    } catch (e) { setErr(e instanceof ApiError && e.status === 404 ? "Class not found." : (e as Error).message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let live = true;
    api.standing(id, adj).then((r) => { if (live) setSt(r); }).catch(() => { if (live) setSt(null); });
    return () => { live = false; };
  }, [id, adj, marks]);

  const cfg = useMemo(() => cohort && { assessments: cohort.assessments, componentWeights: cohort.componentWeights }, [cohort]);
  const submitted = useMemo(() => Object.fromEntries(Object.values(marks).map((m) => [m.code, m.rawMark])), [marks]);
  // Hypotheticals for assessments that have since been submitted are ignored (submitted marks always win).
  const hypo = useMemo(() => Object.fromEntries(Object.entries(what).filter(([k]) => !(k in submitted))), [what, submitted]);
  const calc = useMemo(() => {
    if (!cfg) return null;
    try { return { current: finalAggregate(cfg, submitted), scenario: finalAggregate(cfg, submitted, hypo), maxOpen: finalAggregate(cfg, submitted, {}, "max") }; } catch { return null; }
  }, [cfg, submitted, hypo]);

  async function save(code: string, raw: number) {
    const m = await api.saveMark(id, code, raw);
    setMarks((p) => ({ ...p, [code]: m.mark }));
    setWhat((p) => { const { [code]: _, ...rest } = p; return rest; });
  }

  if (err) return <section><button className="ghost" onClick={onBack}>← My Courses</button><p className="error">{err}</p></section>;
  if (!cohort || !cfg || !calc) return <div className="center muted">Loading…</div>;

  // Final-course points that the entered assessments are worth (so "so far" can be read as a percentage).
  const eff = (code: string) => { const a = cohort.assessments.find((x) => x.code === code)!; return a.weight * (cohort.componentWeights[a.component as ComponentKind] ?? 0); };
  const enteredWeight = Object.keys(submitted).reduce((s, c) => s + eff(c), 0);
  const soFarPct = enteredWeight > 0 ? (calc.current / enteredWeight) * 100 : null;
  const shared = { id, cohort, marks, adj, calc, enteredWeight, soFarPct, st };

  return (
    <>
      <div className="pagehead"><button className="link small" onClick={onBack}>← My Courses</button>
        <h1 style={{ marginTop: 6 }}>{HEAD[tab]}</h1>
        <p>{cohort.courseCode}{cohort.courseTitle && ` · ${cohort.courseTitle}`}{cohort.courseType && ` · ${cohort.courseType}`} · {cohort.facultyName} · {cohort.slot} · {cohort.gradingMode} grading{SUB[tab] && <><br />{SUB[tab]}</>}</p></div>
      <div className="tabs">{TAB_LABEL.map(([t, l]) => <button key={t} className={tab === t ? "on" : ""} onClick={() => onTab(t)}>{l}</button>)}</div>

      {tab === "overview" && <Overview {...shared} onGoals={(g) => { setGoal(g); onTab("goals"); }}
        silent={{ lowPct, onLowPct: setLowPct, classSize, onClassSize: setClassSize, sizeBad }} />}
      {tab === "marks" && <MarksTab {...shared} submitted={submitted} eff={eff} onSave={save} />}
      {tab === "goals" && <GoalsTab {...shared} grade={goal} onGrade={setGoal} />}
      {tab === "whatif" && <WhatIfTab {...shared} submitted={submitted} what={hypo} setWhat={setWhat} eff={eff} />}
      {tab === "chances" && <ResultsTab {...shared} />}
    </>
  );
}

type Shared = { id: string; cohort: Cohort; marks: Record<string, Mark>; adj?: SilentAssumption; calc: { current: number; scenario: number; maxOpen: number }; enteredWeight: number; soFarPct: number | null; st: StandingResponse | null };
type Silent = { lowPct: number; onLowPct: (v: number) => void; classSize: string; onClassSize: (v: string) => void; sizeBad: boolean };

function Overview({ id, cohort, marks, adj, calc, enteredWeight, soFarPct, st, onGoals, silent }: Shared & { onGoals: (g: string) => void; silent: Silent }) {
  const s = st?.standing;
  const avail = s && s.available ? s : null;
  // The next grade up from the current estimate (or A when there's no estimate yet).
  const est = avail?.estimatedGrade;
  const next = est ? ORDER[Math.max(0, ORDER.indexOf(est) - 1)]! : "A";
  const atTop = est === "S";
  const { res, need } = useTarget(id, next, undefined, marks, adj);
  const p = res?.plan;

  const rows = cohort.assessments.filter((a) => marks[a.code]);
  const colOf = (code: string) => st?.columns.find((c) => c.code === code);
  const withheld = s && !s.available ? s : null;

  // Match the assessment-group percentages shown in the admin Create Cohort preview.
  const weightGroups: Record<string, number> = {};
  for (const a of cohort.assessments) {
    const group = /^CAT/.test(a.code) ? "CATs"
      : /^I\d/.test(a.code) ? "Internals"
      : a.code === "FAT" ? "FAT"
      : "Labs";
    weightGroups[group] = (weightGroups[group] ?? 0) + a.weight * (cohort.componentWeights[a.component] ?? 0);
  }

  return (
    <>
      <div className="tiles">
        <Tile tone="purple" label="Estimated grade" value={avail ? avail.estimatedGrade : "–"}
          sub={avail ? `If the term ended now · ${avail.confidence} confidence` : withheld ? (withheld.reason === "no_marks" ? "Add a mark to get started" : `Needs ${withheld.minPeers}+ classmates with the same marks`) : "Loading…"} />
        <Tile tone="lime" label="Percentile" value={avail ? ordinal(avail.percentile) : "–"} sub={avail ? `Ahead of ${avail.percentile}% of the class` : "Needs class data"} />
        <Tile tone="orange" label="Score so far" value={soFarPct === null ? "–" : `${fmt1(soFarPct)}%`} sub={soFarPct === null ? "No marks yet" : `${fmt(calc.current)} of ${fmt(enteredWeight)} pts entered`} />
        <Tile tone="blue" label="Class average" value={avail ? `${fmt1(avail.mean)}%` : "–"} sub={avail ? `${fmt1(Math.abs(avail.yourScaled - avail.mean))} points ${avail.yourScaled >= avail.mean ? "ahead" : "behind"}` : "Needs class data"} />
      </div>

      <section className="weight-breakdown overview-weight-breakdown" aria-label="Assessment weightage">
        <div className="weight-breakdown-head">
          <h3>Assessment weightage</h3>
          <span className="small muted">How your final course marks are distributed</span>
        </div>
        <div className="weight-breakdown-list">
          {Object.entries(weightGroups).map(([group, weight], i) => (
            <div className={`weight-row acc-${accent(i)}`} key={group}>
              <span className="weight-name">{group}</span>
              <span className="weight-track" aria-hidden="true">
                <i style={{ width: `${Math.max(0, Math.min(100, weight))}%` }} />
              </span>
              <b className="weight-value">{Math.round(weight)}%</b>
            </div>
          ))}
        </div>
      </section>

      <div className="split">
        <div className="card"><h3>Your marks vs. class</h3>
          {rows.length === 0 ? <p className="empty">Enter a mark on the My Marks tab to see this.</p> : <>
            <div className="legend"><span><i />You</span><span><i className="cls" />Class average</span></div>
            <div className="vs">
              {rows.map((a) => {
                const c = colOf(a.code);
                const mine = (marks[a.code]!.rawMark / a.maxMark) * 100;

                return (
                  <div className="g" key={a.code}>
                    <div className="bars2">
                      <i
                        style={{ height: `${Math.max(2, mine)}%` }}
                        title={`You ${fmt1(mine)}%`}
                      />
                      {c?.available && (
                        <i
                          className="cls"
                          style={{ height: `${Math.max(2, c.classMeanPercent!)}%` }}
                          title={`Class ${fmt1(c.classMeanPercent!)}%`}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="vsl">{rows.map((a) => <span key={a.code}>{a.code}</span>)}</div>
            {st && <p className="small muted" style={{ marginBottom: 0 }}>Class bars appear once enough classmates have entered that assessment. {st.notice}</p>}</>}
        </div>
        <div className="card purple next"><span className="pill">✦ YOUR NEXT MOVE</span>
          {atTop ? <><h2>You’re at the top grade.</h2><p>Keep your marks up to hold on to an S.</p></>
            : p ? <><h2>{p.status === "achieved" ? `You’re above the ${next} cutoff.` : p.status === "possible" ? `${"AEFS".includes(next) ? "An" : "A"} ${next} is within reach.` : `${"AEFS".includes(next) ? "An" : "A"} ${next} is a stretch this term.`}</h2>
              <p>{p.status === "possible" ? `Aim for about ${Math.round(p.uniformPercent ?? 0)}% across the remaining assessments to reach the ${next} cutoff (${res!.cutoff}).` : p.status === "achieved" ? "Keep going; you’re above it right now." : `Even full marks on everything left falls short of ${res!.cutoff}.`}</p></>
            : <><h2>Pick a goal to get a plan.</h2><p>{need ? `We can’t estimate the ${next} cutoff from your class yet. Set a cutoff you expect on the Grade Goals tab.` : "Loading…"}</p></>}
          <button className="lime" onClick={() => onGoals(atTop ? "S" : next)}>Open Grade Goals →</button></div>
      </div>

      {avail && (() => {
        const b = avail.boundaries; const cut = b.cutoffs as Record<string, number>;
        const sC = b.mode === "relative" ? b.sCutoff : b.cutoffs.S;
        const stops = [["F", 0, cut.E!], ["E", cut.E!, cut.D!], ["D", cut.D!, cut.C!], ["C", cut.C!, cut.B!], ["B", cut.B!, cut.A!], ["A", cut.A!, sC ?? 100], ...(sC !== undefined ? [["S", sC, 100]] : [])] as [string, number, number][];
        const colors: Record<string, string> = { F: "grey", E: "pink", D: "orange", C: "blue", B: "lime", A: "purple", S: "purple" };
        return (<div className="card"><h3>Grade boundaries <span className="small muted">on a 0–100 scale of the {Math.round(avail.coveredWeight)} points covered</span></h3>
          <div className="scale">{stops.map(([g, lo, hi]) => <span key={g} className={`${g} acc-${colors[g]}`} style={{ width: `${Math.max(0, hi - lo)}%`, filter: g === "S" ? "brightness(.75)" : undefined }}>{g}</span>)}</div>
          <div className="mark"><b style={{ left: `${Math.min(100, Math.max(0, avail.yourScaled))}%` }}>You: {fmt1(avail.yourScaled)}%</b></div></div>);
      })()}

      <details className="nerd"><summary>Nerdy details</summary>
        {avail && <div className="nn"><div><span className="small muted">Z-score</span><b>{avail.zScore === null ? "–" : `${avail.zScore >= 0 ? "+" : ""}${avail.zScore.toFixed(2)}`}</b></div><div><span className="small muted">Standard deviation</span><b>{fmt1(avail.sd)}</b></div></div>}
        <p className="small muted">Peer data is aggregate only. {avail && `Compared with ${avail.n} students${avail.modelledN > avail.n ? ` (plus ${avail.modelledN - avail.n} modelled)` : ""}.`}</p>
        <SilentBlock st={st} gradingMode={cohort.gradingMode} {...silent} /></details>
    </>
  );
}

function SilentBlock({ st, gradingMode, lowPct, onLowPct, classSize, onClassSize, sizeBad }: Silent & { st: StandingResponse | null; gradingMode: "relative" | "absolute" }) {
  const sil = st?.standing.available ? st.standing.silent : undefined;
  return (
    <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14, marginTop: 8 }}>
      <h3>Students who haven’t submitted <span className="small muted">your assumption, used for standing, targets and grade odds</span></h3>
      <div className="row">
        <label style={{ flex: "2 1 280px" }}>Of those who haven’t submitted, about <strong style={{ color: "var(--ink)" }}>{lowPct}%</strong> did significantly worse than average
          <input type="range" min={0} max={100} step={5} value={lowPct} onChange={(e) => onLowPct(Number(e.target.value))} /></label>
        <label style={{ flex: "0 1 200px" }}>Approx. class size
          <input className={sizeBad ? "bad" : ""} value={classSize} inputMode="numeric" placeholder={st ? `${st.enrolled} (joined here)` : "optional"} onChange={(e) => onClassSize(e.target.value)} /></label>
      </div>
      <p className="small muted">0% means the missing students look like those who did submit (typical of an easier course). Higher means more of them are far below average, which happens in courses where weaker students stay quiet. Enter the real class size if you know it; the site can only count students who have joined.</p>
      {sizeBad && <p className="small error">Class size must be a whole number between 1 and 1000.</p>}
      {sil && sil.silentCount > 0 && <p className="small">Class of about <strong>{sil.classSize}</strong>: <strong>{sil.silentCount}</strong> haven’t submitted. You’re assuming <strong>{sil.lowCount}</strong> of them are well below average and {sil.typicalCount} are like everyone else.</p>}
      {sil && sil.silentCount === 0 && <p className="small error">A class of {sil.classSize} is no bigger than the {st?.standing.available ? st.standing.n : "?"} students already compared, so there is nobody to adjust for. Enter the real class size above.</p>}
      {lowPct > 0 && gradingMode === "absolute" && <p className="small muted">This course uses absolute grading, so cutoffs are fixed; the assumption only changes your percentile and class averages.</p>}
    </div>
  );
}