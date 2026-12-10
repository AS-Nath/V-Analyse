import { useCallback, useEffect, useMemo, useState } from "react";
import { componentAggregate, finalAggregate, type AssessmentSpec, type ComponentKind } from "@cohort/engine";
import { api, ApiError, type Cohort, type Column, type Mark, type SilentAssumption, type StandingResponse, type SimulationResponse, type TargetResponse } from "./api";

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
const LABEL: Record<ComponentKind, string> = { theory: "Theory", lab: "Lab" };

/** Delays a fast-changing value (a dragged slider) so it doesn't fire a request per pixel. */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function Dashboard({ id, onBack }: { id: string; onBack: () => void }) {
  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [what, setWhat] = useState<Record<string, number>>({});    // hypothetical raw marks, local only
  const [err, setErr] = useState("");
  const [st, setSt] = useState<StandingResponse | null>(null);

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
    try {
      return {
        current: finalAggregate(cfg, submitted),
        scenario: finalAggregate(cfg, submitted, hypo),
        max: finalAggregate(cfg, submitted, hypo, "max"),
        maxOpen: finalAggregate(cfg, submitted, {}, "max"),
      };
    } catch { return null; }
  }, [cfg, submitted, hypo]);

  async function save(code: string, raw: number) {
    const m = await api.saveMark(id, code, raw);
    setMarks((p) => ({ ...p, [code]: m.mark }));
    setWhat((p) => { const { [code]: _, ...rest } = p; return rest; });
  }

  if (err) return <section><button className="ghost" onClick={onBack}>← Back</button><p className="error">{err}</p></section>;
  if (!cohort || !cfg) return <div className="center muted">Loading…</div>;

  const hasWhat = Object.keys(hypo).length > 0;
  const kinds = (Object.keys(cohort.componentWeights) as ComponentKind[]);
  const submittedCount = Object.keys(submitted).length;

  return (
    <section>
      <button className="ghost" onClick={onBack}>← Classes</button>
      <h2>{cohort.courseCode} <span className="muted">{cohort.courseTitle}</span></h2>
      <p className="small muted">{cohort.facultyName} · Slot {cohort.slot} · {cohort.semester} · {cohort.gradingMode} grading</p>

      <div className="stats">
        <Stat label="Your total so far" value={calc ? fmt(calc.current) : "–"} sub={`${submittedCount} of ${cohort.assessments.length} assessments entered · out of 100`} />
        <Stat label="Best possible" value={calc ? fmt(calc.maxOpen) : "–"} sub="if every remaining assessment is full marks" />
        <Stat label="What-if total" value={calc && hasWhat ? fmt(calc.scenario) : "–"} accent={hasWhat}
          sub={hasWhat && calc ? `best case from here: ${fmt(calc.max)}` : "enter a what-if score below"} />
      </div>

      <SilentCard st={st} gradingMode={cohort.gradingMode} lowPct={lowPct} onLowPct={setLowPct} classSize={classSize} onClassSize={setClassSize} sizeBad={sizeBad} />
      <StandingCard st={st} />
      <TargetCard id={id} marks={marks} adj={adj} />
      <SimulationCard id={id} marks={marks} adj={adj} />

      {kinds.map((k) => {
        const specs = cohort.assessments.filter((a) => a.component === k);
        const agg = componentAggregate(specs, submitted);
        const whatAgg = componentAggregate(specs, submitted, hypo);
        return (
          <div className="card block" key={k}>
            <h3>{LABEL[k]} <span className="small muted">weight {Math.round((cohort.componentWeights[k] ?? 0) * 100)}% · {fmt(agg)}/100{whatAgg !== agg && ` → ${fmt(whatAgg)}`}</span></h3>
            <table>
              <thead><tr><th>Assessment</th><th>Counts for</th><th>Your mark</th><th>Class avg</th><th>What if…</th><th>Gain</th></tr></thead>
              <tbody>
                {specs.map((s) => <Row key={s.code} spec={s} mark={marks[s.code]} col={st?.columns.find((c) => c.code === s.code)} what={what[s.code]}
                  onSave={(v) => save(s.code, v)} onWhat={(v) => setWhat((p) => { const { [s.code]: _, ...r } = p; return v === undefined ? r : { ...p, [s.code]: v }; })} />)}
              </tbody>
            </table>
          </div>
        );
      })}
      <p className="small muted">Relative standing and grade estimates need other students' submissions, so they appear once enough of your class has contributed. Nothing you enter is shown to anyone else.</p>
    </section>
  );
}

