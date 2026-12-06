// The inbox agent, client side: builds the chart context for each inbox item, asks Claude for a
// draft (POST /api/provider/agent/draft) and falls back to a protocol draft written here, then
// carries out what the doctor approves. Nothing runs without the doctor's approval.
import type { ActionType, AgentDraft, Signal } from "@/lib/inbox-agent";
import type { CarePlan, ExerciseId, PlanExercise } from "@/lib/types";
import { EXERCISES } from "@/lib/exercises";
import { ApiError, setAlertStatus, USE_MOCKS, type AlertWithMember, type MemberDetail } from "./api";
import { loadChart } from "./chart";
import { panelPatient, programInfo, todaySchedule, type ChartPatient, type InboxItem } from "./ehr";
import { adherenceOf, painSeries, programWeek } from "./metrics";

export type { ActionType, AgentDraft, Signal };

// What the knee PT program record changes on approval (PATCH /api/plans/{id}).
export interface PlanEdit {
  plan_id: string;
  fields: Partial<Pick<CarePlan, "exercises" | "sessions_per_week" | "session_minutes">>;
  reason: string;
}

export interface InboxDraft extends AgentDraft {
  source: "claude" | "protocol";
  plan_edit?: PlanEdit;
  links?: { label: string; href: string }[];
}

type Protocol = Omit<InboxDraft, "source" | "plan_edit">;
const exName = (id: string) => EXERCISES[id as ExerciseId]?.name ?? id;

// ---------- protocol drafts for the clinic's inbox (ehr.ts CLINIC_INBOX) ----------

