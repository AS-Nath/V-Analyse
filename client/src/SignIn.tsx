import { useEffect, useRef, useState } from "react";
import { api, type User } from "./api";

const FEATURES = [
  ["01", "Know where you stand", "See your rank without decoding a spreadsheet.", "purple"],
  ["02", "Plan your comeback", "Turn a rough CAT into a realistic next move.", "orange"],
  ["03", "Predict your grade", "Get a forecast before results day.", "lime"],
  ["04", "Experiment with marks", "Move a slider. See what changes.", "blue"],
] as const;

export function SignIn({ onSignedIn }: { onSignedIn: (u: User) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let tries = 0;
    const t = setInterval(() => {
      const g = (window as any).google?.accounts?.id;
      if (!g) { if (++tries > 50) { clearInterval(t); setErr("Could not load Google sign-in."); } return; }
      clearInterval(t);
      g.initialize({
        client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
        hd: "vitstudent.ac.in",
        callback: async (resp: { credential: string }) => {
          try { onSignedIn((await api.google(resp.credential)).user); }
          catch (e) { setErr((e as Error).message === "forbidden" ? "Please sign in with your VIT student account." : (e as Error).message); }
        },
      });
      if (ref.current) g.renderButton(ref.current, { theme: "filled_black", size: "large", text: "continue_with", shape: "pill", width: 260 });
    }, 100);
    return () => clearInterval(t);
  }, [onSignedIn]);

  const toCta = () => document.getElementById("cta")?.scrollIntoView({ behavior: "smooth", block: "center" });
  return (
    <div className="land">
      <nav className="nv">
        <span className="logo"><b>V</b>V-Analyse</span><span className="grow" />
        <a href="#why">Why V-Analyse?</a><a href="#how">How it works</a><a href="#privacy">Privacy</a>
        <button className="lime" onClick={toCta}>Get started →</button>
      </nav>
      <section className="lhero">
        <div>
          <span className="pill">✦ MADE FOR VIT STUDENTS</span>
          <h1 style={{ marginTop: 18 }}>Stop guessing.<br />Start scoring.</h1>
          <p>Know where you stand, predict your grades and figure out exactly what you need to score next.</p>
          <div className="cta" id="cta"><div ref={ref} style={{ minHeight: 44 }} /></div>
          {err && <p className="error" style={{ background: "#fff", padding: "6px 10px", borderRadius: 10, display: "inline-block", marginLeft: 12 }}>{err}</p>}
          <div className="note">✓ VIT student account required</div>
        </div>
        <div className="pulse" aria-label="Sample preview">
          <h3>Your semester pulse <span className="small muted">· sample</span></h3>
          <div className="pt">
            <div className="tile t-purple" style={{ minHeight: 96 }}><div className="tl">Predicted grade</div><div className="tv">A</div></div>
            <div className="tile t-lime" style={{ minHeight: 96 }}><div className="tl">Percentile</div><div className="tv">82nd</div></div>
          </div>
          <div className="mini">{[40, 55, 62, 70, 82, 95, 110].map((h, i) => <i key={i} style={{ height: h * 0.7 }} />)}</div>
        </div>
      </section>
      <section className="lsec" id="why">
        <h2>Less panic. More “I’ve got this.”</h2>
        <p className="muted">Academic analytics that speaks human.</p>
        <div className="fgrid">{FEATURES.map(([n, t, d, c], i) => <div key={n} className={`feat acc-${c} f${i === 0 ? 1 : 0}`}><small>{n}</small><h3>{t}</h3><p>{d}</p></div>)}</div>
      </section>
      <div className="lfoot"><span id="how"><b>HOW IT WORKS</b> · Sign in → Add marks → Make your move</span><span id="privacy"><b>PRIVACY</b> · Your data stays yours. Nobody can see anyone else’s marks.</span></div>
    </div>
  );
}
