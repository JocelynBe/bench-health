# Spec: knee PT trial before knee replacement

Shared spec for the Health Frontier NYC Hackathon (Dec 4–5, 2026). Both of us, and our coding agents, build from this file. If you change a contract (data model, API, ownership), change it here first, in its own small PR.

Status: built. `main` runs the flow in section 3 end to end; the [README](README.md) describes what is implemented and how. Items marked **TBD** are decisions left for after the hackathon (see the last section).

## 1. The problem and the product

A primary care physician (PCP) sees a patient with knee osteoarthritis who may need a knee replacement; often an orthopedic surgeon has already raised it. Before deciding on surgery, the usual step is a trial of conservative care, mainly physical therapy, and payers often require documented conservative care before approving a replacement. Today the PCP refers the patient out and hears little until the follow-up visit: nobody knows whether the patient did the exercises, whether pain changed, or why it didn't work.

**The product runs that PT trial for the provider.** The provider enrolls the patient and approves a plan in a few clicks. The member does short daily video sessions at home with an AI coach. An AI voice agent calls the member when they fall behind or report pain, and adjusts the plan. At the end, the provider gets a report to decide: surgery, or no surgery yet.

**Pitch line:** "Enroll, approve, and get an answer. We run the knee PT trial between your visits and tell you whether this patient still needs a knee replacement."

## 2. Users

| User | Who they are | What they want |
|---|---|---|
| **Provider** | Primary care physician working in their EHR, with no nurse or care manager: the AI care agent does everything the doctor doesn't have to do personally. The knee PT trial is one of many things on their plate: most of their day is other patients and problems. | Start the PT trial fast from the patient's chart, not be bothered in between, be told only when something is wrong, and get a clear answer at the end. They do **not** care which exercises are chosen. |
| **Member** | Patient aged 55+, knee osteoarthritis, often **not tech-savvy** | Know what to do today, do it with one tap, feel guided and safe, and reach a person (or a voice) when it hurts. |

Design rules for the member side:
- No app install, no password. Everything opens from a link sent by text message (or email).
- One main action per screen. Large text and buttons. Plain words, no medical jargon.
- Voice first where possible: the session coach talks, the check-in call talks.

## 3. End-to-end flow

```
Provider: Enroll patient ──► AI drafts care plan ──► Provider reviews, taps "Start program"
                                                                │
                                                                ▼
Member: text reminder with link ──► daily video session (AI overlay + voice coach) ──► results saved
                                                                │
                                          ┌─────────────────────┴──────────────────────┐
                                          ▼                                            ▼
                         Missed sessions or rising pain                   Severe pain or red flag
                                          │                                            │
                          AI voice agent calls the member                  Alert the provider
                                          │                                            │
                          Plan adjusted within approved limits             Provider decides
                                          │
                                          ▼
                    End of program ──► Outcome report to provider ──► Provider: surgery / not now
```

## 4. Components and ownership

