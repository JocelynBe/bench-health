// Provider app data client. Every call goes through here, so swapping mocks for the real
// backend (SPEC.md section 7.3) is one switch: NEXT_PUBLIC_USE_MOCKS=1 uses the fixtures in
// ./mocks.ts; anything else calls /api/*.
import type {
  AlertsResponse,
  AlertWithMember,
  ApproveResponse,
  EnrollRequest,
  EnrollResponse,
  MemberDetailResponse,
  MembersResponse,
  MemberSummary,
  ReadyReport,
  ReportResponse,
} from "@/lib/api-types";
import type { Alert, CarePlan } from "@/lib/types";
import { dateStr } from "@/lib/clock";
import * as mock from "./mocks";
import { buildReport, SUGGESTION_OF, type OutcomeReport } from "./report";

export type { AlertWithMember, MemberSummary, OutcomeReport };
export type { ProgramStatus } from "@/lib/api-types";

export const USE_MOCKS = process.env.NEXT_PUBLIC_USE_MOCKS === "1";

// GET /api/members/{id}. `function_scores` (0–100 function check) only comes from the mocks so far.
export type MemberDetail = MemberDetailResponse & { function_scores?: { baseline: number | null; end: number | null } };

// The enroll form fills in every field.
export type EnrollInput = Required<EnrollRequest>;

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = text || res.statusText;
    try {
      message = (JSON.parse(text) as { error?: string }).error ?? message; // the routes answer { ok: false, error }
    } catch {
      // not JSON: keep the text
    }
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function listMembers(): Promise<MemberSummary[]> {
  if (USE_MOCKS) return mock.listMembers();
  return (await http<MembersResponse>("/api/members")).members;
}

export async function getMember(id: string): Promise<MemberDetail> {
  if (USE_MOCKS) return mock.getMember(id);
  return http<MemberDetail>(`/api/members/${encodeURIComponent(id)}`);
}

export async function enroll(input: EnrollInput): Promise<EnrollResponse> {
  if (USE_MOCKS) return mock.enroll(input);
  return http<EnrollResponse>("/api/members", { method: "POST", body: JSON.stringify(input) });
}

export async function approvePlan(planId: string): Promise<CarePlan> {
  if (USE_MOCKS) return mock.approvePlan(planId);
  const body = await http<ApproveResponse>(`/api/plans/${encodeURIComponent(planId)}/approve`, { method: "POST" });
  return body.plan;
}

// The demo clock's date, YYYY-MM-DD (POST /api/demo/advance moves it); the real date if unavailable.
export async function demoToday(): Promise<string> {
  const real = dateStr(new Date()); // the clinic's time zone, as the backend uses
  if (USE_MOCKS) return mock.MOCK_TODAY;
  try {
    return (await http<{ today?: string }>("/api/demo/state")).today ?? real;
  } catch {
    return real;
  }
}

export async function listAlerts(): Promise<AlertWithMember[]> {
  if (USE_MOCKS) return mock.listAlerts();
  return (await http<AlertsResponse>("/api/alerts?status=open")).alerts;
}

// PATCH /api/alerts/{id} { status }
export async function setAlertStatus(id: string, status: Alert["status"]): Promise<void> {
  if (USE_MOCKS) return mock.setAlertStatus(id, status);
  await http(`/api/alerts/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) });
}


const deg = (n: number | null) => (n == null ? null : Math.round(n));

// The backend's numbers and decision rule win; fields it doesn't compute yet (function score,
// knee straightening) come from the local report.
function fromBackend(b: ReadyReport, local: OutcomeReport, firstName: string): OutcomeReport {
  const parts = [
    `${firstName} completed ${b.sessions_done} of ${b.sessions_due} scheduled sessions${b.adherence == null ? "" : ` (${Math.round(b.adherence * 100)}% adherence)`}.`,
    b.end.pain != null ? `Pain went from ${b.baseline.pain}/10 at enrollment to about ${b.end.pain}/10 in the last week.` : "",
    b.baseline.knee_flexion_deg != null && b.end.knee_flexion_deg != null
      ? `Knee bend went from ${deg(b.baseline.knee_flexion_deg)}° to ${deg(b.end.knee_flexion_deg)}°.`
      : "",
    b.suggestion,
  ];
  return {
    ...local,
    start_date: b.start_date,
    end_date: b.end_date,
    weeks: b.weeks,
    adherence: b.adherence,
    sessions_done: b.sessions_done,
    sessions_scheduled: b.sessions_due,
    pain: { baseline: b.baseline.pain, end: b.end.pain },
    knee_flexion_deg: { baseline: deg(b.baseline.knee_flexion_deg), end: deg(b.end.knee_flexion_deg) },
    suggestion: SUGGESTION_OF[b.outcome],
    summary: parts.filter(Boolean).join(" "),
    generated_by: "template",
  };
}

// The backend's report (web/src/lib/report.ts) whenever the program has started. The local one is
// for the mocks and for a program that hasn't started; both use outcomeOf() from @/lib/rules.
export async function getReport(id: string): Promise<{ report: OutcomeReport; detail: MemberDetail }> {
  const detail = await getMember(id);
  const local = buildReport(detail);
  if (!USE_MOCKS) {
    try {
      const b = await http<ReportResponse>(`/api/members/${encodeURIComponent(id)}/report`);
      if (b.ready) return { report: fromBackend(b, local, detail.member.name.split(" ")[0]), detail };
    } catch {
      // fall through to the local report
    }
  }
  return { report: local, detail };
}

// POST /api/members/{id}/call-plan: the draft plan, redrafted from the video visit's transcript.
export async function planFromCall(memberId: string, transcript: string): Promise<{ plan: CarePlan; heard: string[] }> {
  if (USE_MOCKS) {
    const plan = (await mock.getMember(memberId)).plan!;
    return { plan, heard: [] };
  }
  return http(`/api/members/${encodeURIComponent(memberId)}/call-plan`, { method: "POST", body: JSON.stringify({ transcript }) });
}
