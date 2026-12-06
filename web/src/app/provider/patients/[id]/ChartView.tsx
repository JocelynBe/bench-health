"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { chartHref, loadChart, type Chart } from "../../_lib/chart";
import { programInfo, type ChartPatient } from "../../_lib/ehr";
import { EnrollmentChip } from "../../_components/ProgramChip";
import { useAsync } from "../../_lib/useAsync";
import { PtTab } from "../../_components/PtTab";
import { ErrorBox, Loading, StatusChip, fmtDate, pct } from "../../_components/ui";

const TABS = [
  { id: "summary", label: "Summary" },
  { id: "notes", label: "Notes & results" },
  { id: "meds", label: "Problems & meds" },
  { id: "labs", label: "Labs & vitals" },
  { id: "pt", label: "Knee PT trial" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export function ChartView() {
  const { id } = useParams<{ id: string }>();
  const raw = useSearchParams().get("tab");
  const { data, error, reload } = useAsync(() => loadChart(id), id);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading label="Opening chart…" />;
  const { patient: p, program } = data;
  // The knee PT tab only shows for patients in the program or eligible for it (knee OA).
  const showPt = !!program || p.problems.some((x) => x.code.startsWith("M17"));
  const tabs = TABS.filter((t) => t.id !== "pt" || showPt);
  const tab: Tab = tabs.some((t) => t.id === raw) ? (raw as Tab) : "summary";
  const ptStatus = program ? program.summary.status : null;
  const ptAttention = ptStatus === "needs_attention";

  return (
    <div className="mx-auto max-w-7xl">
      <Banner p={p} />
      <nav className="mt-3 flex gap-1 border-b border-slate-200">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={chartHref(id, t.id)}
            scroll={false}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-sm font-medium ${
              tab === t.id ? "border-slate-900 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
            {t.id === "pt" && ptAttention && <span className="size-1.5 rounded-full bg-slate-900" />}
          </Link>
        ))}
      </nav>
      <div className="mt-4">
        {tab === "summary" && <Summary id={id} chart={data} />}
        {tab === "notes" && <Notes p={p} />}
        {tab === "meds" && <ProblemsMeds p={p} />}
        {tab === "labs" && <LabsVitals p={p} />}
        {tab === "pt" && <PtTab chartId={id} patient={p} program={program} reload={reload} />}
      </div>
    </div>
  );
}

