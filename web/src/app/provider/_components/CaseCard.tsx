"use client";
// One case, opened in the home queue: what's going on, the patient's chart at a glance, and the
// agent's recommendation with the buttons that act on it. The same actions are published to the
// voice agent (../_lib/focus.ts), so the doctor can agree, disagree, ask or adjust by voice too.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { APPROVED_EVENT, approve, cachedDraft, chartContext, dismiss, reviseDraft, type Drafted } from "../_lib/agent";
import { approvePlan, getReport, type MemberDetail, type OutcomeReport } from "../_lib/api";
import { queueOrders, type PreparedBrief } from "../_lib/brief";
import { callHref } from "../_lib/call";
import { chartHref, loadChart } from "../_lib/chart";
import type { ChartPatient } from "../_lib/ehr";
import { say, setFocus, type CaseActions, type Recommendation, type Signal } from "../_lib/focus";
import type { Task } from "../_lib/queue";
import { sendReferral, SURGEONS } from "../_lib/referral";
import { useAsync } from "../_lib/useAsync";
import { ReferralPacket } from "./ReferralPacket";
import { exerciseName } from "./ui";

const Spark = () => <span className="text-violet-500">✦</span>;

const ACTION: Record<string, string> = {
  rx: "Rx",
  order: "Order",
  message: "Message",
  agent_task: "Agent",
  referral: "Referral",
  schedule: "Schedule",
  note: "Note",
  plan_change: "PT plan",
  start: "Start",
  report: "Report",
  signoff: "Sign",
  agenda: "Agenda",
};

const AGREE: Record<Task["kind"], string> = {
  escalation: "Approve",
  priority: "Approve",
  inbox: "Approve",
  plan: "Approve",
  visit: "Queue orders",
  outcome: "Open report",
  referral: "Send referral",
  signoff: "Sign all",
};

interface Props {
  task: Task;
  drafted?: Drafted;
  brief?: PreparedBrief;
  onRevised: (d: Drafted) => void; // a redrafted recommendation for an inbox item
  onChanged: () => void; // something changed in the backend: reload the queue
  onNext?: () => void;
}

