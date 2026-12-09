import { useEffect, useRef, useState } from "react";
import { api, type User } from "./api";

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
      if (ref.current) g.renderButton(ref.current, { theme: "outline", size: "large", text: "signin_with" });
    }, 100);
    return () => clearInterval(t);
  }, [onSignedIn]);

  return (
    <div className="center">
      <div className="card narrow">
        <h1>Cohort Analytics</h1>
        <p className="muted">Pool your marks privately with your class. See where you stand, what you need next, and what a score would change.</p>
        <div ref={ref} />
        {err && <p className="error">{err}</p>}
        <p className="small muted">VIT student accounts only. Nobody can see anyone else's marks.</p>
      </div>
    </div>
  );
}
