"use client";

// The progress cards, shared by "Your progress" and step 4 of a session day:
// knee bend leads, then this week and pain, then milestones.
import { ArrowRight, Medal, Mountains, Plant, Star, type Icon } from "@phosphor-icons/react";
import type { MeResponse } from "../_lib/api";
import { Buddy } from "./Buddy";
import { Goniometer } from "./Goniometer";
import { WeekStrip } from "./WeekStrip";

export const MILESTONES: { id: string; icon: Icon; label: string; earned: (h: MeResponse) => boolean; at?: (h: MeResponse) => number }[] = [
  { id: "first", icon: Plant, label: "First session", earned: (h) => h.sessions_done >= 1, at: () => 1 },
  { id: "week", icon: Star, label: "First full week", earned: (h) => (h.program?.week ?? 0) >= 2 || h.program?.status === "completed" },
  { id: "ten", icon: Medal, label: "10 sessions", earned: (h) => h.sessions_done >= 10, at: () => 10 },
  { id: "half", icon: Mountains, label: "Halfway there", earned: (h) => h.sessions_total > 0 && h.sessions_done >= h.sessions_total / 2, at: (h) => Math.ceil(h.sessions_total / 2) },
];

/** A milestone reached by the session just done, if any. */
export function newMilestone(h: MeResponse) {
  return MILESTONES.find((m) => m.at && m.at(h) === h.sessions_done && m.earned(h)) ?? null;
}

export function ProgressBody({ h }: { h: MeResponse }) {
  const bend = h.knee_bend;
  const painDrop = h.pain.latest != null ? h.pain.baseline - h.pain.latest : 0;
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-8">
        {bend ? (
          <section className="card p-8 sm:p-10" aria-labelledby="bend-h">
            <h2 id="bend-h" className="text-[30px] leading-tight">
              How far your knee bends
            </h2>
            <Goniometer start={bend.first} latest={bend.latest} className="mt-6 w-full max-w-[500px]" />
            <p className="serif mt-4 text-[72px] leading-none">{bend.latest}°</p>
            <p className="mt-3 max-w-[44ch] text-[18px] text-(--p-muted)">
              {bend.gain > 0
                ? `Up ${bend.gain}° from ${bend.first}° at the start. Bending further makes stairs and getting up from a chair easier.`
                : `About the same as the ${bend.first}° you started at. It often takes a few weeks to change.`}
            </p>
          </section>
        ) : (
          <section className="card p-8 sm:p-10">
            <h2 className="text-[30px] leading-tight">How far your knee bends</h2>
            <p className="mt-3 max-w-[44ch] text-(--p-muted)">The camera measures this during your exercises. It shows here after your first session.</p>
          </section>
        )}

        <div className="flex flex-col gap-6 lg:gap-8">
          {h.week.length > 0 && (
            <section className="card p-7 sm:p-8" aria-labelledby="week-h">
              <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                <h2 id="week-h" className="text-[26px] leading-tight">
                  This week
                </h2>
                {h.streak >= 2 && <p className="rounded-full bg-(--p-band-soft) px-4 py-1 text-[16px] font-semibold">{h.streak} days in a row</p>}
              </div>
              <WeekStrip week={h.week} today={h.today} />
              <p className="mt-5 text-[17px]">
                You&apos;ve done <strong className="font-semibold">{h.sessions_done} sessions</strong> so far.
              </p>
            </section>
          )}

          {h.pain.latest != null && (
            <section className="card p-7 sm:p-8" aria-labelledby="pain-h">
              <h2 id="pain-h" className="text-[26px] leading-tight">
                Knee pain
              </h2>
              <div className="mt-5 flex items-end gap-6">
                <PainPoint label="At the start" pain={h.pain.baseline} muted />
                <ArrowRight size={32} weight="bold" aria-hidden className="mb-2 shrink-0 text-(--p-muted)" />
                <PainPoint label="Lately" pain={h.pain.latest} />
              </div>
              <p className="mt-5 text-[18px]">
                {painDrop >= 1
                  ? "Your pain is going down."
                  : painDrop <= -2
                    ? "Your pain is higher than at the start. If it keeps hurting, use “I need help” on the home page."
                    : "Your pain is about the same. Keep going: it often eases after a few weeks."}
              </p>
            </section>
          )}
        </div>
      </div>

      <section className="card mt-6 p-7 sm:p-9 lg:mt-8" aria-labelledby="ms-h">
        <h2 id="ms-h" className="text-[26px] leading-tight">
          Milestones
        </h2>
        <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {MILESTONES.map((m) => {
            const got = m.earned(h);
            const Ico = m.icon;
            return (
              <li
                key={m.id}
                className={`flex min-h-[132px] flex-col justify-between rounded-[20px] p-5 ${
                  got ? "bg-(--p-band-soft) text-(--p-ink)" : "border-2 border-dashed border-(--p-line) text-(--p-muted)"
                }`}
              >
                <Ico size={36} weight={got ? "duotone" : "regular"} aria-hidden />
                <span className="text-[16px] font-semibold leading-tight">
                  {m.label}
                  <span className="sr-only">{got ? ", reached" : ", not yet"}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function PainPoint({ label, pain, muted }: { label: string; pain: number; muted?: boolean }) {
  return (
    <div>
      <p className="text-[16px] text-(--p-muted)">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        <Buddy pain={pain} className={`w-12 ${muted ? "opacity-60" : ""}`} />
        <span className="serif text-[40px] leading-none">{pain}</span>
        <span className="self-end pb-1 text-[16px] text-(--p-muted)">of 10</span>
      </div>
    </div>
  );
}
