// Made-up data for the member portal, used only when NEXT_PUBLIC_PORTAL_MOCK=1 (see api.ts).
// Same shapes as the backend. Any token works; "done" in the token shows today's session as finished
// (step 3 next), and "checked" as finished and checked in (step 4). A check-in sent with a session
// in this tab also moves today to step 4, so the whole flow can be clicked through.

import type { CheckinRequest, CheckinResponse, HelpResponse, MeResponse } from "@/lib/api-types";
import { redFlagsIn } from "@/lib/rules";
import { addDays, localDate } from "./dates";

// Check-ins made in this browser tab, so "lately" on the progress page reacts during a demo.
let lastCheckin: number | null = null;
let checkedSession: string | null = null;

export function mockHome(token: string): MeResponse {
  const now = new Date();
  const today = localDate(now);
  const todayId = `ses_demo_${today}`;
  const checkedIn = token.includes("checked") || checkedSession === todayId;
  const doneToday = token.includes("done") || checkedIn;
  const past: ("completed" | "missed")[] = ["completed", "missed", "completed", "completed", "completed", "completed"];
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = localDate(addDays(now, i - 6));
    if (date === today) return { date, status: doneToday ? "completed" : "scheduled" } as const;
    return { date, status: past[i] } as const;
  });
  const session = (date: string, status: "scheduled" | "completed") => ({ id: `ses_demo_${date}`, date, status, link: `/session/ses_demo_${date}?t=${token}`, checked_in: date === today && checkedIn });

  return {
    today,
    first_name: "Maria",
    knee: "right",
    preferred_time: "09:00",
    clinic_name: "Westside Primary Care",
    program: {
      status: "active",
      week: 2,
      weeks: 6,
      end_date: localDate(addDays(now, 30)),
      session_minutes: 10,
      exercise_count: 3,
      exercises: [
        { exercise_id: "quad_set", name: "Quad set" },
        { exercise_id: "heel_slide", name: "Heel slide" },
        { exercise_id: "sit_to_stand", name: "Sit to stand" },
      ],
    },
    today_session: session(today, doneToday ? "completed" : "scheduled"),
    next_session: session(localDate(addDays(now, 1)), "scheduled"),
    week,
    streak: doneToday ? 4 : 3,
    sessions_done: doneToday ? 10 : 9,
    sessions_total: 42,
    knee_bend: { first: 96, latest: 108, gain: 12 },
    pain: { baseline: 6, latest: lastCheckin ?? 4 },
  };
}

export function mockCheckin(_token: string, input: CheckinRequest): CheckinResponse {
  lastCheckin = input.pain;
  if (input.session_id) checkedSession = input.session_id;
  const red_flags = redFlagsIn(input.note ?? ""); // the backend's red-flag rules
  const urgent = red_flags.length > 0 || input.pain >= 8;
  return { ok: true, urgent, red_flags, call_started: urgent };
}

export function mockHelp(): HelpResponse {
  return { ok: true, call_id: "call_demo" };
}