const PROTOCOL: Record<string, Protocol> = {
  "ib-hf": {
    why: "Sudden weight gain in heart failure is fluid building up, not fat: his weak heart can't keep up, and his own action plan says to act at 3 lb. He was hospitalized for exactly this 5 weeks ago; an extra water pill today usually keeps him out of the hospital.",
    signals: [{"kind": "change", "label": "Weight", "from": "185.0 lb", "to": "189.6 lb", "note": "+4.6 lb in 3 days · his plan says act at +3 lb", "worse": true}, {"kind": "symptom", "label": "Ankle swelling, short of breath on stairs", "from": null, "to": null, "note": "new this week", "worse": true}],
    context: ["Heart failure, pumping at 30%", "Hospitalized for it 5 weeks ago", "Kidney disease, stage 3b"],
    summary: "Extra furosemide per his HF action plan, agent calls him now, keep today's 10:20 visit.",
    actions: [
      { type: "agent_task", text: "Call Harold now: screen for shortness of breath at rest, orthopnea, chest pain; send to ED if any." },
      { type: "message", text: "Take the extra furosemide 40 mg this morning per your heart failure plan and keep weighing daily." },
      { type: "order", text: "Repeat BMP at today's 10:20 visit (potassium 5.3, creatinine 1.8 yesterday)." },
    ],
    reasoning: "A 4.6 lb gain in 3 days with ankle swelling and more breathlessness on stairs is early fluid overload; his plan says extra furosemide for a 3 lb gain. He was admitted for HF 5 weeks ago and his kidney numbers are up, so labs today.",
    facts: ["HFrEF, EF 30%; admitted for HF 5 weeks ago", "Weight 185.0 → 189.6 lb in 3 days (dry weight 185)", "Furosemide sig: extra 40 mg if weight up 3 lb", "Potassium 5.3 (H), creatinine 1.8 (H)", "On today's schedule at 10:20 AM"],
    risk: "high",
    sign_off_only: false,
  },
  "ib-k": {
    why: "His potassium is a little high, which can upset heart rhythm; it is folded into today's visit, where the extra water pill will also bring it down.",
    signals: [{"kind": "change", "label": "Potassium", "from": null, "to": "5.3", "note": "ref 3.5–5.0", "worse": true}, {"kind": "change", "label": "Creatinine", "from": null, "to": "1.8", "note": "high", "worse": true}],
    context: ["On sacubitril-valsartan", "CKD 3b, eGFR 38", "Seen today 10:20"],
    summary: "Fold into today's HF visit: repeat BMP, low-potassium diet advice, no potassium supplements.",
    actions: [
      { type: "order", text: "Repeat BMP at today's 10:20 visit." },
      { type: "message", text: "Avoid salt substitutes and potassium supplements until we recheck your labs." },
    ],
    reasoning: "Mild hyperkalemia on sacubitril-valsartan with CKD 3b. Extra furosemide for his weight gain will lower potassium; recheck before changing his heart failure drugs.",
    facts: ["Potassium 5.3 (H), creatinine 1.8 (H)", "CKD stage 3b, eGFR 38", "On sacubitril-valsartan and empagliflozin", "Seen today at 10:20 AM"],
    risk: "medium",
    sign_off_only: false,
  },
  "ib-inr": {
    why: "His blood is thinner than intended (INR 3.4, goal 2–3), so he bleeds more easily. He has had a stroke and walks with a cane: a fall right now could cause a brain bleed.",
    signals: [{"kind": "change", "label": "INR", "from": null, "to": "3.4", "note": "goal 2–3", "worse": true}],
    context: ["On warfarin", "Prior stroke", "Fall risk, uses a cane"],
    summary: "Hold tonight's warfarin, resume usual dose, recheck INR in 5 days; loop in the anticoagulation clinic.",
    actions: [
      { type: "agent_task", text: "Call Vincent: hold tonight's warfarin dose, then resume the usual dose; ask about bleeding, falls and new antibiotics." },
      { type: "order", text: "INR recheck in 5 days." },
      { type: "message", text: "Forward the INR to the anticoagulation clinic, which manages his warfarin dosing." },
    ],
    reasoning: "INR 3.4 without reported bleeding is managed by holding one dose and rechecking. He is a fall risk with a cane, so a high INR matters more; ask about bleeding and recent falls.",
    facts: ["INR 3.4 (H), goal 2–3", "Warfarin managed by anticoagulation clinic", "History of stroke, walks with a cane", "Fall risk"],
    risk: "medium",
    sign_off_only: false,
  },
  "ib-a1c": {
    why: "Her 3-month blood sugar average went up from 7.6% to 8.4% even on two diabetes drugs. Staying above 8% damages kidneys, eyes and nerves over time, so the next step is a higher dose.",
    signals: [{"kind": "change", "label": "A1c", "from": "7.6%", "to": "8.4%", "note": "3 months", "worse": true}],
    context: ["Metformin + semaglutide 0.5 mg", "Works night shifts", "Food insecurity"],
    summary: "Raise semaglutide to 1 mg weekly, finish the pending prior authorization, recheck A1c in 3 months.",
    actions: [
      { type: "rx", text: "Semaglutide 1 mg/0.75 mL pen: inject 1 mg weekly (up from 0.5 mg)." },
      { type: "referral", text: "Dietitian follow-up, with night-shift meal planning." },
      { type: "order", text: "Hemoglobin A1c in 3 months." },
    ],
    reasoning: "A1c rose from 7.6% to 8.4% on metformin and semaglutide 0.5 mg; the next step is the 1 mg dose. The semaglutide prior authorization is also in the inbox and has to go through first.",
    facts: ["A1c 8.4% (H), up from 7.6%", "Metformin 1000 mg twice daily, semaglutide 0.5 mg weekly", "Works night shifts; food insecurity screen positive", "Prior authorization for semaglutide pending"],
    risk: "medium",
    sign_off_only: false,
    links: [{ label: "Prior authorization item", href: "/provider/inbox?item=ib-pa" }],
  },
  "ib-pa": {
    why: "Without the insurance renewal her diabetes drug stops; the paperwork is ready to sign.",
    signals: [{"kind": "event", "label": "Semaglutide prior auth due", "from": null, "to": null, "note": null, "worse": false}],
    context: ["A1c 8.4%", "On metformin"],
    summary: "Submit the semaglutide prior authorization with her A1c and metformin history; draft attached.",
    actions: [{ type: "note", text: "PA letter: type 2 diabetes, A1c 8.4% on metformin 1000 mg twice daily; semaglutide continued and increased to 1 mg weekly." }],
    reasoning: "Payers renew GLP-1 coverage with a current A1c and proof of metformin use; both are in the chart.",
    facts: ["Type 2 diabetes", "A1c 8.4% (H)", "Metformin 1000 mg twice daily"],
    risk: "low",
    sign_off_only: true,
  },
  "ib-fall": {
    why: "She lives alone and lay on the floor for 20 minutes without her alert pendant. With osteoporosis, the next fall could be a broken hip; she's in clinic today, so it can be reviewed in person.",
    signals: [{"kind": "event", "label": "Fall in the bathroom", "from": null, "to": null, "note": "~20 min on the floor", "worse": true}, {"kind": "event", "label": "Alert pendant not worn", "from": null, "to": null, "note": null, "worse": true}],
    context: ["Lives alone", "Osteoporosis", "In clinic today 9:50"],
    summary: "Add to Eleanor's 9:50 visit today: fall review, a pendant she can wear in the shower, bathroom safety.",
    actions: [
      { type: "schedule", text: "Today's 9:50 visit agenda: orthostatic vitals, Timed Up and Go, med review, ask about the fall." },
      { type: "referral", text: "Falls program: shower chair and grab bar by the shower; switch to a waterproof alert pendant." },
      { type: "message", text: "To her daughter Grace (health care proxy): thank you, we'll review the fall at today's visit." },
    ],
    reasoning: "She lives alone, sat on the floor for 20 minutes and wasn't wearing her pendant. She has osteoporosis and is in clinic today, so review it in person.",
    facts: ["Fall getting out of the shower; on the floor ~20 min", "Alert pendant not worn", "Lives alone in a 2-story house", "Osteoporosis on alendronate", "On today's schedule at 9:50 AM"],
    risk: "medium",
    sign_off_only: false,
  },
  "ib-bp": {
    why: "Her home blood pressure averages 158/92 against a goal under 130/80, on three drugs, with readings above 170/100 that raise stroke risk. Her morning dizziness may come from a medicine, so check before adding more.",
    signals: [{"kind": "change", "label": "7-day BP average", "from": null, "to": "158/92", "note": "3 readings >170/100", "worse": true}, {"kind": "symptom", "label": "Morning dizziness", "from": null, "to": null, "note": null, "worse": true}],
    context: ["Already on 3 BP drugs", "CKD 3a", "ACE-inhibitor allergy"],
    summary: "Raise hydrochlorothiazide to 25 mg, check BMP in 2 weeks, and ask about dizziness before her 2:00 visit.",
    actions: [
      { type: "rx", text: "Hydrochlorothiazide 25 mg daily (up from 12.5 mg)." },
      { type: "order", text: "BMP in 2 weeks (CKD 3a, on losartan)." },
      { type: "schedule", text: "Add a med review to her 2:00 visit: meclizine and oxybutynin are on the Beers list." },
    ],
    reasoning: "Her 7-day average is 158/92 on three drugs; amlodipine and losartan are at full dose, so hydrochlorothiazide is the one to raise. Morning dizziness on meclizine needs checking in person today, and she's ACE-inhibitor intolerant.",
    facts: ["7-day average 158/92; 3 readings above 170/100", "Amlodipine 10 mg, losartan 100 mg, HCTZ 12.5 mg", "Allergy: ACE inhibitors (cough)", "CKD 3a; morning dizziness, on meclizine", "On today's schedule at 2:00 PM"],
    risk: "medium",
    sign_off_only: false,
  },
  "ib-smoke": {
    why: "He was smoke-free for 5 weeks on varenicline and slipped after losing his job. Restarting what worked is the best chance to quit again.",
    signals: [{"kind": "event", "label": "Smoking again", "from": null, "to": null, "note": "5 cigarettes a day", "worse": true}],
    context: ["Lost his job in November", "Quit 5 weeks on varenicline before", "Sober 4 years"],
    summary: "Restart varenicline, add a nicotine lozenge for cravings, counselor call this week.",
    actions: [
      { type: "rx", text: "Varenicline starter pack, then 1 mg twice daily for 12 weeks." },
      { type: "rx", text: "Nicotine lozenge 2 mg as needed for cravings, up to 20 a day." },
      { type: "message", text: "Slips are common after a big stress. Set a new quit date with your counselor this week." },
    ],
    reasoning: "He was smoke-free 5 weeks on varenicline before relapsing after losing his job; restarting what worked is first line. With the job loss, a mood check fits the counselor call.",
    facts: ["Relapsed after job loss, 5 cigarettes/day", "Smoke-free 5 weeks on varenicline before", "Laid off in November", "Sober 4 years, attends AA"],
    risk: "low",
    sign_off_only: false,
  },
  "ib-xr": {
    why: "The X-ray shows moderate arthritis. Insurers require a documented trial of physical therapy before paying for a knee replacement, and she hasn't had one yet.",
    signals: [{"kind": "change", "label": "Right knee X-ray", "from": null, "to": "Moderate OA", "note": "KL grade 3", "worse": true}, {"kind": "change", "label": "Knee pain", "from": null, "to": "6/10", "note": "worse on stairs", "worse": true}],
    context: ["No PT trial yet", "Ortho raised knee replacement"],
    summary: "Discuss at Maria's 9:30 visit: she fits the Knee PT trial. Enrollment is pre-filled.",
    actions: [
      { type: "schedule", text: "Add to today's 9:30 visit: x-ray results and a 6-week home PT trial before a knee replacement." },
      { type: "referral", text: "Enroll in the Knee PT trial (right knee, pain 6/10)." },
    ],
    reasoning: "Moderate osteoarthritis (KL grade 3) with pain 6/10 and no PT trial yet: payers ask for documented conservative care before a knee replacement.",
    facts: ["XR right knee: moderate OA, KL grade 3", "Right knee pain 6/10, worse on stairs", "Orthopedics raised total knee replacement", "On today's schedule at 9:30 AM"],
    risk: "low",
    sign_off_only: false,
    links: [{ label: "Enroll in Knee PT", href: "/provider/enroll?patient=pt_maria" }],
  },
  "ib-hh": {
    why: "The home health plan matches what was ordered for his falls; it only needs a signature.",
    signals: [{"kind": "event", "label": "Home health plan of care to sign", "from": null, "to": null, "note": null, "worse": false}],
    context: ["Moderate Alzheimer's", "Fall risk", "Son is caregiver, strained"],
    summary: "Sign the home health plan of care; it matches the referral.",
    actions: [
      { type: "note", text: "Sign home health plan of care: PT and home safety, as referred." },
      { type: "message", text: "To his son David: adult day program options in your area, as you asked." },
    ],
    reasoning: "The plan matches the PT and home safety referral for his falls. His son mentioned caregiver strain, so the adult day program information goes with it.",
    facts: ["Moderate Alzheimer's disease, fall risk", "Lives with son (David), his caregiver", "Caregiver strain: son asking about adult day program"],
    risk: "low",
    sign_off_only: true,
  },
  "ib-rx": {
    why: "This refill was already sent this morning, so the request is a duplicate.",
    signals: [{"kind": "event", "label": "Apixaban refill request", "from": null, "to": null, "note": null, "worse": false}],
    context: ["Already refilled today 8:00 AM"],
    summary: "Close: apixaban was already refilled at this morning's visit; confirm with the pharmacy.",
    actions: [{ type: "message", text: "To the pharmacy: apixaban 5 mg twice daily, 90-day supply, was sent today at 8:00 AM." }],
    reasoning: "Today's visit note says the refill was sent and his kidney function supports the 5 mg dose, so this request is a duplicate.",
    facts: ["Today 8:00 AM visit: \"Refill sent\"", "Apixaban 5 mg twice daily", "Renal function stable, dose appropriate"],
    risk: "low",
    sign_off_only: true,
  },
  "ib-msg1": {
    why: "Low-dose melatonin is safe with her medicines. Poor sleep is part of her grief and depression, and her mood follow-up is overdue.",
    signals: [{"kind": "event", "label": "Asks about melatonin for sleep", "from": null, "to": null, "note": null, "worse": false}],
    context: ["Sertraline, PHQ-9 14", "Mood follow-up overdue", "Recently widowed"],
    summary: "Yes to low-dose melatonin; also book her overdue mood follow-up.",
    actions: [
      { type: "message", text: "Melatonin 1–3 mg an hour before bed is fine with your other medicines. Let's also talk about sleep at a visit soon." },
      { type: "schedule", text: "Book her 4-week depression follow-up, now overdue (seen 5 weeks ago, PHQ-9 14)." },
    ],
    reasoning: "Low-dose melatonin doesn't interact with sertraline, levothyroxine or anastrozole. Poor sleep is part of her grief and depression, and her planned follow-up hasn't happened.",
    facts: ["Sertraline increased 5 weeks ago, PHQ-9 14", "Follow-up planned in 4 weeks", "Recently widowed, lives alone"],
    risk: "low",
    sign_off_only: false,
  },
  "ib-msg2": {
    why: "Her asthma is mild and well controlled; a refill before a trip is routine.",
    signals: [{"kind": "event", "label": "Albuterol refill before a trip", "from": null, "to": null, "note": null, "worse": false}],
    context: ["Mild intermittent asthma", "Well controlled"],
    summary: "Refill albuterol and ask how often she uses it.",
    actions: [
      { type: "rx", text: "Albuterol HFA 90 mcg, 2 puffs every 4–6 hours as needed; 1 inhaler, 1 refill." },
      { type: "message", text: "Sent to your pharmacy. If you need it more than twice a week, let us know before your trip." },
    ],
    reasoning: "Mild intermittent asthma, well controlled at her last visit; a refill before travel is routine. Using it more than twice a week would mean stepping up treatment.",
    facts: ["Mild intermittent asthma", "Well controlled at last visit"],
    risk: "low",
    sign_off_only: true,
  },
  "ib-fit": {
    why: "The colon cancer screening test is normal; he is also due for his yearly lung cancer scan as a former heavy smoker.",
    signals: [{"kind": "change", "label": "FIT", "from": null, "to": "Negative", "note": null, "worse": false}],
    context: ["30 pack-years", "Lung CT due"],
    summary: "Send a normal-result letter, FIT again in 1 year; his yearly lung CT is also due.",
    actions: [
      { type: "message", text: "Your colon cancer screening test (FIT) was normal. Repeat in 1 year." },
      { type: "order", text: "Low-dose CT for lung cancer screening (annual, last ordered a year ago)." },
    ],
    reasoning: "A negative FIT means repeat in a year. He has 30 pack-years and still qualifies for yearly lung screening.",
    facts: ["FIT negative", "30 pack-years; lung screening CT ordered a year ago", "Quit smoking 16 days ago"],
    risk: "low",
    sign_off_only: true,
  },
};

