// Made-up provider data, used when NEXT_PUBLIC_USE_MOCKS=1 (before the backend is merged).
// One patient per program state: draft, on track, red flag, rising pain with a call,
// completed and improving, completed and not improving, completed with low adherence.
// Kept in memory, so enroll / approve / acknowledge work until the page is reloaded.
import type { EnrollResponse } from "@/lib/api-types";
import type { Alert, CarePlan, CheckIn, ExerciseId, Knee, Member, OutreachCall, PlanExercise, Session } from "@/lib/types";
import type {
  AlertWithMember,
  EnrollInput,
  MemberDetail,
  MemberSummary,
  ProgramStatus,
} from "./api";
import { adherenceOf, painSeries, programWeek, type ProgramData } from "./metrics";

export const MOCK_TODAY = "2026-12-05";
const PROVIDER = "prov_001";

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const at = (date: string, time = "09:10") => `${date}T${time}:00Z`;

function exercisesFor(pain: number): PlanExercise[] {
  const ids: ExerciseId[] = pain >= 7 ? ["quad_set", "heel_slide", "long_arc_quad"] : ["quad_set", "heel_slide", "sit_to_stand", "long_arc_quad"];
  return ids.map((exercise_id) => ({
    exercise_id,
    level: 1,
    sets: 2,
    reps: exercise_id === "sit_to_stand" ? 8 : 10,
    hold_seconds: exercise_id === "quad_set" ? 5 : exercise_id === "long_arc_quad" ? 3 : 0,
  }));
}

function makePlan(member: Member, opts: { status: CarePlan["status"]; start: string; weeks?: number; perWeek?: number }): CarePlan {
  const side = member.knee === "both" ? "both knees" : `the ${member.knee} knee`;
  return {
    id: member.id.replace("mem_", "plan_"),
    member_id: member.id,
    status: opts.status,
    start_date: opts.start,
    weeks: opts.weeks ?? 6,
    sessions_per_week: opts.perWeek ?? 7,
    session_minutes: 10,
    exercises: exercisesFor(member.baseline_pain),
    summary: `A gentle ${opts.weeks ?? 6}-week home program for ${side}: short daily sessions that build thigh strength and knee bend, starting at the easiest level because baseline pain is ${member.baseline_pain}/10.`,
    goals: ["Bring pain down by at least 2 points", "Bend the knee further", "Make standing up from a chair easier"],
    generated_by: "claude",
    thresholds: { missed_in_a_row: 2, min_weekly_adherence: 0.6, pain_call: 7, pain_alert: 8 },
    adjustment_limits: { min_sessions_per_week: 3, max_level_change: 1, min_session_minutes: 5 },
    approved_by: opts.status === "draft" ? null : PROVIDER,
    approved_at: opts.status === "draft" ? null : at(opts.start, "08:30"),
    history: [],
  };
}

interface Persona {
  seed: number;
  daysIn: number; // days since start (program length is 42)
  adherence: number;
  pain: (f: number) => number; // pain before the session at fraction f of the program so far
  flex: (f: number) => number; // max knee bend, degrees
  ext: (f: number) => number; // closest to straight, degrees
  missedTail?: number; // last N days missed in a row
}

