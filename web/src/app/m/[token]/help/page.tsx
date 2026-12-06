"use client";

import { use, useState } from "react";
import { Barbell, CalendarDots, PhoneCall, Question, SmileyNervous, type Icon } from "@phosphor-icons/react";
import { BadLink, postHelp, type HelpReason } from "../../_lib/api";
import { BackLink, EmergencyNote, PrimaryButton, Problem, Row } from "../../_components/ui";

const OPTIONS: { reason: HelpReason; icon: Icon; label: string }[] = [
  { reason: "pain", icon: SmileyNervous, label: "It hurts too much" },
  { reason: "too_hard", icon: Barbell, label: "The exercises are too hard" },
  { reason: "schedule", icon: CalendarDots, label: "I want to change my schedule" },
  { reason: "question", icon: Question, label: "I have a question" },
];

// "I need help": SPEC 5.2. Each choice creates a help request; the backend queues an
// outreach call (D) and, for "It hurts too much", also alerts the provider.
export default function Help({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const home = `/m/${encodeURIComponent(token)}`;
  const [sending, setSending] = useState<HelpReason | null>(null);
  const [failed, setFailed] = useState(false);
  const [badLink, setBadLink] = useState(false);
  const [done, setDone] = useState<{ reason: HelpReason; notified: boolean } | null>(null);

  async function ask(reason: HelpReason) {
    setSending(reason);
    setFailed(false);
    try {
      await postHelp(token, reason); // queues the call; for "pain" the backend also alerts the care team
      setDone({ reason, notified: reason === "pain" });
    } catch (e) {
      if (e instanceof BadLink) setBadLink(true);
      else setFailed(true);
    } finally {
      setSending(null);
    }
  }

  if (badLink) return <Problem badLink />;

  if (done) {
    return (
      <div className="card mt-6 flex max-w-2xl flex-col items-start gap-5 p-8 sm:p-10 lg:mt-10">
        <span className="flex size-16 items-center justify-center rounded-full bg-(--p-lav-soft)">
          <PhoneCall size={32} weight="duotone" aria-hidden />
        </span>
        <h1 className="text-[36px] leading-[1.1] sm:text-[42px]">We&apos;ll call you in a few minutes.</h1>
        <p className="text-[18px] text-(--p-muted)">
          Keep your phone nearby. An automated assistant from your doctor&apos;s office will call to talk it through.
          {done.notified && " Your care team has been told too."}
        </p>
        {done.reason === "pain" && <EmergencyNote />}
        <div className="mt-2">
          <PrimaryButton href={home}>Back to home</PrimaryButton>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <BackLink href={home} />
      <h1 className="mt-6 text-[44px] leading-[1.04] sm:text-[52px]">What do you need help with?</h1>
      <p className="mt-3 text-[19px] text-(--p-muted)">Pick one. We&apos;ll call you to sort it out.</p>

      <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-8">
        <div className="card flex flex-col gap-1 p-3">
          {OPTIONS.map((o) => (
            <Row key={o.reason} onClick={() => ask(o.reason)} disabled={sending != null} icon={o.icon} label={sending === o.reason ? "Sending" : o.label} />
          ))}
        </div>
        <div className="flex flex-col gap-4">
          {failed && <p className="text-[16px] font-semibold text-(--p-alert)">That didn&apos;t send. Check your internet connection, then pick again.</p>}
          <EmergencyNote />
        </div>
      </div>
    </div>
  );
}
