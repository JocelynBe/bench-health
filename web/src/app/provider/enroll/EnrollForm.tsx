"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Knee } from "@/lib/types";
import { enroll, type EnrollInput } from "../_lib/api";
import { chartHref, linkClinicPatient } from "../_lib/chart";
import { panelPatient, type ChartPatient } from "../_lib/ehr";
import { BackLink } from "../_components/ui";

const EMPTY: EnrollInput = {
  name: "",
  phone: "",
  age: 0,
  knee: "right",
  baseline_pain: 5,
  clinical_note: "",
  weeks: 6,
  sessions_per_week: 7,
  preferred_time: "09:00",
};

const DEMO: EnrollInput = {
  ...EMPTY,
  name: "Maria Lopez",
  phone: "+1 555 555 0123",
  age: 63,
  knee: "right",
  baseline_pain: 6,
  clinical_note: "Moderate OA right knee, x-ray KL grade 3. Trial PT before TKA discussion.",
};

// The first two steps are for show (agreed for the demo); the last one is the real plan call.
const STEPS = ["Pulling clinical notes", "Reviewing imaging", "Building care plan"];
const STEP_MS = 900;

// Prefill from the patient's chart when enrolling from it.
function fromChart(p: ChartPatient): EnrollInput {
  return {
    ...EMPTY,
    name: p.name,
    phone: p.phone,
    age: p.age,
    knee: p.knee ?? "right",
    baseline_pain: p.knee_pain ?? 5,
    clinical_note: p.knee_note ?? "",
  };
}

export function EnrollForm() {
  const router = useRouter();
  const patientId = useSearchParams().get("patient");
  const chartPatient = patientId ? panelPatient(patientId) : undefined;
  const [form, setForm] = useState<EnrollInput>(() => (chartPatient ? fromChart(chartPatient) : EMPTY));
  const [step, setStep] = useState(-1); // -1 = form, 0..2 = checklist
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof EnrollInput>(k: K, v: EnrollInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setStep(0);
    const call = enroll({ ...form, phone: form.phone.replace(/[^\d+]/g, "") });
    for (let i = 1; i < STEPS.length; i++) {
      await new Promise((r) => setTimeout(r, STEP_MS));
      setStep(i);
    }
    try {
      const [{ member }] = await Promise.all([call, new Promise((r) => setTimeout(r, STEP_MS))]);
      if (chartPatient) linkClinicPatient(chartPatient.id, member.id);
      setStep(STEPS.length);
      await new Promise((r) => setTimeout(r, 350));
      router.push(chartHref(chartPatient ? chartPatient.id : member.id, "pt"));
    } catch (err) {
      setStep(-1);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (step >= 0) return <Checklist step={step} name={form.name} />;

  const valid = form.name.trim() && form.age > 0 && form.phone.replace(/\D/g, "").length >= 10;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <BackLink href={chartPatient ? chartHref(chartPatient.id, "pt") : "/provider/programs/knee-pt"}>{chartPatient ? chartPatient.name : "Knee PT trial"}</BackLink>
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Enroll in the Knee PT trial</h1>
          <p className="mt-1 text-sm text-slate-500">{chartPatient ? "Filled in from the chart. " : ""}We draft the PT plan. You review it on the next screen and start the program.</p>
        </div>
        {!chartPatient && (
          <button type="button" onClick={() => setForm(DEMO)} className="text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline">
            Fill demo patient
          </button>
        )}
      </div>

      <form onSubmit={submit} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="grid grid-cols-6 gap-4">
          <Field label="Full name" className="col-span-4">
            <input className={input} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Maria Lopez" required />
          </Field>
          <Field label="Age" className="col-span-2">
            <input className={input} type="number" min={18} max={110} value={form.age || ""} onChange={(e) => set("age", Number(e.target.value))} required />
          </Field>
          <Field label="Mobile phone" hint="The patient gets session links by text" className="col-span-6">
            <input className={input} type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+1 555 555 0123" required />
          </Field>
        </div>

        <Field label="Affected knee">
          <Segmented<Knee>
            value={form.knee}
            onChange={(v) => set("knee", v)}
            options={[
              ["left", "Left"],
              ["right", "Right"],
              ["both", "Both"],
            ]}
          />
        </Field>

        <Field label="Baseline pain" hint="0 = no pain, 10 = worst imaginable">
          <div className="flex gap-1">
            {Array.from({ length: 11 }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => set("baseline_pain", i)}
                className={`h-10 flex-1 rounded-md text-sm font-semibold tabular-nums ring-1 ring-inset transition ${
                  form.baseline_pain === i ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {i}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Clinical note" hint="Optional. Helps tailor the plan.">
          <textarea
            className={`${input} h-20 resize-none`}
            value={form.clinical_note}
            onChange={(e) => set("clinical_note", e.target.value)}
            placeholder="e.g. Moderate OA, KL grade 3. Trial PT before TKA discussion."
          />
        </Field>

        <div className="grid grid-cols-3 gap-4 border-t border-slate-100 pt-5">
          <Field label="Program length">
            <select className={input} value={form.weeks} onChange={(e) => set("weeks", Number(e.target.value))}>
              {[4, 6, 8, 12].map((w) => (
                <option key={w} value={w}>
                  {w} weeks
                </option>
              ))}
            </select>
          </Field>
          <Field label="Sessions">
            <select className={input} value={form.sessions_per_week} onChange={(e) => set("sessions_per_week", Number(e.target.value))}>
              {[7, 5, 4, 3].map((n) => (
                <option key={n} value={n}>
                  {n === 7 ? "Daily" : `${n} per week`}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reminder time">
            <input className={input} type="time" value={form.preferred_time} onChange={(e) => set("preferred_time", e.target.value)} />
          </Field>
        </div>

        {error && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">Couldn&apos;t enroll: {error}</div>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!valid}
            className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Enroll and draft plan
          </button>
        </div>
      </form>
    </div>
  );
}

const input =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-900/10";

function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-medium text-slate-800">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-1">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`rounded-md px-5 py-1.5 text-sm font-medium transition ${value === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Checklist({ step, name }: { step: number; name: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
      <h1 className="text-lg font-semibold">Preparing {name.split(" ")[0] || "the patient"}&apos;s PT trial</h1>
      <p className="mt-1 text-sm text-slate-500">This takes a few seconds.</p>
      <ul className="mt-6 space-y-4">
        {STEPS.map((label, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li key={label} className={`flex items-center gap-3 text-sm transition ${i > step ? "text-slate-400" : "text-slate-900"}`}>
              <span
                className={`grid size-6 place-items-center rounded-full text-xs ${
                  done ? "bg-slate-900 text-white" : active ? "border-2 border-slate-700 border-t-transparent animate-spin" : "border-2 border-slate-200"
                }`}
              >
                {done ? "✓" : ""}
              </span>
              {label}
              {active && "…"}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