// ---------- protocol drafts for knee PT alerts (from the backend) ----------

function ptProtocol(alert: AlertWithMember, detail: MemberDetail | null): { draft: Protocol; edit?: PlanEdit } {
  const first = (alert.member_name || "the patient").split(" ")[0];
  const plan = detail?.plan;
  const pains = detail ? painSeries(detail).slice(-4).map((p) => p.pain) : [];
  const painFacts = pains.length ? [`Recent pain: ${pains.join(", ")}/10`] : [];
  const lastCall = detail?.calls.filter((c) => c.status === "completed").at(-1);
  const baseline = detail?.member.baseline_pain;
  const painSignal: Signal[] =
    pains.length && baseline != null && pains.at(-1) !== baseline
      ? [{ kind: "change", label: "Knee pain", from: `${baseline}/10`, to: `${pains.at(-1)}/10`, note: "baseline → latest", worse: pains.at(-1)! > baseline }]
      : [];
  const week = detail && plan ? programWeek(detail) : null;
  const adherence = detail ? adherenceOf(detail).rate : null;
  const ptContext = [
    plan ? `Knee PT week ${week ?? "—"} of ${plan.weeks}` : "",
    adherence != null ? `${Math.round(adherence * 100)}% of sessions done` : "",
    detail ? `${detail.member.age}, ${detail.member.knee === "both" ? "both knees" : `${detail.member.knee} knee`} OA` : "",
  ].filter(Boolean);

  if (alert.type === "red_flag") {
    const clot = /calf|swell|clot/i.test(alert.message);
    return {
      draft: {
        signals: [{ kind: "symptom" as const, label: cap(alert.message.replace(/^Reported\s*/i, "").split(":")[0]), from: null, to: null, note: quoteOf(alert.message), worse: true }, ...painSignal].slice(0, 3),
        context: clot ? ["Possible blood clot (DVT)", ...ptContext].slice(0, 3) : ptContext,
        why: clot
          ? `Calf pain and swelling can be a blood clot in the leg, which can travel to the lungs. It has to be ruled out with an ultrasound today, before ${first} exercises again.`
          : `A warning sign was reported, so the exercises stop until a doctor sees ${first} today.`,
        summary: clot ? `Possible blood clot: same-day evaluation and a leg ultrasound for ${first}; hold the exercises.` : `Same-day call and visit for ${first}; hold the exercises until seen.`,
        actions: [
          { type: "agent_task", text: `Call ${first} now. Chest pain or shortness of breath → 911 / ED.` },
          ...(clot ? [{ type: "order" as const, text: "Venous duplex ultrasound of the leg today." }] : []),
          { type: "schedule", text: "Same-day visit." },
          { type: "message", text: "Please stop the knee exercises until we've seen you today." },
        ],
        reasoning: clot
          ? "Calf pain and swelling can be a deep vein thrombosis, which needs ruling out the same day. The assistant did not change the plan because a red flag was reported."
          : "A red flag was reported, so the assistant made no plan changes; this needs the doctor today.",
        facts: [alert.message, ...painFacts].slice(0, 4),
        risk: "high",
        sign_off_only: false,
      },
    };
  }

  if (alert.type === "change_needs_approval" && plan) {
    const call = detail?.calls.find((c) => c.id === alert.source);
    const refused = (call?.proposed_changes ?? []).filter((c) => call?.change_results?.some((r) => r.field === c.field && !r.applied));
    const fields: PlanEdit["fields"] = {};
    const done: string[] = [];
    for (const c of refused) {
      const [field, target] = c.field.split(":");
      if (field === "sessions_per_week" && typeof c.to === "number") {
        fields.sessions_per_week = c.to;
        done.push(`${c.to} sessions a week`);
      } else if (field === "session_minutes" && typeof c.to === "number") {
        fields.session_minutes = c.to;
        done.push(`${c.to}-minute sessions`);
      } else if (field === "exercise_level" && typeof c.to === "number") {
        fields.exercises = (fields.exercises ?? plan.exercises).map((e) => (e.exercise_id === target ? { ...e, level: c.to as PlanExercise["level"] } : e));
        done.push(`${exName(target)} to level ${c.to}`);
      }
    }
    return {
      draft: {
        signals: [{ kind: "event" as const, label: "Asked for a plan change", from: null, to: null, note: alert.message, worse: false }, ...painSignal].slice(0, 3),
        context: ["Outside the limits you set", ...ptContext].slice(0, 3),
        why: `${first} asked for a change the agent isn't allowed to make on its own, so it needs your OK.`,
        summary: done.length ? `Approve ${first}'s request: ${done.join(", ")}.` : `Review ${first}'s request; the assistant couldn't make it.`,
        actions: done.length
          ? [{ type: "plan_change", text: `Change the plan: ${done.join(", ")}.` }, { type: "message", text: "Your doctor approved the change; your schedule is updated." }]
          : [{ type: "agent_task", text: `Call ${first} about the request: ${alert.message}` }],
        reasoning: `The check-in assistant can only change the plan within the limits you set; this was outside them. ${call?.summary ?? ""}`.trim(),
        facts: [alert.message, ...painFacts].slice(0, 4),
        risk: "low",
        sign_off_only: done.length > 0,
      },
      edit: done.length ? { plan_id: plan.id, fields, reason: `approved request from check-in call` } : undefined,
    };
  }

  // Pain at or above the alert threshold.
  const hardest = plan?.exercises.filter((e) => e.level > 1).sort((a, b) => b.level - a.level)[0];
  const edit: PlanEdit | undefined =
    plan && hardest
      ? {
          plan_id: plan.id,
          fields: { exercises: plan.exercises.map((e) => (e === hardest ? { ...e, level: (e.level - 1) as PlanExercise["level"] } : e)) },
          reason: `pain flare (${alert.message.slice(0, 40)})`,
        }
      : undefined;
  return {
    draft: {
      signals: [...painSignal, { kind: "symptom" as const, label: "Pain flare after exercise", from: null, to: null, note: alert.message, worse: true }].slice(0, 3),
      context: ["No red flags reported", ...ptContext].slice(0, 3),
      why:
        pains.length && baseline != null
          ? `Pain went from ${first}'s usual ${baseline}/10 to ${pains.at(-1)}/10 after exercising, with no warning signs like swelling or fever. That usually means the exercises are too hard: ease one up rather than stop the program.`
          : `Pain went up after exercising, with no warning signs. That usually means the exercises are too hard: ease one up rather than stop the program.`,
      summary: hardest ? `Ease ${exName(hardest.exercise_id)} to level ${hardest.level - 1} and check in on ${first} in 2 days.` : `Keep the plan, pain advice, and check in on ${first} in 2 days.`,
      actions: [
        ...(hardest ? [{ type: "plan_change" as const, text: `Lower ${exName(hardest.exercise_id)} from level ${hardest.level} to ${hardest.level - 1}.` }] : []),
        { type: "message", text: "Ice 15 minutes after exercising and acetaminophen as needed. Tell us right away about swelling, redness, or calf pain." },
        { type: "agent_task", text: "Check-in call in 2 days; escalate if pain stays at 8 or more." },
      ],
      reasoning: `A pain flare after exercise without red flags is usually managed by easing intensity, not stopping.${lastCall ? ` Last call: ${lastCall.summary}` : ""}`,
      facts: [alert.message, ...painFacts, ...(plan ? [`Week ${programWeek(detail!) ?? "—"} of ${plan.weeks}, ${Math.round((adherenceOf(detail!).rate ?? 0) * 100)}% adherence`] : [])].slice(0, 4),
      risk: "medium",
      sign_off_only: false,
    },
    edit,
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The member's own words from an alert ("…: \"my calf is sore\""), if any.
function quoteOf(message: string): string | null {
  const m = message.match(/["“](.+?)["”]/);
  return m ? `“${m[1]}”` : null;
}

const GENERIC: Protocol = {
  why: "",
  signals: [],
  context: [],
  summary: "Review and acknowledge.",
  actions: [{ type: "note", text: "Reviewed, no action needed." }],
  reasoning: "No protocol for this item; the doctor decides.",
  facts: [],
  risk: "low",
  sign_off_only: false,
};

// ---------- chart context for Claude ----------

export function chartContext(p: ChartPatient, program: MemberDetail | null): string {
  const visit = todaySchedule([]).find((a) => a.patient_id === p.id);
  const lines = [
    `${p.age}${p.sex}, ${p.insurance}${p.language ? `, speaks ${p.language}` : ""}`,
    `Allergies: ${p.allergies.join("; ") || "none known"}`,
    `Problems: ${p.problems.map((x) => x.name).join("; ")}`,
    `Medications: ${p.meds.map((m) => `${m.name} (${m.sig})`).join("; ")}`,
    `Vitals: ${p.vitals.slice(-3).map((v) => `${v.date} BP ${v.bp}, HR ${v.hr}, ${v.weight_lb} lb`).join(" | ")}`,
    `Labs: ${p.labs.map((l) => `${l.name} ${l.value}${l.unit ? ` ${l.unit}` : ""}${l.flag ? ` (${l.flag})` : ""} ${l.date}`).join("; ")}`,
    p.flags.length ? `Flags: ${p.flags.join("; ")}` : "",
    p.social.length ? `Social: ${p.social.join("; ")}` : "",
    p.programs.length ? `Care programs: ${p.programs.map((e) => `${programInfo(e.program)?.name}: ${e.status}, ${e.progress}${e.alert ? `; ${e.alert}` : ""}`).join(" | ")}` : "",
    visit ? `On today's schedule: ${visit.time}, ${visit.type}, ${visit.reason}` : "",
    `Recent visits: ${p.encounters.slice(0, 3).map((e) => `${e.date} ${e.type} (${e.reason}): ${e.note}`).join(" | ")}`,
  ];
  if (program?.plan) {
    const plan = program.plan;
    const call = program.calls.filter((c) => c.status === "completed").at(-1);
    lines.push(
      `Knee PT trial: ${plan.status}, week ${programWeek(program) ?? "—"} of ${plan.weeks}, ${plan.sessions_per_week} sessions/week of ${plan.session_minutes} min, adherence ${Math.round((adherenceOf(program).rate ?? 0) * 100)}%`,
      `Exercises: ${plan.exercises.map((e) => `${exName(e.exercise_id)} level ${e.level}, ${e.sets}x${e.reps}`).join("; ")}`,
      `Pain (baseline ${program.member.baseline_pain}/10), recent: ${painSeries(program).slice(-6).map((x) => `${x.date} ${x.pain}`).join(", ")}`,
      `Assistant's limits: at least ${plan.adjustment_limits.min_sessions_per_week} sessions/week, level change at most ${plan.adjustment_limits.max_level_change}`,
      call ? `Last check-in call: ${call.summary}${call.change_results?.length ? ` Changes: ${call.change_results.map((r) => `${r.field} ${r.applied ? "applied" : "not applied"} (${r.note})`).join("; ")}` : ""}` : "",
    );
  }
  return lines.filter(Boolean).join("\n");
}

// ---------- drafting ----------

async function askClaude(item: InboxItem, chart: string, extra?: { instruction: string; previous: AgentDraft }): Promise<AgentDraft> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25_000);
  try {
    const res = await fetch("/api/provider/agent/draft", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: item.id, item: { kind: item.kind, program: item.program, patient: item.patient, text: item.text, when: item.when }, chart, ...extra }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new ApiError(res.status, "agent unavailable");
    return ((await res.json()) as { draft: AgentDraft }).draft;
  } finally {
    clearTimeout(timer);
  }
}

