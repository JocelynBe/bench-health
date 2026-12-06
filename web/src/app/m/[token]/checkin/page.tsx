"use client";

import { use, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Armchair, PersonSimpleWalk, Stairs, type Icon } from "@phosphor-icons/react";
import { postCheckin, type Effort, type Mobility } from "../../_lib/api";
import { BackLink, EmergencyNote, PrimaryButton, SecondaryButton, focus } from "../../_components/ui";
import { Steps } from "../../_components/Steps";
import { Buddy } from "../../_components/Buddy";
import { painWords } from "../../_components/painScale";

const MOVES: { key: keyof Mobility; icon: Icon; label: string }[] = [
  { key: "stairs", icon: Stairs, label: "Going up or down stairs" },
  { key: "chair", icon: Armchair, label: "Getting up from a chair" },
  { key: "walking", icon: PersonSimpleWalk, label: "Walking" },
];
const EFFORTS: { value: Effort; label: string }[] = [
  { value: "easy", label: "Easy" },
  { value: "a_bit_hard", label: "A bit hard" },
  { value: "very_hard", label: "Very hard" },
];

// Check-in: step 3 of a session day (SPEC 5.2), or on its own from the home page.
// One question per screen: pain, then three everyday movements, then an optional note.
// After a session, ?session= ties it to that session: its pain is the session's pain_after (SPEC 7.2).
// Severe pain or a red flag shows "your care team will hear about this" and the 911 line (SPEC 6.2).
export default function Checkin({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const sessionId = useSearchParams().get("session") ?? undefined;
  const router = useRouter();
  const home = `/m/${encodeURIComponent(token)}`;
  const [q, setQ] = useState<1 | 2 | 3>(1);
  const [pain, setPain] = useState<number | null>(null);
  const [mobility, setMobility] = useState<Partial<Mobility>>({});
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<"saved" | "urgent" | null>(null);
  const mobilityDone = MOVES.every((m) => mobility[m.key]);

  async function send() {
    if (pain == null) return;
    setSending(true);
    setFailed(false);
    try {
      const r = await postCheckin(token, { pain, note: note.trim(), session_id: sessionId, mobility: mobilityDone ? (mobility as Mobility) : undefined });
      if (!r.urgent && sessionId) return router.push(`${home}/done`);
      setResult(r.urgent ? "urgent" : "saved");
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }

  if (result) {
    const urgent = result === "urgent";
    return (
      <div className="flex flex-col">
        <div className="card mt-6 flex max-w-2xl flex-col items-start gap-5 p-8 sm:p-10 lg:mt-10">
          <Buddy pain={urgent ? 7 : 1} className="w-28" />
          <h1 className="text-[36px] leading-[1.1] sm:text-[42px]">{urgent ? "Your care team will hear about this." : "Saved. Thank you."}</h1>
          <p className="text-[18px] text-(--p-muted)">
            {urgent
              ? "We've sent your answers to your care team. Someone will be in touch with you soon. Please don't do more exercises today."
              : "Your care team can see how your knee felt today."}
          </p>
          {urgent && <EmergencyNote />}
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <PrimaryButton href={home}>Back to home</PrimaryButton>
            {urgent && sessionId && <SecondaryButton href={`${home}/progress`}>See your progress</SecondaryButton>}
          </div>
        </div>
      </div>
    );
  }

  const nav = (canGo: boolean, last = false) => (
    <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
      {last ? (
        <PrimaryButton onClick={send} disabled={!canGo || sending}>
          {sending ? "Sending" : "Send my answers"}
        </PrimaryButton>
      ) : (
        <PrimaryButton onClick={() => setQ((n) => (n + 1) as 2 | 3)} disabled={!canGo}>
          Continue
        </PrimaryButton>
      )}
      {q > 1 && (
        <button type="button" onClick={() => setQ((n) => (n - 1) as 1 | 2)} className={`${focus} min-h-14 rounded-full px-4 text-[17px] font-semibold text-(--p-muted) hover:text-(--p-ink)`}>
          Back to the last question
        </button>
      )}
      <p className="text-[16px] text-(--p-muted) sm:ml-auto">Question {q} of 3</p>
    </div>
  );

  return (
    <div className="flex flex-col">
      <BackLink href={home} />
      {sessionId && (
        <div className="mt-8 max-w-3xl">
          <Steps current={3} />
        </div>
      )}

      {q === 1 && (
        <>
          <h1 className="mt-10 max-w-[22ch] text-[44px] leading-[1.04] sm:text-[52px]">How does your knee feel right now?</h1>
          <p className="mt-3 text-[19px] text-(--p-muted)">Pick a number. 0 means no pain, 10 means the worst pain you can imagine.</p>
          <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8">
            <section className="card flex flex-col items-center justify-center px-8 py-10 text-center lg:min-h-[400px]" aria-live="polite">
              <Buddy pain={pain} className="w-52 sm:w-60" />
              {pain != null ? (
                <>
                  <p className="serif mt-6 text-[34px] leading-tight">{painWords(pain)}</p>
                  <p className="mt-1 text-[18px] text-(--p-muted)">{pain} out of 10</p>
                </>
              ) : (
                <p className="mt-6 text-[19px] text-(--p-muted)">Tap the number that fits best.</p>
              )}
            </section>
            <div className="card flex flex-col p-7 sm:p-9">
              <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-6" role="radiogroup" aria-label="Pain from 0 to 10">
                {Array.from({ length: 11 }, (_, n) => {
                  const selected = pain === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`${n}: ${painWords(n)}`}
                      onClick={() => setPain(n)}
                      className={`press ${focus} serif flex min-h-[68px] items-center justify-center rounded-full text-[28px] ${
                        selected ? "bg-(--p-ink) text-(--p-on-primary) shadow-(--p-shadow-sm)" : "bg-(--p-sunk) hover:bg-(--p-lav-soft)"
                      } ${n === 10 ? "col-span-2" : ""}`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex justify-between px-1 text-[16px] text-(--p-muted)" aria-hidden>
                <span>0 is no pain</span>
                <span>10 is the worst</span>
              </div>
              <div className="mt-auto">{nav(pain != null)}</div>
            </div>
          </div>
        </>
      )}

      {q === 2 && (
        <>
          <h1 className="mt-10 max-w-[24ch] text-[44px] leading-[1.04] sm:text-[52px]">How hard were these today?</h1>
          <p className="mt-3 text-[19px] text-(--p-muted)">If you haven&apos;t done one today, think about the last time you did.</p>
          <div className="card mt-10 flex flex-col p-4 sm:p-6">
            {MOVES.map((m, i) => {
              const Ico = m.icon;
              return (
                <fieldset key={m.key} className={`flex flex-col gap-4 p-3 py-5 lg:flex-row lg:items-center ${i > 0 ? "border-t border-(--p-line)" : ""}`}>
                  <legend className="sr-only">{m.label}</legend>
                  <span className="flex flex-1 items-center gap-4" aria-hidden>
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-(--p-lav-soft)">
                      <Ico size={26} weight="duotone" />
                    </span>
                    <span className="text-[20px] font-semibold leading-tight">{m.label}</span>
                  </span>
                  <span className="grid grid-cols-3 gap-2 lg:w-[480px]" role="radiogroup" aria-label={m.label}>
                    {EFFORTS.map((e) => {
                      const on = mobility[m.key] === e.value;
                      return (
                        <button
                          key={e.value}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => setMobility((x) => ({ ...x, [m.key]: e.value }))}
                          className={`press ${focus} min-h-[60px] rounded-full px-3 text-[17px] font-semibold ${
                            on ? "bg-(--p-ink) text-(--p-on-primary) shadow-(--p-shadow-sm)" : "bg-(--p-sunk) hover:bg-(--p-lav-soft)"
                          }`}
                        >
                          {e.label}
                        </button>
                      );
                    })}
                  </span>
                </fieldset>
              );
            })}
          </div>
          {nav(mobilityDone)}
        </>
      )}

      {q === 3 && (
        <>
          <h1 className="mt-10 max-w-[24ch] text-[44px] leading-[1.04] sm:text-[52px]">Anything else you want us to know?</h1>
          <p className="mt-3 text-[19px] text-(--p-muted)">This is optional. Leave it empty if there&apos;s nothing to add.</p>
          <div className="card mt-10 max-w-3xl p-7 sm:p-9">
            <label htmlFor="note" className="sr-only">
              Anything else you want us to know? (optional)
            </label>
            <textarea
              id="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder="For example: the stairs were hard today."
              className="w-full rounded-[20px] border-2 border-transparent bg-(--p-sunk) p-4 text-[18px] text-(--p-ink) placeholder:text-(--p-muted) focus:border-(--p-focus) focus:bg-(--p-surface) focus:outline-none"
            />
            {failed && <p className="mt-5 text-[16px] font-semibold text-(--p-alert)">Your answers didn&apos;t send. Check your internet connection, then send them again.</p>}
            {nav(true, true)}
          </div>
        </>
      )}
    </div>
  );
}
