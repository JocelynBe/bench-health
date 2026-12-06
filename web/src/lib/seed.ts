// Made-up patients for the demo: SPEC.md section 8. One provider and 11 members, each a
// "persona" whose daily sessions are simulated, both for past history and when the demo clock
// is moved forward. Deterministic: the same member and date always give the same numbers.
import { createHash } from "node:crypto";
import { addDays, atTime, daysBetween, dateStr, nowFrom } from "./clock";
import { defaultPlan } from "./careplan";
import { evaluateAll, markMissed, currentPlan, memberState } from "./engine";
import { EXERCISES } from "./exercises";
import { progression } from "./rules";
import { makeSessions, planEndDate } from "./schedule";
import { emptyDb, type DB } from "./store";
import type { CheckIn, Knee, Member, Session, SessionResults } from "./types";

export const PROVIDER = { id: "prov_001", name: "Dr. Priya Shah", clinic: "Westside Primary Care" };

export interface Persona {
  adherence: number; // share of scheduled sessions done, spread evenly
  pain: [number, number]; // pain after sessions, relative to the member's baseline, at the start and end of the program
  flexion: [number, number]; // best knee bend (degrees) at the start and end
  missLastDays?: number; // skips every session in the last N days before seed time
  painSpikeLastDays?: number; // pain jumps to 7 in the last N days before seed time: an outreach call, not an escalation
  redFlagNote?: string; // check-in note posted the day before seed time
}

export const PERSONAS: Record<string, Persona> = {
  steady: { adherence: 0.93, pain: [0, -3], flexion: [98, 118] },
  improving_fast: { adherence: 0.95, pain: [0, -4], flexion: [95, 120] },
  missing: { adherence: 0.9, pain: [0, -1], flexion: [100, 106], missLastDays: 3 },
  low_adherence: { adherence: 0.45, pain: [0, 0], flexion: [100, 102] },
  rising_pain: { adherence: 0.95, pain: [0, 1], flexion: [102, 106], painSpikeLastDays: 2 },
  red_flag: { adherence: 0.9, pain: [0, -1], flexion: [97, 104], redFlagNote: "My calf has been swollen and sore since yesterday" },
  not_improving: { adherence: 0.88, pain: [0, 0], flexion: [100, 101] },
  live: { adherence: 0, pain: [0, 0], flexion: [100, 100] }, // the member enrolled on stage: nothing is simulated
};

interface SeedMember {
  id: string;
  name: string;
  age: number;
  knee: Knee;
  pain: number;
  persona: keyof typeof PERSONAS;
  startedDaysAgo: number | null; // null = enrolled but plan not approved
  note: string;
}

const SEED_MEMBERS: SeedMember[] = [
  { id: "mem_101", name: "Robert Chen", age: 67, knee: "left", pain: 6, persona: "steady", startedDaysAgo: 15, note: "Moderate medial OA left knee. Trial PT before TKA discussion." },
  // Jocelyn is the live demo patient: video visit with the provider, then a session, then an escalation.
  { id: "mem_102", name: "Jocelyn", age: 78, knee: "right", pain: 5, persona: "live", startedDaysAgo: null, note: "Early-moderate OA right knee, active, wants to avoid surgery." },
  { id: "mem_103", name: "James Whitfield", age: 71, knee: "right", pain: 7, persona: "improving_fast", startedDaysAgo: 30, note: "Severe OA right knee on x-ray, KL grade 3-4. PT trial requested by payer." },
  { id: "mem_104", name: "Patricia Gomez", age: 63, knee: "left", pain: 6, persona: "missing", startedDaysAgo: 10, note: "Moderate OA left knee. Works part time." },
  { id: "mem_105", name: "Michael Brennan", age: 69, knee: "right", pain: 6, persona: "low_adherence", startedDaysAgo: 18, note: "Moderate OA right knee, BMI 33." },
  { id: "mem_106", name: "Susan Park", age: 60, knee: "right", pain: 5, persona: "rising_pain", startedDaysAgo: 12, note: "Moderate OA right knee with effusion last visit." },
  { id: "mem_107", name: "David Levine", age: 74, knee: "left", pain: 6, persona: "red_flag", startedDaysAgo: 19, note: "Moderate-severe OA left knee. On aspirin." },
  { id: "mem_108", name: "Barbara Nguyen", age: 66, knee: "both", pain: 7, persona: "improving_fast", startedDaysAgo: 44, note: "Bilateral knee OA, right worse than left." },
  { id: "mem_109", name: "Thomas Reilly", age: 62, knee: "right", pain: 7, persona: "not_improving", startedDaysAgo: 43, note: "Severe OA right knee, bone-on-bone medially." },
  { id: "mem_110", name: "Karen Wilson", age: 70, knee: "left", pain: 6, persona: "low_adherence", startedDaysAgo: 45, note: "Moderate OA left knee. Lives alone." },
  { id: "mem_112", name: "Helen Brooks", age: 64, knee: "right", pain: 6, persona: "steady", startedDaysAgo: 24, note: "Moderate OA right knee." },
];

