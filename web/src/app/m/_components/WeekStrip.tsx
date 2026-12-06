"use client";

import { Check } from "@phosphor-icons/react";
import type { MeResponse } from "../_lib/api";
import { parseDate } from "../_lib/dates";

const LABEL: Record<MeResponse["week"][number]["status"], string> = {
  completed: "done",
  missed: "missed",
  scheduled: "to do",
  in_progress: "started",
  rest: "rest day",
};

/** The last 7 days, ending today: navy with a check = done, dashed = missed, yellow = today. */
export function WeekStrip({ week, today }: { week: MeResponse["week"]; today: string }) {
  return (
    <ol className="grid grid-cols-7 gap-1 sm:gap-3" aria-label="The last 7 days">
      {week.map((d) => {
        const date = parseDate(d.date);
        const isToday = d.date === today;
        const done = d.status === "completed";
        const missed = d.status === "missed" && d.date < today;
        const marker = done
          ? "bg-(--p-ink) text-(--p-bg)"
          : isToday
            ? "bg-(--p-band) text-(--p-on-band)"
            : missed
              ? "border-2 border-dashed border-(--p-lav)"
              : "bg-(--p-sunk)";
        return (
          <li
            key={d.date}
            className="flex flex-col items-center gap-2"
            aria-label={`${date.toLocaleDateString("en-US", { weekday: "long" })}: ${isToday ? "today, " : ""}${LABEL[d.status]}`}
          >
            <span className={`text-[16px] ${isToday ? "font-semibold" : "text-(--p-muted)"}`} aria-hidden>
              <span className="sm:hidden">{date.toLocaleDateString("en-US", { weekday: "narrow" })}</span>
              <span className="hidden sm:inline">{date.toLocaleDateString("en-US", { weekday: "short" })}</span>
            </span>
            <span className={`flex aspect-square w-full max-w-10 items-center justify-center rounded-full sm:max-w-14 ${marker}`} aria-hidden>
              {done && <Check size={22} weight="bold" />}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
