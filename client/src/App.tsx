import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type MyCohort, type User } from "./api";
import { SignIn } from "./SignIn";
import { Classes } from "./Classes";
import { Home, MyCourses } from "./Courses";
import { Profile } from "./Profile";
import { Dashboard, type Tab } from "./Dashboard";
import { AdminDirectory, CreateCohort } from "./Admin";
import { Avatar } from "./ui";

type View = "home" | "find" | "courses" | "profile" | "directory" | "create";
const TITLES: Record<View, string> = { home: "Home", find: "Course discovery", courses: "My courses", profile: "My space", directory: "Cohorts", create: "Create cohort" };
const TABS: Tab[] = ["overview", "marks", "goals", "whatif", "chances"];

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);   // undefined = loading
  const [view, setView] = useState<View>("home");
  const params = new URLSearchParams(location.search);
  const [cohortId, setCohortId] = useState<string | null>(() => params.get("c"));
  const [tab, setTab] = useState<Tab>(() => (TABS.includes(params.get("t") as Tab) ? (params.get("t") as Tab) : "overview"));
  const [mine, setMine] = useState<MyCohort[] | null>(null);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    api.me().then((r) => setUser(r.user)).catch((e) => { if (!(e instanceof ApiError) || e.status !== 401) console.error(e); setUser(null); });
  }, []);
  useEffect(() => { history.replaceState(null, "", cohortId ? `?c=${cohortId}&t=${tab}` : location.pathname); }, [cohortId, tab]);

  const refreshMine = useCallback(() => api.mine().then((r) => setMine(r.cohorts)).catch(() => setMine([])), []);
  useEffect(() => { if (user && !cohortId) refreshMine(); }, [user, view, cohortId, refreshMine]);

  const go = (v: View) => { setCohortId(null); setView(v); };
  const open = (id: string, t: Tab = "overview") => { setTab(t); setCohortId(id); };

  if (user === undefined) return <div className="center muted">Loading…</div>;
  if (!user) return <SignIn onSignedIn={setUser} />;

  const nav = (v: View, label: string, active = view === v && !cohortId) => <button className={active ? "active" : ""} onClick={() => go(v)}>{label}</button>;
  return (
    <div className="shell">
      <aside className="side">
        <button className="logo" onClick={() => go("home")}><b>V</b>V-Analyse</button>
        <nav className="nav">
          {nav("home", "Home")}{nav("find", "Find a Class")}
          {nav("courses", "My Courses", (view === "courses" && !cohortId) || (!!cohortId))}
          {nav("profile", "Profile")}
          {user.role === "admin" && <><div className="navlabel">ADMIN</div>{nav("directory", "Cohorts")}{nav("create", "Create Cohort")}</>}
        </nav>
        <div className="sidenote"><b>Keep going!</b>Small updates make your predictions sharper.</div>
      </aside>
      <div className="mainCol">
        <header className="topbar">
          <span className="ttl">{cohortId ? "Course analytics" : TITLES[view]}</span>
          <form className="search" onSubmit={(e) => { e.preventDefault(); setQuery(q); go("find"); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for a class…" aria-label="Search for a class" />
          </form>
          <Avatar user={user} />
        </header>
        <main className="page">
          {cohortId ? <Dashboard id={cohortId} tab={tab} onTab={setTab} onBack={() => go("courses")} />
            : view === "home" ? <Home user={user} mine={mine} onOpen={open} onFind={() => go("find")} />
            : view === "courses" ? <MyCourses mine={mine} onOpen={open} onFind={() => go("find")} />
            : view === "find" ? <Classes mine={mine} query={query} onOpen={open} onJoined={refreshMine} />
            : view === "profile" ? <Profile user={user} onSignOut={async () => { await api.logout(); setUser(null); setCohortId(null); setMine(null); setView("home"); }} />
            : view === "directory" && user.role === "admin" ? <AdminDirectory onOpen={open} onCreate={() => go("create")} />
            : view === "create" && user.role === "admin" ? <CreateCohort onOpen={open} />
            : null}
        </main>
        <footer className="foot">Estimates use marks submitted by students, not official VIT records. They are not your final grade.</footer>
      </div>
    </div>
  );
}
