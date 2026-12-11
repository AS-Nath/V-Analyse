import type { User } from "./api";
import { Avatar } from "./ui";

export function Profile({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  return (
    <>
      <div className="hero"><div className="prof"><Avatar user={user} size={92} /><div><h1>{user.name}</h1><p style={{ margin: "6px 0 10px" }}>{user.email}</p><span className="pill">{user.role === "admin" ? "ADMIN · STUDENT ACCOUNT" : "STUDENT ACCOUNT"}</span></div></div></div>
      <div className="grid2">
        <div className="card"><h3>Account information</h3>
          <dl className="ptable"><dt>Full name</dt><dd>{user.name}</dd><dt>Institutional email</dt><dd>{user.email}</dd><dt>Account role</dt><dd style={{ textTransform: "capitalize" }}>{user.role}</dd></dl></div>
        <div className="card" style={{ background: "#eefbd0" }}><h3>Your marks stay yours.</h3>
          <p className="small muted">V-Analyse uses your marks to calculate your own insights and anonymous cohort aggregates.</p>
          <ul className="ticks"><li>Individual peer marks are never shown</li><li>Aggregates require enough classmates</li><li>Your identity is excluded from statistics</li><li>You can sign out whenever you like</li></ul></div>
      </div>
      <div className="card"><h3>How aggregate statistics work</h3>
        <p className="small muted">Percentiles, class averages and grade distributions are calculated from grouped cohort data. V-Analyse never exposes another student’s individual marks. A minimum peer threshold applies.</p></div>
      <div style={{ textAlign: "right" }}><button className="ghost" onClick={onSignOut}>Sign out →</button></div>
    </>
  );
}
