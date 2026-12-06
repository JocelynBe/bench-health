// Care plan generator: SPEC.md section 5.5. Claude picks exercises from the fixed library;
// if Claude is unavailable, slow or declines, a sensible default plan is used instead, so
// enrolling never hangs on stage.
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { claude, MODEL } from "./claude";
import { EXERCISES } from "./exercises";
import { newId } from "./ids";
import type { CarePlan, ExerciseId, Member, PlanExercise } from "./types";

export interface EnrollOptions {
  weeks?: number;
  sessions_per_week?: number;
}

const EXERCISE_IDS = Object.keys(EXERCISES) as [ExerciseId, ...ExerciseId[]];

const PlanDraft = z.object({
  summary: z.string(),
  goals: z.array(z.string()),
  sessions_per_week: z.number().int(),
  session_minutes: z.number().int(),
  exercises: z.array(
    z.object({
      exercise_id: z.enum(EXERCISE_IDS),
      level: z.number().int(),
      sets: z.number().int(),
      reps: z.number().int(),
      hold_seconds: z.number().int(),
    }),
  ),
});
type PlanDraft = z.infer<typeof PlanDraft>;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

function basePlan(member: Member, opts: EnrollOptions): Omit<CarePlan, "exercises" | "summary" | "goals" | "generated_by" | "sessions_per_week" | "session_minutes"> {
  return {
    id: newId("plan"),
    member_id: member.id,
    status: "draft",
    start_date: "",
    weeks: clamp(opts.weeks ?? 6, 2, 12),
    thresholds: { missed_in_a_row: 2, min_weekly_adherence: 0.6, pain_call: 7, pain_alert: 8 },
    adjustment_limits: { min_sessions_per_week: 3, max_level_change: 1, min_session_minutes: 5 },
    approved_by: null,
    approved_at: null,
    history: [],
  };
}

/** Rule-based plan: used for made-up patients and whenever Claude can't answer. */
export function defaultPlan(member: Member, opts: EnrollOptions = {}): CarePlan {
  const painful = member.baseline_pain >= 7;
  const exercises: PlanExercise[] = [
    { exercise_id: "quad_set", level: 1, sets: 2, reps: 10, hold_seconds: 5 },
    { exercise_id: "heel_slide", level: 1, sets: 2, reps: 10, hold_seconds: 0 },
    { exercise_id: "long_arc_quad", level: 1, sets: 2, reps: 10, hold_seconds: 3 },
    painful
      ? { exercise_id: "straight_leg_raise", level: 1, sets: 2, reps: 8, hold_seconds: 0 }
      : { exercise_id: "sit_to_stand", level: 1, sets: 2, reps: 8, hold_seconds: 0 },
  ];
  const side = member.knee === "both" ? "both knees" : `the ${member.knee} knee`;
  return {
    ...basePlan(member, opts),
    sessions_per_week: clamp(opts.sessions_per_week ?? 7, 3, 7),
    session_minutes: 10,
    exercises,
    summary: `A ${opts.weeks ?? 6}-week home exercise trial for ${side}: daily 10-minute sessions that build thigh strength and knee bend, starting gently${painful ? " because pain is high" : ""}.`,
    goals: [
      `Lower knee pain from ${member.baseline_pain}/10 by at least 2 points`,
      "Increase how far the knee bends and straightens",
      "Stand up from a chair more easily",
    ],
    generated_by: "default",
  };
}

const SYSTEM = `You design home exercise programs for a physical therapy trial before a possible knee replacement. The patient has knee osteoarthritis and is usually over 55. An orthopedic provider will review your plan in a few seconds, so keep it short and safe.

Rules:
- Choose 3 to 5 exercises, only from this library (use the exact ids):
${Object.values(EXERCISES)
  .map((e) => `  - ${e.id}: ${e.name}. Level 1: ${e.levels[0]}`)
  .join("\n")}
- Each session must fit in the session length (about 1 minute per set of 10 reps, plus holds).
- Start at level 1 unless the note clearly says the patient is strong and pain is low; never above level 2.
- Higher pain (7 or more) means gentler choices: prefer lying and seated exercises over sit_to_stand and mini_squat.
- sets 1-3, reps 5-15, hold_seconds 0-10, session_minutes 5-15, sessions_per_week 3-7.
- summary: one or two plain sentences for the provider. goals: 2 or 3 short, measurable goals.`;

