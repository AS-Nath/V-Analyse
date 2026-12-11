
import { useEffect, useState } from "react";
import { targetFromCutoff } from "@cohort/engine";
import { api, type Cohort, type Mark, type SilentAssumption, type SimulationResponse, type StandingResponse } from "./api";
import { accent, fmt, fmt1, GRADE_ACCENT } from "./ui";
import { useTarget } from "./Dashboard";

type Common = { id: string; cohort: Cohort; marks: Record<string, Mark>; adj?: SilentAssumption; calc: { current: number; scenario: number; maxOpen: number }; enteredWeight: number; soFarPct: number | null; st: StandingResponse | null };
const GOALS = ["S", "A", "B", "C", "D", "E"] as const;
const ALL = ["S", "A", "B", "C", "D", "E", "F"] as const;
const pct = (x: number) => (x < 0.005 ? "<1%" : x >= 0.995 && x < 1 ? ">99%" : `${Math.round(x * 100)}%`);
const sliderBg = (v: number, max: number) => ({ background: `linear-gradient(90deg,var(--purple) ${(v / max) * 100}%, #ece9f8 0)`, height: 8, borderRadius: 99, appearance: "none" as const });

/* ---------------------------------------------------------------- My Marks */
export function MarksTab({ cohort, marks, submitted, eff, onSave }: Common & { submitted: Record<string, number>; eff: (code: string) => number; onSave: (code: string, raw: number) => Promise<void> }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(Object.values(marks).map((m) => [m.code, String(m.rawMark)])));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  // Fill boxes from saved marks once they load; anything the user has already typed wins.
  useEffect(() => { setDraft((d) => ({ ...Object.fromEntries(Object.values(marks).map((m) => [m.code, String(m.rawMark)])), ...d })); }, [marks]);

  const info = cohort.assessments.map((a) => {
    const raw = (draft[a.code] ?? "").trim() === "" ? undefined : Number(draft[a.code]);
    const invalid = raw !== undefined && (!Number.isFinite(raw) || raw < 0 || raw > a.maxMark);
    const dirty = raw !== undefined && !invalid && raw !== submitted[a.code];
    return { a, raw: raw !== undefined && !invalid ? raw : undefined, invalid, dirty };
  });
  const valid = info.filter((x) => x.raw !== undefined);
  const liveScore = valid.reduce((s, x) => s + (x.raw! / x.a.maxMark) * eff(x.a.code), 0);
  const liveWeight = valid.reduce((s, x) => s + eff(x.a.code), 0);
  const dirtyOnes = info.filter((x) => x.dirty);

  async function saveAll() {
    setBusy(true); setMsg("");
    try { for (const x of dirtyOnes) await onSave(x.a.code, x.raw!); setMsg(`Saved ${dirtyOnes.length} mark${dirtyOnes.length === 1 ? "" : "s"}.`); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  const kinds = [...new Set(cohort.assessments.map((a) => a.component))];

  // Match the assessment-group calculation used in the Create Cohort preview.
  const weightGroups: Record<string, number> = {};
  for (const a of cohort.assessments) {
    const group = /^CAT/.test(a.code) ? "CATs"
      : /^I\d/.test(a.code) ? "Internals"
      : a.code === "FAT" ? "FAT"
      : "Labs";
    weightGroups[group] = (weightGroups[group] ?? 0)
      + a.weight * (cohort.componentWeights[a.component] ?? 0);
  }

  return (
    <>
      <div className="tiles">
        <div className="tile t-purple"><div className="tl">Assessment progress</div><div className="tv">{Math.round((valid.length / cohort.assessments.length) * 100)}%</div><div className="ts">{valid.length} of {cohort.assessments.length} added</div></div>
        <div className="tile t-lime"><div className="tl">Live weighted score</div><div className="tv">{fmt(liveScore)} / {fmt(liveWeight)}</div><div className="ts">Based only on entered marks</div></div>
        <div className="tile"><div className="tl">Saved marks</div><div className="tv">{Object.keys(submitted).length}</div><div className="ts">{dirtyOnes.length ? `${dirtyOnes.length} unsaved` : "Everything up to date"}</div></div>
      </div>

      <section className="weight-breakdown" aria-label="Assessment weightage">
        <div className="weight-breakdown-head">
          <h3>Assessment weightage</h3>
          <span className="small muted">Share of your final course marks</span>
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

      {kinds.map((k) => (
        <div key={k}>
          {kinds.length > 1 && <h3 style={{ margin: "8px 0 12px", textTransform: "capitalize" }}>{k} <span className="small muted">counts for {Math.round((cohort.componentWeights[k] ?? 0) * 100)}% of the final</span></h3>}
          <div className="mgrid">{info.filter((x) => x.a.component === k).map(({ a, raw, invalid, dirty }, i) => {
            const status = invalid ? ["Invalid", "st-invalid"] : dirty ? ["Unsaved", "st-unsaved"] : a.code in submitted ? ["Saved", "st-saved"] : ["Not added", "soft"];
            return (
              <div className={`mcard acc-${["purple", "blue", "pink", "orange"][i % 4]}`} key={a.code}>
                <div className="hd"><span className="pill">{a.code}</span><span className={`pill ${status[1]}`} style={status[1] === "soft" ? undefined : { fontWeight: 600 }}>{status[0]}</span></div>
                <div className="meta"><span>Maximum marks<b>{a.maxMark}</b></span><span>Counts for<b>{fmt(eff(a.code))} pts</b></span></div>
                <div className="inp"><input inputMode="decimal" aria-label={`${a.code} mark`} value={draft[a.code] ?? ""} placeholder="—" onChange={(e) => setDraft({ ...draft, [a.code]: e.target.value })} /><span>/ {a.maxMark}</span></div>
                <div className="wc"><span>Weighted contribution</span><b>{invalid ? `0–${a.maxMark} only` : raw === undefined ? "—" : `${fmt((raw / a.maxMark) * eff(a.code))} pts`}</b></div>
              </div>);
          })}</div>
        </div>))}
      <div style={{ textAlign: "right" }}>{msg && <span className="small muted" style={{ marginRight: 12 }}>{msg}</span>}<button disabled={busy || dirtyOnes.length === 0} onClick={saveAll}>{busy ? "Saving…" : "✓ Save My Marks →"}</button></div>
    </>
  );
}

/* ------------------------------------------------------------- Grade Goals */
export function GoalsTab({ id, marks, adj, grade, onGrade }: Common & { grade: string; onGrade: (g: string) => void }) {
  const [manual, setManual] = useState("");
  const m = manual.trim() === "" ? undefined : Number(manual);
  const mBad = m !== undefined && (!Number.isFinite(m) || m < 1 || m > 100);
  const { res, need, err } = useTarget(id, grade, mBad ? undefined : m, marks, adj);
  const p = res?.plan;
  return (
    <>
      <div className="goalpick">{GOALS.map((g) => <button key={g} className={`acc-${GRADE_ACCENT[g]}${g === grade ? " on" : ""}`} onClick={() => onGrade(g)}>{g}</button>)}</div>
      <label style={{ maxWidth: 260 }}>Cutoff override (optional)<input className={mBad ? "bad" : ""} value={manual} inputMode="decimal" placeholder="e.g. 78" onChange={(e) => setManual(e.target.value)} /></label>
      {err && <p className="error small">{err}</p>}
      {need && <p className="muted small">We can’t estimate the {grade} cutoff from your class yet (it needs enough students who entered the same assessments as you). Enter the cutoff you expect above to see what you’d need.</p>}
      {res && p && <>
        <div className="hero"><div>
          <span className="badge">✦ YOUR PATH TO {"AEFS".includes(grade) ? "AN" : "A"} {grade}</span>
          <h2>{p.status === "achieved" ? "You’re already there." : p.status === "impossible" ? `${grade} is out of reach this term.` : `Aim for an average of ${fmt1(p.uniformPercent ?? 0)}%`}</h2>
          <p>{p.status === "possible" ? `across your remaining assessments to reach the ${grade} cutoff of ${res.cutoff}` : p.status === "achieved" ? `You’re above the ${grade} cutoff of ${res.cutoff} right now. Keep going.` : `Even full marks on everything left falls short of ${res.cutoff}.`}</p>
          <span className="pill">{res.source === "class" ? `Cutoff from your class (${res.basis?.n} students, ${res.basis?.confidence} confidence)` : res.source === "absolute" ? "Fixed cutoff (absolute grading)" : "Your cutoff override"}</span></div>
          <div className="bubble lime"><div><b>{p.status === "possible" ? `${fmt1(p.uniformPercent ?? 0)}%` : p.status === "achieved" ? "✓" : "–"}</b><span>average needed</span></div></div></div>
        <div className="card"><h3>From here to {grade}</h3>
          <div className="stackbar"><i className="a" style={{ width: `${Math.min(100, p.current)}%` }} /><i className="b" style={{ width: `${Math.max(0, Math.min(p.target - p.current, p.remainingMax, 100 - p.current))}%` }} /></div>
          <div className="small muted" style={{ display: "flex", justifyContent: "space-between" }}><span>{fmt(p.current)} earned</span><span>{res.cutoff} target · {p.status === "achieved" ? "0" : fmt(p.needed)} pts still to earn of {fmt(p.remainingMax)} available</span></div></div>
        {p.status !== "achieved" && p.assessments.length > 0 && <div className="mgrid">{p.assessments.map((a, i) => (
          <div className={`mcard acc-${["orange", "blue", "purple", "pink"][i % 4]}`} key={a.code}>
            <div className="hd"><span className="pill">{a.code}</span><span className="small muted">worth {fmt(a.fullPoints)} pts</span></div>
            <div className="small muted">Aim for</div>
            <div className="disp" style={{ fontSize: 34, fontWeight: 700, color: "var(--acc)" }}>{a.rawAtUniform === null || p.status === "impossible" ? "–" : `${fmt(a.rawAtUniform)} / ${a.maxMark}`}</div>
            <div className="small muted">{a.minRawIfOthersFull === null ? "Can’t carry it alone" : `Absolute minimum ${fmt(a.minRawIfOthersFull)} / ${a.maxMark} if all others are full marks`}</div>
          </div>))}</div>}
        <div className="chips">{res.sensitivity.map((s) => <span className="pill soft" key={s.cutoffShift}>Cutoff {s.cutoffShift > 0 ? "+" : ""}{s.cutoffShift} → {s.status === "impossible" ? "out of reach" : s.status === "achieved" ? "already there" : `${Math.round(s.uniformPercent ?? 0)}% needed`}</span>)}</div>
        <p className="small muted">{res.assumption}</p></>}
    </>
  );
}

/* ----------------------------------------------------------------- What If */
function useCutoffs(id: string, marks: Record<string, Mark>, adj?: SilentAssumption) {
  const [c, setC] = useState<Record<string, number> | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    Promise.allSettled(GOALS.map((g) => api.target(id, g, undefined, adj))).then((rs) => {
      if (!live) return;
      const o: Record<string, number> = {};
      rs.forEach((r, i) => { if (r.status === "fulfilled") o[GOALS[i]!] = r.value.cutoff; });
      setC(Object.keys(o).length === GOALS.length ? o : null);
    });
    return () => { live = false; };
  }, [id, marks, adj]);
  return c;
}

