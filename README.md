# Bench: physical therapy from the primary care doctor, run by AI agents

Built by Atin and Jocelyn at the [Health Frontier NYC Hackathon](https://luma.com/6bwgvqrc) (December 4–5, 2026).

> **The PCP prescribes physical therapy (PT); a team of AI agents delivers it at home, by video, and the PCP steers.**

## The idea

A one-person software company today can run on a swarm of agents with one human steering them: the agents do the work, the human sets the direction and makes the calls that matter. Bench brings the same model to primary care. The primary care doctor (PCP) can give a patient physical therapy directly, without a referral out and a wait: the patient does the sessions at home with a virtual assistant that watches through the camera and coaches by voice, and other agents check in by phone, flag risks and draft the paperwork. The PCP approves the plan once, hears only about what needs a decision, and stays in charge of every one.

<img width="2044" height="1089" alt="Screenshot 2026-12-05 at 1 37 57 PM" src="https://github.com/user-attachments/assets/fadcee06-e800-4e1f-adc4-675ccc554044" />


**The use case we implemented: the PT trial before a knee replacement.**

## The problem

- **Knee replacement is one of the most common surgeries in the US, and growing.** Primary total knee replacements are projected to reach about 935,000 to 1.26 million a year by 2030 ([Sloan et al., JBJS 2018](https://pubmed.ncbi.nlm.nih.gov/30180053/)).
- **Payers require a documented trial of conservative care first.** For example, Premera asks for 12 weeks or more of physical therapy or strengthening exercises before it covers the surgery ([policy 7.01.550](https://www.premera.com/medicalpolicies/7.01.550.pdf)); Aetna and Kaiser have similar criteria.
- **Most patients do not do the exercises, and nobody knows.** Studies of home exercise programs report that 55% to 75% of patients do not follow them ([n=316](https://doi.org/10.4328/acam.20232), [n=139](https://doi.org/10.29102/clinhp.19003)). The primary care doctor refers the patient out and hears nothing until the next visit: not whether the patient exercised, not whether pain changed, not why it failed.

The result: patients who could have avoided surgery get it anyway, patients who need it wait through a trial nobody ran properly, and the documentation the payer wants does not exist.

## What we built

A working, end-to-end product with two users.

| User | What they get |
|---|---|
| **Provider** (primary care doctor, in Bench, our EHR view) | Enrolls a patient from the chart in a few clicks, approves an AI-drafted plan once, hears about the patient only when something is wrong, and gets an outcome report with a suggested decision at the end. A voice care agent works the inbox with them. |
| **Member** (patient, 55+, often not tech-savvy) | A text-message link, no app and no password. One big button starts today's session: the camera tracks the movement, a voice coach talks them through it and counts reps. A pain check-in and an "I need help" button are one tap away. |

```
Provider: enroll ──► AI drafts the care plan ──► provider taps "Start program"
                                                        │
Member: link by text ──► daily video session (pose tracking + voice coach) ──► results saved
                                                        │
                        ┌───────────────────────────────┴──────────────────────────┐
              Missed sessions or rising pain                          Severe pain or red flag
                        │                                                          │
              Outreach agent calls the member                            Urgent provider alert
              Plan adjusted within approved limits                       Provider decides
                        │
                        ▼
        End of program ──► outcome report ──► provider: surgery, or not yet
```

## AI architecture

Nine AI components work together. The design rule across all of them: **models perceive, talk and draft; deterministic code measures, enforces limits and escalates; the doctor decides.**

| Component | What it does | How it is built today | Code |
|---|---|---|---|
| **Care plan generator** | Turns the enrollment details into a personalised 6-week plan | Claude with structured output, constrained to the IDs of a fixed exercise library, so it cannot invent an exercise. Falls back to a default plan if the model is slow or unavailable | [`web/src/lib/careplan.ts`](web/src/lib/careplan.ts) |
| **Movement analysis** | Tracks the body, measures knee, hip and trunk angles, counts reps, checks each step of the exercise and names the fault ("not standing fully", "squat too shallow") | MediaPipe Pose Landmarker running in the browser (WebAssembly). Angles and a rep state machine in plain TypeScript, for three exercises: sit to stand, seated knee extension and mini squat. Each step is matched against a reference skeleton built from real clips | [`web/src/lib/session/`](web/src/lib/session/) |
| **Movement anomaly detection** | Learns what a normal rep looks like and scores how far a rep is from it | Offline pipeline: videos → pose landmarks → reps → a normal-movement band learned from real reps in home-filmed clips from the Stanford sit2stand study. Real reps score at most 3.0 standard deviations, a simulated "not standing fully" rep scores 4.8. The live session currently uses named angle rules; the learned score is the next step in | [`video_pipeline/`](video_pipeline/), [`web/test-clips/`](web/test-clips/) |
| **Voice coach** | Leads the whole session by voice as a 3D avatar: greets, asks pain, demonstrates the movement, corrects, encourages, reacts to "stop" and "this hurts", then talks with the member afterwards. It reads the member's history, writes notes for the care team and escalates when something worries it | ElevenLabs conversational agent with client tools. The page streams it events (each rep, each fault, what the camera sees); it speaks and calls tools (`stop_exercise`, `record_pain`, `show_tutorial`, `add_profile_note`, `escalate_profile`). The member profile is a graph of nodes the coach opens on demand, so it pulls only the context it needs. The avatar lip-syncs to the voice and replays our reference skeleton. A live activity panel shows every action the coach takes. It never counts reps itself: the page does | [`web/src/lib/session/coach-agent.ts`](web/src/lib/session/coach-agent.ts), [`web/src/lib/profile.ts`](web/src/lib/profile.ts), [`CoachAvatar.tsx`](web/src/app/session/_components/CoachAvatar.tsx) |
| **Visit listener** | Listens to the provider's video visit with the patient and drafts the PT plan from what was said (pain, what is hardest, goals, days a week), showing the points it relied on | Live captions from the browser's speech recognition, then Claude with structured output over the transcript, constrained to the exercise library. The plan stays a draft until the provider enrolls | [`web/src/app/provider/call/`](web/src/app/provider/call/), [`generatePlanFromCall`](web/src/lib/careplan.ts) |
| **Risk detection** | Spots members going off track: missed sessions, low adherence, rising pain, red flags in free text | Currently a transparent rules engine (thresholds live in the care plan) plus red-flag pattern matching on the member's own words. Pure functions, unit tested | [`web/src/lib/rules.ts`](web/src/lib/rules.ts) |
| **Outreach agent** | Calls the member, finds out why, agrees on a change, returns a structured result | Call queue, per-call context for the voice agent, and the guardrail that checks every proposed change against the limits the provider approved. The dialer reads `GET /api/calls?status=queued` | [`web/src/lib/engine.ts`](web/src/lib/engine.ts), [`web/src/app/api/calls/`](web/src/app/api/calls/) |
| **Inbox agent and visit brief** | Drafts the next step for every inbox item (prescription, order, message, plan change) with its reasoning, the chart facts used and a risk level; writes a 30-second pre-visit brief | Claude with Zod-typed structured output, cached, with local drafts as fallback | [`web/src/lib/inbox-agent.ts`](web/src/lib/inbox-agent.ts), [`web/src/lib/visit-brief.ts`](web/src/lib/visit-brief.ts) |
| **Care agent (operates the EHR)** | A voice agent the doctor talks to while working. It opens charts, edits drafts and clicks buttons with its own visible pointer | ElevenLabs agent with browser-side tools. It reads the page as a numbered accessibility outline and acts through real DOM events, so it works on any page without per-page integration | [`web/src/lib/ui-agent/`](web/src/lib/ui-agent/) |

What is technically interesting:

- **Evaluated on real movement data.** Rep counting, reference skeletons and the anomaly score are built and checked on real clips, with held-out results reported in [`video_pipeline/README.md`](video_pipeline/README.md): a person's later reps stay within 15 degrees of their own first reps in 28 of 30 cases.
- **Closed loop between vision and voice.** Pose tracking produces events, the coach reacts in real time, and the member can interrupt by voice. The LLM handles language; the numbers come from code.
- **An agent with memory and a duty to report.** The coach retrieves the member's past sessions, check-ins and alerts node by node, compares today against them ("that is higher than your last three sessions"), and leaves a note or an urgent alert for the provider.
- **Observable agents.** The session shows each thing the coach hears, reads and does as it happens, and every run writes a full log, so its behaviour can be audited.
- **Bounded autonomy.** Agents act alone only inside limits the provider approved once (session time, cadence, one level up or down, swaps within the library). Everything else becomes an alert. The check is code ([`checkChange`](web/src/lib/rules.ts)), not a prompt.
- **A generic computer-use agent in the browser.** The care agent needs no knowledge of the app: it sees an outline of whatever is in the DOM.
- **Degrades gracefully.** Every model call has a timeout and a deterministic fallback, so the product keeps working without a key or a network.

## Safety, privacy and deployment

| Topic | What is in place |
|---|---|
| **Human in the loop** | The provider approves the plan and its limits. The inbox agent only drafts; nothing is sent, ordered or changed until the doctor approves. The outcome report suggests; the doctor decides. |
| **Red flags** | Calf pain or swelling, sudden swelling or warmth, fever, a fall, a knee that gives way, or not being able to bear weight trigger an urgent provider alert, and the member is told to contact their doctor or call 911. Pain of 8 or more before a session blocks the exercises; during one, it stops them. The coach can escalate on its own, and an alert the care team already handled is never reopened or rewritten. |
| **Agent scope** | Voice agents introduce themselves as automated assistants. They do not diagnose, do not give new medical advice, never tell a patient to push through pain, and cannot change a plan beyond the approved limits. |
| **Privacy** | Pose tracking runs on the member's device; no video leaves it, and the model files are served by the app, not a CDN. The app stores angles, rep counts, pain scores, the coach's notes and a session log, never video. Voice audio goes to the voice provider for the conversation. Members need no account: the link carries a secret token, and the coach's profile routes are checked against the session's own member. |
| **Reliability** | 48 unit tests cover the rules engine, the member profile, angle math, rep counting and step matching. CI runs lint, type check and tests on every pull request. A headless check ([`web/scripts/session-check/`](web/scripts/session-check/)) replays a video through the whole session. |
| **Demo data** | All patients are made up. No real patient data is in this repository. |

**Limits we know about, and the path to production:**

- Exercise thresholds and coach wording have not yet been reviewed by a physical therapist; that review is the first step before any pilot.
- Three of the seven library exercises are tracked by the camera today; for the others the member follows the instructions and marks them done.
- The learned anomaly score runs offline today; the live session uses named angle rules. The shared normal-movement band fits 13 to 15 of 21 held-out reps, so the per-person reference (28 of 30) is the one to ship.
- Risk detection is rule-based today. With session data from a pilot, the same signals feed a learned model of who is about to drop out.
- The data store is a JSON file and there is no provider login. Production needs real authentication, HIPAA-compliant hosting with signed agreements with the model vendors, and an EHR integration (the provider app is built as an EHR view for that reason).
- The outcome report is designed to become the conservative-care documentation payers ask for.

## Run the demo

```bash
./start.sh           # start the app on http://localhost:3000 with the data as it is
./start.sh --reset   # drop all data, reseed it for the beginning of the demo, then start
```

`--reset` prints every member's portal link. The links are the same after every reset, for example `/m/jocelyn`. Keys go in `web/.env.local` (see `web/.env.example`). Without keys the app still runs, using default plans and local drafts.

Each video session writes a debug log to `web/data/session-logs/<session id>_<date>-<time>.log`, one file per run: the knee angle, every rep and incomplete rep, each message sent to the voice coach and what it said.

**Three-minute walkthrough:**

1. **Provider** (`/provider`): join the video visit at the top of the queue. The agent listens, drafts the PT plan from the conversation, and the doctor enrolls the patient from there. Or open any patient with knee osteoarthritis, go to the Knee PT trial tab, enroll and tap **Start program**.
2. **Member** (`/m/jocelyn`): tap **Start today's session**. The coach avatar greets you, asks how the knee feels, shows the sit to stand, then counts and corrects your reps from the camera. Afterwards it asks how you feel, and the screen shows what it records: pain, a note, an alert to the care team.
3. **Something goes wrong**: tell the coach the knee hurts at 8 out of 10 or more. The session stops, an outreach call is queued, and an urgent escalation tops the provider's queue. Or `POST /api/demo/advance?days=3` moves the clock: missed sessions queue an outreach call, a red flag in a check-in raises an urgent alert.
4. **Care agent**: in the provider app, ask the agent "what needs my attention?" and watch it open the case, explain it and wait for your approval.
5. **Outcome**: advance to the end of the program and open the outcome report: pain, range of motion, adherence, and a suggested decision.

## More

- [`SPEC.md`](SPEC.md): product spec, data model, API contracts and rules.
- [`web/README.md`](web/README.md): developer setup and code layout.
- [`video_pipeline/README.md`](video_pipeline/README.md): the offline movement analysis pipeline and its results.
- [`knowledge_base/`](knowledge_base/): research and decisions.