const ALL_GRADES = ["S", "A", "B", "C", "D", "E", "F"] as const;
const SIMILARITY = [["Mixed — one bad test doesn't predict the next", 0.3], ["Moderate", 0.6], ["Consistent — strong students stay strong", 0.85]] as const;

function SimulationCard({ id, marks, adj }: { id: string; marks: Record<string, Mark>; adj?: SilentAssumption }) {
  const [rho, setRho] = useState(0.6);
  const [exp, setExp] = useState("");
  const [res, setRes] = useState<SimulationResponse | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const e = exp.trim() === "" ? undefined : Number(exp);
  const eBad = e !== undefined && (!Number.isFinite(e) || e < 0 || e > 100);
  useEffect(() => { setStale(true); }, [marks, adj]);

  async function run() {
    setBusy(true); setMsg("");
    try { setRes(await api.simulate(id, rho, e, adj)); setStale(false); }
    catch (x) {
      setRes(null);
      const m = (x as Error).message;
      setMsg(m === "too_few_peers" ? "Not enough students have entered the same assessments as you yet for a class-based simulation."
        : m === "no_marks" ? "Enter at least one mark first." : m);
    } finally { setBusy(false); }
  }

  const r = res?.result;
  const top = r ? Math.max(...ALL_GRADES.map((g) => r.gradeProbabilities[g] ?? 0), 0.01) : 1;
  const pct = (x: number) => (x < 0.005 ? "<1%" : x >= 0.995 && x < 1 ? ">99%" : `${Math.round(x * 100)}%`);
  return (
    <div className="card block">
      <h3>Grade odds <span className="small muted">simulates the rest of the term thousands of times</span></h3>
      <div className="row" style={{ margin: "8px 0", alignItems: "end" }}>
        <label>How consistent are results across tests?
          <select value={rho} onChange={(ev) => setRho(Number(ev.target.value))}>{SIMILARITY.map(([t, v]) => <option key={v} value={v}>{t}</option>)}</select></label>
        <label style={{ flex: "0 1 220px" }}>I expect about … % on what's left
          <input className={eBad ? "bad" : ""} value={exp} inputMode="decimal" placeholder="optional" onChange={(ev) => setExp(ev.target.value)} /></label>
        <button onClick={run} disabled={busy || eBad}>{busy ? "Simulating…" : res ? "Run again" : "Run simulation"}</button>
      </div>
      {msg && <p className="muted small">{msg}</p>}
      {r && res && (
        <>
          {stale && <p className="small error">Your marks or your non-submitter assumption changed since this ran. Run it again for current odds.</p>}
          <div className="bars">
            {ALL_GRADES.map((g) => (
              <div className="bar" key={g}>
                <span className="bl">{g}</span>
                <span className="track"><span className={"fill" + (g === r.mostLikely ? " top" : "")} style={{ width: `${Math.max(0, (r.gradeProbabilities[g] ?? 0) / top * 100)}%` }} /></span>
                <span className="bv">{pct(r.gradeProbabilities[g] ?? 0)}</span>
              </div>
            ))}
          </div>
          <p style={{ margin: "10px 0 4px" }}>
            Most likely <strong>{r.mostLikely}</strong>. Chance of at least an <strong>A</strong>: <strong>{pct(r.atLeast.A ?? 0)}</strong>, at least a <strong>B</strong>: <strong>{pct(r.atLeast.B ?? 0)}</strong>.
            Your final total: typically <strong>{fmt(r.yourFinal.p50)}</strong> (80% of runs between {fmt(r.yourFinal.p10)} and {fmt(r.yourFinal.p90)}).
          </p>
          <p className="small" style={{ margin: "4px 0" }}>
            Cutoffs across runs: {(["S", "A", "B", "C", "D", "E"] as const).map((g) => r.cutoffs[g] && (
              <span key={g} style={{ marginRight: 12 }}><strong>{g}</strong> {r.cutoffs[g]!.p10 === r.cutoffs[g]!.p90 ? r.cutoffs[g]!.p50 : `${Math.round(r.cutoffs[g]!.p10)}–${Math.round(r.cutoffs[g]!.p90)}`}</span>))}
          </p>
          <p className="small muted" style={{ margin: "4px 0" }}>
            {res.solo ? "Absolute grading, so cutoffs are fixed; remaining marks are assumed to resemble your record so far." : `Based on ${res.n} students${res.modelledN > res.n ? `, plus ${res.modelledN - res.n} modelled non-submitters` : ""} (${res.confidence} confidence). Assessments modelled from: ${res.assumptions.remaining.map((x) => `${x.code} (${x.source})`).join(", ") || "none left"}.`}
          </p>
          <p className="small muted" style={{ margin: 0 }}>{res.assumptions.text}</p>
        </>
      )}
    </div>
  );
}

