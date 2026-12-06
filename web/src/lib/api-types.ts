// Request and response shapes of the API routes (SPEC.md section 7.3). The routes check their
// answers against these with `satisfies`, and the frontends import them, so a change on one side
// is a compile error on the other. Type-only imports: nothing server-side reaches the browser.
import type { memberSummary } from "./engine";
import type { buildReport } from "./report";
import type { Alert, CarePlan, CheckIn, Effort, ExerciseId, Knee, Member, Mobility, OutreachCall, ProfileNote, Session } from "./types";

export type { Effort, Mobility };

export type { ProgramStatus } from "./engine";

/** One row of the provider's patient list. */
export type MemberSummary = ReturnType<typeof memberSummary>;

/** GET /api/members */
export interface MembersResponse {
  members: MemberSummary[];
  open_alerts: number;
}

/** POST /api/members */
export interface EnrollRequest {
  name: string;
  phone: string;
  age: number;
  knee: Knee;
  baseline_pain: number;
  clinical_note?: string;
  weeks?: number;
  sessions_per_week?: number;
  preferred_time?: string;
}

export interface EnrollResponse {
  member: Member;
  plan: CarePlan;
}

/** GET /api/members/{id} */
export interface MemberDetailResponse {
  today: string; // YYYY-MM-DD on the demo clock
  member: Member;
  member_link: string; // the member's portal link
  summary: MemberSummary;
  plan: CarePlan | null;
  sessions: Session[];
  checkins: CheckIn[];
  calls: OutreachCall[];
  alerts: Alert[];
}

/** GET /api/members/{id}/report: `ready: false` until the program has started. */
export type ReportResponse = ReturnType<typeof buildReport>;
export type ReadyReport = Extract<ReportResponse, { ready: true }>;

/** POST /api/plans/{id}/approve */
export interface ApproveResponse {
  plan: CarePlan;
  member_link: string;
}

/** GET /api/alerts?status= */
export type AlertWithMember = Alert & { member_name: string };

export interface AlertsResponse {
  alerts: AlertWithMember[];
}

// ---- Member portal (token in ?t=) ----

/** A session as the portal sees it; `link` opens the video session (SPEC 7.2). */
export interface MeSession {
  id: string;
  date: string; // YYYY-MM-DD
  status: Session["status"];
  link: string;
  checked_in: boolean; // the member sent the check-in that follows this session (pain and mobility)
}

/** GET /api/me?t={token}: the member's home and progress screens. */
export interface MeResponse {
  today: string; // YYYY-MM-DD on the demo clock
  first_name: string;
  knee: Knee;
  preferred_time: string; // "HH:MM", the time of every session
  clinic_name: string;
  program: {
    status: CarePlan["status"];
    week: number | null; // 1-based; null before the program starts
    weeks: number;
    end_date: string | null;
    session_minutes: number;
    exercise_count: number;
    exercises: { exercise_id: ExerciseId; name: string }[]; // what each session holds, in order
  } | null;
  today_session: MeSession | null;
  next_session: MeSession | null; // the next scheduled one after today
  week: { date: string; status: Session["status"] | "rest" }[]; // the last 7 days, ending today
  streak: number; // completed sessions in a row, up to today
  sessions_done: number;
  sessions_total: number; // every session in the program
  knee_bend: { first: number; latest: number; gain: number } | null; // max flexion in degrees
  pain: { baseline: number; latest: number | null }; // 0–10
}

/** POST /api/checkins?t={token} */
export interface CheckinRequest {
  pain: number; // 0–10
  note?: string;
  session_id?: string; // set when the check-in follows a session: its pain becomes that session's pain_after
  mobility?: Mobility; // how stairs, getting up from a chair and walking felt today
  source?: "session"; // sent by the video session when its voice coach records the pain
}

export interface CheckinResponse {
  ok: true;
  urgent: boolean; // show "call your doctor" guidance: a red flag in the note, or pain 8 or more
  red_flags: string[];
  call_started: boolean;
}

/** GET /api/sessions/{id}/profile?t={token}: what the voice coach starts with. */
export interface ProfileSkeletonResponse {
  summary: string;
  nodes: { id: string; title: string; summary: string }[];
}

/** GET /api/sessions/{id}/profile?t={token}&node={id} */
export interface ProfileNodeResponse {
  id: string;
  title: string;
  content: string;
  links: { id: string; title: string }[];
}

/** POST /api/sessions/{id}/profile/notes?t={token} { text } */
export interface ProfileNoteResponse {
  ok: true;
  note: ProfileNote;
}

/** POST /api/sessions/{id}/profile/escalate?t={token} { reason, pain? } */
export interface EscalateResponse {
  ok: true;
  alert_id: string;
}

/** POST /api/help?t={token} */
export type HelpReason = "pain" | "too_hard" | "schedule" | "question";

export interface HelpRequest {
  reason: HelpReason;
  note?: string;
}

export interface HelpResponse {
  ok: true;
  call_id: string; // the queued outreach call
}