/** Deterministic number in [0, 1) from a string. */
function rand(...parts: (string | number)[]): number {
  return createHash("sha256").update(parts.join("|")).digest().readUInt32BE(0) / 2 ** 32;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Results for one simulated day, or null if the persona skips it. */
export function simulateSession(db: DB, member: Member, session: Session, seedToday: string): { results: SessionResults; checkin?: CheckIn } | null {
  const persona = PERSONAS[member.demo_persona ?? "live"];
  if (!persona || member.demo_persona === "live") return null;
  const plan = db.plans.find((p) => p.id === session.plan_id)!;
  const daysToSeed = daysBetween(session.scheduled_for, seedToday);
  if (persona.missLastDays && daysToSeed > 0 && daysToSeed <= persona.missLastDays) return null;
  // Done or not, spread evenly: session i is done when floor((i+1)·a) > floor(i·a).
  const i = daysBetween(plan.start_date, session.scheduled_for) + Math.floor(rand(member.id, "phase") * 7);
  if (Math.floor((i + 1) * persona.adherence) <= Math.floor(i * persona.adherence)) return null;

  const progress = Math.min(1, daysBetween(plan.start_date, session.scheduled_for) / (plan.weeks * 7));
  const noise = (k: string, size: number) => (rand(member.id, session.scheduled_for, k) - 0.5) * size;
  const base = member.baseline_pain;
  let painAfter = Math.round(base + lerp(persona.pain[0], persona.pain[1], progress) + noise("pain", 1.4));
  if (persona.painSpikeLastDays && daysToSeed > 0 && daysToSeed <= persona.painSpikeLastDays) painAfter = 7;
  painAfter = Math.max(0, Math.min(10, painAfter));
  const flexion = Math.round(lerp(persona.flexion[0], persona.flexion[1], progress) + noise("flex", 4));

  const exercises = plan.exercises.map((ex) => {
    const target = ex.sets * ex.reps;
    const stopped = painAfter >= 8 && rand(member.id, session.scheduled_for, ex.exercise_id, "stop") < 0.5;
    return {
      exercise_id: ex.exercise_id,
      level: ex.level,
      reps_target: target,
      reps_completed: stopped ? Math.round(target / 2) : Math.round(target * (0.85 + rand(member.id, session.scheduled_for, ex.exercise_id) * 0.15)),
      form_score: Math.round((0.72 + rand(member.id, session.scheduled_for, ex.exercise_id, "form") * 0.23) * 100) / 100,
      max_knee_flexion_deg: ex.exercise_id === "heel_slide" ? flexion : null,
      min_knee_extension_deg: ex.exercise_id === "quad_set" || ex.exercise_id === "long_arc_quad" ? Math.max(0, Math.round(lerp(8, 3, progress) + noise("ext", 2))) : null,
      stopped_early: stopped,
      notes: "",
    };
  });
  const time = member.preferred_time;
  const results: SessionResults = {
    started_at: atTime(session.scheduled_for, time),
    ended_at: atTime(session.scheduled_for, time.replace(/:(\d\d)$/, (_, m) => `:${String(Math.min(59, Number(m) + 11)).padStart(2, "0")}`)),
    pain_before: Math.max(0, painAfter + (rand(member.id, session.scheduled_for, "pb") < 0.5 ? 0 : 1)),
    pain_after: painAfter,
    exercises,
    member_comments: painAfter >= 8 ? "Knee really hurt today, especially going down" : "",
  };
  return { results };
}

/** Simulate all personas' sessions, check-ins and exercise progressions on dates in [from, to). */
export function simulateDays(db: DB, from: string, to: string, seedToday = to) {
  for (let d = from; d < to; d = addDays(d, 1)) {
    for (const member of db.members) {
      if (!member.demo_persona || member.demo_persona === "live") continue;
      const persona = PERSONAS[member.demo_persona];
      const plan = currentPlan(db, member.id);
      if (!plan?.start_date || plan.status !== "active" || d < plan.start_date) continue;
      const s = db.sessions.find((x) => x.member_id === member.id && x.scheduled_for === d && x.status !== "completed");
      const sim = s && simulateSession(db, member, s, seedToday);
      if (s && sim) {
        s.status = "completed";
        s.results = sim.results;
      }
      // the red-flag note on the day before seed time, otherwise an occasional check-in
      if (persona.redFlagNote && d === addDays(seedToday, -1)) {
        db.checkins.push({ id: `chk_${member.id}_${d}`, member_id: member.id, at: atTime(d, "19:30"), pain: member.baseline_pain, note: persona.redFlagNote, source: "portal" });
      } else if (rand(member.id, d, "checkin") < 0.15) {
        const last = db.sessions.filter((x) => x.member_id === member.id && x.results && x.scheduled_for <= d).at(-1);
        const pain = last?.results?.pain_after ?? member.baseline_pain;
        db.checkins.push({ id: `chk_${member.id}_${d}`, member_id: member.id, at: atTime(d, "20:00"), pain, note: pain <= member.baseline_pain - 2 ? "Feeling better, stairs are easier" : "", source: "portal" });
      }
      // exercise progressions as they would have happened that evening
      const next = addDays(d, 1);
      if (next >= planEndDate(plan)) continue;
      for (const a of progression(memberState(db, member, plan, next))) {
        if (a.type !== "set_level") continue;
        const ex = plan.exercises.find((e) => e.exercise_id === a.exercise_id)!;
        plan.history.push({ at: atTime(d, "21:00"), by: "progression_rules", change: `${EXERCISES[ex.exercise_id].name}: level ${ex.level} → ${a.level}`, reason: a.reason });
        ex.level = a.level as 1 | 2 | 3;
        ex.level_since = next;
      }
    }
  }
}

export function buildSeedDb(): DB {
  const db = emptyDb();
  const seedToday = dateStr(nowFrom(0));
  db.providers.push(PROVIDER);
  for (const m of SEED_MEMBERS) {
    const member: Member = {
      id: m.id,
      name: m.name,
      phone: `+1555555${m.id.slice(-4)}`,
      age: m.age,
      knee: m.knee,
      baseline_pain: m.pain,
      clinical_note: m.note,
      provider_id: PROVIDER.id,
      // Fixed for the made-up patients, so their portal links survive a reset of the demo.
      access_token: m.name.toLowerCase().replace(/[^a-z]+/g, "-"),
      preferred_time: m.persona === "missing" ? "08:00" : "09:00",
      created_at: atTime(addDays(seedToday, -(m.startedDaysAgo ?? 0) - 1), "10:00"),
      demo_persona: m.persona,
    };
    db.members.push(member);
    const plan = defaultPlan(member);
    if (m.startedDaysAgo !== null) {
      const start = addDays(seedToday, -m.startedDaysAgo);
      Object.assign(plan, {
        status: "active",
        start_date: start,
        approved_by: PROVIDER.id,
        approved_at: atTime(start, "10:05"),
        history: [{ at: atTime(start, "10:05"), by: "provider", change: "program started", reason: "approved by the provider" }],
      });
      plan.exercises.forEach((e) => (e.level_since = start));
      db.sessions.push(...makeSessions(plan));
    }
    db.plans.push(plan);
  }
  const earliest = addDays(seedToday, -60);
  simulateDays(db, earliest, seedToday, seedToday);

  // One past check-in call for James, so the provider timeline shows what a call looks like.
  const jamesCallDay = addDays(seedToday, -20);
  db.calls.push({
    id: "call_seed_103",
    member_id: "mem_103",
    created_at: atTime(jamesCallDay, "17:00"),
    trigger: "missed_sessions",
    trigger_detail: "missed the last 2 sessions",
    status: "completed",
    transcript: [
      { speaker: "agent", text: "Hi James, this is the automated assistant calling for Dr. Shah's clinic about your knee exercise program. Is now a good time?" },
      { speaker: "member", text: "Sure. Sorry I missed a couple, mornings are busy with my grandkids." },
      { speaker: "agent", text: "That makes sense. How is your knee feeling, from 0 to 10?" },
      { speaker: "member", text: "About a 5. Better than before, honestly." },
      { speaker: "agent", text: "Good to hear. Any calf pain or swelling, falls, or fever?" },
      { speaker: "member", text: "No, none of that." },
      { speaker: "agent", text: "Would evenings work better? I can move your sessions to 6 PM." },
      { speaker: "member", text: "Yes, evenings would be much easier." },
      { speaker: "agent", text: "Done. Your next session is tomorrow at 6 PM. Have a good evening, James." },
    ],
    summary: "Missed sessions because mornings are busy with grandchildren. Pain 5/10, no red flags. Moved sessions to the evening.",
    reasons: ["schedule"],
    pain: 5,
    red_flags: [],
    proposed_changes: [{ field: "preferred_time", from: "09:00", to: "18:00" }],
    applied: true,
    change_results: [{ field: "preferred_time", applied: true, note: "session time moved to 18:00" }],
  });
  const james = db.members.find((m) => m.id === "mem_103")!;
  james.preferred_time = "18:00";
  currentPlan(db, "mem_103")!.history.push({ at: atTime(jamesCallDay, "17:06"), by: "outreach_agent", change: "session time moved to 18:00", reason: "check-in call: mornings are busy with grandchildren" });

  markMissed(db);
  evaluateAll(db);
  return db;
}
