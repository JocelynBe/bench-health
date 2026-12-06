// Pre-visit brief: what the doctor should know in the 30 seconds before walking into the room,
// and the orders worth having ready to sign. Used by POST /api/provider/agent/brief. It only
// prepares: queued orders still need the doctor's signature.
import { z } from "zod";
import { structured } from "./agent-call";
import { ACTION_TYPES } from "./inbox-agent";

export const BriefSchema = z.object({
  headline: z.string().describe("The one thing to know walking in, at most 15 words"),
  since_last: z.array(z.string()).describe("1 to 3 things that changed since the last visit (results, events, program updates, inbox items), each at most 12 words"),
  agenda: z.array(z.string()).describe("2 to 4 things to cover in this visit, most important first, each at most 10 words"),
  watch_outs: z.array(z.string()).describe("0 to 3 things that change how to run the visit (hearing, interpreter, cognition, caregiver, allergies that matter today), each at most 8 words"),
  ready_to_sign: z
    .array(z.object({ type: z.enum(ACTION_TYPES), text: z.string().describe("The order, referral or Rx, specific, at most 14 words") }))
    .describe("0 to 3 orders, referrals or prescriptions the chart says are due or likely today, queued for the doctor to sign during the visit"),
  facts: z.array(z.string()).describe("2 to 3 chart facts the brief relies on most, each at most 8 words"),
});
export type VisitBrief = z.infer<typeof BriefSchema>;

export interface BriefRequest {
  key: string; // patient id + appointment time, for the cache
  appointment: { time: string; type: string; reason: string; patient: string };
  chart: string;
  open_items: string[]; // the patient's open inbox items
}

const SYSTEM = `You prepare a primary care doctor for the next visit. Write a pre-visit brief they can read in 30 seconds before walking into the room.

Rules:
- Use only facts in the chart and open inbox items given. Never invent results, history or doses.
- Lead with what matters today: the visit reason, anything new or abnormal since the last visit, open inbox items for this patient, care program alerts, overdue follow-ups or screenings.
- Older patients: note falls, cognition, hearing, vision, caregivers, polypharmacy (Beers list) when the chart shows them.
- ready_to_sign holds only orders the chart supports (due labs, a referral already discussed, a refill). If the patient has knee osteoarthritis and isn't in the knee PT trial, enrollment in the knee PT trial is a referral.
- The practice has no nurses or other staff: the doctor and the care agent are the whole team. Follow-up calls, reminders and scheduling are agent_task items done by the care agent. Never mention a nurse or other staff.
- It is read in 30 seconds: short phrases, no dates unless they matter, no preamble.`;

export async function prepareBrief(req: BriefRequest): Promise<VisitBrief> {
  const brief = await structured({
    schema: BriefSchema,
    system: SYSTEM,
    user: `Visit: ${req.appointment.time}, ${req.appointment.type}: ${req.appointment.reason}\nPatient: ${req.appointment.patient}\n\nOpen inbox items:\n${req.open_items.length ? req.open_items.map((i) => `- ${i}`).join("\n") : "(none)"}\n\nChart:\n${req.chart}`,
    cacheKey: JSON.stringify(["brief", req.key, req.chart, req.open_items]),
  });
  return {
    ...brief,
    since_last: brief.since_last.slice(0, 3),
    agenda: brief.agenda.slice(0, 4),
    watch_outs: brief.watch_outs.slice(0, 3),
    ready_to_sign: brief.ready_to_sign.slice(0, 3),
    facts: brief.facts.slice(0, 3),
  };
}