function toPlan(member: Member, draft: PlanDraft, opts: EnrollOptions): CarePlan {
  const seen = new Set<ExerciseId>();
  const exercises = draft.exercises
    .filter((e) => !seen.has(e.exercise_id) && seen.add(e.exercise_id))
    .slice(0, 5)
    .map((e) => ({
      exercise_id: e.exercise_id,
      level: clamp(e.level, 1, 2) as 1 | 2,
      sets: clamp(e.sets, 1, 3),
      reps: clamp(e.reps, 5, 15),
      hold_seconds: clamp(e.hold_seconds, 0, 10),
    }));
  if (exercises.length < 3) throw new Error("plan has fewer than 3 exercises");
  return {
    ...basePlan(member, opts),
    sessions_per_week: clamp(opts.sessions_per_week ?? draft.sessions_per_week, 3, 7),
    session_minutes: clamp(draft.session_minutes, 5, 15),
    exercises,
    summary: draft.summary,
    goals: draft.goals.slice(0, 3),
    generated_by: "claude",
  };
}

export async function generatePlan(member: Member, opts: EnrollOptions = {}): Promise<CarePlan> {
  try {
    const response = await claude().messages.parse(
      {
        model: MODEL,
        max_tokens: 4000,
        output_config: { effort: "low", format: zodOutputFormat(PlanDraft) },
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: `Patient: age ${member.age}, ${member.knee} knee, pain ${member.baseline_pain}/10.
Program: ${opts.weeks ?? 6} weeks${opts.sessions_per_week ? `, ${opts.sessions_per_week} sessions a week` : ""}.
Provider's note: ${member.clinical_note || "(none)"}`,
          },
        ],
      },
      { timeout: 25_000, maxRetries: 1 },
    );
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      throw new Error(`no plan returned (stop_reason ${response.stop_reason})`);
    }
    return toPlan(member, response.parsed_output, opts);
  } catch (e) {
    console.warn("[careplan] Claude plan failed, using default plan:", (e as Error).message);
    return defaultPlan(member, opts);
  }
}

// ---------- a plan drafted from the provider's video visit ----------

const CallDraft = PlanDraft.extend({
  heard: z.array(z.string()), // what the plan is based on, from the conversation, in plain words
});

const CALL_SYSTEM = `${SYSTEM}

This time you also have the transcript of the provider's video visit with the patient. Base the plan on what was said: the patient's pain, what is hardest for them (stairs, getting out of a chair, walking), their goals, how many days a week they can really do it and anything they can't do. The transcript is from live captions: no speaker labels, some words misheard.
- If the patient said how many days a week they can do it, use that for sessions_per_week.
- If they named a goal (a trip, a sport, grandchildren, stairs at home), make one of the goals about it, in their words.
- heard: 3 to 5 very short points (under 12 words each) from the conversation that shaped the plan, e.g. "Stairs at work are the hardest part".
- summary: say it was drafted from today's video visit.`;

export interface CallPlan {
  plan: CarePlan;
  heard: string[];
}

/** Plan from the transcript of the provider's video visit; the default plan if Claude can't answer. */
export async function generatePlanFromCall(member: Member, transcript: string, opts: EnrollOptions = {}): Promise<CallPlan> {
  try {
    const response = await claude().messages.parse(
      {
        model: MODEL,
        max_tokens: 4000,
        output_config: { effort: "low", format: zodOutputFormat(CallDraft) },
        system: CALL_SYSTEM,
        messages: [
          {
            role: "user",
            content: `Patient: ${member.name}, age ${member.age}, ${member.knee} knee, pain ${member.baseline_pain}/10 at enrollment.
Program: ${opts.weeks ?? 6} weeks.
Provider's note: ${member.clinical_note || "(none)"}

Transcript of the video visit:
${transcript.slice(0, 20_000)}`,
          },
        ],
      },
      { timeout: 30_000, maxRetries: 1 },
    );
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      throw new Error(`no plan returned (stop_reason ${response.stop_reason})`);
    }
    const draft = response.parsed_output;
    return { plan: toPlan(member, draft, opts), heard: draft.heard.slice(0, 5) };
  } catch (e) {
    console.warn("[careplan] Claude plan from call failed, using default plan:", (e as Error).message);
    return { plan: defaultPlan(member, opts), heard: [] };
  }
}
