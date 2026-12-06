// Shared data model. Mirrors SPEC.md section 7.1: change the spec first, then this file.

export type Knee = "left" | "right" | "both";

export type ExerciseId =
  | "quad_set"
  | "heel_slide"
  | "straight_leg_raise"
  | "long_arc_quad"
  | "sit_to_stand"
  | "mini_squat"
  | "calf_raise";

export interface Member {
  id: string;
  name: string;
  phone: string;
  age: number;
  knee: Knee;
  baseline_pain: number; // 0–10
  clinical_note: string;
  provider_id: string;
  access_token: string; // secret for the member portal and session links
  preferred_time: string; // "HH:MM"
  created_at: string;
  demo_persona?: string; // made-up patients only: how the demo clock simulates their sessions
}

export interface Provider {
  id: string;
  name: string;
  clinic: string;
}

export interface PlanExercise {
  exercise_id: ExerciseId;
  level: 1 | 2 | 3;
  sets: number;
  reps: number;
  hold_seconds: number;
  level_since?: string; // YYYY-MM-DD the current level started (for progression rules)
}

export interface PlanChange {
  at: string;
  by: "provider" | "outreach_agent" | "progression_rules";
  change: string;
  reason: string;
}

export interface CarePlan {
  id: string;
  member_id: string;
  status: "draft" | "active" | "completed" | "stopped";
  start_date: string; // YYYY-MM-DD
  weeks: number;
  sessions_per_week: number;
  session_minutes: number;
  exercises: PlanExercise[];
  summary: string; // one or two plain sentences for the provider's review screen
  goals: string[];
  generated_by: "claude" | "default";
  thresholds: {
    missed_in_a_row: number;
    min_weekly_adherence: number; // 0–1
    pain_call: number;
    pain_alert: number;
  };
  adjustment_limits: {
    min_sessions_per_week: number;
    max_level_change: number;
    min_session_minutes: number;
  };
  approved_by: string | null;
  approved_at: string | null;
  history: PlanChange[];
}

export interface ExerciseResult {
  exercise_id: ExerciseId;
  level: number;
  reps_target: number;
  reps_completed: number;
  form_score: number; // 0–1, share of reps with good form
  max_knee_flexion_deg: number | null; // largest bend measured
  min_knee_extension_deg: number | null; // closest to straight (0 = fully straight)
  stopped_early: boolean;
  notes: string;
}

export interface SessionResults {
  started_at: string;
  ended_at: string;
  pain_before: number | null;
  pain_after: number | null;
  exercises: ExerciseResult[];
  member_comments: string;
}

export interface Session {
  id: string;
  member_id: string;
  plan_id: string;
  scheduled_for: string; // YYYY-MM-DD
  status: "scheduled" | "in_progress" | "completed" | "missed";
  results: SessionResults | null;
}

/** How an everyday movement felt, in the member's check-in after a session. */
export type Effort = "easy" | "a_bit_hard" | "very_hard";
export interface Mobility {
  stairs: Effort;
  chair: Effort; // getting up from a chair
  walking: Effort;
}

export interface CheckIn {
  id: string;
  member_id: string;
  at: string;
  source?: "portal" | "call" | "session"; // "session": recorded by the video session's voice coach
  pain: number;
  note: string;
  session_id?: string; // the session this check-in follows; its pain is that session's pain_after
  mobility?: Mobility;
}

/** Written by the video session's voice coach, for the provider. */
export interface ProfileNote {
  id: string;
  member_id: string;
  at: string;
  by: "session_coach";
  session_id: string; // the session it was written in
  text: string;
}

export type CallTrigger = "missed_sessions" | "low_adherence" | "pain" | "member_request";

export interface ProposedChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface OutreachCall {
  id: string;
  member_id: string;
  created_at: string;
  trigger: CallTrigger;
  trigger_detail: string; // why the call was started, in plain words (given to the voice agent)
  status: "queued" | "in_progress" | "completed" | "no_answer";
  transcript: { speaker: "agent" | "member"; text: string }[];
  summary: string;
  reasons: string[];
  pain: number | null;
  red_flags: string[];
  proposed_changes: ProposedChange[];
  applied: boolean;
  change_results?: { field: string; applied: boolean; note: string }[];
}

export interface Alert {
  id: string;
  member_id: string;
  created_at: string;
  severity: "info" | "attention" | "urgent";
  type: "pain" | "red_flag" | "change_needs_approval" | "program_complete";
  message: string;
  source: string | null;
  status: "open" | "acknowledged" | "resolved";
}

// What the video session (Jocelyn's component) loads: SPEC.md section 7.2.
export interface SessionPayload {
  session_id: string;
  member: { first_name: string; knee: Knee };
  session_minutes: number;
  exercises: {
    exercise_id: ExerciseId;
    name: string;
    level: number;
    sets: number;
    reps: number;
    hold_seconds: number;
    instructions: string;
    coaching_notes: string;
  }[];
}
