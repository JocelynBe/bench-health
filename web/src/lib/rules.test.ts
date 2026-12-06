import { describe, expect, it } from "vitest";
import { checkChange, evaluate, outcomeOf, painReadings, redFlagsIn, type MemberState } from "./rules";
import { defaultPlan } from "./careplan";
import { addDays } from "./clock";
import type { CarePlan, Member, Session } from "./types";

const TODAY = "2026-12-20";
const member: Member = {
  id: "mem_t",
  name: "Test Person",
  phone: "+15555550100",
  age: 64,
  knee: "right",
  baseline_pain: 5,
  clinical_note: "",
  provider_id: "prov_001",
  access_token: "tok",
  preferred_time: "09:00",
  created_at: "2026-12-01T00:00:00Z",
};

function activePlan(start = "2026-12-10"): CarePlan {
  return { ...defaultPlan(member), status: "active", start_date: start };
}

function session(date: string, status: Session["status"], extra: Partial<Session["results"]> = {}): Session {
  return {
    id: `ses_${date}`,
    member_id: member.id,
    plan_id: "p",
    scheduled_for: date,
    status,
    results:
      status === "completed"
        ? {
            started_at: `${date}T14:00:00Z`,
            ended_at: `${date}T14:10:00Z`,
            pain_before: 4,
            pain_after: 4,
            member_comments: "",
            exercises: [],
            ...extra,
          }
        : null,
  };
}

function state(sessions: Session[], over: Partial<MemberState> = {}): MemberState {
  return { member, plan: activePlan(), sessions, checkins: [], calls: [], alerts: [], today: TODAY, ...over };
}

const daysBefore = (n: number) => addDays(TODAY, -n);

describe("missed sessions", () => {
  it("calls after 2 missed in a row", () => {
    const s = state([session(daysBefore(3), "completed"), session(daysBefore(2), "missed"), session(daysBefore(1), "missed")]);
    expect(evaluate(s)).toContainEqual(expect.objectContaining({ type: "start_call", trigger: "missed_sessions" }));
  });
  it("does not call after 1 miss", () => {
    const s = state([session(daysBefore(3), "completed"), session(daysBefore(2), "completed"), session(daysBefore(1), "missed")]);
    expect(evaluate(s).filter((a) => a.type === "start_call")).toEqual([]);
  });
  it("does not call again within the cooldown", () => {
    const s = state([session(daysBefore(2), "missed"), session(daysBefore(1), "missed")], {
      calls: [{ created_at: `${daysBefore(1)}T15:00:00Z` } as never],
    });
    expect(evaluate(s).filter((a) => a.type === "start_call")).toEqual([]);
  });
});

describe("weekly adherence", () => {
  it("calls when under 60% of the last week", () => {
    const pattern = ["completed", "missed", "completed", "missed", "completed", "missed", "completed"] as const;
    // ends on a completed session, so it is not "missed in a row"; 4 of 7 = 57%
    const s = state(pattern.map((st, i) => session(daysBefore(7 - i), st)));
    expect(evaluate(s)).toContainEqual(expect.objectContaining({ type: "start_call", trigger: "low_adherence" }));
  });
});

describe("pain", () => {
  it("alerts and calls at 8/10", () => {
    const s = state([session(daysBefore(1), "completed", { pain_after: 8 })]);
    const actions = evaluate(s);
    expect(actions).toContainEqual(expect.objectContaining({ type: "alert", severity: "urgent", alert_type: "pain" }));
    expect(actions).toContainEqual(expect.objectContaining({ type: "start_call", trigger: "pain" }));
  });
  it("calls on two readings in a row at 7/10, without an alert", () => {
    const s = state([session(daysBefore(2), "completed", { pain_after: 7 }), session(daysBefore(1), "completed", { pain_after: 7 })]);
    const actions = evaluate(s);
    expect(actions).toContainEqual(expect.objectContaining({ type: "start_call", trigger: "pain" }));
    expect(actions.filter((a) => a.type === "alert")).toEqual([]);
  });
  it("ignores old pain readings", () => {
    const s = state([session(daysBefore(6), "completed", { pain_after: 9 })]);
    expect(evaluate(s).filter((a) => a.type === "alert")).toEqual([]);
  });
  it("does not repeat an alert for the same reading", () => {
    const s = state([session(daysBefore(1), "completed", { pain_after: 9 })], {
      alerts: [{ type: "pain", source: `ses_${daysBefore(1)}` } as never],
    });
    expect(evaluate(s).filter((a) => a.type === "alert")).toEqual([]);
  });
});

