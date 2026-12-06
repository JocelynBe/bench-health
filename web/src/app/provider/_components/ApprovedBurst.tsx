"use client";
// Shows, for a moment, that an approval went through: a check mark that draws itself, with the patient's name.
import { useEffect, useState } from "react";
import { APPROVED_EVENT } from "../_lib/agent";

interface Approved {
  patient: string;
  count: number;
  n: number;
}

export function ApprovedBurst() {
  const [shown, setShown] = useState<Approved | null>(null);

  useEffect(() => {
    let n = 0;
    let timer: ReturnType<typeof setTimeout>;
    const onApproved = (e: Event) => {
      const { patient, count } = (e as CustomEvent<{ patient: string; count: number }>).detail;
      setShown({ patient, count, n: ++n });
      clearTimeout(timer);
      timer = setTimeout(() => setShown(null), 2200);
    };
    window.addEventListener(APPROVED_EVENT, onApproved);
    return () => {
      window.removeEventListener(APPROVED_EVENT, onApproved);
      clearTimeout(timer);
    };
  }, []);

  if (!shown) return null;
  return (
    <div key={shown.n} role="status" className="approved-burst pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center print:hidden">
      <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-white px-5 py-3.5 shadow-xl shadow-emerald-900/10">
        <span className="approved-ring grid size-10 place-items-center rounded-full bg-emerald-500">
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="white" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path className="approved-check" d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} />
          </svg>
        </span>
        <div>
          <div className="text-sm font-semibold text-slate-900">Approved · {shown.patient}</div>
          <div className="text-xs text-slate-500">{shown.count === 1 ? "1 action is" : `${shown.count} actions are`} on the way. Done.</div>
        </div>
      </div>
    </div>
  );
}