export interface DraftContext {
  patient: ChartPatient | null;
  program: MemberDetail | null;
  chart: string;
}

export async function contextFor(item: InboxItem): Promise<DraftContext> {
  const clinic = panelPatient(item.patient_id);
  if (clinic) return { patient: clinic, program: null, chart: chartContext(clinic, null) };
  try {
    const { patient, program } = await loadChart(item.patient_id);
    return { patient, program, chart: chartContext(patient, program) };
  } catch {
    return { patient: null, program: null, chart: "" };
  }
}

/** The agent's draft for an inbox item: Claude's when it answers, else the protocol draft. */
// What the inbox can change in the knee PT plan for this item, told to Claude so its draft only
// promises what approving will do.
function planChangeLine(item: InboxItem, edit: PlanEdit | undefined, protocol: Protocol): string {
  if (!item.alert) return "";
  const step = protocol.actions.find((a) => a.type === "plan_change");
  return edit && step
    ? `\nKnee PT plan change available from the inbox (use type plan_change for it, no other plan changes): ${step.text}`
    : "\nNo knee PT plan change can be made from the inbox for this item: do not draft one or promise one; an agent check-in call or a visit can review the plan instead.";
}

// Claude's plan_change step is replaced by the exact change approving applies (or dropped).
function alignPlanChange(d: AgentDraft, edit: PlanEdit | undefined, protocol: Protocol): AgentDraft["actions"] {
  const step = protocol.actions.find((a) => a.type === "plan_change");
  const rest = d.actions.filter((a) => a.type !== "plan_change");
  return edit && step && d.actions.some((a) => a.type === "plan_change") ? [step, ...rest] : rest;
}