describe("check-in after a session", () => {
  const s = session(daysBefore(1), "completed", { pain_after: 7 });
  const checkin = { id: "chk_1", member_id: member.id, at: `${daysBefore(1)}T14:12:00Z`, pain: 7, note: "", session_id: s.id };

  it("counts its pain once, as the session's pain_after", () => {
    expect(painReadings({ sessions: [s], checkins: [checkin] }).map((r) => r.id)).toEqual([s.id]);
  });

  it("does not make two readings in a row out of one session", () => {
    expect(evaluate(state([s], { checkins: [checkin] }))).not.toContainEqual(expect.objectContaining({ type: "start_call", trigger: "pain" }));
  });

  it("counts the check-in while the session's results have no pain yet", () => {
    const early = session(daysBefore(1), "completed", { pain_after: null });
    expect(painReadings({ sessions: [early], checkins: [checkin] }).map((r) => r.id)).toEqual(["chk_1"]);
  });
});

describe("red flags", () => {
  it("finds red flags in plain words", () => {
    expect(redFlagsIn("My calf has been swollen since yesterday")).toEqual(["calf pain or swelling"]);
    expect(redFlagsIn("I fell on the stairs")).toEqual(["a fall"]);
    expect(redFlagsIn("can't put weight on my leg")).toEqual(["cannot put weight on the leg"]);
    expect(redFlagsIn("knee is a bit stiff today")).toEqual([]);
  });
  it("raises an urgent alert from a check-in note", () => {
    const s = state([], { checkins: [{ id: "chk_1", member_id: member.id, at: `${daysBefore(1)}T20:00:00Z`, pain: 6, note: "my calf is sore and swollen" }] });
    expect(evaluate(s)).toContainEqual(expect.objectContaining({ type: "alert", severity: "urgent", alert_type: "red_flag" }));
  });
});

describe("progression", () => {
  const good = (d: number) => ({
    ...session(daysBefore(d), "completed"),
    results: {
      ...session(daysBefore(d), "completed").results!,
      exercises: [{ exercise_id: "heel_slide" as const, level: 1, reps_target: 20, reps_completed: 20, form_score: 0.9, max_knee_flexion_deg: 105, min_knee_extension_deg: 3, stopped_early: false, notes: "" }],
    },
  });
  it("moves an exercise up after 7 good sessions", () => {
    const s = state([7, 6, 5, 4, 3, 2, 1].map(good));
    expect(evaluate(s)).toContainEqual(expect.objectContaining({ type: "set_level", exercise_id: "heel_slide", level: 2 }));
  });
  it("waits with 6 good sessions", () => {
    const s = state([6, 5, 4, 3, 2, 1].map(good));
    expect(evaluate(s).filter((a) => a.type === "set_level")).toEqual([]);
  });
});

describe("end of program", () => {
  it("completes the program after its last week", () => {
    const s = state([], { plan: activePlan(addDays(TODAY, -42)) });
    expect(evaluate(s)).toContainEqual({ type: "complete_program" });
  });
});

describe("agent change limits", () => {
  const plan = activePlan();
  it("allows changes inside the limits", () => {
    expect(checkChange(plan, { field: "preferred_time", from: "09:00", to: "18:00" }).ok).toBe(true);
    expect(checkChange(plan, { field: "sessions_per_week", from: 7, to: 5 }).ok).toBe(true);
    expect(checkChange(plan, { field: "exercise_level:heel_slide", from: 1, to: 2 }).ok).toBe(true);
    expect(checkChange(plan, { field: "exercise_swap:quad_set", from: "quad_set", to: "calf_raise" }).ok).toBe(true);
  });
  it("refuses changes outside the limits", () => {
    expect(checkChange(plan, { field: "sessions_per_week", from: 7, to: 2 }).ok).toBe(false);
    expect(checkChange(plan, { field: "exercise_level:heel_slide", from: 1, to: 3 }).ok).toBe(false);
    expect(checkChange(plan, { field: "session_minutes", from: 10, to: 20 }).ok).toBe(false);
    expect(checkChange(plan, { field: "status", from: "active", to: "stopped" }).ok).toBe(false);
  });
});

describe("outcome rule", () => {
  it("calls the trial inconclusive below 70% adherence, whatever the pain", () => {
    expect(outcomeOf(0.69, 4)).toBe("low_adherence");
  });
  it("counts a 2-point pain drop with good adherence as improving", () => {
    expect(outcomeOf(0.7, 2)).toBe("improving");
    expect(outcomeOf(0.9, 1.9)).toBe("not_improving");
  });
  it("is not improving when there is no pain reading yet", () => {
    expect(outcomeOf(null, null)).toBe("not_improving");
  });
});
