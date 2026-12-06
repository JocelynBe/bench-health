"use client";

// Try-out page for the coach avatar: /avatar-test shows it talking to a test sound, /avatar-test?move=1 doing the sit to stand.
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CoachAvatar } from "../session/_components/CoachAvatar";
import { REFERENCES } from "@/lib/session/steps";

function Try() {
  const q = useSearchParams();
  const ref = REFERENCES.sit_to_stand;
  const [i, setI] = useState(Number(q.get("frame") ?? 0));
  const move = q.has("move");
  const hold = q.has("frame");
  useEffect(() => {
    if (!move || hold) return;
    const last = i >= ref.timeline.length - 1;
    const id = setTimeout(() => setI(last ? 0 : i + 1), last || i === 0 ? 1200 : (ref.timeline[i + 1].t_ms - ref.timeline[i].t_ms) * 2);
    return () => clearTimeout(id);
  }, [i, move, hold, ref]);
  return (
    <main className="grid h-dvh place-items-center bg-[#f4f1fa]">
      <CoachAvatar frame={move ? ref.timeline[i] : null} seat={ref.timeline[0]} className="aspect-[3/4] h-[56vh]" />
    </main>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Try />
    </Suspense>
  );
}
