// The member's profile as the video session's voice coach reads it: SPEC.md section 7.2.
// A short summary and a list of nodes; the coach opens the nodes it needs, and a node can point to others.
import { memberSummary } from "./engine";
import { EXERCISES } from "./exercises";
import { painReadings } from "./rules";
import type { DB } from "./store";
import type { Member } from "./types";

export interface ProfileNode {
  id: string;
  title: string;
  content: string;
  links: { id: string; title: string }[];
}

const day = (iso: string) => iso.slice(0, 10);
const list = (lines: string[], none: string) => (lines.length ? lines.join("\n") : none);
/** Enough for the coach to see a pattern without filling its context. */
const RECENT = 12;

function nodes(db: DB, member: Member): ProfileNode[] {
  const mine = <T extends { member_id: string }>(xs: T[]) => xs.filter((x) => x.member_id === member.id);
  const plan = mine(db.plans).at(-1);
  const sessions = mine(db.sessions).filter((s) => s.results).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for));
  const missed = mine(db.sessions).filter((s) => s.status === "missed").length;
  const checkins = mine(db.checkins);
  const calls = mine(db.calls);
  const alerts = mine(db.alerts);
  const notes = mine(db.notes ?? []);
  const session = (s: (typeof sessions)[number]): ProfileNode => ({
    id: `session:${s.id}`,
    title: `Session of ${s.scheduled_for}`,
    content: [
      `Pain before ${s.results!.pain_before ?? "not given"}, after ${s.results!.pain_after ?? "not given"}.`,
      ...s.results!.exercises.map(
        (e) =>
          `${EXERCISES[e.exercise_id]?.name ?? e.exercise_id}, level ${e.level}: ${e.reps_completed} of ${e.reps_target} reps${e.stopped_early ? ", stopped early" : ""}${e.max_knee_flexion_deg != null ? `, largest knee bend ${e.max_knee_flexion_deg} degrees` : ""}${e.notes ? `. ${e.notes}` : ""}`,
      ),
      ...(s.results!.member_comments ? [`The patient said: ${s.results!.member_comments}`] : []),
    ].join("\n"),
    links: [],
  });
  const call = (c: (typeof calls)[number]): ProfileNode => ({
    id: `call:${c.id}`,
    title: `Outreach call of ${day(c.created_at)}`,
    content: [
      `Why: ${c.trigger_detail || c.trigger}. Status: ${c.status}.`,
      ...(c.summary ? [`Summary: ${c.summary}`] : []),
      ...(c.pain != null ? [`Pain reported: ${c.pain}/10.`] : []),
      ...(c.red_flags.length ? [`Red flags: ${c.red_flags.join(", ")}.`] : []),
      ...c.proposed_changes.map((p) => `Change ${c.applied ? "made" : "proposed"}: ${p.field} from ${p.from} to ${p.to}.`),
    ].join("\n"),
    links: [],
  });
  return [
    {
      id: "profile",
      title: "Who the patient is",
      content: `${member.name}, age ${member.age}. Affected knee: ${member.knee}. Pain at the start of the program: ${member.baseline_pain}/10.\nClinical note from the provider: ${member.clinical_note || "none"}`,
      links: [],
    },
    {
      id: "plan",
      title: "Exercise plan",
      content: plan
        ? [
            `${plan.weeks} weeks from ${plan.start_date || "not started"}, ${plan.sessions_per_week} sessions a week of about ${plan.session_minutes} minutes. Status: ${plan.status}.`,
            ...(plan.summary ? [plan.summary] : []),
            ...(plan.goals?.length ? [`Goals: ${plan.goals.join("; ")}`] : []),
            ...plan.exercises.map((e) => `${EXERCISES[e.exercise_id]?.name ?? e.exercise_id}: level ${e.level}, ${e.sets} sets of ${e.reps}`),
            ...plan.history.slice(-5).map((h) => `Changed ${day(h.at)} by ${h.by}: ${h.change} (${h.reason})`),
          ].join("\n")
        : "No plan yet.",
      links: [],
    },
    {
      id: "sessions",
      title: "Past sessions",
      content: list(
        sessions.slice(-RECENT).map((s) => {
          const done = s.results!.exercises.reduce((n, e) => n + e.reps_completed, 0);
          const target = s.results!.exercises.reduce((n, e) => n + e.reps_target, 0);
          return `${s.scheduled_for} (session:${s.id}): ${done} of ${target} reps, pain before ${s.results!.pain_before ?? "?"}, after ${s.results!.pain_after ?? "?"}${s.results!.exercises.some((e) => e.stopped_early) ? ", stopped early" : ""}`;
        }),
        "No session done yet.",
      ) + `\n${sessions.length} done in total, ${missed} missed.`,
      links: sessions.slice(-RECENT).map((s) => ({ id: `session:${s.id}`, title: `Session of ${s.scheduled_for}` })),
    },
    ...sessions.slice(-RECENT).map(session),
    {
      id: "checkins",
      title: "Pain over time",
      // After each session and from check-ins on other days, oldest first.
      content: list(
        painReadings({ sessions, checkins })
          .slice(-RECENT)
          .map((r) => {
            const m = checkins.find((c) => c.id === r.id || c.session_id === r.id)?.mobility;
            return `${day(r.at)}: pain ${r.pain}/10${m ? `, stairs ${m.stairs}, getting up from a chair ${m.chair}, walking ${m.walking}`.replaceAll("_", " ") : ""}${r.note ? `. "${r.note}"` : ""}`;
          }),
        "No pain reading yet.",
      ) + `\nAt the start of the program: ${member.baseline_pain}/10.`,
      links: [],
    },
    {
      id: "calls",
      title: "Outreach calls",
      content: list(calls.slice(-RECENT).map((c) => `${day(c.created_at)} (call:${c.id}): ${c.trigger_detail || c.trigger}, ${c.status}`), "No call yet."),
      links: calls.slice(-RECENT).map((c) => ({ id: `call:${c.id}`, title: `Outreach call of ${day(c.created_at)}` })),
    },
    ...calls.slice(-RECENT).map(call),
    {
      id: "alerts",
      title: "Alerts sent to the care team",
      content: list(alerts.slice(-RECENT).map((a) => `${day(a.created_at)}: ${a.severity}, ${a.status}. ${a.message}`), "No alert yet."),
      links: [],
    },
    {
      id: "notes",
      title: "Notes from earlier sessions",
      content: list(notes.slice(-RECENT).map((n) => `${day(n.at)}: ${n.text}`), "No note yet."),
      links: [],
    },
  ];
}