export async function draftFor(item: InboxItem, ctx: DraftContext): Promise<InboxDraft> {
  const pt = item.alert ? ptProtocol(item.alert, ctx.program) : null;
  const protocol = pt?.draft ?? PROTOCOL[item.id] ?? GENERIC;
  const extras = { plan_edit: pt?.edit, links: protocol.links };
  if (!USE_MOCKS && ctx.chart) {
    try {
      const d = await askClaude(item, ctx.chart + planChangeLine(item, pt?.edit, protocol));
      return { ...d, source: "claude", ...extras, actions: alignPlanChange(d, pt?.edit, protocol) };
    } catch {
      // fall through to the protocol draft
    }
  }
  return { ...protocol, source: "protocol", ...extras };
}

/** Ask the agent to change a draft ("use 0.25 mg", "no lab, she was just seen"). */
export async function reviseDraft(item: InboxItem, ctx: DraftContext, previous: InboxDraft, instruction: string): Promise<InboxDraft> {
  const { source: _s, plan_edit, links, ...prev } = previous;
  void _s;
  const pt = item.alert ? ptProtocol(item.alert, ctx.program) : null;
  const protocol = pt?.draft ?? PROTOCOL[item.id] ?? GENERIC;
  const d = await askClaude(item, ctx.chart + planChangeLine(item, plan_edit, protocol), { instruction, previous: prev });
  return { ...d, source: "claude", plan_edit, links, actions: alignPlanChange(d, plan_edit, protocol) };
}

