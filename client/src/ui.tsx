import { useEffect, useState } from "react";
import type { User } from "./api";

export const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
export const fmt1 = (n: number) => (Math.round(n * 10) / 10).toString();
export const ordinal = (n: number) => { const v = n % 100; return n + (["th", "st", "nd", "rd"][(v - 20) % 10] ?? ["th", "st", "nd", "rd"][v] ?? "th"); };
export const ACCENTS = ["purple", "orange", "blue", "pink", "lime"] as const;
export const accent = (i: number) => ACCENTS[i % ACCENTS.length]!;
export const GRADE_ACCENT: Record<string, string> = { S: "purple", A: "lime", B: "blue", C: "orange", D: "pink", E: "grey", F: "grey" };

/** Delays a fast-changing value (a dragged slider) so it doesn't fire a request per pixel. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export const initials = (u: Pick<User, "name" | "email">) =>
  ((u.name || u.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")) || "?";

export function Avatar({ user, size = 40 }: { user: User; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials(user)}</span>;
}

export function Tile({ label, value, sub, tone = "white" }: { label: string; value: string; sub?: string; tone?: "purple" | "lime" | "orange" | "blue" | "white" }) {
  return <div className={"tile t-" + tone}><div className="tl">{label}</div><div className="tv">{value}</div>{sub && <div className="ts">{sub}</div>}</div>;
}
