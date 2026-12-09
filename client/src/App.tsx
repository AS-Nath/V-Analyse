import { useEffect, useState } from "react";
import { api, ApiError, type User } from "./api";
import { SignIn } from "./SignIn";
import { Classes } from "./Classes";
import { Dashboard } from "./Dashboard";
import { Admin } from "./Admin";

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);   // undefined = loading
  const [adminView, setAdminView] = useState(false);
  const [cohortId, setCohortId] = useState<string | null>(() => new URLSearchParams(location.search).get("c"));

  useEffect(() => {
    api.me().then((r) => setUser(r.user)).catch((e) => { if (!(e instanceof ApiError) || e.status !== 401) console.error(e); setUser(null); });
  }, []);
  useEffect(() => { history.replaceState(null, "", cohortId ? `?c=${cohortId}` : location.pathname); }, [cohortId]);

  if (user === undefined) return <div className="center muted">Loading…</div>;
  if (!user) return <SignIn onSignedIn={setUser} />;

  return (
    <>
      <header className="top">
        <button className="brand" onClick={() => { setCohortId(null); setAdminView(false); }}>Cohort Analytics</button>
        {user.role === "admin" && <button className="ghost" onClick={() => { setCohortId(null); setAdminView(true); }}>Admin</button>}
        <span className="grow" />
        <span className="muted small">{user.email}</span>
        <button className="ghost" onClick={async () => { await api.logout(); setUser(null); setCohortId(null); setAdminView(false); }}>Sign out</button>
      </header>
      <main>{cohortId ? <Dashboard id={cohortId} onBack={() => setCohortId(null)} />
        : adminView && user.role === "admin" ? <Admin onOpen={(id) => { setAdminView(false); setCohortId(id); }} />
        : <Classes onOpen={setCohortId} />}</main>
      <footer className="small muted">Estimates use marks submitted by students, not official VIT records. They are not your final grade.</footer>
    </>
  );
}
