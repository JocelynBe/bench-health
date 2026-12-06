// Outcome report as the provider views show it (SPEC.md section 6.4). The backend's report is
// mapped to this shape in api.ts; buildReport() makes one locally for the mocks and for a program
// that hasn't started. The decision itself is outcomeOf() in @/lib/rules, shared with the backend.
import { OUTCOME_RULE, outcomeOf, type Outcome } from "@/lib/rules";
import type { MemberDetail } from "./api";
import { adherenceOf, firstAvg, flexionSeries, lastAvg, painSeries, sessionExtension } from "./metrics";

export type Suggestion = "continue_conservative" | "reassess_surgery" | "inconclusive";

export interface BeforeAfter {
  baseline: number | null;
  end: number | null;
}

export interface OutcomeReport {
  member_id: string;
  start_date: string | null;
  end_date: string | null;
  weeks: number | null;
  adherence: number | null; // 0–1
  sessions_done: number;
  sessions_scheduled: number;
  pain: BeforeAfter; // 0–10, lower is better
  function_score: BeforeAfter; // 0–100, higher is better
  knee_flexion_deg: BeforeAfter; // higher is better
  knee_extension_deg: BeforeAfter; // closer to 0 is better
  suggestion: Suggestion;
  summary: string; // plain-language paragraph for the provider
  generated_by?: "claude" | "template";
}

const round = (n: number | null, d = 0) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

export const SUGGESTION_OF: Record<Outcome, Suggestion> = {
  improving: "continue_conservative",
  not_improving: "reassess_surgery",
  low_adherence: "inconclusive",
};

export function suggest(r: Pick<OutcomeReport, "adherence" | "pain">): Suggestion {
  const painDrop = r.pain.baseline != null && r.pain.end != null ? r.pain.baseline - r.pain.end : null;
  return SUGGESTION_OF[outcomeOf(r.adherence, painDrop)];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export const SUGGESTION_TEXT: Record<Suggestion, { title: string; detail: string }> = {
  continue_conservative: {
    title: "Improving: continue conservative care",
    detail: `Pain is down at least ${OUTCOME_RULE.min_pain_drop} points with good adherence. Suggest continuing PT and reassessing in 3 months.`,
  },
  reassess_surgery: {
    title: "Not improving despite good adherence: reassess for surgery",
    detail: "The patient completed the trial but pain did not meaningfully improve.",
  },
  inconclusive: {
    title: "Low adherence: the trial was not a fair test",
    detail: `Fewer than ${pct(OUTCOME_RULE.min_adherence)} of sessions were completed, so the result does not show whether PT works for this patient.`,
  },
};

export function buildReport(detail: MemberDetail): OutcomeReport {
  const { member, plan } = detail;
  const pains = painSeries(detail).map((p) => p.pain);
  const flex = flexionSeries(detail).map((p) => p.flexion);
  const ext = detail.sessions
    .filter((s) => s.status === "completed")
    .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))
    .map(sessionExtension)
    .filter((v): v is number => v != null);
  const adh = adherenceOf(detail);
  const fn = detail.function_scores;

  const base = {
    adherence: adh.rate,
    pain: { baseline: member.baseline_pain, end: round(lastAvg(pains), 1) },
    function_score: { baseline: fn?.baseline ?? null, end: fn?.end ?? null },
  };
  const suggestion = suggest(base);
  const name = member.name.split(" ")[0];
  const rate = adh.rate == null ? "no" : pct(adh.rate);
  const flexB = round(firstAvg(flex));
  const flexE = round(lastAvg(flex));

  const parts = [
    `${name} completed ${adh.done} of ${adh.due} scheduled sessions (${rate} adherence).`,
    base.pain.end != null ? `Pain went from ${base.pain.baseline}/10 at enrollment to about ${base.pain.end}/10 at the end.` : "",
    flexB != null && flexE != null ? `Knee bend went from ${flexB}° to ${flexE}°.` : "",
    SUGGESTION_TEXT[suggestion].detail,
  ];

  return {
    member_id: member.id,
    start_date: plan?.start_date ?? null,
    end_date: plan?.start_date ? new Date(Date.parse(plan.start_date) + plan.weeks * 7 * 86400000).toISOString().slice(0, 10) : null,
    weeks: plan?.weeks ?? null,
    adherence: adh.rate,
    sessions_done: adh.done,
    sessions_scheduled: adh.due,
    pain: base.pain,
    function_score: base.function_score,
    knee_flexion_deg: { baseline: flexB, end: flexE },
    knee_extension_deg: { baseline: round(firstAvg(ext)), end: round(lastAvg(ext)) },
    suggestion,
    summary: parts.filter(Boolean).join(" "),
    generated_by: "template",
  };
}