export function WhatIfTab({ id, cohort, marks, adj, calc, soFarPct, submitted, what, setWhat, eff }: Common & {
  submitted: Record<string, number>; what: Record<string, number>; setWhat: React.Dispatch<React.SetStateAction<Record<string, number>>>; eff: (code: string) => number;
}) {
  const cut = useCutoffs(id, marks, adj);
  const open = cohort.assessments.filter((a) => !(a.code in submitted));
  const complete = open.length > 0 && open.every((a) => a.code in what);
  const setAll = (f: (max: number) => number) => setWhat(Object.fromEntries(open.map((a) => [a.code, f(a.maxMark)])));
  // VIT ceilings the final aggregate before grading, so a cutoff c is met by any total above c-1.
  const grade = complete && cut ? (GOALS.find((g) => calc.scenario >= targetFromCutoff(cut[g]!)) ?? "F") : null;
  return (
    <>
      <div className="chips">
        <button className="chip on" disabled={soFarPct === null || open.length === 0} onClick={() => setAll((max) => Math.round(((soFarPct ?? 0) / 100) * max * 10) / 10)}>My expected performance</button>
        <button className="chip" disabled={open.length === 0} onClick={() => setAll((max) => max)}>Full marks</button>
        <button className="chip" onClick={() => setWhat({})}>Reset scenario</button>
      </div>
      {open.length === 0 ? <div className="card empty">Every assessment has a saved mark, so there’s nothing left to experiment with.</div> : (
        <div className="split">
          <div className="card"><h3>Try some future marks</h3>
            {open.map((a) => (
              <div className="slider" key={a.code}>
                <div className="sh"><span><span className="pill">{a.code}</span> <span className="small muted">counts for {fmt(eff(a.code))} pts</span></span><span className="sv">{a.code in what ? `${fmt(what[a.code]!)} / ${a.maxMark}` : `not set`}</span></div>
                <input type="range" min={0} max={a.maxMark} step={a.maxMark <= 10 ? 0.5 : 1} value={what[a.code] ?? 0} style={sliderBg(what[a.code] ?? 0, a.maxMark)} aria-label={`${a.code} what-if mark`}
                  onChange={(e) => setWhat((p) => ({ ...p, [a.code]: Number(e.target.value) }))} />
                <div className="gain">{a.code in what ? `Adds +${fmt((what[a.code]! / a.maxMark) * eff(a.code))} weighted points` : "Blank, so it counts for nothing yet"}</div>
              </div>))}</div>
          <div className="card purple"><span className="pill">✦ PROJECTED FINISH</span>
            <p className="small" style={{ margin: "16px 0 0" }}>Weighted total</p>
            <div className="disp" style={{ fontSize: 56, color: "var(--lime)", fontWeight: 700 }}>{fmt1(calc.scenario)}</div>
            <p className="small" style={{ marginTop: 0 }}>out of 100{complete ? "" : " (assessments you haven’t set count for nothing)"}</p>
            <div style={{ background: "rgba(255,255,255,.14)", borderRadius: 16, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="small">Estimated grade</span><span className="disp" style={{ fontSize: 40, color: "var(--lime)", fontWeight: 700 }}>{grade ?? "–"}</span></div>
            <div className="gradebar">{[...ALL].reverse().map((g) => <span key={g} className={g === grade ? "on" : ""}>{g}</span>)}</div>
            <div className="callout"><b>{grade ? "A solid way to plan." : "Set every remaining assessment"}</b>{grade ? "Keep experimenting until the plan feels right for you." : cut === null ? "A grade estimate needs enough class data (or an absolute-grading class)." : "A projected grade needs a value for each one."}</div>
          </div>
        </div>)}
      <div className="card"><h3>Actual vs. hypothetical</h3>
        <div className="cmp"><span>Actual now</span><span className="track acc-blue"><i style={{ width: `${Math.min(100, calc.current)}%` }} /></span><b>{fmt1(calc.current)}</b></div>
        <div className="cmp"><span>With scenario</span><span className="track acc-purple"><i style={{ width: `${Math.min(100, calc.scenario)}%` }} /></span><b>{fmt1(calc.scenario)}</b></div></div>
    </>
  );
}

/* ----------------------------------------------------------- Grade Chances */
const SIMILARITY = [[0.3, "Mixed — one bad test doesn’t predict the next"], [0.6, "Moderate"], [0.85, "Consistent — strong students stay strong"]] as const;

export function ResultsTab({ id, marks, adj, soFarPct }: Common) {
  const [rho, setRho] = useState(0.6);
  const [useRecord, setUseRecord] = useState(true);
  const [exp, setExp] = useState(70);
  const [res, setRes] = useState<SimulationResponse | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { setStale(true); }, [marks, adj]);
  useEffect(() => { if (soFarPct !== null) setExp(Math.round(soFarPct)); }, [soFarPct === null]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run() {
    setBusy(true); setMsg("");
    try { setRes(await api.simulate(id, rho, useRecord ? undefined : exp, adj)); setStale(false); }
    catch (x) {
      setRes(null);
      const m = (x as Error).message;
      setMsg(m === "too_few_peers" ? "Not enough students have entered the same assessments as you yet for a class-based simulation." : m === "no_marks" ? "Enter at least one mark first." : m);
    } finally { setBusy(false); }
  }
  const r = res?.result;
  const top = r ? Math.max(...ALL.map((g) => r.gradeProbabilities[g] ?? 0), 0.01) : 1;
  const label = SIMILARITY.reduce((b, s) => (Math.abs(s[0] - rho) < Math.abs(b[0] - rho) ? s : b))[1];
  return (
    <>
      <div className="split">
        <div className="card purple" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, flexWrap: "wrap" }}>
          <div><span className="pill">✦ MOST PROBABLE OUTCOME</span><p className="small" style={{ margin: "18px 0 0" }}>Estimated grade</p>
            <div className="bigletter">{r ? r.mostLikely : "?"}</div>
            <p className="small">{r ? "Appeared most often across the simulation." : "Run the simulation to see your odds."}</p></div>
          {r && <div className="bubble"><div><b>{pct(r.gradeProbabilities[r.mostLikely] ?? 0)}</b><span>estimated chance</span></div></div>}
        </div>
        <div className="card"><h3>Tune the assumptions</h3>
          <label>Expected performance on what’s left: <strong style={{ color: "var(--ink)" }}>{useRecord ? "from my record so far" : `${exp}%`}</strong>
            <input type="range" min={0} max={100} value={exp} disabled={useRecord} style={sliderBg(exp, 100)} onChange={(e) => setExp(Number(e.target.value))} /></label>
          <label style={{ flexDirection: "row", display: "flex", alignItems: "center", gap: 8, margin: "6px 0 14px" }}><input type="checkbox" style={{ width: "auto" }} checked={useRecord} onChange={(e) => setUseRecord(e.target.checked)} />Use my record so far</label>
          <label>Performance consistency: <strong style={{ color: "var(--ink)" }}>{label}</strong>
            <input type="range" min={0.1} max={0.9} step={0.05} value={rho} style={sliderBg(rho - 0.1, 0.8)} onChange={(e) => setRho(Number(e.target.value))} /></label>
          <button className="lime" style={{ width: "100%", marginTop: 16 }} onClick={run} disabled={busy}>{busy ? "Simulating…" : res ? "▶ Run again →" : "▶ Run Simulation →"}</button>
        </div>
      </div>
      {msg && <p className="muted small">{msg}</p>}
      {r && res && <>
        {stale && <p className="small error">Your marks or your non-submitter assumption changed since this ran. Run it again for current odds.</p>}
        <div><h3 style={{ marginBottom: 12 }}>Every grade, side by side <span className="small muted">{r.runs.toLocaleString()} simulated outcomes · estimates, not guarantees</span></h3>
          <div className="gb">{ALL.map((g) => (
            <div className={`bar acc-${GRADE_ACCENT[g]}${g === r.mostLikely ? " top" : ""}`} key={g}><span className="gl2">{g}</span><span className="track"><i style={{ width: `${Math.max(0, ((r.gradeProbabilities[g] ?? 0) / top) * 100)}%` }} /></span><span className="bv">{pct(r.gradeProbabilities[g] ?? 0)}</span></div>))}</div></div>
        <div className="card"><div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}><h3>Estimated final-score range</h3><span className="disp" style={{ color: "var(--purple)", fontSize: 26, fontWeight: 700 }}>{fmt1(r.yourFinal.p10)}–{fmt1(r.yourFinal.p90)}</span></div>
          <div className="range"><i style={{ left: `${r.yourFinal.p10}%`, width: `${Math.max(1, r.yourFinal.p90 - r.yourFinal.p10)}%` }} /></div>
          <p className="small muted">Middle 80% of simulated outcomes · median {fmt1(r.yourFinal.p50)} · chance of at least an A {pct(r.atLeast.A ?? 0)}, at least a B {pct(r.atLeast.B ?? 0)}.</p>
          <p className="small muted">Cutoffs across runs: {(["S", "A", "B", "C", "D", "E"] as const).map((g) => r.cutoffs[g] && <span key={g} style={{ marginRight: 12 }}><strong>{g}</strong> {r.cutoffs[g]!.p10 === r.cutoffs[g]!.p90 ? r.cutoffs[g]!.p50 : `${Math.round(r.cutoffs[g]!.p10)}–${Math.round(r.cutoffs[g]!.p90)}`}</span>)}</p>
          <p className="small muted">{res.solo ? "Absolute grading, so cutoffs are fixed; remaining marks are assumed to resemble your record so far." : `Based on ${res.n} students${res.modelledN > res.n ? `, plus ${res.modelledN - res.n} modelled non-submitters` : ""} (${res.confidence} confidence). Assessments modelled from: ${res.assumptions.remaining.map((x) => `${x.code} (${x.source})`).join(", ") || "none left"}.`} {res.assumptions.text}</p></div>
      </>}
    </>
  );
}