function simulate(member: Member, plan: CarePlan, p: Persona): Session[] {
  const r = rng(p.seed);
  const out: Session[] = [];
  const total = plan.weeks * 7;
  for (let d = 0; d < total; d++) {
    const date = addDays(plan.start_date, d);
    const base: Session = { id: `ses_${member.id.slice(4)}_${d}`, member_id: member.id, plan_id: plan.id, scheduled_for: date, status: "scheduled", results: null };
    if (d >= p.daysIn) {
      out.push(base);
      continue;
    }
    const missed = (p.missedTail && d >= p.daysIn - p.missedTail) || r() > p.adherence;
    if (missed) {
      out.push({ ...base, status: "missed" });
      continue;
    }
    const f = d / Math.max(1, total - 1);
    const before = clamp(Math.round(p.pain(f) + (r() - 0.5) * 1.4), 0, 10);
    const after = clamp(before - (r() < 0.6 ? 1 : 0), 0, 10);
    const flex = Math.round(p.flex(f) + (r() - 0.5) * 5);
    const ext = Math.max(0, Math.round(p.ext(f) + (r() - 0.5) * 2));
    out.push({
      ...base,
      status: "completed",
      results: {
        started_at: at(date, "09:02"),
        ended_at: at(date, "09:13"),
        pain_before: before,
        pain_after: after,
        member_comments: "",
        exercises: plan.exercises.map((e) => {
          const target = e.sets * e.reps;
          return {
            exercise_id: e.exercise_id,
            level: e.level,
            reps_target: target,
            reps_completed: Math.max(0, target - Math.floor(r() * 4)),
            form_score: Math.round((0.7 + r() * 0.25) * 100) / 100,
            max_knee_flexion_deg: e.exercise_id === "heel_slide" ? flex : null,
            min_knee_extension_deg: e.exercise_id === "quad_set" || e.exercise_id === "long_arc_quad" ? ext : null,
            stopped_early: false,
            notes: "",
          };
        }),
      },
    });
  }
  return out;
}

function person(id: string, name: string, age: number, knee: Knee, pain: number, note: string, created: string): Member {
  return {
    id,
    name,
    phone: "+1555555" + String(age).padStart(4, "0"),
    age,
    knee,
    baseline_pain: pain,
    clinical_note: note,
    provider_id: PROVIDER,
    access_token: "tok_" + id.slice(4),
    preferred_time: "09:00",
    created_at: at(created, "08:00"),
  };
}

interface Db {
  members: Member[];
  plans: CarePlan[];
  sessions: Session[];
  checkins: CheckIn[];
  calls: OutreachCall[];
  alerts: Alert[];
  function_scores: Record<string, { baseline: number | null; end: number | null }>;
}

const lerp = (a: number, b: number) => (f: number) => a + (b - a) * f;

