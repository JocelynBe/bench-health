"use client";
// The knee PT program page, in the order the doctor acts: 1) alerts and plans waiting on them,
// each with the agent's drafted next step, 2) finished programs ready for a decision, 3) everyone
// in progress, quietly. Same rules as Today and the inbox: red for urgent, violet for the agent.
import Link from "next/link";
import type { ReactNode } from "react";
import { listAlerts, listMembers, type MemberSummary } from "../_lib/api";
import { useAsync } from "../_lib/useAsync";
import { useDecisions, useDrafts } from "../_lib/useInboxAgent";
import { inboxItems } from "./Inbox";
import { ErrorBox, Loading, kneeLabel, pct } from "./ui";

const ptTab = (id: string) => `/provider/patients/${id}?tab=pt`;
const reportHref = (id: string) => `/provider/patients/${id}/pt-report`;

export function PatientList() {
  const { data, error } = useAsync(() => Promise.all([listMembers(), listAlerts()]), "list");
  const decided = useDecisions();
  const items = data ? inboxItems(data[1]).filter((i) => i.program === "Knee PT" && !decided[i.id]) : null;
  const { drafts } = useDrafts(items);
  if (error) return <ErrorBox error={error} />;
  if (!data || !items) return <Loading label="Loading patients…" />;

  const [members] = data;
  const byName = (a: MemberSummary, b: MemberSummary) => a.name.localeCompare(b.name);
  // One alert row per patient: their most pressing item.
  const alertRows = [...items]
    .sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent))
    .filter((i, n, all) => all.findIndex((x) => x.patient_id === i.patient_id) === n);
  const waiting = members.filter((m) => m.status === "draft").sort(byName);
  const finished = members.filter((m) => m.status === "completed").sort(byName);
  const inProgress = members.filter((m) => m.status === "active" || m.status === "needs_attention").sort(byName);
  const needYou = alertRows.length + waiting.length;

  return (
    <div>
      <header className="mb-6 flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Care program</p>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Knee PT trial</h1>
          <p className="text-sm text-slate-500">
            {inProgress.length} in a trial · {needYou} need you · {finished.length} ready for a decision
          </p>
        </div>
        <Link href="/provider/enroll" className="rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-700">
          + Enroll a patient
        </Link>
      </header>

      <div className="space-y-8">
        {/* 1. What needs the doctor */}
        {needYou > 0 && (
          <section>
            <SectionTitle>
              Needs you first <span className="ml-1.5 rounded-full bg-red-600 px-1.5 text-[11px] font-semibold text-white">{needYou}</span>
            </SectionTitle>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white">
              {alertRows.map((i) => {
                const d = drafts[i.id]?.draft;
                return (
                  <li key={i.id} className={`flex items-start gap-4 border-l-[3px] px-4 py-3.5 ${i.urgent ? "border-l-red-500" : "border-l-transparent"}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] text-slate-900">
                        <Link href={ptTab(i.patient_id)} className="font-semibold hover:underline">
                          {i.patient}
                        </Link>
                        <span className="text-slate-400"> · {i.urgent ? "Red flag" : i.alert?.type === "change_needs_approval" ? "Change request" : "Pain"}</span>
                      </p>
                      <p className="text-sm text-slate-600">{i.text}</p>
                      <p className="mt-1 text-sm text-slate-500">
                        <span className="text-violet-600">✦</span> {d ? d.summary : <span className="animate-pulse">Agent is drafting a next step…</span>}
                      </p>
                    </div>
                    <Link
                      href={`/provider/inbox?item=${i.id}`}
                      className="shrink-0 self-center rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
                    >
                      Review
                    </Link>
                  </li>
                );
              })}
              {waiting.map((m) => (
                <li key={m.member_id} className="flex items-center gap-4 border-l-[3px] border-l-transparent px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] text-slate-900">
                      <span className="font-semibold">{m.name}</span>
                      <span className="text-slate-400"> · New enrollment</span>
                    </p>
                    <p className="text-sm text-slate-600">
                      <span className="text-violet-600">✦</span> Care plan drafted for the {kneeLabel(m.knee).toLowerCase()}, waiting for your approval to start
                    </p>
                  </div>
                  <Link href={ptTab(m.member_id)} className="shrink-0 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
                    Review plan
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 2. Finished programs */}
        {finished.length > 0 && (
          <section>
            <SectionTitle>Ready for a decision · {finished.length}</SectionTitle>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white">
              {finished.map((m) => (
                <li key={m.member_id}>
                  <Link href={reportHref(m.member_id)} className="flex items-baseline gap-4 px-4 py-3 text-sm hover:bg-slate-50">
                    <span className="w-44 shrink-0 truncate font-medium text-slate-900">{m.name}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-500">
                      Finished {m.weeks} weeks · {pct(m.adherence)} of sessions · pain {m.baseline_pain} → {m.last_pain ?? "—"}/10
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">Outcome report ›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 3. Everyone in progress */}
        <section>
          <SectionTitle>In progress · {inProgress.length}</SectionTitle>
          <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 text-left text-xs text-slate-400">
                <tr>
                  <th className="px-4 py-2 font-normal">Patient</th>
                  <th className="px-3 py-2 font-normal">Knee</th>
                  <th className="px-3 py-2 font-normal">Week</th>
                  <th className="px-3 py-2 text-right font-normal">Sessions done</th>
                  <th className="px-4 py-2 text-right font-normal">Pain (start → now)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inProgress.map((m) => (
                  <Row key={m.member_id} m={m} />
                ))}
                {inProgress.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No one in a trial right now. Enroll a patient to start one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function Row({ m }: { m: MemberSummary }) {
  const behind = m.missed_in_a_row >= 2;
  const high = m.last_pain != null && m.last_pain >= 7;
  return (
    <tr className="hover:bg-slate-50">
      <td className="px-4 py-2.5">
        <Link href={ptTab(m.member_id)} className="font-medium text-slate-900 hover:underline">
          {m.name}
        </Link>
        <span className="ml-1.5 text-xs text-slate-400">{m.age}</span>
      </td>
      <td className="px-3 py-2.5 text-slate-500">{kneeLabel(m.knee)}</td>
      <td className="px-3 py-2.5 tabular-nums text-slate-500">
        {m.week ?? "—"} of {m.weeks ?? "—"}
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums">
        <span className={behind || (m.adherence != null && m.adherence < 0.7) ? "font-semibold text-slate-900" : "text-slate-600"}>{pct(m.adherence)}</span>
        {behind && <span className="ml-1.5 text-xs text-slate-500">· {m.missed_in_a_row} missed in a row</span>}
      </td>
      <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">
        {m.last_pain == null ? (
          <span className="text-slate-400">{m.baseline_pain} → —</span>
        ) : (
          <>
            {m.baseline_pain} → <span className={high ? "font-semibold text-slate-900" : ""}>{m.last_pain}</span>
            {m.pain_trend === "up" && <span className="ml-1 text-xs text-slate-500">rising</span>}
          </>
        )}
      </td>
    </tr>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 flex items-center text-xs font-semibold uppercase tracking-wide text-slate-500">{children}</h2>;
}
