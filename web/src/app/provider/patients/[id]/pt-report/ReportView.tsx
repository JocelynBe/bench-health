"use client";
import { useParams } from "next/navigation";
import { getReport } from "../../../_lib/api";
import { loadChart } from "../../../_lib/chart";
import { flexionSeries, painSeries, weeklySeries } from "../../../_lib/metrics";
import { SUGGESTION_TEXT, type BeforeAfter, type Suggestion } from "../../../_lib/report";
import { useAsync } from "../../../_lib/useAsync";
import { FlexionChart, PainChart, WeeklyChart } from "../../../_components/Charts";
import { BackLink, Card, ErrorBox, Loading, fmtDate, kneeLabel, pct } from "../../../_components/ui";

const BANNER: Record<Suggestion, string> = {
  continue_conservative: "border-slate-300 bg-white text-slate-900",
  reassess_surgery: "border-slate-300 bg-white text-slate-900",
  inconclusive: "border-slate-300 bg-white text-slate-900",
};

export function ReportView() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useAsync(async () => {
    // The chart id may be a clinic patient (pt_…); the report needs their program member id.
    const chart = await loadChart(id);
    if (!chart.program) throw new Error("This patient is not in the Knee PT trial.");
    return getReport(chart.program.member.id);
  }, id);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading label="Building report…" />;
  const { report: r, detail: d } = data;
  const m = d.member;
  const unfinished = d.plan?.status !== "completed";

  return (
    <div className="mx-auto max-w-4xl space-y-6 print:space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <BackLink href={`/provider/patients/${id}?tab=pt`}>{m.name}</BackLink>
        <button onClick={() => window.print()} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Print / save PDF
        </button>
      </div>

      {unfinished && (
        <div className="rounded-md bg-slate-100 px-4 py-2 text-sm text-slate-600 print:hidden">
          Preview: the program is still running. Numbers so far.
        </div>
      )}

      <header className="border-b border-slate-200 pb-5">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Conservative care outcome report</div>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{m.name}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {m.age} yrs · {kneeLabel(m.knee)} osteoarthritis · home PT trial {fmtDate(r.start_date, { month: "short", day: "numeric", year: "numeric" })} –{" "}
          {fmtDate(r.end_date, { month: "short", day: "numeric", year: "numeric" })} ({r.weeks} weeks)
        </p>
        {m.clinical_note && <p className="mt-2 text-sm text-slate-500">{m.clinical_note}</p>}
      </header>

      <section className={`rounded-xl border-2 px-6 py-5 ${BANNER[r.suggestion]}`}>
        <div className="text-xs font-semibold uppercase tracking-wider opacity-70">Suggested reading of the result</div>
        <div className="mt-1 text-xl font-semibold">{SUGGESTION_TEXT[r.suggestion].title}</div>
        <p className="mt-2 text-[15px] leading-relaxed">{r.summary}</p>
        <p className="mt-3 text-xs font-medium opacity-70">This is a suggestion only. The provider makes the final decision.</p>
      </section>

      <Card title="Baseline vs. end of program">
        <table className="w-full text-sm">
          <thead className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr className="border-b border-slate-100">
              <th className="py-2">Measure</th>
              <th className="py-2 text-right">Baseline</th>
              <th className="py-2 text-right">End</th>
              <th className="py-2 text-right">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <Row label="Pain" hint="0–10, lower is better" v={r.pain} unit="/10" better="lower" />
            {(r.function_score.baseline != null || r.function_score.end != null) && (
              <Row label="Function score" hint="0–100, higher is better" v={r.function_score} better="higher" />
            )}
            <Row label="Max knee bend" hint="flexion" v={r.knee_flexion_deg} unit="°" better="higher" />
            <Row label="Knee straightening" hint="degrees short of straight, lower is better" v={r.knee_extension_deg} unit="°" better="lower" />
            <tr>
              <td className="py-3">
                <div className="font-medium text-slate-900">Adherence</div>
                <div className="text-xs text-slate-500">sessions completed</div>
              </td>
              <td className="py-3 text-right text-slate-500">—</td>
              <td className={`py-3 text-right font-semibold tabular-nums text-slate-900`}>{pct(r.adherence)}</td>
              <td className="py-3 text-right text-xs text-slate-500 tabular-nums">
                {r.sessions_done} of {r.sessions_scheduled}
              </td>
            </tr>
          </tbody>
        </table>
      </Card>

      <div className="grid gap-6 md:grid-cols-3 print:grid-cols-3 print:gap-3">
        <Card title="Pain">
          <PainChart data={painSeries(d)} baseline={m.baseline_pain} height={150} />
        </Card>
        <Card title="Max knee bend">
          <FlexionChart data={flexionSeries(d)} height={150} />
        </Card>
        <Card title="Sessions per week">
          <WeeklyChart data={weeklySeries(d)} height={150} />
        </Card>
      </div>

      {(d.calls.length > 0 || (d.plan?.history.length ?? 0) > 0) && (
        <Card title="During the program">
          <ul className="space-y-1.5 text-sm text-slate-700">
            {d.calls.map((c) => (
              <li key={c.id}>
                <span className="text-slate-400">{fmtDate(c.created_at)}</span> · Check-in call: {c.summary || c.trigger_detail || c.trigger}
              </li>
            ))}
            {d.plan?.history.map((h, i) => (
              <li key={i}>
                <span className="text-slate-400">{fmtDate(h.at)}</span> · Plan change ({h.by.replace("_", " ")}): <span className="font-mono text-xs">{h.change}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <footer className="border-t border-slate-200 pt-4 text-xs text-slate-500">
        Documentation of a {r.weeks}-week supervised home exercise program (conservative care) for knee osteoarthritis. Measurements are from camera-based
        tracking during home sessions and self-reported pain. {r.generated_by === "template" ? "" : "Summary drafted by AI and reviewed by the provider."}
      </footer>
    </div>
  );
}

function Row({ label, hint, v, unit = "", better }: { label: string; hint: string; v: BeforeAfter; unit?: string; better: "higher" | "lower" }) {
  const delta = v.baseline != null && v.end != null ? Math.round((v.end - v.baseline) * 10) / 10 : null;
  const good = delta != null && (better === "higher" ? delta > 0 : delta < 0);
  const fmt = (n: number | null) => (n == null ? "—" : `${n}${unit}`);
  return (
    <tr>
      <td className="py-3">
        <div className="font-medium text-slate-900">{label}</div>
        <div className="text-xs text-slate-500">{hint}</div>
      </td>
      <td className="py-3 text-right tabular-nums text-slate-600">{fmt(v.baseline)}</td>
      <td className="py-3 text-right font-semibold tabular-nums text-slate-900">{fmt(v.end)}</td>
      <td className={`py-3 text-right font-medium tabular-nums ${delta == null || delta === 0 ? "text-slate-400" : good ? "text-slate-900" : "text-slate-500"}`}>
        {delta == null ? "—" : `${delta > 0 ? "+" : ""}${delta}${unit}`}
      </td>
    </tr>
  );
}

