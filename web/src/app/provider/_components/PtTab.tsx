"use client";
import Link from "next/link";
import { useState } from "react";
import { approvePlan, setAlertStatus, type MemberDetail } from "../_lib/api";
import type { Alert, CarePlan } from "@/lib/types";
import type { ChartPatient } from "../_lib/ehr";
import { firstAvg, flexionSeries, lastAvg, painSeries, weeklySeries } from "../_lib/metrics";
import { FlexionChart, PainChart, WeeklyChart } from "./Charts";
import { Card, SeverityBadge, Stat, StatusChip, exerciseName, fmtDate, fmtDateTime, kneeLabel, pct, severityBar } from "./ui";

// The chart's "Knee PT trial" tab: referral, plan review, or the running program.
export function PtTab({ chartId, patient, program, reload }: { chartId: string; patient: ChartPatient; program: MemberDetail | null; reload: () => void }) {
  if (!program) return <NotEnrolled chartId={chartId} patient={patient} />;
  return !program.plan || program.plan.status === "draft" ? (
    <DraftView d={program} onStarted={reload} />
  ) : (
    <ActiveView d={program} reload={reload} reportHref={`/provider/patients/${chartId}/pt-report`} />
  );
}

function NotEnrolled({ chartId, patient }: { chartId: string; patient: ChartPatient }) {
  const eligible = patient.problems.some((p) => p.code.startsWith("M17"));
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-6">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Care program</div>
      <h2 className="mt-1 text-lg font-semibold">Knee PT trial before knee replacement</h2>
      <p className="mt-2 max-w-2xl text-slate-600">
        A 6-week supervised home exercise program. The patient does short daily video sessions with an AI coach, an automated assistant calls them if they
        fall behind or report pain, and you get an outcome report to decide on surgery. It also documents conservative care for the payer.
      </p>
      {eligible ? (
        <div className="mt-5 flex items-center justify-between gap-4 rounded-md border border-slate-200 bg-white px-4 py-3">
          <p className="text-slate-800">
            <b>{patient.name.split(" ")[0]} is eligible:</b> knee osteoarthritis on the problem list
            {patient.knee_pain != null && <>, pain {patient.knee_pain}/10 at the last visit</>}.
          </p>
          <Link href={`/provider/enroll?patient=${chartId}`} className="shrink-0 rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700">
            Enroll in Knee PT trial
          </Link>
        </div>
      ) : (
        <p className="mt-5 text-slate-500">Not enrolled. No knee osteoarthritis on the problem list.</p>
      )}
    </div>
  );
}

function PatientHeader({ d, right }: { d: MemberDetail; right?: React.ReactNode }) {
  const m = d.member;
  const status = d.summary.status;
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Knee PT trial</h2>
          <StatusChip status={status} />
        </div>
        <p className="mt-0.5 text-sm text-slate-500">
          {kneeLabel(m.knee)} · baseline pain {m.baseline_pain}/10 · enrolled {fmtDate(m.created_at)}
        </p>
        {m.clinical_note && <p className="mt-1.5 max-w-2xl text-sm text-slate-700">Referral note: {m.clinical_note}</p>}
        {d.member_link && d.plan?.status !== "draft" && (
          <p className="mt-1 text-sm text-slate-500">
            Patient&apos;s program link (sent by text):{" "}
            <a href={d.member_link} target="_blank" rel="noreferrer" className="font-medium text-slate-900 underline decoration-slate-300 hover:decoration-slate-900">
              open as {m.name.split(" ")[0]} ↗
            </a>
          </p>
        )}
      </div>
      {right}
    </div>
  );
}

// ---------- Draft: review the plan and start ----------

