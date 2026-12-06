// The home queue: everything waiting on the doctor today, as one list in the order to do it.
// Escalations first, then what the agent rated high risk, care plans waiting for approval, the
// ortho referrals, the next patient's brief, the rest of the inbox, finished programs, and routine sign-offs as one item.
import type { Drafted } from "./agent";
import type { MemberSummary } from "./api";
import type { PreparedBrief } from "./brief";
import type { Appointment, InboxItem } from "./ehr";
import { needsReferral } from "./referral";
import { videoVisitOf } from "./call";

export type TaskKind = "escalation" | "priority" | "plan" | "visit" | "inbox" | "outcome" | "signoff" | "referral";

export interface Task {
  id: string;
  kind: TaskKind;
  tag: string;
  hot?: boolean; // shown with a red "Urgent" label
  patient_id?: string;
  title: string;
  meta: string; // what and when, in a few words
  related?: InboxItem[]; // the patient's other open items, folded into this one
  detail: string; // the facts
  agent?: string; // the agent's take; undefined while it's still working
  item?: InboxItem;
  appt?: Appointment;
  member?: MemberSummary;
  items?: InboxItem[]; // for the sign-off bundle
  call?: { time: string; reason: string }; // a video visit to join: the plan is drafted from the conversation
}

export const FILTERS: { id: string; label: string; kinds: TaskKind[] }[] = [
  { id: "all", label: "All", kinds: ["escalation", "priority", "plan", "visit", "inbox", "outcome", "signoff", "referral"] },
  { id: "urgent", label: "Escalations", kinds: ["escalation", "priority"] },
  { id: "plans", label: "Care plans", kinds: ["plan", "outcome", "referral"] },
  { id: "visits", label: "Visits", kinds: ["visit"] },
  { id: "inbox", label: "Inbox", kinds: ["inbox", "signoff"] },
];

const metaOf = (i: InboxItem) => [i.program ?? i.kind, i.when].filter(Boolean).join(" · ");

