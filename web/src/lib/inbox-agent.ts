// Inbox agent: drafts the next step for one item in the doctor's inbox (a result, refill,
// message, form or care-program alert). It only drafts: nothing happens until the doctor
// approves in the provider app. Used by POST /api/provider/agent/draft.
import { z } from "zod";
import { structured } from "./agent-call";

export const ACTION_TYPES = ["rx", "order", "message", "agent_task", "referral", "schedule", "note", "plan_change"] as const;

export const SignalSchema = z.object({
  kind: z.enum(["change", "symptom", "event"]).describe("change = a measured value that moved (vital, lab, score); symptom = something the patient reports; event = something that happened (a fall, a request, a result)"),
  label: z.string().describe("What it is, 1–5 words: 'Weight', 'Potassium', 'Short of breath on stairs', 'Fall in the bathroom'"),
  from: z.string().nullable().describe("Previous value with unit, for a change; null otherwise"),
  to: z.string().nullable().describe("Current value with unit, for a change; null otherwise"),
  note: z.string().nullable().describe("A few words on size and the limit or goal it crossed: '+4.6 lb in 3 days · plan says act at +3 lb', 'goal 2–3'; or null"),
  worse: z.boolean().describe("True when this is bad news for the patient"),
});
export type Signal = z.infer<typeof SignalSchema>;

export const DraftSchema = z.object({
  signals: z.array(SignalSchema).describe("1 to 3 things that changed and triggered this item, most important first, copied from the chart"),
  why: z.string().describe("One or two plain-language sentences anyone could follow (no jargon, no abbreviations): what the change means in the body, why it is risky for THIS patient, and what the recommendation prevents. E.g. 'Sudden weight gain in heart failure is fluid building up. He was hospitalized for this 5 weeks ago; an extra water pill today usually keeps him out of the hospital.'"),
  context: z.array(z.string()).describe("1 to 3 comorbidities, medications or circumstances that make the signals matter or change the answer, 2–6 words each, e.g. 'HFrEF, EF 30%'"),
  summary: z.string().describe("The recommended next step in one short sentence, imperative, for the doctor"),
  actions: z
    .array(
      z.object({
        type: z.enum(ACTION_TYPES),
        text: z.string().describe("What will be done, specific (drug, dose, timing, who); one sentence"),
      }),
    )
    .describe("1 to 4 concrete actions that approving would carry out"),
  reasoning: z.string().describe("Why, in two sentences at most, citing the chart"),
  facts: z.array(z.string()).describe("2 to 5 short chart facts the draft relies on, copied from the chart given"),
  risk: z.enum(["low", "medium", "high"]).describe("Clinical risk of the situation: high = needs action today"),
  sign_off_only: z.boolean().describe("True when the doctor only needs to sign off (routine, nothing to decide)"),
});
export type AgentDraft = z.infer<typeof DraftSchema>;
export type ActionType = (typeof ACTION_TYPES)[number];

export interface DraftRequest {
  key: string; // the inbox item id, for the cache
  item: { kind: string; program?: string; patient: string; text: string; when: string };
  chart: string; // the patient's chart, as plain lines
  instruction?: string; // the doctor's request to change the previous draft
  previous?: AgentDraft;
}

const SYSTEM = `You are the inbox assistant in a primary care doctor's EHR. For one inbox item, draft the next step the doctor would most likely take, so they can approve it with one click.

Rules:
- Use only facts in the chart given. Never invent results, doses or history. If something needed is missing, make getting it an action.
- Follow standard primary care practice and the patient's own action plans in the chart. Be conservative with older and frail patients (falls, kidney function, drug interactions, Beers list).
- Check the chart for things that change the answer: allergies, kidney function, interacting drugs, a visit today, a refill already sent, a related item.
- Actions are concrete and small: a prescription with dose, an order, a patient message, an agent task, a referral, scheduling. Plan changes to the knee PT program only lower intensity or follow what the patient asked.
- If urgent symptoms (chest pain, shortness of breath at rest, possible clot, stroke signs, bleeding), the first action routes to same-day care.
- Lead with what changed (signals: before → now, with units, and the limit or goal it crossed) and the few chart facts that make it matter (context). Then "why": the case in plain words, so that someone with no medical training understands why this matters today.
- The practice has no nurses, care managers, pharmacists or other staff: the doctor and the care agent are the whole team. Anything the doctor doesn't have to do personally (calls to the patient or family, symptom screening by phone, follow-up check-ins, scheduling, reminders, chasing results, paperwork) is an agent_task done by the care agent. Never mention a nurse or other staff.
- The doctor is busy: short plain sentences, no preamble.`;

export async function draftNextStep(req: DraftRequest): Promise<AgentDraft> {
  const revise = req.instruction && req.previous ? `\n\nYour previous draft:\n${JSON.stringify(req.previous)}\n\nThe doctor asks: ${req.instruction}\nRevise the draft.` : "";
  const draft = await structured({
    schema: DraftSchema,
    system: SYSTEM,
    user: `Inbox item (${req.item.program ?? req.item.kind}, ${req.item.when}): ${req.item.text}\n\nChart for ${req.item.patient}:\n${req.chart}${revise}`,
    cacheKey: JSON.stringify(["draft", req.key, req.item.text, req.instruction ?? "", req.instruction ? req.previous : null, req.chart]),
  });
  return { ...draft, actions: draft.actions.slice(0, 4), facts: draft.facts.slice(0, 5), signals: draft.signals.slice(0, 3), context: draft.context.slice(0, 3) };
}

// ---------- questions about a recommendation (POST /api/provider/agent/ask) ----------

export const AnswerSchema = z.object({
  answer: z.string().describe("The answer in one to three short spoken sentences, citing the chart"),
});

export interface AskRequest {
  key: string; // the case id, for the cache
  question: string;
  context: string; // the case briefing: situation, chart, current recommendation
}

const ASK_SYSTEM = `You are the care agent in a primary care doctor's EHR. The doctor is reviewing one case with your recommendation and asks you a question about it, out loud.

Rules:
- Answer from the case briefing only. Never invent results, doses or history; if the chart doesn't say, say so and suggest how to find out.
- Be direct and brief: one to three short sentences, as you would say them aloud. No preamble, no lists.
- If the question implies the doctor wants a different plan, answer it, then say they can tell you what to change.`;

export async function answerQuestion(req: AskRequest): Promise<string> {
  const { answer } = await structured({
    schema: AnswerSchema,
    system: ASK_SYSTEM,
    user: `Case briefing:\n${req.context}\n\nThe doctor asks: ${req.question}`,
    cacheKey: JSON.stringify(["ask", req.key, req.question, req.context]),
    maxTokens: 600,
  });
  return answer;
}
