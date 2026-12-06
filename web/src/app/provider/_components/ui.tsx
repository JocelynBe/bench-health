// Small presentational pieces shared by the provider pages.
import Link from "next/link";
import type { ReactNode } from "react";
import { EXERCISES } from "@/lib/exercises";
import type { ExerciseId, Knee } from "@/lib/types";
import type { Alert } from "@/lib/types";
import type { ProgramStatus } from "../_lib/api";

export const kneeLabel = (k: Knee) => (k === "both" ? "Both knees" : k === "left" ? "Left knee" : "Right knee");
export const exerciseName = (id: string) => EXERCISES[id as ExerciseId]?.name ?? id;
export const pct = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n * 100)}%`);

export function fmtDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  if (!iso) return "—";
  // Plain dates (YYYY-MM-DD) are calendar days; timestamps are shown in local time.
  if (iso.length === 10) return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
  return new Date(iso).toLocaleDateString("en-US", opts);
}

export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// Status and severity are words, not colored pills: the page stays calm and red is kept for
// what is urgent. "Needs attention" gets weight and a small dark dot.
const STATUS: Record<ProgramStatus, { label: string; cls: string }> = {
  draft: { label: "Plan waiting for approval", cls: "text-slate-600" },
  active: { label: "Active", cls: "text-slate-500" },
  needs_attention: { label: "Needs attention", cls: "font-medium text-slate-900" },
  completed: { label: "Completed", cls: "text-slate-500" },
  stopped: { label: "Stopped", cls: "text-slate-400" },
};

export function StatusChip({ status }: { status: ProgramStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs ${s.cls}`}>
      {status === "needs_attention" && <span className="size-1.5 rounded-full bg-slate-900" />}
      {s.label}
    </span>
  );
}

const SEVERITY: Record<Alert["severity"], { label: string; cls: string; bar: string }> = {
  urgent: { label: "Urgent", cls: "text-red-700", bar: "border-l-red-500 bg-white" },
  attention: { label: "Needs attention", cls: "text-slate-700", bar: "border-l-slate-300 bg-white" },
  info: { label: "Info", cls: "text-slate-500", bar: "border-l-transparent bg-white" },
};

export function SeverityBadge({ severity }: { severity: Alert["severity"] }) {
  const s = SEVERITY[severity];
  return <span className={`whitespace-nowrap text-xs font-semibold ${s.cls}`}>{s.label}</span>;
}
export const severityBar = (s: Alert["severity"]) => SEVERITY[s].bar;

export function PainTrend({ trend }: { trend: "up" | "down" | "flat" | null }) {
  if (!trend) return <span className="text-slate-400">—</span>;
  const map = {
    up: { sym: "↑", cls: "text-slate-900", label: "rising" },
    down: { sym: "↓", cls: "text-slate-500", label: "falling" },
    flat: { sym: "→", cls: "text-slate-500", label: "steady" },
  } as const;
  const t = map[trend];
  return (
    <span className={`font-semibold ${t.cls}`} title={`Pain ${t.label}`}>
      {t.sym}
    </span>
  );
}

export function Card({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-slate-200/80 bg-white ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-[15px] font-medium text-slate-900">{title}</h2>
          {action}
        </header>
      )}
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "neutral" }) {
  // Tone is kept for callers but no longer colors the number: the label and sub-line carry it.
  void tone;
  const color = "text-slate-900";
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900 print:hidden">
      ← {children}
    </Link>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-16 text-sm text-slate-500">
      <span className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
      {label}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      Couldn&apos;t load this page: {error instanceof Error ? error.message : String(error)}
    </div>
  );
}