/** The nodes the coach is told about from the start. The ones for one session or one call are reached through their list. */
const TOP = ["profile", "plan", "sessions", "checkins", "calls", "alerts", "notes"];

export function profileNode(db: DB, member: Member, id: string): ProfileNode | undefined {
  return nodes(db, member).find((n) => n.id === id);
}

export function profileSkeleton(db: DB, member: Member) {
  const s = memberSummary(db, member);
  const all = nodes(db, member);
  const readings = painReadings({ sessions: db.sessions.filter((x) => x.member_id === member.id), checkins: db.checkins.filter((c) => c.member_id === member.id) });
  const count = (n: ProfileNode) => (n.links.length ? `${n.links.length} to open` : n.content.split("\n").length === 1 && /^No /.test(n.content) ? "empty" : `${n.content.split("\n").length} lines`);
  return {
    summary: [
      `${member.name.split(" ")[0]}, age ${member.age}, ${member.knee} knee. ${member.clinical_note}`,
      s.week ? `Week ${s.week} of ${s.weeks}: ${s.sessions_done} of ${s.sessions_due} sessions done.` : "The program has not started.",
      `Pain: ${member.baseline_pain}/10 at the start, ${s.last_pain ?? "not known"}${s.last_pain != null ? "/10" : ""} at the last reading${s.pain_trend ? `, trend ${s.pain_trend}` : ""}. ${readings.length} readings so far.`,
      `${s.open_alerts} open alert${s.open_alerts === 1 ? "" : "s"} with the care team.`,
    ].join(" "),
    nodes: all.filter((n) => TOP.includes(n.id)).map((n) => ({ id: n.id, title: n.title, summary: count(n) })),
  };
}