function seed(): Db {
  const db: Db = { members: [], plans: [], sessions: [], checkins: [], calls: [], alerts: [], function_scores: {} };
  const add = (m: Member, plan: CarePlan | null, p?: Persona) => {
    db.members.push(m);
    if (plan) db.plans.push(plan);
    if (plan && p) db.sessions.push(...simulate(m, plan, p));
  };

  // Draft: enrolled this morning, waiting for the provider to start the program.
  const chen = person("mem_chen", "Robert Chen", 58, "left", 5, "Mild-moderate OA left knee, KL grade 2. Wants to avoid surgery.", MOCK_TODAY);
  add(chen, makePlan(chen, { status: "draft", start: MOCK_TODAY }));

  // On track, week 3.
  const williams = person("mem_williams", "Dorothy Williams", 71, "both", 5, "Bilateral knee OA, KL grade 3. Trial PT before TKA discussion.", addDays(MOCK_TODAY, -19));
  add(williams, makePlan(williams, { status: "active", start: addDays(MOCK_TODAY, -18) }), {
    seed: 11, daysIn: 18, adherence: 0.93, pain: lerp(5, 3.6), flex: lerp(101, 112), ext: lerp(6, 3),
  });

  // Red flag: calf swelling reported on a check-in call.
  const patel = person("mem_patel", "James Patel", 66, "right", 6, "Moderate OA right knee, KL grade 3. History of DVT (2019).", addDays(MOCK_TODAY, -11));
  add(patel, makePlan(patel, { status: "active", start: addDays(MOCK_TODAY, -10) }), {
    seed: 22, daysIn: 10, adherence: 0.85, pain: lerp(6, 6.5), flex: lerp(98, 101), ext: lerp(7, 6), missedTail: 1,
  });
  db.calls.push({
    id: "call_patel_1",
    member_id: patel.id,
    created_at: at(addDays(MOCK_TODAY, -1), "17:40"),
    trigger: "member_request",
    trigger_detail: 'Tapped "It hurts too much" in the member portal.',
    status: "completed",
    transcript: [
      { speaker: "agent", text: "Hi James, this is the automated assistant calling for Dr. Shah's clinic about your knee exercises. You asked for help today. How is your knee feeling?" },
      { speaker: "member", text: "Not great. My right calf has been swollen and sore since yesterday, it's tight when I walk." },
      { speaker: "agent", text: "Thank you for telling me. Is it warm or red, and did you have a fall?" },
      { speaker: "member", text: "It's a bit warm. No fall." },
      { speaker: "agent", text: "Calf swelling and warmth need a doctor to look at them. Please call Dr. Shah's office today. If you have chest pain or trouble breathing, call 911. I'm letting your care team know now, and we'll pause the exercises until you hear from them." },
      { speaker: "member", text: "Okay, I'll call them." },
    ],
    summary: "Reports new right calf swelling, soreness and warmth since yesterday. No fall. Told to call the clinic today, 911 for chest pain or breathing trouble.",
    reasons: ["pain"],
    pain: 6,
    red_flags: ["new calf pain or swelling"],
    proposed_changes: [],
    applied: false,
  });
  db.alerts.push({
    id: "alt_patel_1",
    member_id: patel.id,
    created_at: at(addDays(MOCK_TODAY, -1), "17:46"),
    severity: "urgent",
    type: "red_flag",
    message: "New calf swelling, soreness and warmth since yesterday. History of DVT.",
    source: "call_patel_1",
    status: "open",
  });

  // Rising pain and missed sessions; the assistant called and adjusted the plan.
  const garcia = person("mem_garcia", "Linda Garcia", 59, "left", 6, "Moderate OA left knee, KL grade 3. Works mornings.", addDays(MOCK_TODAY, -25));
  const garciaPlan = makePlan(garcia, { status: "active", start: addDays(MOCK_TODAY, -24) });
  add(garcia, garciaPlan, {
    seed: 33, daysIn: 24, adherence: 0.82, pain: (f) => (f < 0.4 ? 6 - f * 2 : 5.2 + (f - 0.4) * 30), flex: lerp(96, 103), ext: lerp(8, 6), missedTail: 3,
  });
  garciaPlan.history.push(
    { at: at(addDays(MOCK_TODAY, -11)), by: "progression_rules", change: "sit_to_stand level 1 → 2", reason: "5 sessions completed with pain at or below baseline" },
    { at: at(MOCK_TODAY, "08:20"), by: "outreach_agent", change: "preferred_time 09:00 → 18:00", reason: "Mornings are busy with work; evenings are easier." },
    { at: at(MOCK_TODAY, "08:20"), by: "outreach_agent", change: "sit_to_stand level 2 → 1", reason: "Standing up from the chair hurts on the harder version." },
  );
  garcia.preferred_time = "18:00";
  db.checkins.push(
    { id: "chk_garcia_1", member_id: garcia.id, at: at(addDays(MOCK_TODAY, -2), "20:00"), pain: 7, note: "Stairs were hard today" },
    { id: "chk_garcia_2", member_id: garcia.id, at: at(addDays(MOCK_TODAY, -1), "20:00"), pain: 8, note: "Knee aches at night" },
  );
  db.calls.push({
    id: "call_garcia_1",
    member_id: garcia.id,
    created_at: at(MOCK_TODAY, "08:05"),
    trigger: "missed_sessions",
    trigger_detail: "Missed 3 sessions in a row; pain 7 then 8 on the last two check-ins.",
    status: "completed",
    transcript: [
      { speaker: "agent", text: "Hi Linda, this is the automated assistant calling for Dr. Shah's clinic about your knee program. I noticed the last few sessions were missed. How's it going?" },
      { speaker: "member", text: "Honestly my mornings are crazy with work, and the standing-up exercise really hurts now." },
      { speaker: "agent", text: "That makes sense. On a scale of 0 to 10, how is the knee today?" },
      { speaker: "member", text: "About an 8 at night, maybe 6 during the day." },
      { speaker: "agent", text: "Any calf swelling, fever, a fall, or trouble putting weight on the leg?" },
      { speaker: "member", text: "No, none of that." },
      { speaker: "agent", text: "Okay. I can move your sessions to 6 PM and make the chair exercise easier again. Would that help?" },
      { speaker: "member", text: "Yes, evenings would be much better." },
      { speaker: "agent", text: "Done. Your next session is today at 6 PM, with the easier chair exercise. I'll also let your care team know about the pain at night." },
    ],
    summary: "Missed sessions because mornings are busy with work. Sit-to-stand hurts at level 2. Pain 6 by day, 8 at night. No red flags.",
    reasons: ["schedule", "difficulty", "pain"],
    pain: 8,
    red_flags: [],
    proposed_changes: [
      { field: "preferred_time", from: "09:00", to: "18:00" },
      { field: "exercises.sit_to_stand.level", from: 2, to: 1 },
    ],
    applied: true,
  });
  db.alerts.push({
    id: "alt_garcia_1",
    member_id: garcia.id,
    created_at: at(MOCK_TODAY, "08:21"),
    severity: "attention",
    type: "pain",
    message: "Pain 8/10 at night on the last check-in and the call (baseline 6). Sessions moved to evenings and one exercise eased.",
    source: "call_garcia_1",
    status: "open",
  });

  // Completed, improving.
  const murphy = person("mem_murphy", "Frank Murphy", 68, "right", 7, "Moderate-severe OA right knee, KL grade 3. Referred for TKA consult.", addDays(MOCK_TODAY, -46));
  const murphyPlan = makePlan(murphy, { status: "completed", start: addDays(MOCK_TODAY, -45) });
  add(murphy, murphyPlan, { seed: 44, daysIn: 42, adherence: 0.9, pain: lerp(7, 3.4), flex: lerp(95, 114), ext: lerp(9, 3) });
  murphyPlan.history.push(
    { at: at(addDays(MOCK_TODAY, -38)), by: "progression_rules", change: "quad_set level 1 → 2", reason: "5 sessions completed with pain at or below baseline" },
    { at: at(addDays(MOCK_TODAY, -30)), by: "progression_rules", change: "heel_slide level 1 → 2", reason: "5 sessions completed with pain at or below baseline" },
  );
  db.function_scores[murphy.id] = { baseline: 48, end: 71 };
  db.alerts.push({ id: "alt_murphy_1", member_id: murphy.id, created_at: at(addDays(MOCK_TODAY, -3), "09:00"), severity: "info", type: "program_complete", message: "Program complete. Outcome report ready.", source: null, status: "open" });

  // Completed, not improving despite good adherence.
  const brooks = person("mem_brooks", "Susan Brooks", 72, "left", 7, "Severe OA left knee, KL grade 4, bone-on-bone medial compartment.", addDays(MOCK_TODAY, -44));
  add(brooks, makePlan(brooks, { status: "completed", start: addDays(MOCK_TODAY, -43) }), {
    seed: 55, daysIn: 42, adherence: 0.87, pain: lerp(7, 6.8), flex: lerp(92, 94), ext: lerp(11, 10),
  });
  db.function_scores[brooks.id] = { baseline: 41, end: 43 };
  db.alerts.push({ id: "alt_brooks_1", member_id: brooks.id, created_at: at(addDays(MOCK_TODAY, -1), "09:00"), severity: "info", type: "program_complete", message: "Program complete. Outcome report ready.", source: null, status: "open" });

  // Completed, low adherence.
  const kim = person("mem_kim", "Harold Kim", 64, "right", 6, "Moderate OA right knee, KL grade 3. Travels for work.", addDays(MOCK_TODAY, -48));
  add(kim, makePlan(kim, { status: "completed", start: addDays(MOCK_TODAY, -47) }), {
    seed: 66, daysIn: 42, adherence: 0.45, pain: lerp(6, 5.2), flex: lerp(99, 102), ext: lerp(7, 6),
  });
  db.function_scores[kim.id] = { baseline: 52, end: 55 };

  return db;
}