export function CaseCard({ task: t, drafted, brief, onRevised, onChanged, onNext }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [why, setWhy] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [editing, setEditing] = useState(false);
  const [change, setChange] = useState("");

  // Have the agent redraft the whole recommendation from an instruction, so its summary, steps and reasoning agree.
  async function revise() {
    if (!t.item || !drafted || !change.trim()) return;
    setBusy(true);
    setError(null);
    try {
      onRevised({ ctx: drafted.ctx, draft: await reviseDraft(t.item, drafted.ctx, drafted.draft, change.trim()) });
      setChange("");
    } catch {
      setError("The agent is offline right now, so it cannot redraft. Edit the recommendation by hand instead.");
    } finally {
      setBusy(false);
    }
  }
  // Only an inbox item's draft can be edited here; the edit is saved with the draft as it is typed.
  const editable = !!t.item && !!drafted;
  const editDraft = (change: Partial<Drafted["draft"]>) => drafted && onRevised({ ctx: drafted.ctx, draft: { ...drafted.draft, ...change } });
  const [showPacket, setShowPacket] = useState(false);

  // The chart: from the inbox draft or the visit brief when they have it, else loaded here.
  const known = drafted?.ctx.patient ? { patient: drafted.ctx.patient, program: drafted.ctx.program } : brief ? { patient: brief.patient, program: brief.program } : null;
  const needsLoad = !known && !!t.patient_id && t.kind !== "signoff";
  const { data: loaded } = useAsync(() => (needsLoad ? loadChart(t.patient_id!) : Promise.resolve(null)), `${t.id}|${needsLoad}`);
  const chart = known ?? loaded;

  const program = chart?.program ?? null;
  // A referral case also needs the outcome report, for its numbers and the packet.
  const isReferral = t.kind === "referral";
  const { data: outcome } = useAsync(() => (isReferral ? getReport(t.patient_id!) : Promise.resolve(null)), `report|${t.id}|${isReferral}`);
  const report = outcome?.report ?? null;
  const surgeon = SURGEONS[0];
  const rec = useMemo(() => recommendationOf(t, drafted, brief, program, report), [t, drafted, brief, program, report]);
  const context = useMemo(() => briefing(t, rec, chart?.patient ?? null, chart?.program ?? null), [t, rec, chart]);

  // Rebuilt each render and republished, so the voice agent always acts on the latest draft.
  const actions = (() => {
    const draftOf = () => drafted;
    const a: CaseActions = { next: onNext, ask: (q) => ask(t.id, q, context, rec?.reasoning) };
    if (t.item) {
      a.agree = async () => {
        const d = draftOf();
        if (!d) return "I'm still drafting this one. Give me a moment.";
        await approve(
          t.item!,
          d.draft,
          d.draft.actions.filter((x) => x.text.trim()),
        );
        setEditing(false);
        if (t.item!.alert) onChanged();
        return `Done: ${d.draft.summary}`;
      };
      a.disagree = async (reason) => {
        await dismiss(t.item!, draftOf()?.draft ?? null);
        if (t.item!.alert) onChanged();
        return reason ? `Set aside. Noted: ${reason}.` : "Set aside. It's out of your queue.";
      };
      a.adjust = async (instruction) => {
        const d = draftOf();
        if (!d) return "I'm still drafting this one. Give me a moment.";
        try {
          const draft = await reviseDraft(t.item!, d.ctx, d.draft, instruction);
          onRevised({ ctx: d.ctx, draft });
          return `Updated. Now: ${draft.summary} Approve?`;
        } catch {
          return "I can't redraft right now (the agent is offline). Edit it in the inbox instead.";
        }
      };
    } else if (t.kind === "plan" && t.call) {
      a.agree = async () => {
        router.push(callHref(t.patient_id!));
        return `Joining the video visit with ${t.title.split(" ")[0]}. I'll listen and draft the plan.`;
      };
      a.disagree = async () => {
        onNext?.();
        return "Okay, later. The visit stays in your queue.";
      };
    } else if (t.kind === "plan" && t.member?.plan_id) {
      a.agree = async () => {
        await approvePlan(t.member!.plan_id!);
        onChanged();
        return `Started. ${t.title.split(" ")[0]} gets the first session link tomorrow.`;
      };
      a.disagree = async () => {
        onNext?.();
        return "Left as a draft. It stays in your queue.";
      };
      a.adjust = async () => {
        router.push(chartHref(t.patient_id!, "pt"));
        return "Opening the plan so you can edit it.";
      };
    } else if (t.kind === "visit" && t.appt) {
      a.agree = async () => {
        const orders = brief?.ready_to_sign ?? [];
        if (!orders.length) return "Nothing to queue for this visit.";
        queueOrders(t.appt!.patient_id, orders);
        return `Queued ${orders.length} to sign at the visit.`;
      };
      a.disagree = async () => {
        onNext?.();
        return "Skipped for now.";
      };
    } else if (t.kind === "outcome") {
      a.agree = async () => {
        router.push(`/provider/patients/${t.patient_id}/pt-report`);
        return "Opening the outcome report.";
      };
    } else if (t.kind === "referral" && t.member) {
      a.agree = async () => {
        sendReferral(t.member!.member_id, surgeon);
        window.dispatchEvent(new CustomEvent(APPROVED_EVENT, { detail: { patient: t.title, count: 3 } }));
        return `Referral sent to ${surgeon.name} at ${surgeon.practice}, with the packet. I'll call ${t.title.split(" ")[0]} to book the ${surgeon.next_opening} opening.`;
      };
      a.disagree = async () => {
        onNext?.();
        return "Not sending it for now. It stays in your queue.";
      };
    } else if (t.kind === "signoff" && t.items) {
      a.agree = async () => {
        for (const i of t.items!) {
          const d = await cachedDraft(i);
          await approve(i, d.draft, d.draft.actions);
        }
        return `Signed ${t.items!.length}.`;
      };
    }
    return a;
  })();

  // Publish this case to the voice agent while it's open.
  useEffect(() => {
    setFocus({ id: t.id, patient: t.title, tag: t.tag, headline: t.detail, recommendation: rec, context, actions });
  }, [t.id, t.title, t.tag, t.detail, rec, context, actions]);
  useEffect(() => () => setFocus(null), []);

  async function act(label: string, fn?: () => Promise<string>) {
    if (!fn) return;
    setBusy(true);
    setError(null);
    const who = { caseId: t.id, patient: t.title };
    say({ from: "doctor", text: label, ...who });
    try {
      say({ from: "agent", text: await fn(), ...who });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      say({ from: "agent", text: `That didn't go through: ${msg}`, ...who });
    } finally {
      setBusy(false);
    }
  }

  const signals = rec?.signals?.length ? rec.signals : fallbackSignals(t, rec);
  const matters = rec?.context?.length ? rec.context : fallbackContext(chart?.patient ?? null);
  const enrollHref = t.kind === "visit" && brief?.knee_eligible ? `/provider/enroll?patient=${t.appt!.patient_id}` : null;

  return (
    <div className="px-5 pb-5 pt-1">
      <div className="space-y-4 border-t border-slate-100 pt-4">
        <Step label="What changed">
          {signals.length ? (
            <ul className="space-y-1.5">
              {signals.map((x, n) => (
                <SignalRow key={n} s={x} />
              ))}
            </ul>
          ) : (
            <p className="text-slate-800">{t.detail}</p>
          )}
          {t.related && t.related.length > 0 && <p className="mt-1.5 text-xs text-slate-500">Also open: {t.related.map((i) => i.text).join(" · ")}</p>}
        </Step>

        {(matters.length > 0 || rec?.why) && (
          <Step label="Why it matters">
            {rec?.why && <p className="mb-2 max-w-2xl text-[14px] leading-relaxed text-slate-800">{rec.why}</p>}
            <div className="flex flex-wrap gap-1.5">
              {matters.map((c) => (
                <span key={c} className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[13px] text-slate-700">
                  {c}
                </span>
              ))}
            </div>
          </Step>
        )}

        <Step label={<><Spark /> Recommend</>}>
          {rec ? (
            <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-4">
              {editing && editable ? (
                <textarea
                  value={rec.summary}
                  rows={2}
                  aria-label="Recommendation"
                  disabled={busy}
                  onChange={(e) => editDraft({ summary: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-[15px] font-medium leading-snug text-slate-900"
                />
              ) : (
                <p className="text-[16px] font-medium leading-snug text-slate-900">{rec.summary}</p>
              )}
              {rec.actions.length > 0 && (
                <ol className="mt-3 space-y-1">
                  {rec.actions.map((x, n) => (
                    <li key={n} className="flex gap-3 text-[13px] text-slate-700">
                      <span className="w-16 shrink-0 pt-px text-[11px] font-medium uppercase tracking-wide text-slate-400">{ACTION[x.type] ?? x.type}</span>
                      {/* A plan change's text describes the structured edit approval applies, so it can be removed but not reworded. */}
                      {editing && editable && x.type !== "plan_change" ? (
                        <textarea
                          value={x.text}
                          rows={2}
                          disabled={busy}
                          aria-label={`${ACTION[x.type] ?? x.type} action`}
                          onChange={(e) => editDraft({ actions: drafted!.draft.actions.map((r, j) => (j === n ? { ...r, text: e.target.value } : r)) })}
                          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[13px] text-slate-800"
                        />
                      ) : (
                        <span className="min-w-0 flex-1">{x.text}</span>
                      )}
                      {editing && editable && x.type === "plan_change" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => editDraft({ actions: drafted!.draft.actions.filter((_, j) => j !== n) })}
                          className="shrink-0 self-start rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 hover:border-slate-300 disabled:opacity-50"
                        >
                          Remove plan change
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {actions.agree && !(t.kind === "visit" && !brief?.ready_to_sign.length) && (
                  <button
                    disabled={busy}
                    onClick={() => void act(AGREE[t.kind], actions.agree)}
                    className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                  >
                    {busy ? "Working…" : t.kind === "visit" ? `Queue ${brief!.ready_to_sign.length} to sign` : t.call ? "Join call" : AGREE[t.kind]}
                  </button>
                )}
                {actions.disagree && (
                  <button
                    disabled={busy}
                    onClick={() => void act("Disagree", () => actions.disagree!())}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 hover:border-slate-300 hover:text-slate-900 disabled:opacity-50"
                  >
                    {t.item ? "Disagree" : "Not now"}
                  </button>
                )}
                {editable && (
                  <button
                    disabled={busy}
                    onClick={() => setEditing((e) => !e)}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 hover:border-slate-300 hover:text-slate-900 disabled:opacity-50"
                  >
                    {editing ? "Done editing" : "Edit"}
                  </button>
                )}
                {enrollHref && (
                  <Link href={enrollHref} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 hover:border-slate-300">
                    Enroll in Knee PT
                  </Link>
                )}
                {isReferral && (
                  <button
                    onClick={() => setShowPacket((x) => !x)}
                    aria-expanded={showPacket}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 hover:border-slate-300 hover:text-slate-900"
                  >
                    {showPacket ? "Hide packet" : "Preview packet"}
                  </button>
                )}
                {(rec.reasoning || rec.facts?.length) && (
                  <button onClick={() => setWhy((w) => !w)} className="ml-auto text-xs text-slate-500 hover:text-slate-900">
                    {why ? "Hide reasoning" : "Why?"}
                  </button>
                )}
              </div>
              {editable && (
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void revise();
                  }}
                >
                  <input
                    value={change}
                    onChange={(e) => setChange(e.target.value)}
                    disabled={busy}
                    placeholder="Ask the agent to change it… (e.g. double the dose)"
                    aria-label="Ask the agent to change the recommendation"
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm placeholder:text-slate-400 disabled:opacity-50"
                  />
                  <button disabled={busy || !change.trim()} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 hover:border-slate-300 disabled:opacity-50">
                    Revise
                  </button>
                </form>
              )}
              {why && (
                <div className="mt-3 border-t border-violet-100 pt-3 text-[13px] text-slate-600">
                  {rec.reasoning && <p>{rec.reasoning}</p>}
                  {rec.facts && rec.facts.length > 0 && <p className="mt-1.5 text-xs text-slate-400">Based on: {rec.facts.join(" · ")}</p>}
                </div>
              )}
              {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
            </div>
          ) : null}
          {rec && showPacket && (
            <div className="mt-3">
              {report && outcome && chart ? (
                <ReferralPacket report={report} detail={outcome.detail} patient={chart.patient} surgeon={surgeon} />
              ) : (
                <p className="animate-pulse text-slate-500">Putting the packet together…</p>
              )}
            </div>
          )}
          {!rec && <p className="animate-pulse text-slate-500">Reading the chart and drafting a next step…</p>}
        </Step>

        {t.kind !== "signoff" && (
          <Step label="Chart">
            <div className="flex items-center gap-4 text-[13px]">
              <button onClick={() => setShowChart((x) => !x)} className="text-slate-600 hover:text-slate-900">
                {showChart ? "▾ Hide chart" : `▸ ${chartLine(chart?.patient ?? null)}`}
              </button>
              {t.patient_id && (
                <Link href={chartHref(t.patient_id, chart?.program?.plan ? "pt" : undefined)} className="ml-auto shrink-0 text-xs text-slate-400 hover:text-slate-900">
                  Full chart ↗
                </Link>
              )}
            </div>
            {showChart && <div className="mt-2">{chart ? <Snapshot patient={chart.patient} program={chart.program} /> : <p className="animate-pulse text-slate-400">Loading the chart…</p>}</div>}
          </Step>
        )}
      </div>
    </div>
  );
}

function Step({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid grid-cols-[112px_1fr] gap-4 text-sm">
      <h4 className="pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</h4>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function SignalRow({ s }: { s: Signal }) {
  const tone = s.worse ? "text-red-600" : "text-slate-500";
  if (s.kind === "change")
    return (
      <li className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-slate-500">{s.label}</span>
        <span className="tabular-nums">
          {s.from && (
            <>
              <span className="text-slate-400">{s.from}</span>
              <span className="mx-1.5 text-slate-300">→</span>
            </>
          )}
          <span className="text-[15px] font-semibold text-slate-900">{s.to}</span>
        </span>
        {s.note && <span className={`text-xs ${tone}`}>{s.note}</span>}
      </li>
    );
  return (
    <li className="flex flex-wrap items-baseline gap-x-2">
      {s.kind === "symptom" && <span className="text-slate-500">Reports</span>}
      <span className={`font-medium ${s.worse ? "text-slate-900" : "text-slate-800"}`}>{s.label}</span>
      {s.note && <span className={`text-xs ${s.kind === "symptom" && s.note.startsWith("“") ? "italic text-slate-500" : tone}`}>{s.note}</span>}
    </li>
  );
}

function Snapshot({ patient: p, program }: { patient: ChartPatient; program: MemberDetail | null }) {
  const v = p.vitals.at(-1);
  const flagged = p.labs.filter((l) => l.flag);
  const labs = (flagged.length ? flagged : p.labs).slice(0, 4);
  const realAllergies = p.allergies.filter((a) => !/no known/i.test(a));
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-medium text-slate-900">{p.name}</span>
        <span className="text-slate-500">
          {p.age}
          {p.sex} · {p.mrn} · {p.insurance}
          {p.language ? ` · ${p.language}` : ""}
        </span>
      </div>
      {(p.flags.length > 0 || realAllergies.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {realAllergies.length > 0 && <span className="rounded-md bg-red-50 px-2 py-0.5 text-xs text-red-700">Allergies: {realAllergies.join(", ")}</span>}
          {p.flags.map((f) => (
            <span key={f} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
              {f}
            </span>
          ))}
        </div>
      )}
      <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Block title="Problems">
          {p.problems.slice(0, 4).map((x) => (
            <li key={x.code + x.name}>{x.name}</li>
          ))}
        </Block>
        <Block title="Medications">
          {p.meds.slice(0, 4).map((m) => (
            <li key={m.name} className="truncate" title={`${m.name} · ${m.sig}`}>
              {m.name} <span className="text-slate-400">· {m.sig}</span>
            </li>
          ))}
          {p.meds.length > 4 && <li className="text-slate-400">+{p.meds.length - 4} more</li>}
          {p.meds.length === 0 && <li className="text-slate-400">None</li>}
        </Block>
        {v && (
          <Block title={`Vitals · ${v.date}`}>
            <li>
              BP {v.bp} · HR {v.hr} · {v.weight_lb} lb · BMI {v.bmi}
            </li>
          </Block>
        )}
        {labs.length > 0 && (
          <Block title={flagged.length ? "Abnormal labs" : "Recent labs"}>
            {labs.map((l) => (
              <li key={l.name + l.date}>
                {l.name} {l.value}
                {l.unit ? ` ${l.unit}` : ""}
                {l.flag && <span className="ml-1 font-medium text-slate-900">({l.flag})</span>} <span className="text-slate-400">· {l.date}</span>
              </li>
            ))}
          </Block>
        )}
        {program?.plan && (
          <Block title="Knee PT plan">
            {program.plan.exercises.map((e) => (
              <li key={e.exercise_id}>
                {exerciseName(e.exercise_id)} <span className="text-slate-400">· level {e.level}, {e.sets}×{e.reps}</span>
              </li>
            ))}
            <li className="text-slate-400">
              {program.plan.sessions_per_week}×/week, {program.plan.session_minutes} min
            </li>
          </Block>
        )}
        {p.encounters[0] && (
          <Block title={`Last visit · ${p.encounters[0].date}`}>
            <li className="line-clamp-2">
              {p.encounters[0].reason}: {p.encounters[0].note}
            </li>
          </Block>
        )}
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-slate-400">{title}</div>
      <ul className="mt-0.5 space-y-0.5 text-slate-700">{children}</ul>
    </div>
  );
}

// ---------- the recommendation and the agent's briefing for each kind of case ----------

function recommendationOf(
  t: Task,
  drafted: Drafted | undefined,
  brief: PreparedBrief | undefined,
  program: MemberDetail | null,
  report: OutcomeReport | null,
): Recommendation | null {
  if (t.item) {
    if (!drafted) return null;
    const d = drafted.draft;
    return { signals: d.signals, why: d.why, context: d.context, summary: d.summary, actions: d.actions, reasoning: d.reasoning, facts: d.facts };
  }
  switch (t.kind) {
    case "plan": {
      const plan = program?.plan;
      const m = t.member!;
      if (t.call)
        return {
          signals: [
            { kind: "event", label: "Video visit", from: null, to: null, note: `${t.call.time} · waiting to join`, worse: false },
            { kind: "change", label: "Knee pain at enrollment", from: null, to: `${m.baseline_pain}/10`, note: m.knee === "both" ? "both knees" : `${m.knee} knee`, worse: m.baseline_pain >= 7 },
          ],
          why: "Insurers require a documented trial of physical therapy before they pay for a knee replacement. Talk it through together; the plan is built from the conversation, so it fits the patient's days and goals.",
          context: [`Age ${m.age}`, "Home PT before knee replacement", "No plan yet"],
          summary: `Join the video visit with ${m.name.split(" ")[0]}. I'll draft the PT plan from the conversation, ready to enroll when you hang up.`,
          actions: [
            { type: "schedule", text: t.call.reason },
            { type: "agent_task", text: "Listen to the call and draft a 6-week home PT plan from the transcript." },
            { type: "start", text: "You review the plan and enroll: the first session is ready today." },
          ],
          reasoning: t.agent,
        };
      return {
        signals: [
          { kind: "event", label: "New enrollment", from: null, to: null, note: m.knee === "both" ? "both knees" : `${m.knee} knee`, worse: false },
          { kind: "change", label: "Knee pain at baseline", from: null, to: `${m.baseline_pain}/10`, note: null, worse: m.baseline_pain >= 7 },
        ],
        why: "Insurers require a documented trial of physical therapy before they pay for a knee replacement. This 6-week home plan is that trial, and it starts as soon as you approve.",
        context: [`Age ${m.age}`, "Home PT before knee replacement", "Plan drafted, not started"],
        summary: "Approve the drafted 6-week home PT plan and start the program.",
        actions: [
          { type: "start", text: `Start ${plan ? `${plan.weeks} weeks, ${plan.sessions_per_week} sessions a week of ${plan.session_minutes} min` : "the program"}; first session link goes out tomorrow.` },
          ...(plan ? [{ type: "plan_change", text: plan.exercises.map((e) => `${exerciseName(e.exercise_id)} L${e.level}`).join(", ") }] : []),
        ],
        reasoning: t.agent,
      };
    }
    case "visit":
      return brief
        ? {
            signals: brief.since_last.slice(0, 3).map((x) => ({ kind: "event" as const, label: x, from: null, to: null, note: null, worse: false })),
            context: [...brief.watch_outs, ...brief.facts].slice(0, 3),
            summary: brief.headline,
            actions: [...brief.agenda.map((x) => ({ type: "agenda", text: x })), ...brief.ready_to_sign],
            reasoning: brief.watch_outs.length ? `Keep in mind: ${brief.watch_outs.join("; ")}` : undefined,
            facts: brief.facts,
          }
        : null;
    case "outcome": {
      const m = t.member!;
      return {
        signals: [
          { kind: "change", label: "Knee pain", from: `${m.baseline_pain}/10`, to: `${m.last_pain ?? "—"}/10`, note: "start → end", worse: (m.last_pain ?? 0) >= m.baseline_pain },
          { kind: "change", label: "Sessions done", from: null, to: m.adherence == null ? "—" : `${Math.round(m.adherence * 100)}%`, note: `${m.weeks ?? 6}-week program finished`, worse: (m.adherence ?? 1) < 0.7 },
        ],
        why: outcomeWhy(m),
        context: ["Knee OA", "Conservative care documented"], summary: "Review the outcome report and decide: continue conservative care, or refer for surgery.", actions: [{ type: "report", text: "Open the outcome report and record your decision." }], reasoning: t.agent };
    }
    case "referral": {
      const m = t.member!;
      const s = SURGEONS[0];
      const first = m.name.split(" ")[0];
      const adh = m.adherence == null ? "—" : `${Math.round(m.adherence * 100)}%`;
      const flex = report?.knee_flexion_deg;
      return {
        signals: [
          { kind: "change", label: "Knee pain", from: `${m.baseline_pain}/10`, to: `${report?.pain.end != null ? Math.round(report.pain.end) : (m.last_pain ?? "—")}/10`, note: `after ${m.weeks ?? 6} weeks · goal was 2+ points down`, worse: true },
          ...(flex?.baseline != null && flex.end != null
            ? [{ kind: "change" as const, label: "Knee bend", from: `${flex.baseline}°`, to: `${flex.end}°`, note: flex.end - flex.baseline < 5 ? "barely changed" : null, worse: flex.end - flex.baseline < 5 }]
            : []),
          { kind: "change", label: "Sessions done", from: null, to: adh, note: "above the 70% needed for a fair trial", worse: false },
        ],
        why: `${first} did the therapy properly for ${m.weeks ?? 6} weeks and the pain didn't come down. That is the documentation insurers require before they approve a knee replacement, so a surgical consult is now the right next step.`,
        context: [program?.member.clinical_note?.split(".")[0] ?? "Knee osteoarthritis", `Age ${m.age}`, "Conservative care documented"],
        summary: "Refer to orthopedic surgery for a knee replacement consult.",
        actions: [
          { type: "referral", text: `${s.name}, ${s.practice} · ${s.network.toLowerCase()} · ${s.distance} · next opening ${s.next_opening}` },
          { type: "agent_task", text: "Send the referral packet: conservative care record, pain and knee-bend trends, insurer criteria, history." },
          { type: "agent_task", text: `Call ${first} to book the consult and explain what happens next.` },
        ],
        reasoning: report?.summary ?? t.agent,
      };
    }
    case "signoff":
      return { summary: t.agent ?? "Sign off these routine items.", actions: (t.items ?? []).map((i) => ({ type: "signoff", text: `${i.patient}: ${i.text}` })) };
    default:
      return t.agent ? { summary: t.agent, actions: [] } : null;
  }
}

function outcomeWhy(m: NonNullable<Task["member"]>): string {
  const adh = m.adherence == null ? null : Math.round(m.adherence * 100);
  const end = m.last_pain;
  if (adh != null && adh < 70) return `Only ${adh}% of sessions were done, so this wasn't a fair test of physical therapy yet.`;
  if (end != null && end <= m.baseline_pain - 2)
    return `Pain went from ${m.baseline_pain}/10 to ${end}/10 with ${adh ?? "most"}% of sessions done: the therapy worked, so surgery can likely wait.`;
  return `Pain didn't improve (${m.baseline_pain}/10 → ${end ?? "—"}/10) even though ${adh ?? "most"}% of sessions were done. Therapy was tried properly, which supports a referral to a surgeon.`;
}

// When a recommendation has no signals (an older cached draft), the facts with an arrow are changes.
function fallbackSignals(t: Task, rec: Recommendation | null): Signal[] {
  const facts = rec?.facts ?? [];
  const changes = facts.filter((f) => f.includes("→")).slice(0, 3);
  if (changes.length) return changes.map((f) => ({ kind: "event", label: f, from: null, to: null, note: null, worse: false }));
  return t.detail ? [{ kind: "event", label: t.detail, from: null, to: null, note: null, worse: !!t.hot }] : [];
}

const shortProblem = (s: string) => s.replace(/^(Essential |Primary )/, "").replace(/ (without|with) complications$/, "").replace(/, unspecified$/, "");

function fallbackContext(p: ChartPatient | null): string[] {
  return p ? p.problems.slice(0, 3).map((x) => shortProblem(x.name)) : [];
}

// The chart, folded into one line: age, sex, top problems, meds count, allergies.
function chartLine(p: ChartPatient | null): string {
  if (!p) return "Chart";
  const allergies = p.allergies.filter((a) => !/no known/i.test(a));
  return [`${p.age}${p.sex}`, `${p.problems.length} problems`, `${p.meds.length} meds`, allergies.length ? `allergies: ${allergies.join(", ")}` : "no known allergies"].join(" · ");
}

function briefing(t: Task, rec: Recommendation | null, patient: ChartPatient | null, program: MemberDetail | null): string {
  return [
    `Case: ${t.tag} for ${t.title} (${t.meta}).`,
    `What's going on: ${t.detail}`,
    t.related?.length ? `Also open: ${t.related.map((i) => i.text).join("; ")}` : "",
    patient ? `Chart:\n${chartContext(patient, program)}` : "",
    rec?.signals?.length ? `What changed: ${rec.signals.map((x) => `${x.label}${x.from ? ` ${x.from} →` : ""}${x.to ? ` ${x.to}` : ""}${x.note ? ` (${x.note})` : ""}`).join("; ")}` : "",
    rec?.why ? `In plain words: ${rec.why}` : "",
    rec?.context?.length ? `Why it matters: ${rec.context.join("; ")}` : "",
    rec
      ? `Recommendation: ${rec.summary}\n${rec.actions.map((a) => `- ${a.type}: ${a.text}`).join("\n")}${rec.reasoning ? `\nReasoning: ${rec.reasoning}` : ""}`
      : "Recommendation: still being drafted.",
  ]
    .filter(Boolean)
    .join("\n");
}

async function ask(key: string, question: string, context: string, reasoning?: string): Promise<string> {
  try {
    const res = await fetch("/api/provider/agent/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, question, context }),
    });
    if (!res.ok) throw new Error(String(res.status));
    return ((await res.json()) as { answer: string }).answer;
  } catch {
    return reasoning ? `I can't reach the agent right now. My reasoning was: ${reasoning}` : "I can't reach the agent right now. Open the chart for the details.";
  }
}
