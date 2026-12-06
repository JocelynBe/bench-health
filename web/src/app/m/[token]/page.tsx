"use client";

import { use } from "react";
import Link from "next/link";
import { CaretRight, CheckCircle, Footprints, Lifebuoy, Play, Trophy } from "@phosphor-icons/react";
import type { MeResponse } from "../_lib/api";
import { dayName, greeting, niceTime } from "../_lib/dates";
import { needsFor } from "../_lib/prep";
import { useHome } from "../_lib/useHome";
import { Loading, PrimaryButton, Problem, focus } from "../_components/ui";
import { Steps } from "../_components/Steps";
import { Buddy } from "../_components/Buddy";

// Member home: SPEC 5.2. A session day is four steps (get ready, exercises, check in, progress).
// This page is step 1: short, one column on every screen, everything needed to start and nothing else.
// Coming back later the same day shows the step the member stopped at.
export default function MemberHome({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const { state, reload } = useHome(token);

  if (state.kind === "loading") return <Loading />;
  if (state.kind !== "ready") return <Problem badLink={state.kind === "bad_link"} onRetry={reload} />;

  const h = state.home;
  const base = `/m/${encodeURIComponent(token)}`;
  const s = h.today_session;
  const active = h.program?.status === "active";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col pt-2 lg:pt-0">
      <header>
        <p className="text-[17px] text-(--p-muted)">{new Date(`${h.today}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
        <h1 className="mt-1 text-[38px] leading-[1.05] sm:text-[44px]">
          {greeting(new Date())}, {h.first_name}.
        </h1>
      </header>

      {active && s && (
        <div className="mt-6 sm:mt-8">
          <Steps current={s.status === "completed" ? (s.checked_in ? 4 : 3) : s.status === "in_progress" ? 2 : 1} allDone={s.status === "completed" && s.checked_in} />
        </div>
      )}

      <div className="mt-6 sm:mt-8">{active && s && s.status !== "completed" ? <GetReady h={h} link={s.link} started={s.status === "in_progress"} /> : <Today h={h} base={base} />}</div>

      <nav className="mt-6 grid grid-cols-2 gap-3" aria-label="More">
        <MoreLink href={`${base}/progress`} icon={Footprints} label="My progress" />
        <MoreLink href={`${base}/help`} icon={Lifebuoy} label="I need help" />
      </nav>
    </div>
  );
}

function MoreLink({ href, icon: Ico, label }: { href: string; icon: typeof Footprints; label: string }) {
  return (
    <Link href={href} className={`press ${focus} flex min-h-[64px] items-center gap-2.5 whitespace-nowrap rounded-full bg-(--p-surface) px-3 text-[17px] font-semibold shadow-(--p-shadow-sm) hover:bg-(--p-sunk)`}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-(--p-lav-soft)">
        <Ico size={22} weight="duotone" aria-hidden />
      </span>
      {label}
    </Link>
  );
}

/** Step 1: today's exercises, what to set up, and the button into the video session (step 2). */
function GetReady({ h, link, started }: { h: MeResponse; link: string; started: boolean }) {
  const list = h.program?.exercises ?? [];
  const needs = needsFor(list.map((e) => e.exercise_id));
  return (
    <section className="card p-6 sm:p-8" aria-labelledby="today-h">
      <h2 id="today-h" className="text-[27px] leading-tight sm:text-[30px]">
        Today: about {h.program?.session_minutes ?? 10} minutes
      </h2>
      <ul className="mt-4 flex flex-wrap gap-2" aria-label="Today's exercises">
        {list.map((e) => (
          <li key={e.exercise_id} className="rounded-full bg-(--p-sunk) px-4 py-2 text-[17px] font-semibold">
            {e.name}
          </li>
        ))}
      </ul>

      <h3 className="mt-7 text-[18px] font-semibold">Before you start</h3>
      <ul className="mt-3 flex flex-col gap-3">
        {needs.map((n) => {
          const Ico = n.icon;
          return (
            <li key={n.id} className="flex items-center gap-3 text-[18px]">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-(--p-lav-soft)">
                <Ico size={22} weight="duotone" aria-hidden />
              </span>
              {n.label}
            </li>
          );
        })}
      </ul>

      <div className="mt-8 [&>*]:w-full">
        <PrimaryButton href={link} icon={Play}>
          {started ? "Continue exercises" : "Start exercises"}
        </PrimaryButton>
      </div>
      <p className="mt-3 text-center text-[16px] text-(--p-muted)">The coach on screen shows you each exercise.</p>
    </section>
  );
}

/** Today when there is nothing to get ready for: session done (steps 3 and 4), rest day, or no active program. */
function Today({ h, base }: { h: MeResponse; base: string }) {
  const s = h.today_session;
  const next = h.next_session && (
    <>
      Your next session is <strong className="text-(--p-ink)">{dayName(h.next_session.date, h.today)}</strong> at{" "}
      <strong className="text-(--p-ink)">{niceTime(h.preferred_time)}</strong>.
    </>
  );
  const panel = "card flex flex-col items-start p-7 sm:p-8";
  const wide = "mt-8 w-full [&>*]:w-full";

  if (h.program?.status === "completed")
    return (
      <section className={panel} aria-label="Today">
        <span className="flex size-14 items-center justify-center rounded-full bg-(--p-band-soft)">
          <Trophy size={30} weight="duotone" aria-hidden />
        </span>
        <h2 className="mt-4 text-[30px] leading-tight">You finished the program.</h2>
        <p className="mt-2 text-(--p-muted)">Your care team will go over your results with you at your next visit.</p>
      </section>
    );

  if (h.program?.status !== "active")
    return (
      <section className={panel} aria-label="Today">
        <h2 className="text-[30px] leading-tight">Your program hasn&apos;t started yet.</h2>
        <p className="mt-2 text-(--p-muted)">Your care team is setting it up. We&apos;ll send you a text when your first session is ready.</p>
      </section>
    );

  if (s?.status === "completed" && !s.checked_in)
    return (
      <section className={panel} aria-label="Today">
        <Buddy pain={null} className="w-20" />
        <h2 className="mt-4 text-[30px] leading-tight">Exercises done. One more step.</h2>
        <p className="mt-2 text-(--p-muted)">Tell us how your knee feels. It takes about a minute.</p>
        <div className={wide}>
          <PrimaryButton href={`${base}/checkin?session=${encodeURIComponent(s.id)}`}>Check in</PrimaryButton>
        </div>
      </section>
    );

  if (s?.status === "completed")
    return (
      <section className={panel} aria-label="Today">
        <span className="flex size-14 items-center justify-center rounded-full bg-(--p-lav-soft)">
          <CheckCircle size={30} weight="duotone" aria-hidden />
        </span>
        <h2 className="mt-4 text-[30px] leading-tight">You&apos;re done for today.</h2>
        {next && <p className="mt-2 text-(--p-muted)">{next}</p>}
      </section>
    );

  return (
    <section className={panel} aria-label="Today">
      <h2 className="text-[30px] leading-tight">Today is a rest day.</h2>
      <p className="mt-2 text-(--p-muted)">Resting gives your knee time to get stronger.</p>
      {next && <p className="mt-2 text-(--p-muted)">{next}</p>}
      <Link href={`${base}/checkin`} className={`press ${focus} group mt-6 flex w-full items-center gap-4 rounded-[20px] bg-(--p-sunk) p-4 hover:bg-(--p-lav-soft)`}>
        <Buddy pain={null} className="w-14 shrink-0" />
        <span className="flex-1 text-[18px] font-semibold leading-tight">How does your knee feel today?</span>
        <CaretRight size={20} weight="bold" aria-hidden />
      </Link>
    </section>
  );
}
