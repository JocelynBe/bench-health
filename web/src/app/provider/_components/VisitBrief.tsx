"use client";
// A pre-visit brief: the one-line headline, what changed, the agenda, watch-outs, and orders the
// agent queued up for the doctor to sign during the visit.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { cachedBrief, queueOrders, queueSnapshot, subscribeQueue, type PreparedBrief, type Queued } from "../_lib/brief";
import type { AlertWithMember } from "../_lib/api";
import { chartHref } from "../_lib/chart";
import type { Appointment } from "../_lib/ehr";

/** Briefs for the given appointments, filled in as they arrive. */
export function useBriefs(appts: Appointment[] | null, alerts: AlertWithMember[] | null, closed: Set<string>) {
  const [briefs, setBriefs] = useState<Record<string, PreparedBrief>>({});
  const ref = useRef({ appts, alerts, closed });
  useEffect(() => {
    ref.current = { appts, alerts, closed };
  });
  const key = appts && alerts ? appts.map((a) => a.patient_id + a.time).join(",") : "";
  useEffect(() => {
    const { appts, alerts, closed } = ref.current;
    if (!appts || !alerts) return;
    let live = true;
    for (const a of appts)
      cachedBrief(a, alerts, closed).then(
        (b) => live && setBriefs((x) => ({ ...x, [a.patient_id + a.time]: b })),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [key]);
  return briefs;
}

export function useQueue(): Queued {
  const raw = useSyncExternalStore(subscribeQueue, queueSnapshot, () => "{}");
  return useMemo(() => {
    try {
      return JSON.parse(raw) as Queued;
    } catch {
      return {};
    }
  }, [raw]);
}

const TYPE: Record<string, string> = {
  rx: "Rx",
  order: "Order",
  referral: "Referral",
  message: "Message",
  agent_task: "Agent",
  schedule: "Schedule",
  note: "Note",
  plan_change: "PT plan",
};

export function VisitBriefCard({ brief, appt, compact }: { brief?: PreparedBrief; appt: Appointment; compact?: boolean }) {
  const queue = useQueue();
  const [off, setOff] = useState<Set<number>>(new Set());
  if (!brief) return <p className="animate-pulse text-sm text-slate-500"><span className="text-violet-600">✦</span> Reading the chart and preparing the brief…</p>;
  const isQueued = !!queue[appt.patient_id]?.length;
  const enrollHref = `/provider/enroll?patient=${appt.patient_id}`;

  return (
    <div className="space-y-2.5 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[15px] font-semibold text-slate-900">{brief.headline}</p>
        <span className="shrink-0 text-xs text-slate-400">
          <span className="text-violet-600">✦</span> {brief.source === "claude" ? "Brief by Claude" : "Brief from chart"}
        </span>
      </div>
      <div className={`grid gap-3 ${compact ? "" : "md:grid-cols-2"}`}>
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Since last visit</h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
            {brief.since_last.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Agenda</h4>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-slate-700">
            {brief.agenda.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      </div>
      {brief.watch_outs.length > 0 && (
        <p className="text-slate-700">
          <span className="font-medium text-slate-900">Keep in mind: </span>
          {brief.watch_outs.join(" · ")}
        </p>
      )}
      {brief.ready_to_sign.length > 0 && (
        <div className="rounded-md border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ready to sign at the visit</h4>
            {isQueued ? (
              <span className="text-xs font-medium text-slate-600">
                ✓ Queued to sign
                <button onClick={() => queueOrders(appt.patient_id, [])} className="ml-2 font-normal text-slate-500 hover:underline">
                  Undo
                </button>
              </span>
            ) : (
              <button
                onClick={() => queueOrders(appt.patient_id, brief.ready_to_sign.filter((_, n) => !off.has(n)))}
                disabled={off.size === brief.ready_to_sign.length}
                className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
              >
                Queue {brief.ready_to_sign.length - off.size}
              </button>
            )}
          </div>
          <ul className="mt-1.5 space-y-1">
            {brief.ready_to_sign.map((o, n) => {
              const enroll = brief.knee_eligible && /knee pt/i.test(o.text);
              return (
                <li key={n} className="flex items-start gap-2">
                  {!isQueued && (
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={!off.has(n)}
                      onChange={() => setOff((s) => (s.has(n) ? new Set([...s].filter((x) => x !== n)) : new Set([...s, n])))}
                      aria-label={`Queue: ${o.text}`}
                    />
                  )}
                  <span className="w-14 shrink-0 text-xs text-slate-400">{TYPE[o.type] ?? o.type}</span>
                  <span className="text-slate-800">
                    {o.text}
                    {enroll && (
                      <Link href={enrollHref} className="ml-1.5 font-medium text-slate-900 underline decoration-slate-300 hover:decoration-slate-900">
                        Enroll now →
                      </Link>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {brief.facts.length > 0 && (
        <p className="text-xs text-slate-400">
          Based on: {brief.facts.join(" · ")}
          {!compact && (
            <Link href={chartHref(appt.patient_id, brief.program?.plan ? "pt" : undefined)} className="ml-2 font-medium text-slate-900 underline decoration-slate-300 hover:decoration-slate-900">
              Open chart →
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
