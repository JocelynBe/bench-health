"use client";

import { use } from "react";
import { useHome } from "../../_lib/useHome";
import { dayName, niceTime } from "../../_lib/dates";
import { BackLink, Loading, PrimaryButton, Problem } from "../../_components/ui";
import { Steps } from "../../_components/Steps";
import { Buddy } from "../../_components/Buddy";
import { ProgressBody, newMilestone } from "../../_components/ProgressBody";

// Step 4 of a session day (SPEC 5.2): a short celebration, then the progress cards.
export default function Done({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const home = `/m/${encodeURIComponent(token)}`;
  const { state, reload } = useHome(token);

  if (state.kind === "loading") return <Loading />;
  if (state.kind !== "ready") return <Problem badLink={state.kind === "bad_link"} onRetry={reload} />;
  const h = state.home;
  const ms = newMilestone(h);
  const Ms = ms?.icon;

  return (
    <div className="flex flex-col">
      <BackLink href={home} />
      <div className="mt-8 max-w-3xl">
        <Steps current={4} allDone />
      </div>

      <section className="card celebrate relative mt-10 flex flex-col gap-8 overflow-hidden p-8 sm:p-10 md:flex-row md:items-center" aria-labelledby="done-h">
        <div className="relative mx-auto shrink-0 md:mx-0" aria-hidden>
          <span className="absolute -left-3 top-4 size-6 rounded-full bg-(--p-band)" />
          <span className="absolute -right-2 top-0 size-4 rounded-full bg-(--p-lav)" />
          <span className="absolute -right-5 bottom-8 size-7 rounded-full bg-(--p-band-soft)" />
          <span className="absolute bottom-0 left-2 size-3 rounded-full bg-(--p-lav)" />
          <Buddy pain={0} className="celebrate-face w-44 sm:w-52" />
        </div>
        <div className="flex-1">
          <h1 id="done-h" className="text-[44px] leading-[1.04] sm:text-[56px]">
            Well done, {h.first_name}!
          </h1>
          <p className="mt-4 text-[20px]">
            That&apos;s <strong className="font-semibold">{h.sessions_done} sessions</strong> done
            {h.streak >= 2 ? `, and ${h.streak} days in a row.` : "."}
          </p>
          {ms && Ms && (
            <p className="mt-4 inline-flex items-center gap-3 rounded-full bg-(--p-band-soft) py-2 pl-2 pr-5 text-[18px] font-semibold">
              <span className="flex size-10 items-center justify-center rounded-full bg-(--p-surface)">
                <Ms size={22} weight="duotone" aria-hidden />
              </span>
              New milestone: {ms.label.toLowerCase()}
            </p>
          )}
          {h.next_session && (
            <p className="mt-4 text-[18px] text-(--p-muted)">
              See you {dayName(h.next_session.date, h.today)} at {niceTime(h.preferred_time)}.
            </p>
          )}
        </div>
      </section>

      <h2 className="mb-6 mt-14 text-[34px] leading-tight">Your progress</h2>
      <ProgressBody h={h} />

      <div className="mt-10">
        <PrimaryButton href={home}>Back to home</PrimaryButton>
      </div>
    </div>
  );
}