// ---------- the doctor's decisions ----------

export interface Decision {
  status: "approved" | "dismissed";
  at: string;
  item: Omit<InboxItem, "alert">; // kept so a closed knee PT alert still shows under Done
  summary: string;
  actions: { type: ActionType; text: string }[];
  note?: string;
}

const snapshot = ({ alert: _a, ...rest }: InboxItem) => (void _a, rest);

const DECISIONS_KEY = "provider.inboxDecisions";

export function decisions(): Record<string, Decision> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(DECISIONS_KEY) ?? "{}") as Record<string, Decision>;
  } catch {
    return {};
  }
}

function saveDecision(id: string, d: Decision | null) {
  const all = decisions();
  if (d) all[id] = d;
  else delete all[id];
  localStorage.setItem(DECISIONS_KEY, JSON.stringify(all));
  window.dispatchEvent(new Event("inbox-decisions"));
}

async function patchPlan(edit: PlanEdit) {
  const res = await fetch(`/api/plans/${encodeURIComponent(edit.plan_id)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...edit.fields, reason: `${edit.reason} (approved from the inbox)` }),
  });
  if (!res.ok) throw new ApiError(res.status, await res.text());
}

/**
 * Carry out an approved draft. Knee PT items change the real program record (plan edit, alert
 * resolved); the clinic's other items are demo data, so their actions are recorded here.
 */
/** Fired on the window when the doctor approves an item, so the page can show that it is done. */
export const APPROVED_EVENT = "inbox-approved";

export async function approve(item: InboxItem, draft: InboxDraft, actions: Decision["actions"]): Promise<Decision> {
  const keepsPlanChange = actions.some((a) => a.type === "plan_change");
  if (item.alert && !USE_MOCKS) {
    if (draft.plan_edit && keepsPlanChange) await patchPlan(draft.plan_edit);
    await setAlertStatus(item.alert.id, "resolved");
  }
  const d: Decision = { status: "approved", at: new Date().toISOString(), item: snapshot(item), summary: draft.summary, actions };
  saveDecision(item.id, d);
  saveEdit(`${item.id}|${item.text}`, null);
  window.dispatchEvent(new CustomEvent(APPROVED_EVENT, { detail: { patient: item.patient, count: actions.length } }));
  return d;
}

export async function dismiss(item: InboxItem, draft: InboxDraft | null): Promise<void> {
  if (item.alert && !USE_MOCKS) await setAlertStatus(item.alert.id, "acknowledged");
  saveDecision(item.id, { status: "dismissed", at: new Date().toISOString(), item: snapshot(item), summary: draft?.summary ?? "", actions: [] });
}

/** Put a clinic item back in the queue (knee PT alerts stay closed in the backend). */
export function reopen(id: string) {
  saveDecision(id, null);
}

// ---------- shared cache, so Today and the Inbox draft each item once per page load ----------

export interface Drafted {
  ctx: DraftContext;
  draft: InboxDraft;
}

const drafted = new Map<string, Promise<Drafted>>();

// A draft the doctor edited or had revised, kept for the browser session so they survive leaving the item or reloading.
const EDITS_KEY = "inbox-edited-drafts";
function edits(): Record<string, InboxDraft> {
  try {
    return JSON.parse(sessionStorage.getItem(EDITS_KEY) ?? "{}");
  } catch {
    return {};
  }
}
function saveEdit(key: string, draft: InboxDraft | null) {
  try {
    const all = edits();
    if (draft) all[key] = draft;
    else delete all[key];
    sessionStorage.setItem(EDITS_KEY, JSON.stringify(all));
  } catch {}
}

export function cachedDraft(item: InboxItem): Promise<Drafted> {
  const key = `${item.id}|${item.text}`;
  let p = drafted.get(key);
  if (!p) {
    p = contextFor(item).then(async (ctx) => {
      const draft = await draftFor(item, ctx);
      const edited = edits()[key];
      // An edited draft is kept only while the plan change it would apply is still the one proposed now.
      const current = edited && JSON.stringify(edited.plan_edit) === JSON.stringify(draft.plan_edit);
      return { ctx, draft: current ? edited : draft };
    });
    drafted.set(key, p);
  }
  return p;
}

export function setCachedDraft(item: InboxItem, value: Drafted) {
  saveEdit(`${item.id}|${item.text}`, value.draft);
  drafted.set(`${item.id}|${item.text}`, Promise.resolve(value));
}

export function subscribeDecisions(cb: () => void) {
  window.addEventListener("inbox-decisions", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("inbox-decisions", cb);
    window.removeEventListener("storage", cb);
  };
}
export const decisionsSnapshot = () => localStorage.getItem(DECISIONS_KEY) ?? "{}";
