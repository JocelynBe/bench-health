"use client";
// The referral packet the agent prepares for orthopedic surgery: why the patient is referred, the
// conservative care they completed (what insurers ask for before a knee replacement), a checklist
// of the usual criteria, and the history a surgeon needs. One page, read before approving.
import type { MemberDetail, OutcomeReport } from "../_lib/api";
import type { ChartPatient } from "../_lib/ehr";
import { painSeries } from "../_lib/metrics";
import type { Surgeon } from "../_lib/referral";
import { PainChart } from "./Charts";
import { fmtDate, kneeLabel } from "./ui";

interface Check {
  label: string;
  ok: boolean | null; // null: not applicable
  detail: string;
}

function criteria(report: OutcomeReport, detail: MemberDetail, p: ChartPatient): Check[] {
  const note = detail.member.clinical_note ?? "";
  const bmi = p.vitals.at(-1)?.bmi ?? null;
  const a1c = p.labs.find((l) => /a1c/i.test(l.name));
  const a1cValue = a1c ? parseFloat(a1c.value) : null;
  const endPain = report.pain.end;
  return [
    { label: "6+ weeks of conservative care", ok: (report.weeks ?? 0) >= 6, detail: `${report.weeks ?? "—"} weeks of supervised home PT` },
    { label: "Therapy actually done", ok: (report.adherence ?? 0) >= 0.7, detail: `${report.sessions_done} of ${report.sessions_scheduled} sessions (${report.adherence == null ? "—" : Math.round(report.adherence * 100)}%)` },
    { label: "Pain or function still limited", ok: endPain != null && endPain >= 5, detail: `Pain ${endPain == null ? "—" : Math.round(endPain)}/10 at the end` },
    { label: "Imaging shows arthritis", ok: /x-?ray|KL|bone-on-bone|OA/i.test(note) ? true : null, detail: note || "Not on file" },
    { label: "BMI under 40", ok: bmi == null ? null : bmi < 40, detail: bmi == null ? "Not on file" : `BMI ${bmi}` },
    {
      label: "Blood sugar under surgical cutoff",
      ok: a1cValue == null ? null : a1cValue < 8,
      detail: a1cValue == null ? "No diabetes on file" : `A1c ${a1c!.value}%${a1cValue >= 8 ? ": most surgeons want under 8% first" : ""}`,
    },
  ];
}

const ba = (b: number | null, e: number | null, unit = "") => `${b ?? "—"}${unit} → ${e ?? "—"}${unit}`;

export function ReferralPacket({ report, detail, patient: p, surgeon }: { report: OutcomeReport; detail: MemberDetail; patient: ChartPatient; surgeon: Surgeon }) {
  const m = detail.member;
  const checks = criteria(report, detail, p);
  const call = detail.calls.filter((c) => c.status === "completed").at(-1);
  const allergies = p.allergies.filter((a) => !/no known/i.test(a));
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-6 text-[13px] leading-relaxed text-slate-700 shadow-[0_1px_3px_rgba(15,23,42,0.06)]" aria-label="Referral packet">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Referral · Orthopedic surgery</div>
          <h3 className="mt-1 text-lg font-medium text-slate-900">Knee replacement consult for {m.name}</h3>
          <p className="text-slate-500">
            {p.age}
            {p.sex} · DOB {p.dob} · {p.mrn} · {p.insurance}
          </p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-xs">
          <dt className="text-slate-400">To</dt>
          <dd className="text-slate-800">
            {surgeon.name}, {surgeon.practice}
          </dd>
          <dt className="text-slate-400">From</dt>
          <dd className="text-slate-800">Priya Shah, MD · Westside Primary Care</dd>
          <dt className="text-slate-400">Date</dt>
          <dd className="text-slate-800">{fmtDate(detail.today, { month: "long", day: "numeric", year: "numeric" })}</dd>
        </dl>
      </header>

      <Section title="Reason for referral">
        {kneeLabel(m.knee)} osteoarthritis{m.clinical_note ? ` (${m.clinical_note.replace(/\.$/, "")})` : ""}. Completed a {report.weeks}-week supervised home physical therapy
        program with good adherence and no meaningful improvement in pain. Requesting evaluation for total knee replacement.
      </Section>

      <Section title="Conservative care completed">
        <div className="grid gap-5 sm:grid-cols-[1fr_1.2fr]">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-slate-400">Program</dt>
            <dd>
              Home PT, {fmtDate(report.start_date)} – {fmtDate(report.end_date)}
            </dd>
            <dt className="text-slate-400">Sessions</dt>
            <dd>
              {report.sessions_done} of {report.sessions_scheduled} ({report.adherence == null ? "—" : Math.round(report.adherence * 100)}%)
            </dd>
            <dt className="text-slate-400">Pain (0–10)</dt>
            <dd className="font-medium text-slate-900">{ba(report.pain.baseline, report.pain.end == null ? null : Math.round(report.pain.end))}</dd>
            <dt className="text-slate-400">Knee bend</dt>
            <dd>{ba(report.knee_flexion_deg.baseline, report.knee_flexion_deg.end, "°")}</dd>
            {report.function_score.baseline != null && (
              <>
                <dt className="text-slate-400">Function (0–100)</dt>
                <dd>{ba(report.function_score.baseline, report.function_score.end)}</dd>
              </>
            )}
            <dt className="text-slate-400">Exercises</dt>
            <dd>Quad sets, heel slides, sit-to-stand and others, progressed by level when tolerated</dd>
          </dl>
          <div>
            <div className="text-[11px] text-slate-400">Pain over the program</div>
            <PainChart data={painSeries(detail)} baseline={m.baseline_pain} height={120} />
          </div>
        </div>
      </Section>

      <Section title="Usual insurer criteria">
        <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {checks.map((c) => (
            <li key={c.label} className="flex gap-2">
              <span className={`w-4 shrink-0 font-semibold ${c.ok === false ? "text-amber-600" : c.ok ? "text-slate-900" : "text-slate-300"}`}>{c.ok === false ? "!" : c.ok ? "✓" : "–"}</span>
              <span>
                <span className="text-slate-900">{c.label}</span>
                <span className={`block text-xs ${c.ok === false ? "text-amber-700" : "text-slate-500"}`}>{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Relevant history">
        <p>
          <span className="text-slate-400">Problems: </span>
          {p.problems.map((x) => x.name).join("; ")}
        </p>
        <p>
          <span className="text-slate-400">Medications: </span>
          {p.meds.map((x) => x.name).join("; ") || "None"}
        </p>
        <p>
          <span className="text-slate-400">Allergies: </span>
          {allergies.length ? allergies.join(", ") : "No known allergies"}
        </p>
      </Section>

      {call?.summary && <Section title="In the patient's words (last check-in call)">{call.summary}</Section>}

      <footer className="mt-5 border-t border-slate-100 pt-3 text-xs text-slate-400">
        <span className="text-violet-500">✦</span> Prepared by the care agent from the chart and the knee PT program record. Sent under Dr. Shah&apos;s signature on approval.
      </footer>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</h4>
      <div className="space-y-0.5">{children}</div>
    </section>
  );
}