let db: Db | null = null;
const getDb = () => (db ??= seed());
const clone = <T>(v: T): T => structuredClone(v);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function detailOf(d: Db, id: string): MemberDetail {
  const member = d.members.find((m) => m.id === id);
  if (!member) throw new Error(`No member ${id}`);
  const data: ProgramData = {
    member,
    plan: d.plans.find((p) => p.member_id === id) ?? null,
    sessions: d.sessions.filter((s) => s.member_id === id),
    checkins: d.checkins.filter((c) => c.member_id === id),
    calls: d.calls.filter((c) => c.member_id === id),
    alerts: d.alerts.filter((a) => a.member_id === id),
    today: MOCK_TODAY,
    function_scores: d.function_scores[id],
  };
  return { ...data, summary: summaryOf(data), member_link: `/m/${member.access_token}` };
}

function summaryOf(detail: ProgramData): MemberSummary {
  const { member, plan } = detail;
  const open = detail.alerts.filter((a) => a.status === "open");
  const pains = painSeries(detail).map((p) => p.pain);
  const last = pains.at(-1) ?? null;
  const prev = pains.length > 3 ? pains.at(-4)! : member.baseline_pain;
  const adh = adherenceOf(detail);
  const past = detail.sessions.filter((s) => s.scheduled_for < detail.today).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for));
  let missedRun = 0;
  for (let i = past.length - 1; i >= 0 && past[i].status === "missed"; i--) missedRun++;
  const last7 = past.slice(-7);
  const status: ProgramStatus = !plan
    ? "draft"
    : plan.status === "active" && open.some((a) => a.severity !== "info")
      ? "needs_attention"
      : plan.status;
  return {
    member_id: member.id,
    name: member.name,
    age: member.age,
    knee: member.knee,
    status,
    plan_id: plan?.id ?? null,
    week: programWeek(detail),
    weeks: plan?.weeks ?? null,
    sessions_done: adh.done,
    sessions_due: adh.due,
    adherence: adh.rate,
    weekly_adherence: last7.length ? last7.filter((s) => s.status === "completed").length / last7.length : null,
    missed_in_a_row: missedRun,
    baseline_pain: member.baseline_pain,
    last_pain: last,
    pain_trend: last == null ? null : last > prev ? "up" : last < prev ? "down" : "flat",
    open_alerts: open.length,
    end_date: plan ? addDays(plan.start_date, plan.weeks * 7) : null,
  };
}

