"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { chartHref } from "../../_lib/chart";
import { programInfo, programRoster, type EnrollmentStatus, type ProgramId } from "../../_lib/ehr";
import { EnrollmentChip } from "../../_components/ProgramChip";
import { fmtDate } from "../../_components/ui";

const ORDER: Record<EnrollmentStatus, number> = { needs_attention: 0, referred: 1, active: 2, completed: 3 };

// A care program other than the knee PT trial. These are demo data (see _lib/ehr.ts).
export function ProgramView() {
  const { slug } = useParams<{ slug: string }>();
  const info = programInfo(slug);
  if (!info) return <p className="text-slate-500">No such care program.</p>;
  const rows = programRoster(info.id as ProgramId).sort((a, b) => ORDER[a.enrollment.status] - ORDER[b.enrollment.status]);
  const count = (s: EnrollmentStatus) => rows.filter((r) => r.enrollment.status === s).length;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Care program</div>
        <h1 className="text-xl font-semibold tracking-tight">{info.name}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{info.description}</p>
        <p className="mt-1 text-xs text-slate-500">Eligibility: {info.eligibility}</p>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <Count n={count("active") + count("needs_attention")} label="Enrolled" />
        <Count n={count("needs_attention")} label="Need you" />
        <Count n={count("referred")} label="Referred, not started" />
        <Count n={count("completed")} label="Completed" />
      </div>

      {rows
        .filter((r) => r.enrollment.alert)
        .map(({ patient, enrollment }) => (
          <Link
            key={patient.id}
            href={chartHref(patient.id)}
            className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 hover:border-slate-300"
          >
            <span className="whitespace-nowrap text-xs font-semibold text-slate-900">Needs attention</span>
            <span>
              <b>{patient.name}</b> <span className="text-slate-700">— {enrollment.alert}</span>
            </span>
          </Link>
        ))}

      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
        <table className="w-full">
          <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2">Patient</th>
              <th className="px-2 py-2">Since</th>
              <th className="px-2 py-2">Progress</th>
              <th className="px-4 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ patient, enrollment }) => (
              <tr key={patient.id} className="hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-2.5">
                  <Link href={chartHref(patient.id)} className="font-medium text-slate-900 hover:underline">
                    {patient.name}
                  </Link>
                  <span className="ml-1.5 text-xs text-slate-500">
                    {patient.age}
                    {patient.sex}
                  </span>
                </td>
                <td className="whitespace-nowrap px-2 py-2.5 text-slate-600">{fmtDate(enrollment.since, { month: "short", day: "numeric", year: "numeric" })}</td>
                <td className="px-2 py-2.5 text-slate-700">{enrollment.progress}</td>
                <td className="px-4 py-2.5">
                  <EnrollmentChip status={enrollment.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-[11px] text-slate-400">Demo program: made-up enrollment data.</p>
    </div>
  );
}

function Count({ n, label }: { n: number; label: string }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3">
      <div className="text-2xl font-semibold tabular-nums text-slate-900">{n}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