export function buildQueue({
  inbox,
  drafts,
  members,
  next,
  brief,
  referred = {},
}: {
  inbox: InboxItem[];
  drafts: Record<string, Drafted>;
  members: MemberSummary[];
  next?: Appointment;
  brief?: PreparedBrief;
  referred?: Record<string, unknown>; // members already referred to a surgeon
}): Task[] {
  const fromItem = (i: InboxItem, kind: TaskKind, tag: string): Task => ({
    id: i.id,
    kind,
    tag,
    hot: !!i.urgent,
    patient_id: i.patient_id,
    title: i.patient,
    meta: metaOf(i),
    detail: i.text,
    agent: drafts[i.id]?.draft.summary,
    item: i,
  });
  const risk = (i: InboxItem) => drafts[i.id]?.draft.risk;
  const isPlanChange = (i: InboxItem) => i.alert?.type === "change_needs_approval";
  const isSignOff = (i: InboxItem) => !!drafts[i.id]?.draft.sign_off_only && risk(i) === "low";

  // A patient's other open items fold into their most urgent case, so each patient shows once at
  // the top; they come back as their own cases once that one is decided.
  const lead = new Map<string, Task>();
  const folded = new Set<string>();
  const fold = (tasks: Task[]) =>
    tasks.filter((t) => {
      const first = t.patient_id ? lead.get(t.patient_id) : undefined;
      if (!first) {
        if (t.patient_id) lead.set(t.patient_id, t);
        return true;
      }
      first.related = [...(first.related ?? []), t.item!];
      folded.add(t.id);
      return false;
    });
  const escalations = fold(inbox.filter((i) => i.urgent).map((i) => fromItem(i, "escalation", "Escalation")));
  const priority = fold(inbox.filter((i) => !i.urgent && !isPlanChange(i) && risk(i) === "high").map((i) => fromItem(i, "priority", "High priority")));
  for (const i of inbox) {
    const first = lead.get(i.patient_id);
    if (first && first.item !== i && !folded.has(i.id) && !i.urgent && risk(i) !== "high") {
      first.related = [...(first.related ?? []), i];
      folded.add(i.id);
    }
  }
  inbox = inbox.filter((i) => !folded.has(i.id));
  const plans: Task[] = [
    ...members
      .filter((m) => m.status === "draft")
      .map((m): Task => {
        const call = videoVisitOf(m.name);
        if (call)
          return {
            id: `plan-${m.member_id}`,
            kind: "plan",
            tag: "Video visit",
            patient_id: m.member_id,
            title: m.name,
            meta: `Knee PT · video visit ${call.time}`,
            detail: `${m.name.split(" ")[0]} is waiting on a video visit about a home PT trial before knee replacement.`,
            agent: "Join the call. I'll listen and draft the PT plan from your conversation, ready to enroll when you hang up.",
            member: m,
            call,
          };
        return {
          id: `plan-${m.member_id}`,
          kind: "plan",
          tag: "Care plan",
          patient_id: m.member_id,
          title: m.name,
          meta: "Knee PT · new enrollment",
          detail: `A 6-week home PT plan is drafted for the ${m.knee === "both" ? "both knees" : `${m.knee} knee`} and waiting for your approval to start.`,
          agent: `Drafted from the enrollment: baseline pain ${m.baseline_pain}/10. Approve to send the first session tomorrow.`,
          member: m,
        };
      }),
    ...inbox.filter((i) => !i.urgent && isPlanChange(i)).map((i) => fromItem(i, "plan", "Care plan")),
  ];
  const visit: Task[] = next
    ? [
        {
          id: `visit-${next.patient_id}`,
          kind: "visit",
          tag: "Next visit",
          patient_id: next.patient_id,
          title: next.name,
          meta: `${next.time} · ${next.status === "Scheduled" ? next.type : next.status}`,
          detail: next.reason,
          agent: brief?.headline,
          appt: next,
        },
      ]
    : [];
  // The next patient's routine items go into their visit: the brief covers them.
  const atVisit = (i: InboxItem) => !!next && i.patient_id === next.patient_id;
  const routine = inbox.filter((i) => !i.urgent && !isPlanChange(i) && risk(i) !== "high");
  if (visit[0]) visit[0].related = routine.filter(atVisit);
  const rest = routine.filter((i) => !atVisit(i) && !isSignOff(i)).map((i) => fromItem(i, "inbox", "Inbox"));
  const outcomes: Task[] = members
    .filter((m) => m.status === "completed" && !needsReferral(m))
    .map((m) => ({
      id: `outcome-${m.member_id}`,
      kind: "outcome",
      tag: "Program result",
      patient_id: m.member_id,
      title: m.name,
      meta: `Knee PT · finished ${m.weeks} weeks`,
      detail: `Pain ${m.baseline_pain} → ${m.last_pain ?? "—"}/10, ${m.adherence == null ? "—" : Math.round(m.adherence * 100)}% of sessions done.`,
      agent: "The outcome report is ready: decide whether to continue conservative care or refer.",
      member: m,
    }));
  const signOffItems = routine.filter((i) => !atVisit(i) && isSignOff(i));
  const signoff: Task[] = signOffItems.length
    ? [
        {
          id: "signoff",
          kind: "signoff",
          tag: "Sign-offs",
          title: `${signOffItems.length} routine item${signOffItems.length > 1 ? "s" : ""}`,
          meta: [...new Set(signOffItems.map((i) => i.kind.toLowerCase()))].join(", "),
          detail: signOffItems.map((i) => i.patient).join(", "),
          agent: "Drafted and low risk. Each one just needs your sign-off.",
          items: signOffItems,
        },
      ]
    : [];

  // Programs that ended without improvement: the agent has the surgical referral ready.
  const referrals: Task[] = members
    .filter((m) => needsReferral(m) && !referred[m.member_id])
    .map((m) => ({
      id: `referral-${m.member_id}`,
      kind: "referral",
      tag: "Ortho referral",
      patient_id: m.member_id,
      title: m.name,
      meta: `Knee PT · finished ${m.weeks} weeks, not improving`,
      detail: `Pain ${m.baseline_pain} → ${m.last_pain ?? "—"}/10 after ${m.weeks} weeks with ${m.adherence == null ? "—" : Math.round(m.adherence * 100)}% of sessions done. Referral packet ready.`,
      agent: "Refer to orthopedic surgery for a knee replacement consult; the packet documents the conservative care.",
      member: m,
    }));

  // Knee PT escalations first, then a patient waiting on a video visit, then the clinic's other escalations,
  // high priority, and ortho referrals (a decision the doctor can make now) before routine work.
  const calls = plans.filter((t) => t.call);
  const kneeFirst = escalations.filter((t) => t.item?.alert);
  const otherEscalations = escalations.filter((t) => !t.item?.alert);
  return [...kneeFirst, ...calls, ...otherEscalations, ...priority, ...referrals, ...plans.filter((t) => !t.call), ...visit, ...rest, ...outcomes, ...signoff];
}