const TARGETS = ["S", "A", "B", "C", "D", "E"] as const;
const STATUS_TEXT = { achieved: "Already enough", possible: "Reachable", impossible: "Out of reach" } as const;

function TargetCard({ id, marks, adj }: { id: string; marks: Record<string, Mark>; adj?: SilentAssumption }) {
  const [grade, setGrade] = useState<string>("A");
  const [manual, setManual] = useState("");
  const [res, setRes] = useState<TargetResponse | null>(null);
  const [need, setNeed] = useState<{ reason?: string; n?: number; minPeers?: number; message?: string } | null>(null);
  const [err, setErr] = useState("");
  const m = manual.trim() === "" ? undefined : Number(manual);
  const mBad = m !== undefined && (!Number.isFinite(m) || m < 1 || m > 100);

  useEffect(() => {
    if (mBad) return;
    let live = true;
    setErr("");
    api.target(id, grade, m, adj).then((r) => { if (live) { setRes(r); setNeed(null); } }).catch(async (e) => {
      if (!live) return;
      setRes(null);
      if (e instanceof ApiError && e.status === 409) setNeed({ message: e.message }); else setErr(e.message);
    });
    return () => { live = false; };
  }, [id, grade, m, mBad, marks, adj]);

  const p = res?.plan;
  return (
    <div className="card block">
      <h3>What do I need? <span className="small muted">pick a target grade</span></h3>
      <div className="row" style={{ margin: "8px 0", alignItems: "center" }}>
        <div className="chips">{TARGETS.map((g) => <button key={g} className={"chip" + (g === grade ? " on" : "")} onClick={() => setGrade(g)}>{g}</button>)}</div>
        <label style={{ flex: "0 1 220px" }}>Cutoff override (optional)
          <input className={mBad ? "bad" : ""} value={manual} inputMode="decimal" placeholder="e.g. 78" onChange={(e) => setManual(e.target.value)} /></label>
      </div>
      {err && <p className="error small">{err}</p>}
      {need && <p className="muted small">We can't estimate the {grade} cutoff from your class yet (it needs enough students who entered the same assessments as you). Enter the cutoff you expect above to see what you'd need.</p>}
      {res && p && (
        <>
          <div className="stats" style={{ margin: "8px 0" }}>
            <Stat label={`Grade ${res.grade} cutoff`} value={String(res.cutoff)} sub={res.source === "class" ? `from your class (${res.basis?.n} students${res.basis?.modelledN ? `, adjusted to about ${res.basis.modelledN}` : ""}, ${res.basis?.confidence} confidence)` : res.source === "absolute" ? "fixed (absolute grading)" : "your override"} />
            <Stat label="Points still to earn" value={p.status === "achieved" ? "0" : fmt(p.needed)} sub={`of ${fmt(p.remainingMax)} still available · you have ${fmt(p.current)}`} />
            <Stat label={STATUS_TEXT[p.status]} accent={p.status === "possible"}
              value={p.status === "impossible" ? "–" : p.uniformPercent === null ? "–" : `${Math.round(p.uniformPercent)}%`}
              sub={p.status === "impossible" ? "even full marks everywhere falls short" : p.status === "achieved" ? "keep going; you're above it now" : "average needed across everything left"} />
          </div>
          {p.status !== "achieved" && p.assessments.length > 0 && (
            <table>
              <thead><tr><th>Remaining</th><th>Adds up to</th><th>Needed at the average above</th><th>Absolute minimum</th></tr></thead>
              <tbody>{p.assessments.map((a) => (
                <tr key={a.code}><td><strong>{a.code}</strong></td><td>{fmt(a.fullPoints)} pts</td>
                  <td>{a.rawAtUniform === null || p.status === "impossible" ? "–" : `${fmt(a.rawAtUniform)} / ${a.maxMark}`}</td>
                  <td>{a.minRawIfOthersFull === null ? <span className="muted small">can't carry it alone</span> : `${fmt(a.minRawIfOthersFull)} / ${a.maxMark}`}
                    <span className="muted small"> if all others are full marks</span></td></tr>))}</tbody>
            </table>
          )}
          <p className="small" style={{ margin: "10px 0 4px" }}><strong>If the cutoff moves:</strong>{" "}
            {res.sensitivity.map((s) => <span key={s.cutoffShift} style={{ marginRight: 14 }}>
              {s.cutoffShift > 0 ? "+" : ""}{s.cutoffShift} → {s.status === "impossible" ? "out of reach" : s.status === "achieved" ? "already there" : `${Math.round(s.uniformPercent ?? 0)}% needed`}</span>)}</p>
          <p className="small muted" style={{ margin: 0 }}>{res.assumption}</p>
        </>
      )}
    </div>
  );
}

function SilentCard({ st, gradingMode, lowPct, onLowPct, classSize, onClassSize, sizeBad }: {
  st: StandingResponse | null; gradingMode: "relative" | "absolute"; lowPct: number; onLowPct: (v: number) => void;
  classSize: string; onClassSize: (v: string) => void; sizeBad: boolean;
}) {
  const sil = st?.standing.available ? st.standing.silent : undefined;
  return (
    <div className="card block">
      <h3>Students who haven't submitted <span className="small muted">your assumption, used for standing, targets and grade odds</span></h3>
      <div className="row" style={{ margin: "8px 0", alignItems: "end" }}>
        <label style={{ flex: "2 1 280px" }}>
          Of those who haven't submitted, about <strong style={{ color: "var(--ink)" }}>{lowPct}%</strong> did significantly worse than average
          <input type="range" min={0} max={100} step={5} value={lowPct} onChange={(e) => onLowPct(Number(e.target.value))}
            style={{ padding: 0, border: "none", background: "transparent" }} />
        </label>
        <label style={{ flex: "0 1 200px" }}>Approx. class size
          <input className={sizeBad ? "bad" : ""} value={classSize} inputMode="numeric" placeholder={st ? `${st.enrolled} (joined here)` : "optional"}
            onChange={(e) => onClassSize(e.target.value)} /></label>
      </div>
      <p className="small muted" style={{ margin: "4px 0" }}>
        0% means the missing students look like those who did submit (typical of an easier course). Higher means more of them are far below average, which happens in courses where weaker students stay quiet.
        Enter the real class size if you know it; the site can only count students who have joined.
      </p>
      {sizeBad && <p className="small error" style={{ margin: "4px 0" }}>Class size must be a whole number between 1 and 1000.</p>}
      {sil && sil.silentCount > 0 && (
        <p className="small" style={{ margin: "4px 0" }}>
          Class of about <strong>{sil.classSize}</strong>: <strong>{sil.silentCount}</strong> haven't submitted. You're assuming <strong>{sil.lowCount}</strong> of them
          are well below average and {sil.typicalCount} are like everyone else.
        </p>
      )}
      {sil && sil.silentCount === 0 && (
        <p className="small error" style={{ margin: "4px 0" }}>
          A class of {sil.classSize} is no bigger than the {st?.standing.available ? st.standing.n : "?"} students already compared, so there is nobody to adjust for. Enter the real class size above.
        </p>
      )}
      {lowPct > 0 && gradingMode === "absolute" && (
        <p className="small muted" style={{ margin: "4px 0" }}>This course uses absolute grading, so cutoffs are fixed; the assumption only changes your percentile and class averages.</p>
      )}
    </div>
  );
}

const GRADES = ["A", "B", "C", "D", "E"] as const;

function StandingCard({ st }: { st: StandingResponse | null }) {
  if (!st) return null;
  const s = st.standing;
  if (!s.available) {
    return (
      <div className="card block">
        <h3>Where you stand</h3>
        <p className="muted small" style={{ margin: 0 }}>
          {s.reason === "no_marks" ? "Enter at least one mark to see how you compare."
            : `Class statistics appear once at least ${s.minPeers} students have entered the same assessments as you (${s.n} so far, you included). This protects everyone's privacy and keeps the estimate meaningful.`}
        </p>
      </div>
    );
  }
  const b = s.boundaries;
  return (
    <div className="card block">
      <h3>Where you stand <span className="small muted">based on {s.codes.join(", ")} ({Math.round(s.coveredWeight)} of 100 points)</span></h3>
      <div className="stats" style={{ margin: "8px 0" }}>
        <Stat label="Estimated grade if the term ended now" value={s.estimatedGrade} sub={b.mode === "relative" ? "relative grading" : "absolute grading"} accent />
        <Stat label="Percentile" value={`${s.percentile}`} sub={s.zScore === null ? "everyone is level" : `${s.zScore >= 0 ? "+" : ""}${s.zScore.toFixed(2)} SD from the mean`} />
        <Stat label="Your score (scaled to 100)" value={fmt(s.yourScaled)} sub={`class mean ${fmt(s.mean)}, SD ${fmt(s.sd)}`} />
      </div>
      <p className="small" style={{ margin: "4px 0" }}>
        Cutoffs on this scale: {b.mode === "relative" && b.sCutoff !== undefined && <strong>S ≥ {b.sCutoff} · </strong>}
        {b.mode === "absolute" && <strong>S ≥ {b.cutoffs.S} · </strong>}
        {GRADES.map((g, i) => <span key={g}><strong>{g}</strong> ≥ {b.cutoffs[g]}{i < GRADES.length - 1 ? " · " : ""}</span>)}
      </p>
      {s.silent && s.silent.silentCount > 0 && s.unadjusted && (
        <p className="small" style={{ margin: "4px 0" }}>
          <strong>Adjusted</strong> for {s.silent.silentCount} students who haven't submitted ({s.silent.lowCount} assumed well below average).
          Without the adjustment: grade <strong>{s.unadjusted.estimatedGrade}</strong>, percentile <strong>{s.unadjusted.percentile}</strong>, class mean {fmt(s.unadjusted.mean)}.
        </p>
      )}
      <p className="small muted" style={{ margin: "4px 0" }}>
        Compared with {s.n} students{s.modelledN > s.n ? ` (plus ${s.modelledN - s.n} modelled)` : ""} ({s.confidence} confidence; {st.enrolled} joined in total). {st.notice}
      </p>
    </div>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub: string; accent?: boolean }) {
  return <div className={"card stat" + (accent ? " accent" : "")}><div className="small muted">{label}</div><div className="big">{value}</div><div className="small muted">{sub}</div></div>;
}

function Row({ spec, mark, col, what, onSave, onWhat }: {
  spec: AssessmentSpec; mark?: Mark; col?: Column; what?: number; onSave: (v: number) => Promise<void>; onWhat: (v: number | undefined) => void;
}) {
  const [draft, setDraft] = useState(mark ? String(mark.rawMark) : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { setDraft(mark ? String(mark.rawMark) : ""); }, [mark?.rawMark]);

  const parsed = draft.trim() === "" ? undefined : Number(draft);
  const invalid = parsed !== undefined && (!Number.isFinite(parsed) || parsed < 0 || parsed > spec.maxMark);
  const dirty = parsed !== undefined && !invalid && parsed !== mark?.rawMark;

  async function commit() {
    if (!dirty || parsed === undefined) return;
    setBusy(true); setMsg("");
    try { await onSave(parsed); setMsg("Saved"); setTimeout(() => setMsg(""), 1500); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  const whatInvalid = what !== undefined && (what < 0 || what > spec.maxMark);
  return (
    <tr>
      <td><strong>{spec.code}</strong></td>
      <td>{spec.weight} pts <span className="muted small">(out of {spec.maxMark})</span></td>
      <td>
        <input className={invalid ? "bad" : ""} inputMode="decimal" value={draft} disabled={busy} placeholder={`/ ${spec.maxMark}`}
          onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        <span className="small msg">{invalid ? `0–${spec.maxMark}` : dirty ? "unsaved" : msg}{mark && mark.revisionCount > 0 && !msg && !dirty && !invalid ? ` · edited ${mark.revisionCount}×` : ""}</span>
      </td>
      <td className="small">{!mark ? <span className="muted">–</span> : col?.available
        ? <>{Math.round(col.classMeanPercent!)}% <span className="muted">(you {Math.round(col.yourPercent!)}%, n={col.n})</span></>
        : <span className="muted">needs {col ? "more students" : "…"}</span>}</td>
      <td>{mark ? <span className="muted small">submitted</span> :
        <input className={whatInvalid ? "bad" : ""} inputMode="decimal" placeholder={`/ ${spec.maxMark}`} value={what ?? ""}
          onChange={(e) => onWhat(e.target.value.trim() === "" || !Number.isFinite(Number(e.target.value)) ? undefined : Number(e.target.value))} />}</td>
      <td className="small">{!mark && what !== undefined && !whatInvalid ? `+${fmt((what / spec.maxMark) * spec.weight)} pts` : ""}</td>
    </tr>
  );
}