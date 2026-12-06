"use client";
// Today: one queue, ranked by the agent, as an accordion. One case is open at a time: what's going
// on, the chart, and the agent's recommendation (CaseCard). The open case is also what the voice
// agent in the right column talks about.
// Color is reserved: red for urgent, violet for the agent; everything else is gray.
import Link from "next/link";
import { useMemo, useState } from "react";
import { demoToday, listAlerts, listMembers } from "../_lib/api";
import { callHref } from "../_lib/call";
import { chartHref } from "../_lib/chart";
import { todaySchedule, type Appointment } from "../_lib/ehr";
import { buildQueue, FILTERS, type Task } from "../_lib/queue";
import { useReferrals } from "../_lib/referral";
import { useAsync } from "../_lib/useAsync";
import { useDecisions, useDrafts } from "../_lib/useInboxAgent";
import { inboxItems } from "./Inbox";
import { ErrorBox, Loading } from "./ui";
import { CaseCard } from "./CaseCard";
import { useBriefs } from "./VisitBrief";

const keyOf = (a: Appointment) => a.patient_id + a.time;
const Spark = () => <span className="text-violet-500">✦</span>;

export function TodayView() {
  const { data, error, reload } = useAsync(() => Promise.all([listMembers(), listAlerts(), demoToday()]), "today");
  const decided = useDecisions();
  const referred = useReferrals();
  const inbox = data ? inboxItems(data[1]).filter((i) => !decided[i.id]) : null;
  const { drafts, update } = useDrafts(inbox);
  const closed = useMemo(() => new Set(Object.keys(decided)), [decided]);
  const upcoming = data ? todaySchedule(data[0]).filter((a) => a.status !== "Checked out") : null;
  const briefs = useBriefs(upcoming, data ? data[1] : null, closed);
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [showDay, setShowDay] = useState(false);
  const [showAll, setShowAll] = useState(false);
  if (error) return <ErrorBox error={error} />;
  if (!data || !inbox || !upcoming) return <Loading label="Loading today…" />;

  const [members, , today] = data;
  const schedule = todaySchedule(members);
  const seen = schedule.filter((a) => a.status === "Checked out").length;
  const next = upcoming[0];
  const queue = buildQueue({ inbox, drafts, members, next, brief: next && briefs[keyOf(next)], referred });
  const kinds = FILTERS.find((f) => f.id === filter)!.kinds;
  const shown = queue.filter((t) => kinds.includes(t.kind));
  const current = shown.find((t) => t.id === selected) ?? shown[0];
  const rest = shown.filter((t) => t !== current);
  const stepOn = () => setSelected(rest[0]?.id ?? null);
  const done = Object.keys(decided).length;
  const date = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-slate-900">Good morning, Dr. Shah</h1>
          <p className="mt-1 text-sm text-slate-500">
            {date} · <Spark /> Your agent ranked {queue.length} things for today. Start at the top.
          </p>
        </div>
        <Progress done={done + seen} total={done + seen + queue.length} />
      </header>

      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-[15px] font-medium text-slate-900">Your queue</h2>
        <div className="flex rounded-lg bg-slate-100/80 p-0.5 text-[13px]">
          {FILTERS.map((f) => {
            const n = queue.filter((t) => f.kinds.includes(t.kind)).length;
            return (
              <button
                key={f.id}
                onClick={() => {
                  setFilter(f.id);
                  setSelected(null);
                }}
                className={`rounded-md px-3 py-1 ${filter === f.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
              >
                {f.label} <span className="ml-0.5 text-slate-400">{n}</span>
              </button>
            );
          })}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-slate-200/80 px-6 py-12 text-center text-sm text-slate-500">Nothing here. You&apos;re caught up.</div>
      ) : (
        <ol className="space-y-2">
          {(showAll ? shown : shown.slice(0, Math.max(8, shown.indexOf(current!) + 1))).map((t, n) => {
            const open = t === current;
            return (
              <li
                key={t.id}
                className={`overflow-hidden rounded-xl border bg-white transition-shadow ${
                  open ? "border-slate-800 shadow-[0_4px_16px_rgba(15,23,42,0.10)]" : "border-slate-200/70 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center">
                <button
                  onClick={() => setSelected(t.id)}
                  aria-expanded={open}
                  className="group flex min-w-0 flex-1 items-center gap-4 px-5 py-3.5 text-left"
                >
                  <span className="w-4 shrink-0 text-right text-xs tabular-nums text-slate-400">{n + 1}</span>
                  <span className="w-44 shrink-0">
                    <Tag task={t} />
                  </span>
                  <span className={`shrink-0 truncate font-medium text-slate-900 ${open ? "text-base" : "w-40 text-sm"}`}>{t.title}</span>
                  <span className={`min-w-0 flex-1 truncate text-sm ${open ? "text-slate-400" : "text-slate-500"}`}>{open ? t.meta : t.detail}</span>
                  <span className={`shrink-0 text-slate-300 transition-transform group-hover:text-slate-500 ${open ? "rotate-90" : ""}`}>›</span>
                </button>
                {t.call && (
                  <Link
                    href={callHref(t.patient_id!)}
                    className="mr-4 inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-600 px-3.5 py-1.5 text-[13px] font-medium text-white shadow-sm hover:bg-emerald-500"
                  >
                    <LiveDot light />
                    Join call
                  </Link>
                )}
                </div>
                {open && (
                  <CaseCard
                    task={t}
                    drafted={t.item && drafts[t.item.id]}
                    brief={t.appt && briefs[keyOf(t.appt)]}
                    onRevised={(d) => t.item && update(t.item, d)}
                    onChanged={reload}
                    onNext={rest.length ? stepOn : undefined}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}
      {shown.length > 8 && (
        <button onClick={() => setShowAll((x) => !x)} className="mt-3 px-1 text-sm text-slate-500 hover:text-slate-900">
          {showAll ? "Show less" : `Show all ${shown.length}`}
        </button>
      )}

      {/* The rest of the day's schedule, out of the way until it's wanted */}
      <section className="mt-8 text-sm">
        <button onClick={() => setShowDay((s) => !s)} className="text-slate-500 hover:text-slate-800">
          {showDay ? "▾" : "▸"} Today&apos;s schedule · {upcoming.length} left, {seen} seen
        </button>
        {showDay && (
          <ul className="mt-2 divide-y divide-slate-100 border-y border-slate-100">
            {schedule.map((a) => (
              <li key={keyOf(a)} className={`flex items-baseline gap-4 px-1 py-2 ${a.status === "Checked out" ? "text-slate-400" : ""}`}>
                <span className="w-16 shrink-0 tabular-nums text-slate-500">{a.time}</span>
                <Link href={chartHref(a.patient_id)} className="w-44 shrink-0 truncate font-medium text-slate-800 hover:underline">
                  {a.name}
                </Link>
                <span className="min-w-0 flex-1 truncate text-slate-500">{a.reason}</span>
                <span className="shrink-0 text-xs text-slate-400">{a.status === "Scheduled" ? "" : a.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="w-48 text-right text-xs text-slate-500">
      {done} of {total} done
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-slate-900" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

function Tag({ task }: { task: Task }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{task.tag}</span>
      {task.hot && <span className="rounded-md bg-red-50 px-2 py-0.5 text-xs text-red-600">Urgent</span>}
      {task.call && (
        <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
          <LiveDot /> Waiting
        </span>
      )}
    </span>
  );
}

// A pulsing dot: the patient is in the video visit's waiting room.
function LiveDot({ light }: { light?: boolean }) {
  return (
    <span className="relative flex size-2">
      <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-75 ${light ? "bg-white" : "bg-emerald-500"}`} />
      <span className={`relative inline-flex size-2 rounded-full ${light ? "bg-white" : "bg-emerald-500"}`} />
    </span>
  );
}
