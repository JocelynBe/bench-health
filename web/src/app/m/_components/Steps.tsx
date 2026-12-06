// The member's session day as four steps (SPEC 5.2), shown at the top of each step's screen.
import { Check } from "@phosphor-icons/react";

export const STEPS = ["Get ready", "Exercises", "Check in", "Your progress"] as const;
export type Step = 1 | 2 | 3 | 4;

/** Steps before `current` are done; `allDone` marks the last one done too. */
export function Steps({ current, allDone = false }: { current: Step; allDone?: boolean }) {
  return (
    <ol className="grid grid-cols-4" aria-label="Today's steps">
      {STEPS.map((label, i) => {
        const n = (i + 1) as Step;
        const done = n < current || (allDone && n === current);
        const now = n === current && !allDone;
        return (
          <li key={label} className="relative flex flex-col items-center gap-2 text-center" aria-current={now ? "step" : undefined}>
            {i < STEPS.length - 1 && (
              <span
                aria-hidden
                className={`absolute left-1/2 top-[22px] h-[3px] w-full rounded-full ${n < current ? "bg-(--p-ink)" : "bg-(--p-line)"}`}
              />
            )}
            <span
              aria-hidden
              className={`relative flex size-11 items-center justify-center rounded-full text-[17px] font-semibold ${
                done ? "bg-(--p-ink) text-(--p-on-primary)" : now ? "bg-(--p-band) text-(--p-on-band) ring-4 ring-(--p-band-soft)" : "bg-(--p-surface) text-(--p-muted) shadow-(--p-shadow-sm)"
              }`}
            >
              {done ? <Check size={20} weight="bold" /> : n}
            </span>
            <span className={`px-1 text-[16px] leading-tight ${now ? "font-semibold text-(--p-ink)" : "text-(--p-muted)"}`}>
              {label}
              <span className="sr-only">{done ? ", done" : now ? ", now" : ""}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
