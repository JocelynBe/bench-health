"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { listMembers } from "../_lib/api";
import { chartHref, memberForClinicPatient } from "../_lib/chart";
import { PANEL, PROGRAMS, chartForMember, programInfo } from "../_lib/ehr";
import { useAsync } from "../_lib/useAsync";
import { ProgramTag } from "../_components/ProgramChip";
import { ErrorBox, Loading } from "../_components/ui";

interface Row {
  id: string;
  name: string;
  age: number;
  sex: string;
  mrn: string;
  conditions: string[];
  flags: string[];
  programs: { label: string; warn: boolean }[];
}

// Short problem names for the list ("Essential hypertension" → "Hypertension").
const short = (name: string) =>
  name
    .replace(/^Essential /, "")
    .replace(/^Primary osteoarthritis, (.*)$/, "OA, $1")
    .replace(/ without complications$/, "")
    .replace(/ mellitus/, "")
    .replace(/, (moderate|mild|recurrent).*$/, "")
    .replace(/\s*\(.*\)$/, "")
    .replace(/^(.)/, (c) => c.toUpperCase());

export function PatientSearch() {
  const params = useSearchParams();
  const q = (params.get("q") ?? "").trim().toLowerCase();
  const program = params.get("program");
  const { data, error } = useAsync(listMembers, "patients");
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading label="Loading patients…" />;

  const memberOf = new Map(PANEL.map((p) => [p.id, memberForClinicPatient(p, data)]));
  const linked = new Set([...memberOf.values()].map((m) => m?.member_id));
  const kneeTag = (status: string | undefined) => (status ? [{ label: "Knee PT", warn: status === "needs_attention" }] : []);
  const rows: Row[] = [
    ...PANEL.map((p) => ({
      id: p.id,
      name: p.name,
      age: p.age,
      sex: p.sex,
      mrn: p.mrn,
      conditions: p.problems.map((x) => short(x.name)),
      flags: p.flags.filter((f) => /fall|dementia|hearing|vision|interpreter/i.test(f)).map((f) => f.split(":")[0]),
      programs: [
        ...kneeTag(memberOf.get(p.id)?.status),
        ...p.programs.filter((e) => e.status !== "completed").map((e) => ({ label: programInfo(e.program)!.short, warn: e.status === "needs_attention" })),
      ],
    })),
    ...data
      .filter((m) => !linked.has(m.member_id))
      .map((m) => {
        const c = chartForMember({ id: m.member_id, name: m.name, age: m.age, knee: m.knee, baseline_pain: m.baseline_pain, clinical_note: "", phone: "" });
        return { id: m.member_id, name: m.name, age: m.age, sex: c.sex, mrn: c.mrn, conditions: c.problems.map((x) => short(x.name)), flags: c.flags, programs: kneeTag(m.status) };
      }),
  ]
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.mrn.toLowerCase().includes(q) || r.conditions.some((c) => c.toLowerCase().includes(q)))
    .filter((r) => !program || r.programs.some((p) => p.label === programInfo(program)?.short))
    .sort((a, b) => a.name.split(" ").at(-1)!.localeCompare(b.name.split(" ").at(-1)!));

  const older = rows.filter((r) => r.age >= 65).length;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Patients</h1>
          <p className="text-slate-500">
            {q ? `${rows.length} matching “${q}”` : `${rows.length} patients`} · {older} aged 65+
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5 text-xs">
          <Link href="/provider/patients" className={`rounded-full px-2.5 py-1 ${!program ? "bg-slate-800 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            All
          </Link>
          {PROGRAMS.map((p) => (
            <Link
              key={p.id}
              href={`/provider/patients?program=${p.id}`}
              className={`rounded-full px-2.5 py-1 ${program === p.id ? "bg-slate-800 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}
            >
              {p.short}
            </Link>
          ))}
        </div>
      </div>
      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
        <table className="w-full">
          <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-2 py-2">Age / sex</th>
              <th className="px-2 py-2">MRN</th>
              <th className="px-2 py-2">Conditions</th>
              <th className="px-4 py-2">Care programs</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id} className="align-top hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-2.5">
                  <Link href={chartHref(r.id)} className="font-medium text-slate-900 hover:underline">
                    {r.name}
                  </Link>
                  {r.flags.length > 0 && <div className="mt-0.5 text-[11px] text-slate-500">{r.flags.join(" · ")}</div>}
                </td>
                <td className="whitespace-nowrap px-2 py-2.5">
                  {r.age} {r.sex}
                </td>
                <td className="px-2 py-2.5 font-mono text-xs text-slate-500">{r.mrn.replace("MRN ", "")}</td>
                <td className="px-2 py-2.5 text-slate-700">
                  {r.conditions.slice(0, 4).join(", ")}
                  {r.conditions.length > 4 && <span className="text-slate-400"> +{r.conditions.length - 4}</span>}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {r.programs.length ? r.programs.map((p) => <ProgramTag key={p.label} label={p.label} warn={p.warn} />) : <span className="text-slate-300">—</span>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