function Banner({ p }: { p: ChartPatient }) {
  const nkda = p.allergies.length === 1 && p.allergies[0].startsWith("No known");
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200/80 bg-white px-5 py-3">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-slate-200 text-sm font-semibold text-slate-600">
          {p.name
            .split(" ")
            .map((w) => w[0])
            .join("")
            .slice(0, 2)}
        </span>
        <div>
          <div className="text-lg font-semibold leading-tight">{p.name}</div>
          <div className="text-slate-500">
            {p.age} y/o {p.sex === "F" ? "female" : "male"} · DOB {fmtDate(p.dob, { month: "2-digit", day: "2-digit", year: "numeric" })}
          </div>
        </div>
      </div>
      <Field label="MRN" value={<span className="font-mono">{p.mrn.replace("MRN ", "")}</span>} />
      <Field label="PCP" value="Priya Shah, MD" />
      <Field label="Coverage" value={p.insurance} />
      <Field label="Phone" value={p.phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")} />
      {p.language && <Field label="Language" value={p.language} />}
      <div className={`ml-auto text-xs ${nkda ? "text-slate-500" : "font-semibold text-slate-900"}`}>
        {nkda ? "NKDA" : `Allergies: ${p.allergies.join(", ")}`}
      </div>
      {p.flags.length > 0 && (
        <div className="flex w-full flex-wrap gap-1.5 border-t border-slate-100 pt-2">
          {p.flags.map((f) => (
            <span key={f} className={`rounded border px-2 py-0.5 text-[11px] ${flagTone(f)}`}>
              {f}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// Safety flags get weight; the rest are informational. No color: the banner stays calm.
const flagTone = (f: string) =>
  /fall|warfarin|anticoag|polst|dnr|high|beers/i.test(f) ? "border-slate-400 font-medium text-slate-900" : "border-slate-200 text-slate-600";

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
      <div className="text-slate-800">{value}</div>
    </div>
  );
}

function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
      <header className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
        {action}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

function Summary({ id, chart }: { id: string; chart: Chart }) {
  const { patient: p, program } = chart;
  const v = p.vitals[0];
  const last = p.encounters.find((e) => e.type !== "Imaging result") ?? p.encounters[0];
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Panel title="Last visit">
          {last ? (
            <>
              <div className="font-semibold">
                {fmtDate(last.date, { month: "short", day: "numeric", year: "numeric" })} · {last.type} · {last.reason}
              </div>
              <p className="mt-1 leading-relaxed text-slate-700">{last.note}</p>
            </>
          ) : (
            <p className="text-slate-500">No visits on file.</p>
          )}
        </Panel>
        <Panel title="Active problems" action={<Link href={chartHref(id, "meds")} className="text-xs text-slate-700 underline decoration-slate-300 hover:text-slate-900">All</Link>}>
          <ProblemList p={p} />
        </Panel>
        <Panel title="Active medications" action={<Link href={chartHref(id, "meds")} className="text-xs text-slate-700 underline decoration-slate-300 hover:text-slate-900">All</Link>}>
          <MedList p={p} />
        </Panel>
      </div>
      <div className="space-y-4">
        <PtSnapshot id={id} chart={chart} />
        {p.programs.length > 0 && (
          <Panel title="Care programs">
            <ul className="space-y-2.5">
              {p.programs.map((e) => (
                <li key={e.program}>
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/provider/programs/${e.program}`} className="font-medium text-slate-900 hover:underline">
                      {programInfo(e.program)?.name}
                    </Link>
                    <EnrollmentChip status={e.status} />
                  </div>
                  <p className="text-slate-600">{e.progress}</p>
                  {e.alert && <p className="font-medium text-slate-900">{e.alert}</p>}
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {p.social.length > 0 && (
          <Panel title="Care considerations">
            <ul className="list-disc space-y-1 pl-4 text-slate-700">
              {p.social.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title="Latest vitals">
          {v && (
            <dl className="grid grid-cols-2 gap-y-2">
              <Vital k="BP" v={v.bp} />
              <Vital k="HR" v={`${v.hr} bpm`} />
              <Vital k="Weight" v={`${v.weight_lb} lb`} />
              <Vital k="BMI" v={String(v.bmi)} />
              <div className="col-span-2 text-[11px] text-slate-400">{fmtDate(v.date, { month: "short", day: "numeric", year: "numeric" })}</div>
            </dl>
          )}
        </Panel>
        <Panel title="Recent labs" action={<Link href={chartHref(id, "labs")} className="text-xs text-slate-700 underline decoration-slate-300 hover:text-slate-900">All</Link>}>
          <ul className="space-y-1">
            {p.labs.slice(0, 3).map((l) => (
              <li key={l.name} className="flex justify-between">
                <span className="text-slate-600">{l.name}</span>
                <span className={`tabular-nums ${l.flag ? "font-semibold text-slate-900" : ""}`}>
                  {l.value} {l.flag}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        {program && <p className="px-1 text-[11px] text-slate-400">Program member since {fmtDate(program.member.created_at)}</p>}
      </div>
    </div>
  );
}

function PtSnapshot({ id, chart }: { id: string; chart: Chart }) {
  const { patient: p, program } = chart;
  const eligible = p.problems.some((x) => x.code.startsWith("M17"));
  if (!program && !eligible) return null;
  const s = program?.summary;
  return (
    <Link href={chartHref(id, "pt")} className="block rounded-xl border border-slate-200/80 bg-white px-4 py-3 hover:border-slate-300">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Knee PT trial</span>
        {s && <StatusChip status={s.status} />}
      </div>
      {!program ? (
        <p className="mt-1.5 text-slate-800">Eligible: knee OA on the problem list. Not enrolled. →</p>
      ) : s && s.status !== "draft" ? (
        <p className="mt-1.5 text-slate-700">
          {s.status === "completed" ? "Finished" : `Week ${s.week} of ${s.weeks}`} · adherence {pct(s.adherence)} · pain {s.baseline_pain} → {s.last_pain ?? "—"}/10
          {s.open_alerts > 0 && <span className="font-semibold text-slate-900"> · {s.open_alerts} open alert{s.open_alerts > 1 ? "s" : ""}</span>}
        </p>
      ) : (
        <p className="mt-1.5 text-slate-700">Plan drafted, waiting for your approval. →</p>
      )}
    </Link>
  );
}

function Vital({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-[11px] text-slate-500">{k}</dt>
      <dd className="font-semibold tabular-nums">{v}</dd>
    </div>
  );
}

function ProblemList({ p }: { p: ChartPatient }) {
  return (
    <ul className="divide-y divide-slate-100">
      {p.problems.map((x) => (
        <li key={x.code} className="flex justify-between py-1.5">
          <span>{x.name}</span>
          <span className="font-mono text-xs text-slate-500">
            {x.code} · since {x.since}
          </span>
        </li>
      ))}
    </ul>
  );
}

function MedList({ p }: { p: ChartPatient }) {
  if (p.meds.length === 0) return <p className="text-slate-500">No active medications.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {p.meds.map((m) => (
        <li key={m.name} className="py-1.5">
          <div className="font-medium">{m.name}</div>
          <div className="text-slate-500">{m.sig}</div>
        </li>
      ))}
    </ul>
  );
}

function Notes({ p }: { p: ChartPatient }) {
  return (
    <div className="space-y-3">
      {p.encounters.map((e, i) => (
        <section key={i} className="rounded-xl border border-slate-200/80 bg-white px-5 py-4">
          <div className="flex items-baseline justify-between">
            <div className="font-semibold">
              {e.type} · {e.reason}
            </div>
            <div className="text-xs text-slate-500">{fmtDate(e.date, { month: "short", day: "numeric", year: "numeric" })} · Priya Shah, MD</div>
          </div>
          <p className="mt-1.5 leading-relaxed text-slate-700">{e.note}</p>
        </section>
      ))}
    </div>
  );
}

function ProblemsMeds({ p }: { p: ChartPatient }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Problem list">
        <ProblemList p={p} />
      </Panel>
      <Panel title="Medications">
        <MedList p={p} />
      </Panel>
      <Panel title="Allergies">
        <ul>
          {p.allergies.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function LabsVitals({ p }: { p: ChartPatient }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={`Labs · ${fmtDate(p.labs[0]?.date, { month: "short", day: "numeric", year: "numeric" })}`}>
        <table className="w-full">
          <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-1">Test</th>
              <th className="py-1 text-right">Result</th>
              <th className="py-1 text-right">Reference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {p.labs.map((l) => (
              <tr key={l.name}>
                <td className="py-1.5">{l.name}</td>
                <td className={`py-1.5 text-right tabular-nums ${l.flag ? "font-semibold text-slate-900" : ""}`}>
                  {l.value} {l.unit} {l.flag && <span className="ml-1 text-[10px] text-slate-500">{l.flag}</span>}
                </td>
                <td className="py-1.5 text-right text-slate-500">{l.range}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="Vitals">
        <table className="w-full">
          <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-1">Date</th>
              <th className="py-1 text-right">BP</th>
              <th className="py-1 text-right">HR</th>
              <th className="py-1 text-right">Weight</th>
              <th className="py-1 text-right">BMI</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {p.vitals.map((v) => (
              <tr key={v.date}>
                <td className="py-1.5">{fmtDate(v.date, { month: "short", day: "numeric", year: "numeric" })}</td>
                <td className="py-1.5 text-right">{v.bp}</td>
                <td className="py-1.5 text-right">{v.hr}</td>
                <td className="py-1.5 text-right">{v.weight_lb} lb</td>
                <td className="py-1.5 text-right">{v.bmi}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
