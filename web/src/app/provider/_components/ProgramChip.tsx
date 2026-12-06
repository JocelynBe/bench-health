import type { EnrollmentStatus } from "../_lib/ehr";

const S: Record<EnrollmentStatus, { label: string; cls: string }> = {
  active: { label: "Active", cls: "text-slate-500" },
  needs_attention: { label: "Needs attention", cls: "font-medium text-slate-900" },
  completed: { label: "Completed", cls: "text-slate-500" },
  referred: { label: "Referred", cls: "text-slate-500" },
};

export function EnrollmentChip({ status }: { status: EnrollmentStatus }) {
  const s = S[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs ${s.cls}`}>
      {status === "needs_attention" && <span className="size-1.5 rounded-full bg-slate-900" />}
      {s.label}
    </span>
  );
}

// Small tag naming a program, used in the schedule and patient list.
export function ProgramTag({ label, warn }: { label: string; warn?: boolean }) {
  return (
    <span
      className={`whitespace-nowrap rounded border px-1.5 py-px text-[11px] ${warn ? "border-slate-400 font-medium text-slate-900" : "border-slate-200 text-slate-500"}`}
    >
      {label}
    </span>
  );
}
