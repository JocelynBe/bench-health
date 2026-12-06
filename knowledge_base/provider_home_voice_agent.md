# Provider home: case queue and the voice agent slot

Decided December 5, 2026 (Atin).

The provider app has three columns: navigation on the left, the case queue in the middle, and the care agent on the right. The care agent stays visible on every provider page.

**Middle: the queue as an accordion.** One case is open at a time and shows:

1. **What changed:** one to three signals, such as "Weight 186.2 → 189.6 lb, +3.4 lb in 2 days" or "Reports: short of breath on stairs".
2. **Why it matters:** one to three comorbidities or circumstances, shown as chips (for example "HFrEF, EF 30%" or "CKD 3b").
3. **Recommend:** one sentence, a few concrete steps, and Approve / Disagree. The reasoning is hidden behind "Why?".
4. **Chart:** folded into one line; it expands to problems, meds, vitals, labs, the knee PT plan and the last visit.

Signals and context are part of the inbox draft (`signals`, `context` in `AgentDraft`, `web/src/lib/inbox-agent.ts`). Claude fills them in; the clinic protocol drafts in `_lib/agent.ts` carry them too. Code: `web/src/app/provider/_components/TodayView.tsx` and `CaseCard.tsx`.

**Right: the care agent.** An ElevenLabs agent that operates the page for the doctor, by voice or typed chat (`web/src/components/ui-agent/AgentPanel.tsx`). It reads the open case from the page and clicks, types and navigates with its own pointer, so it needs no per-case wiring. It replaced the typed placeholder `VoicePanel.tsx` (Jocelyn, December 5, 2026).

**Not used by the page agent:** the case contract in `web/src/app/provider/_lib/focus.ts`:

- `useFocus().focus.context` is a plain-text briefing for the agent's prompt.
- `focus.actions` has `agree`, `disagree`, `adjust`, `ask` and `next`. Each returns a sentence to speak back.
- `say()` adds lines to the shared transcript the panel shows.

`CaseCard.tsx` still publishes the open case there, but nothing reads it now: `adjust` and `ask` have no caller, and the transcript from `say()` is not shown.

Questions go to `POST /api/provider/agent/ask` (SPEC 7.3), which answers from that same briefing.