export async function listMembers(): Promise<MemberSummary[]> {
  await pause(150);
  const d = getDb();
  return clone(d.members.map((m) => summaryOf(detailOf(d, m.id))));
}

export async function getMember(id: string): Promise<MemberDetail> {
  await pause(150);
  return clone(detailOf(getDb(), id));
}

export async function enroll(input: EnrollInput): Promise<EnrollResponse> {
  await pause(400);
  const d = getDb();
  const slug = input.name.toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "") || "member";
  let id = `mem_${slug}`;
  for (let i = 2; d.members.some((m) => m.id === id); i++) id = `mem_${slug}${i}`;
  const member: Member = { ...person(id, input.name, input.age, input.knee, input.baseline_pain, input.clinical_note, MOCK_TODAY), phone: input.phone, preferred_time: input.preferred_time };
  const plan = makePlan(member, { status: "draft", start: MOCK_TODAY, weeks: input.weeks, perWeek: input.sessions_per_week });
  d.members.push(member);
  d.plans.push(plan);
  return clone({ member, plan });
}

export async function approvePlan(planId: string): Promise<CarePlan> {
  await pause(300);
  const d = getDb();
  const plan = d.plans.find((p) => p.id === planId);
  if (!plan) throw new Error(`No plan ${planId}`);
  plan.status = "active";
  plan.start_date = MOCK_TODAY;
  plan.approved_by = PROVIDER;
  plan.approved_at = new Date().toISOString();
  plan.history.push({ at: plan.approved_at, by: "provider", change: "Program started", reason: "Plan approved" });
  const member = d.members.find((m) => m.id === plan.member_id)!;
  const empty: Persona = { seed: 1, daysIn: 0, adherence: 1, pain: () => 0, flex: () => 0, ext: () => 0 };
  d.sessions = d.sessions.filter((s) => s.plan_id !== plan.id).concat(simulate(member, plan, empty));
  return clone(plan);
}

export async function listAlerts(): Promise<AlertWithMember[]> {
  await pause(100);
  const d = getDb();
  return clone(
    d.alerts
      .filter((a) => a.status === "open")
      .map((a) => ({ ...a, member_name: d.members.find((m) => m.id === a.member_id)?.name ?? "" })),
  );
}

export async function setAlertStatus(id: string, status: Alert["status"]): Promise<void> {
  await pause(100);
  const a = getDb().alerts.find((x) => x.id === id);
  if (a) a.status = status;
}