| # | Component | Owner | Branch |
|---|---|---|---|
| A | Provider app: a primary care EHR view with the knee PT trial as one care program inside it (enroll, review plan, alerts, outcome report) | Atin | `atin/provider-app` |
| B | Member portal (today's session link, progress, pain check-in, request help) | Atin | `atin/member-portal` |
| C | **Video session experience** (camera, exercise overlay, voice coach, results) | **Jocelyn** | `jocelyn/video-session` |
| D | Outreach voice agent (proactive calls, plan adjustment) | Atin | `atin/outreach-agent` |
| E | Shared backend: data model, API, care plan generator, scheduler, rules | Atin | `atin/backend` |

C only needs the **session contract** in section 7.2 to work on its own. It can run against the sample JSON in that section before the backend exists.

## 5. Features

Priority: **P0** = needed for the demo, **P1** = build if time allows, **P2** = pitch only.

### 5.1 Provider app (A)

The provider app looks like a PCP's EHR, not a PT dashboard. The doctor opens it for their whole clinic day; the knee PT trial is one care program inside it, reached from a patient's chart or the program's own page. Everything in the chart outside the PT program (problems, medications, labs, visit notes, schedule, inbox) is made-up demo data in the frontend; the backend stores only the PT program (section 7).

| Feature | Priority |
|---|---|
| **EHR shell**: today's schedule and an inbox (results, refills, messages), with knee PT alerts that need the doctor landing in the same inbox | P0 |
| **Agent inbox**: every inbox item arrives with a drafted next step (actions such as an Rx, order, patient message, agent task (a call, check-in or follow-up the care agent does) or PT plan change, the reasoning, the chart facts it used, and a risk level). The doctor approves, edits, asks the agent to revise, or dismisses; low-risk sign-offs can be approved together. The agent only drafts: nothing happens until the doctor approves. Approving a knee PT item resolves its alert and applies any plan change through `PATCH /api/plans/{id}` | P1 |
| **Pre-visit briefs** on today's schedule: for each upcoming visit, the agent reads the chart and open inbox items and prepares a brief the doctor reads in 30 seconds (headline, what changed since the last visit, agenda, watch-outs such as hearing, interpreter or caregiver) plus orders ready to sign at the visit, which the doctor can queue. For a patient with knee OA not yet in the trial, the brief offers Knee PT enrollment, prefilled from the chart | P1 |
| **Patient chart** with tabs: summary, notes, problems and medications, labs and vitals, and a **Knee PT trial** tab. The PT tab shows eligibility (knee OA on the problem list) and enrollment, the plan review, the running program, and the outcome report | P0 |
| Knee PT program roster (under "Care programs"): each member's program status: draft / active / needs attention / completed | P0 |
| **Enroll** a patient from their chart, prefilled from it: name, phone, age, affected knee (left / right / both), baseline pain 0–10, optional short clinical note, program length (default 6 weeks), session cadence (default daily) | P0 |
| AI drafts the **care plan** from the enrollment details (see 5.5); provider sees a one-screen summary and taps **Start program** | P0 |
| Provider can edit the plan before starting (swap exercises, change cadence), but doesn't have to | P1 |
| **Alerts**: only shown when pain crosses the threshold or a red flag is reported (see section 6). Each alert shows what happened and the member's own words | P0 |
| Member detail: adherence, pain trend, knee range-of-motion trend, outreach call summaries | P1 |
| **Outcome report** at the end of the program: baseline vs. end for pain, function score, knee range of motion, adherence; a plain-language summary; a suggested decision for the provider, who makes the call | P0 |
| Export the outcome report as a PDF for the chart or the payer (documentation of conservative care) | P2 |

### 5.2 Member portal (B)

A website, opened from a text-message link. No login: the link contains a secret token (see 7.3).

| Feature | Priority |
|---|---|
| **Session day as four steps**, with the step shown at the top of each screen: (1) **Get ready**: today's exercises, about how long, and what you need (a sturdy chair, space, the phone propped up), with a big **"Start exercises"** button; (2) **Exercises**: the video session (C); (3) **Check in**: pain 0–10 with faces, then three everyday questions (stairs, getting up from a chair, walking: easy, a bit hard or very hard), then an optional note. After a video session where the voice coach did the end-of-session talk (5.3), this step is already done and is skipped; (4) **Your progress**: a short celebration, then streak, knee bend and pain trend. Coming back later the same day opens the step the member stopped at | P0 |
| Text-message reminder on the member's cadence and preferred time, containing the session link | P1 (for the demo, show the text or send one real one) |
| **Pain check-in** on a day without a session: the same check-in as step 3, from the home screen | P0 |
| Progress: sessions done this week (e.g. checkmarks on a calendar strip), streak, simple pain trend | P1 |
| **"I need help"** button: options "It hurts too much", "Exercises are too hard", "Change my schedule", "I have a question". Each one triggers an outreach call (D) or, for severe pain, an alert | P1 |
| Choose preferred session time and reminder channel | P2 |

### 5.3 Video session experience (C, Jocelyn)

| Feature | Priority |
|---|---|
| Opens from a session link; asks for camera permission with simple instructions ("Place your phone on a chair, 6 feet away") | P0 |
| Loads the session's exercises from the API (7.2) | P0 |
| Camera view with pose tracking and an overlay showing the target movement | P0 |
| Voice coach: counts reps, corrects form ("straighten your knee more", "slow down"), encourages | P0 |
| Asks pain before the session (voice or tap) | P0 |
| **End-of-session talk**: after the results are saved, the voice coach asks how the member feels and records their pain as the session's check-in. It replaces step 3 in the member portal (5.2). Without the voice coach, the member is sent to the portal's check-in instead | P0 |
| During the talk the coach can read the **member profile** (7.2), add a note to it and escalate it to the care team. The screen shows each thing the coach does as it happens: pain recorded, note added, care team alerted | P0 |
| Measures knee flexion/extension angles and counts reps | P0 |
| Posts results to the API when done (7.2) | P0 |
| Member can say "stop" or "this hurts", which ends the exercise and records it | P1 |

Note: browsers only allow camera access on HTTPS pages (or `localhost`). Test from a phone through a deployed URL or a tunnel.

### 5.4 Outreach voice agent (D)

| Feature | Priority |
|---|---|
| **Triggers** (section 6): missed sessions, low adherence, pain rising, member tapped "I need help" | P0 |
| Places a phone call to the member; for the demo, a real call to a teammate's phone | P0 (the call); fallback: in-browser voice conversation |
| Conversation goals: find out why (pain, difficulty, schedule, motivation, life events), check for red flags, agree on a change | P0 |
| Produces a structured result: summary, reasons, pain level, red flags, proposed plan changes (see 7.1 `OutreachCall`) | P0 |
| Applies plan changes **within the limits the provider approved** (6.3); anything outside those limits, or any red flag, becomes a provider alert | P0 |
| Transcript and summary visible to the provider in the member detail view | P1 |

Guardrails for the agent:
- It is not a clinician. It does not diagnose or give new medical advice. It adjusts only the program, within limits.
- On a red flag (6.2), it tells the member to contact their doctor (or call 911 for an emergency), ends the plan conversation, and alerts the provider.
- It introduces itself as an automated assistant calling on behalf of the provider's clinic.

### 5.5 Care plan generator (E)

- **Input:** enrollment details (age, knee, baseline pain, note, program length, cadence).
- **Output:** a `CarePlan` (7.1): exercises **chosen from the fixed library** (5.6) with level, sets, reps and hold time; schedule; thresholds; adjustment limits.
- Built with one LLM call with structured output, constrained to library exercise IDs.
- The plan adds **progression rules**: move an exercise up a level after 7 completed sessions at that level with good form (score 0.7 or more) and pain at or below baseline; move it down a level if it was stopped early in 2 of the last 3 sessions, or the member says it is too hard (via the outreach call).

### 5.6 Exercise library

Fixed list of common knee osteoarthritis exercises. The video session (C) needs a pose-tracking definition for each one, so **C picks the final list** from this one, based on what pose tracking handles well. Start with 4–5.

| ID | Exercise | Levels (1 → 3) |
|---|---|---|
| `quad_set` | Quad set (tighten thigh, knee straight) | lying → seated → longer hold |
| `heel_slide` | Heel slide (bend knee, slide heel toward buttock) | small range → full range → more reps |
| `straight_leg_raise` | Straight-leg raise | lying → with hold → ankle weight |
| `long_arc_quad` | Seated knee extension | no weight → hold at top → ankle weight |
| `sit_to_stand` | Sit to stand from a chair | with hands → arms crossed → lower chair |
| `mini_squat` | Mini squat holding a counter | shallow → deeper → slower |
| `calf_raise` | Calf raise holding a counter | both legs → slower → single leg |

## 6. Rules

Defaults below are for the demo. Values live in the care plan, so the provider could change them.

### 6.1 Adherence → outreach call
- 2 scheduled sessions missed in a row, **or**
- fewer than 60% of scheduled sessions done in the last 7 days.

### 6.2 Pain and red flags
| Signal | Action |
|---|---|
| Pain at or above 7/10, or 3+ points above baseline, on 2 check-ins in a row | Outreach call |
| Pain at or above 8/10 after a session, or the member taps "It hurts too much" | Outreach call **and** provider alert (urgent) |
| **Red flags**: new calf pain or swelling, sudden swelling or warmth in the knee, fever, a fall, cannot put weight on the leg | Provider alert (urgent) and the member is told to contact their doctor; the voice agent says call 911 for an emergency |

### 6.3 Adjustment limits (the provider approves these once, with the plan)
The outreach agent and the progression rules may, without asking the provider:
- change session time or cadence (between 3 and 7 sessions a week),
- move an exercise up or down one level,
- swap an exercise for another one in the library,
- shorten a session (down to 5 minutes).

Anything else (stopping the program, extending it, any red flag) needs the provider.

### 6.4 End of program
- After the set length (default 6 weeks), the member repeats the function questionnaire and a final session.
- The system builds the outcome report. Suggested reading of the result:
  - **Improving:** pain down 2+ points and function improved → suggest continuing conservative care, reassess later.
  - **Not improving** despite good adherence (at least 70%) → suggest reassessing for surgery.
  - **Low adherence:** the trial was not a fair test → say so, and suggest options.
- The provider makes the decision. The report only suggests.

**Function questionnaire:** KOOS JR (7-item knee survey commonly used for knee replacement), at baseline and at the end. **TBD:** check licensing before using its exact wording; otherwise use a simple made-up 5-question function check for the demo.

## 7. Contracts

### 7.1 Data model

JSON shapes. IDs are strings; times are ISO 8601. The exact TypeScript types are in `web/src/lib/types.ts`; fields added there since v1: `Member.demo_persona`, `CarePlan.summary` / `goals` / `generated_by`, `PlanExercise.level_since`, `CheckIn.source`, `OutreachCall.created_at` / `trigger_detail` / `change_results`, `Alert.created_at`, `CheckIn.source` value `"session"`, `ProfileNote`.

```jsonc
// Member
{
  "id": "mem_001",
  "name": "Maria Lopez",
  "phone": "+15555550123",
  "age": 63,
  "knee": "right",                // "left" | "right" | "both"
  "baseline_pain": 6,              // 0–10
  "clinical_note": "Moderate OA right knee, x-ray KL grade 3. Trial PT before TKA discussion.",
  "provider_id": "prov_001",
  "access_token": "k3J9...",      // secret for the member portal and session links
  "preferred_time": "09:00",
  "created_at": "2026-12-05T09:00:00Z"
}

// CarePlan
{
  "id": "plan_001",
  "member_id": "mem_001",
  "status": "active",              // "draft" | "active" | "completed" | "stopped"
  "start_date": "2026-12-05",
  "weeks": 6,
  "sessions_per_week": 7,
  "session_minutes": 10,
  "exercises": [
    { "exercise_id": "quad_set", "level": 1, "sets": 2, "reps": 10, "hold_seconds": 5 },
    { "exercise_id": "heel_slide", "level": 1, "sets": 2, "reps": 10, "hold_seconds": 0 },
    { "exercise_id": "sit_to_stand", "level": 1, "sets": 2, "reps": 8, "hold_seconds": 0 }
  ],
  "thresholds": { "missed_in_a_row": 2, "min_weekly_adherence": 0.6, "pain_call": 7, "pain_alert": 8 },
  "adjustment_limits": { "min_sessions_per_week": 3, "max_level_change": 1, "min_session_minutes": 5 },
  "approved_by": "prov_001",
  "approved_at": "2026-12-05T09:05:00Z",
  "history": [ { "at": "...", "by": "outreach_agent", "change": "sessions_per_week 7 → 5", "reason": "..." } ]
}

// Session (one scheduled session)
{
  "id": "ses_014",
  "member_id": "mem_001",
  "plan_id": "plan_001",
  "scheduled_for": "2026-12-18",
  "status": "completed",           // "scheduled" | "in_progress" | "completed" | "missed"
  "results": null                  // SessionResults, once completed
}

// SessionResults (posted by the video session, C)
{
  "started_at": "2026-12-18T09:02:00Z",
  "ended_at": "2026-12-18T09:13:00Z",
  "pain_before": 5,
  "pain_after": 4,
  "exercises": [
    {
      "exercise_id": "heel_slide",
      "level": 1,
      "reps_target": 20,
      "reps_completed": 18,
      "form_score": 0.82,          // 0–1, share of reps with good form
      "max_knee_flexion_deg": 108, // largest bend measured
      "min_knee_extension_deg": 4, // closest to straight (0 = fully straight)
      "stopped_early": false,
      "notes": "Hip lifting on last set"
    }
  ],
  "member_comments": "Felt stiff at the start."
}

// CheckIn (check-in from the member portal; session_id and mobility when it follows a session)
{
  "id": "chk_009", "member_id": "mem_001", "at": "...", "pain": 7, "note": "Stairs were hard today",
  "session_id": "ses_014",         // its pain is that session's pain_after
  "mobility": { "stairs": "very_hard", "chair": "a_bit_hard", "walking": "easy" } // "easy" | "a_bit_hard" | "very_hard"
}

// OutreachCall
{
  "id": "call_003",
  "member_id": "mem_001",
  "trigger": "missed_sessions",    // "missed_sessions" | "low_adherence" | "pain" | "member_request"
  "status": "completed",           // "queued" | "in_progress" | "completed" | "no_answer"
  "transcript": [ { "speaker": "agent", "text": "..." }, { "speaker": "member", "text": "..." } ],
  "summary": "Missed sessions because mornings are busy with grandkids. Pain 5/10, no red flags.",
  "reasons": ["schedule"],
  "pain": 5,
  "red_flags": [],
  "proposed_changes": [ { "field": "preferred_time", "from": "09:00", "to": "18:00" } ],
  "applied": true                  // false if outside limits: becomes a provider alert
}

// Alert (shown to the provider)
{
  "id": "alt_002",
  "member_id": "mem_001",
  "severity": "urgent",            // "info" | "attention" | "urgent"
  "type": "red_flag",              // "pain" | "red_flag" | "change_needs_approval" | "program_complete"
  "message": "Reports new calf swelling and pain since yesterday.",
  "source": "call_003",
  "status": "open"                 // "open" | "acknowledged" | "resolved"
}

// ProfileNote (written by the session's voice coach, shown to the provider with the member)
{
  "id": "note_004",
  "member_id": "mem_001",
  "at": "2026-12-05T09:58:00Z",
  "by": "session_coach",
  "session_id": "ses_014",         // the session it was written in
  "text": "Sharp pain on the inside of the right knee when standing up, 9/10, started on the third rep."
}
```

A check-in recorded by the session's voice coach has `"source": "session"`.

### 7.2 Session contract (between C and the backend)

This is the only interface the video session needs.

**Session link:** `{APP_URL}/session/{session_id}?t={access_token}`

**Load the session**

`GET /api/sessions/{session_id}?t={access_token}` →

```json
{
  "session_id": "ses_014",
  "member": { "first_name": "Maria", "knee": "right" },
  "session_minutes": 10,
  "exercises": [
    {
      "exercise_id": "heel_slide",
      "name": "Heel slide",
      "level": 1,
      "sets": 2,
      "reps": 10,
      "hold_seconds": 0,
      "instructions": "Lie on your back. Slowly slide your right heel toward you, then straighten.",
      "coaching_notes": "Last time: hip lifting on the last set."
    }
  ]
}
```

**Save the results**

`POST /api/sessions/{session_id}/results?t={access_token}` with a `SessionResults` body (7.1) → `{ "ok": true }`

The backend then updates adherence, checks the rules in section 6, and applies progressions.

**When the session ends:** the session page saves the results with `pain_after: null`, then the voice coach does the end-of-session talk (5.3). The coach records the member's pain with `POST /api/checkins?t={access_token}` and `{ pain, note, session_id, source: "session" }`: the backend fills `pain_after` from it and checks the rules in section 6, as for a portal check-in. The session ends there, with a link back to the portal (`{APP_URL}/m/{access_token}`), which skips step 3. If the voice coach is unavailable, the session page sends the member to the portal's check-in instead, `{APP_URL}/m/{access_token}/checkin?session={session_id}`.

**Member profile for the voice coach.** The profile is a set of nodes. The coach starts with a short summary and the list of nodes, and opens the ones it needs; a node can point to other nodes. All three routes are checked against the session's own member.

| Method and path | Purpose |
|---|---|
| `GET /api/sessions/{session_id}/profile?t={access_token}` | Without `node`: `{ summary, nodes: [{ id, title, summary }] }`. With `node={id}`: `{ id, title, content, links: [{ id, title }] }` |
| `POST /api/sessions/{session_id}/profile/notes?t={access_token}` | `{ text }` → `{ ok, note }`: adds a `ProfileNote` |
| `POST /api/sessions/{session_id}/profile/escalate?t={access_token}` | `{ reason, pain? }` → `{ ok, alert_id }`: opens an urgent `Alert` of type `red_flag` when the reason matches a red flag in 6.2, otherwise `pain`, with `source` the session id. A second call in the same session updates that alert instead of opening another |

Node ids: `profile` (age, knee, baseline pain, clinical note), `plan`, `sessions`, `session:{id}`, `checkins`, `calls`, `call:{id}`, `alerts`, `notes`.

**Exercise definitions** (pose landmarks, target angles, overlay animation) belong to C and live with the video session code. The backend only needs to know the `exercise_id` values.

### 7.3 Other API endpoints (backend, E)

| Method and path | Used by | Purpose |
|---|---|---|
| `GET /api/members` | A | Patient list with status |
| `POST /api/members` | A | Enroll; returns the member and a draft plan |
| `GET /api/members/{id}` | A | Member detail: plan, sessions, check-ins, calls, alerts |
| `POST /api/plans/{id}/approve` | A | Start the program |
| `PATCH /api/plans/{id}` | A, D | Edit the plan (D only within limits) |
| `GET /api/alerts` | A | Open alerts |
| `GET /api/members/{id}/report` | A | Outcome report |
| `GET /api/me?t={token}` | B | Member's home screen: today's session, progress |
| `POST /api/checkins?t={token}` | B | Pain check-in |
| `POST /api/help?t={token}` | B | "I need help" request; may trigger D |
| `POST /api/calls` | E, demo controls | Start an outreach call |
| `POST /api/calls/{id}/result` | D | Save the call's structured result |
| `POST /api/demo/advance?days=N` | demo controls | Move the clock forward, fill in made-up history |
| `POST /api/demo/reset` | demo controls | Back to the made-up patients and the real date |
| `GET /api/demo/state` | demo controls | Demo date and every member's portal link |
| `GET /api/calls?status=queued`, `GET /api/calls/{id}`, `PATCH /api/calls/{id}` | D | Calls to place; one call with plain-language context for the agent's prompt; set status (`in_progress`, `no_answer`) |
| `PATCH /api/alerts/{id}` | A | Acknowledge or resolve an alert |
| `POST /api/provider/agent/draft` | A | Claude drafts the next step for one inbox item from `{ key, item, chart, instruction?, previous? }`; returns `{ draft, source }`, or 503 when Claude is unavailable (the app then uses its protocol draft). Shape: `AgentDraft` in `web/src/lib/inbox-agent.ts` |
| `POST /api/provider/agent/brief` | A | Claude prepares a pre-visit brief from `{ key, appointment, chart, open_items }`; returns `{ brief, source }`, or 503 when Claude is unavailable (the app then builds a brief from the chart). Shape: `VisitBrief` in `web/src/lib/visit-brief.ts` |
| `POST /api/provider/agent/ask` | A | Claude answers the doctor's question about the case in focus from `{ key, question, context }` (context: the case briefing the home queue builds); returns `{ answer, source }`, or 503 when Claude is unavailable |

**Shapes.** Every route's request and response types are in `web/src/lib/api-types.ts`. The routes check their answers against them (`satisfies`) and the apps import them, so a change there is the contract change. Errors are `{ "ok": false, "error": "..." }` with status 400, or 404 for an unknown id or token. The member portal's three routes:

- `GET /api/me?t=` returns `today` (demo-clock date), `first_name`, `knee`, `preferred_time`, `clinic_name`, `program` (`status`, `week`, `weeks`, `end_date`, `session_minutes`, `exercises[]` with names; `null` without a plan), `today_session` and `next_session` (`id`, `date`, `status`, `link` to the video session, `checked_in`; or `null`), `week` (the last 7 days ending today, status `completed`, `missed`, `scheduled`, `in_progress` or `rest`), `streak`, `sessions_done`, `sessions_total`, `knee_bend` (`first`, `latest`, `gain` in degrees; or `null`) and `pain` (`baseline`, `latest`).
- `POST /api/checkins?t=` takes `{ pain, note?, session_id?, mobility? }` and returns `{ ok, urgent, red_flags[], call_started }`. `urgent` is true for a red flag in the note or pain of 8 or more: the portal then tells the member to call their doctor.
- `POST /api/help?t=` takes `{ reason: "pain" | "too_hard" | "schedule" | "question", note? }` and returns `{ ok, call_id }`.

**Agent plan changes** (`proposed_changes[].field` in a call result): `preferred_time` (`"HH:MM"`), `sessions_per_week`, `session_minutes`, `exercise_level:<exercise_id>` (new level), `exercise_swap:<exercise_id>` (new exercise id). Anything else is never applied automatically and becomes a provider alert.

## 8. Made-up data for the demo

- 1 provider, about 12 members at different points of a 6-week program, so every state shows up: on track, missed sessions, rising pain, red flag, completed (improving), completed (not improving).
- Each with plausible daily history: sessions, pain, knee angles trending up for those who improve and flat for those who don't.
- A **demo clock** (`/api/demo/advance`) so we can jump ahead days or weeks on stage.

## 9. Demo script (about 3 minutes)

1. **Provider (30s):** the PCP's day in their EHR. Maria, 63, is on today's schedule for right knee OA (pain 6/10, ortho has raised a knee replacement). Open her chart, go to the Knee PT trial tab, tap Enroll (filled in from the chart). The plan appears; tap **Start program**. "That's all the doctor does."
2. **Member (30s):** show the text message. Tap the link, big "Start today's session" button.
3. **Video session (60s, Jocelyn's part):** a teammate does exercises live; overlay and voice coach correct the movement; results saved.
4. **Outreach call (45s):** jump ahead a few days; Maria has missed two sessions. The agent calls a teammate's phone, on speaker. The teammate explains mornings are hard and the knee is sore; the agent moves sessions to the evening and lowers one exercise a level. The plan updates on screen.
5. **Outcome (15s):** jump to the end of the program: the outcome report says pain went from 6 to 3, function improved, adherence 85%. "Suggest: continue conservative care, reassess in 3 months." The close: "Not every knee needs a replacement. Now the doctor knows which ones."

Keep a recorded backup of steps 3 and 4 in case the camera, phone line or Wi-Fi fails.

## 10. Out of scope for the hackathon

Real authentication and HIPAA-compliant hosting, EHR integration, payer submission, real billing, multiple conditions (the platform could later cover other joints and back pain), clinician-facing exercise editing beyond swaps.

## 11. Open decisions (TBD)

| Question | Proposed default |
|---|---|
| Stack | One web app (e.g. Next.js) with routes `/provider`, `/member`, `/session/{id}`, deployed on a public HTTPS URL. C can stay a separate app if easier, as long as it uses 7.2. |
| Data storage | A single JSON file or SQLite on the server; no external database |
| LLM | Claude, latest model, with structured output for the plan, call result and report |
| Phone calls for D | A voice-agent platform that can call a real phone (partner credits, e.g. Hippocratic AI, may help); fallback: browser voice conversation |
| Text messages | One real text for the demo (e.g. Twilio); otherwise show the message on screen |
| Function questionnaire | KOOS JR if licensing allows; otherwise a simple 5-question check |
| Program length | 6 weeks default (configurable) |