function DraftView({ d, onStarted }: { d: MemberDetail; onStarted: () => void }) {
  const plan = d.plan;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!plan) return <PatientHeader d={d} />;

  async function start() {
    setBusy(true);
    setErr(null);
    try {
      await approvePlan(plan!.id);
      onStarted();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PatientHeader d={d} />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card title="Proposed PT plan" action={plan.generated_by === "claude" && <span className="text-xs text-slate-400">Drafted by AI from the enrollment</span>}>
            <p className="text-[15px] leading-relaxed text-slate-800">{plan.summary}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <Pill>{plan.weeks} weeks</Pill>
              <Pill>{plan.sessions_per_week === 7 ? "Daily" : `${plan.sessions_per_week}× per week`}</Pill>
              <Pill>{plan.session_minutes} min sessions</Pill>
              <Pill>Reminder at {d.member.preferred_time}</Pill>
            </div>
            <ExerciseTable plan={plan} />
            {plan.goals && plan.goals.length > 0 && (
              <div className="mt-5">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Goals</div>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {plan.goals.map((g) => (
                    <li key={g} className="flex gap-2">
                      <span className="text-slate-500">✓</span>
                      {g}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="When we contact you">
            <RulesText plan={plan} />
          </Card>
          <Card title="What the assistant may change">
            <LimitsText plan={plan} />
          </Card>
        </div>
      </div>

      <div className="sticky bottom-4 flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white/95 px-6 py-4 shadow-lg backdrop-blur">
        <p className="text-sm text-slate-600">
          Starting sends {d.member.name.split(" ")[0]} a text with today&apos;s session link. You approve the limits above once.
        </p>
        <div className="flex items-center gap-3">
          {err && <span className="text-sm text-red-700">{err}</span>}
          <button
            onClick={start}
            disabled={busy}
            className="rounded-md bg-slate-900 px-8 py-3 text-base font-medium text-white hover:bg-slate-700 disabled:opacity-60"
          >
            {busy ? "Starting…" : "Start program"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{children}</span>;
}

function ExerciseTable({ plan }: { plan: CarePlan }) {
  return (
    <table className="mt-5 w-full text-sm">
      <thead className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
        <tr className="border-b border-slate-100">
          <th className="py-2">Exercise</th>
          <th className="py-2">Level</th>
          <th className="py-2 text-right">Sets × reps</th>
          <th className="py-2 text-right">Hold</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {plan.exercises.map((e) => (
          <tr key={e.exercise_id}>
            <td className="py-2.5 font-medium text-slate-900">{exerciseName(e.exercise_id)}</td>
            <td className="py-2.5">
              <LevelDots level={e.level} />
            </td>
            <td className="py-2.5 text-right tabular-nums text-slate-700">
              {e.sets} × {e.reps}
            </td>
            <td className="py-2.5 text-right tabular-nums text-slate-700">{e.hold_seconds ? `${e.hold_seconds}s` : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LevelDots({ level }: { level: number }) {
  return (
    <span className="inline-flex items-center gap-1" title={`Level ${level} of 3`}>
      {[1, 2, 3].map((l) => (
        <span key={l} className={`size-2 rounded-full ${l <= level ? "bg-slate-700" : "bg-slate-200"}`} />
      ))}
      <span className="ml-1 text-xs text-slate-500">{level}</span>
    </span>
  );
}

function RulesText({ plan }: { plan: CarePlan }) {
  const t = plan.thresholds;
  return (
    <ul className="space-y-3 text-sm text-slate-700">
      <li>
        <b className="text-slate-900">The assistant calls the patient</b> after {t.missed_in_a_row} missed sessions in a row, under {pct(t.min_weekly_adherence)} of sessions in a week, or pain at {t.pain_call}+.
      </li>
      <li>
        <b className="text-slate-900">You get an alert</b> for pain at {t.pain_alert}+ after a session, any red flag (calf swelling, fall, fever, can&apos;t bear weight), or a change outside the limits.
      </li>
      <li>
        <b className="text-slate-900">At the end</b> you get an outcome report with a suggested decision.
      </li>
    </ul>
  );
}

function LimitsText({ plan }: { plan: CarePlan }) {
  const l = plan.adjustment_limits;
  return (
    <div className="text-sm text-slate-700">
      <ul className="space-y-1.5">
        <li>• Move session times, {l.min_sessions_per_week}–7 sessions a week</li>
        <li>• Make an exercise easier or harder by {l.max_level_change} level</li>
        <li>• Swap an exercise for another from the library</li>
        <li>• Shorten sessions to {l.min_session_minutes} minutes</li>
      </ul>
      <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-slate-600">Anything else, like stopping or extending the program, comes to you.</p>
    </div>
  );
}

// ---------- Active / completed ----------

function ActiveView({ d, reload, reportHref }: { d: MemberDetail; reload: () => void; reportHref: string }) {
  const plan = d.plan!;
  // Adherence and program week come from the backend's summary; the charts read the raw sessions.
  const adh = { done: d.summary.sessions_done, due: d.summary.sessions_due, rate: d.summary.adherence };
  const week = d.summary.week;
  const pain = painSeries(d);
  const flex = flexionSeries(d);
  const painNow = lastAvg(pain.map((p) => p.pain));
  const flexStart = firstAvg(flex.map((p) => p.flexion));
  const flexNow = lastAvg(flex.map((p) => p.flexion));
  const openAlerts = d.alerts.filter((a) => a.status === "open");
  const done = plan.status === "completed";

  return (
    <div className="space-y-6">
      <PatientHeader
        d={d}
        right={
          <Link
            href={reportHref}
            className={
              done
                ? "shrink-0 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
                : "shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            }
          >
            {done ? "Open outcome report" : "Preview report"}
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-6 rounded-xl border border-slate-200 bg-white px-6 py-5 shadow-sm md:grid-cols-5">
        <Stat label="Program" value={done ? "Done" : `Week ${week ?? "—"}`} sub={`of ${plan.weeks} · started ${fmtDate(plan.start_date)}`} />
        <Stat label="Adherence" value={pct(adh.rate)} sub={`${adh.done} of ${adh.due} sessions`} tone={adh.rate != null && adh.rate < 0.7 ? "bad" : "neutral"} />
        <Stat
          label="Pain"
          value={painNow == null ? "—" : `${Math.round(painNow * 10) / 10}`}
          sub={`baseline ${d.member.baseline_pain}/10`}
          tone={painNow == null ? "neutral" : painNow <= d.member.baseline_pain - 2 ? "good" : painNow > d.member.baseline_pain ? "bad" : "neutral"}
        />
        <Stat
          label="Knee bend"
          value={flexNow == null ? "—" : `${Math.round(flexNow)}°`}
          sub={flexStart == null ? "no data" : `from ${Math.round(flexStart)}°`}
          tone={flexNow != null && flexStart != null && flexNow - flexStart >= 5 ? "good" : "neutral"}
        />
        <Stat label="Check-in calls" value={d.calls.length} sub={d.calls.length ? `last ${fmtDate(d.calls.at(-1)?.created_at)}` : "none needed"} />
      </div>

      {openAlerts.length > 0 && (
        <div className="space-y-2">
          {openAlerts.map((a) => (
            <AlertRow key={a.id} a={a} d={d} onDone={reload} />
          ))}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <Card title="Pain (0–10)">
          <PainChart data={pain} baseline={d.member.baseline_pain} alertAt={plan.thresholds.pain_alert} />
        </Card>
        <Card title="Max knee bend">
          <FlexionChart data={flex} />
        </Card>
        <Card title="Sessions per week">
          <WeeklyChart data={weeklySeries(d)} />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card title="Activity">
          <Timeline d={d} />
        </Card>
        <div className="space-y-6">
          <Card title="Current plan">
            <div className="text-sm text-slate-600">
              {plan.sessions_per_week === 7 ? "Daily" : `${plan.sessions_per_week}× per week`} · {plan.session_minutes} min · at {d.member.preferred_time}
            </div>
            <ExerciseTable plan={plan} />
          </Card>
          <Card title="Assistant may change">
            <LimitsText plan={plan} />
          </Card>
        </div>
      </div>
    </div>
  );
}

function AlertRow({ a, d, onDone }: { a: Alert; d: MemberDetail; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const call = a.source ? d.calls.find((c) => c.id === a.source) : undefined;
  const quote = call?.transcript.filter((t) => t.speaker === "member").sort((x, y) => y.text.length - x.text.length)[0]?.text;
  return (
    <div className={`flex items-start gap-4 rounded-lg border border-slate-200 border-l-4 px-5 py-4 ${severityBar(a.severity)}`}>
      <SeverityBadge severity={a.severity} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">{a.message}</p>
        {quote && <p className="mt-1.5 border-l-2 border-slate-300 pl-3 text-sm italic text-slate-600">&ldquo;{quote}&rdquo;</p>}
        <p className="mt-1 text-xs text-slate-500">
          {fmtDateTime(a.created_at)}
          {call && " · from a check-in call"}
        </p>
      </div>
      <button
        onClick={async () => {
          setBusy(true);
          await setAlertStatus(a.id, "acknowledged").catch(() => setBusy(false));
          onDone();
        }}
        disabled={busy}
        className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        {busy ? "…" : "Acknowledge"}
      </button>
    </div>
  );
}

type Event = { at: string; kind: "call" | "change" | "checkin" | "alert"; node: React.ReactNode };

function Timeline({ d }: { d: MemberDetail }) {
  const events: Event[] = [];
  for (const c of d.calls) {
    events.push({
      at: c.created_at,
      kind: "call",
      node: (
        <div>
          <div className="text-sm font-medium text-slate-900">Check-in call {c.status === "no_answer" ? "(no answer)" : ""}</div>
          {c.trigger_detail && <div className="text-xs text-slate-500">Why: {c.trigger_detail}</div>}
          {c.summary && <p className="mt-1 text-sm text-slate-700">{c.summary}</p>}
          {c.red_flags.length > 0 && <p className="mt-1 text-sm font-medium text-red-700">Red flags: {c.red_flags.join(", ")}</p>}
          {c.transcript.length > 0 && (
            <details className="group mt-2">
              <summary className="cursor-pointer text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline">Transcript ({c.transcript.length} turns)</summary>
              <div className="mt-2 space-y-1.5 rounded-md bg-slate-50 p-3 text-sm">
                {c.transcript.map((t, i) => (
                  <p key={i}>
                    <span className={`font-semibold ${t.speaker === "agent" ? "text-violet-700" : "text-slate-900"}`}>{t.speaker === "agent" ? "Assistant" : d.member.name.split(" ")[0]}:</span>{" "}
                    <span className="text-slate-700">{t.text}</span>
                  </p>
                ))}
              </div>
            </details>
          )}
        </div>
      ),
    });
  }
  for (const h of d.plan?.history ?? []) {
    const who = h.by === "provider" ? "You" : h.by === "outreach_agent" ? "Assistant" : "Progression rule";
    events.push({
      at: h.at,
      kind: "change",
      node: (
        <div className="text-sm">
          <span className="font-medium text-slate-900">Plan change</span> <span className="text-slate-500">by {who}</span>
          <div className="font-mono text-xs text-slate-700">{h.change}</div>
          <div className="text-slate-600">{h.reason}</div>
        </div>
      ),
    });
  }
  for (const c of d.checkins) {
    events.push({
      at: c.at,
      kind: "checkin",
      node: (
        <div className="text-sm">
          <span className="font-medium text-slate-900">Pain check-in: {c.pain}/10</span>
          {c.note && <span className="text-slate-600"> — &ldquo;{c.note}&rdquo;</span>}
        </div>
      ),
    });
  }
  for (const a of d.alerts.filter((x) => x.status !== "open")) {
    events.push({ at: a.created_at, kind: "alert", node: <div className="text-sm text-slate-600">Alert {a.status}: {a.message}</div> });
  }
  events.sort((a, b) => b.at.localeCompare(a.at));

  if (events.length === 0) return <p className="text-sm text-slate-500">Nothing yet. Sessions are going to plan.</p>;

  const dot = { call: "bg-violet-500", change: "bg-slate-700", checkin: "bg-slate-300", alert: "bg-slate-900" };
  return (
    <ol className="relative space-y-5 border-l border-slate-200 pl-5">
      {events.map((e, i) => (
        <li key={i} className="relative">
          <span className={`absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-white ${dot[e.kind]}`} />
          <div className="mb-0.5 text-xs text-slate-400">{fmtDateTime(e.at)}</div>
          {e.node}
        </li>
      ))}
    </ol>
  );
}
