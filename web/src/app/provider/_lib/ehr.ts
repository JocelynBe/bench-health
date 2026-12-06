// Made-up primary care chart data for the demo. The backend only knows about the knee PT program;
// everything else a PCP's EHR shows (problems, meds, labs, visits, care programs, schedule, inbox)
// lives here. Knee PT members get generated chart data; the rest of the panel exists only here,
// including Maria Lopez, who is enrolled in the knee PT trial live during the demo.
// The panel skews older, like a typical primary care panel with many Medicare patients.
import { addDays, dateStr } from "@/lib/clock";
import type { Knee } from "@/lib/types";
import type { AlertWithMember, MemberSummary } from "./api";

export interface Problem {
  name: string;
  code: string; // ICD-10
  since: string; // YYYY
}
export interface Med {
  name: string;
  sig: string;
}
export interface Vitals {
  date: string;
  bp: string;
  hr: number;
  weight_lb: number;
  bmi: number;
}
export interface Lab {
  name: string;
  value: string;
  unit: string;
  range: string;
  flag?: "H" | "L";
  date: string;
}
export interface Encounter {
  date: string;
  type: string;
  reason: string;
  note: string;
}

// ---------- Care programs ----------

export { PROGRAMS, programInfo, type ProgramId, type ProgramInfo } from "./programs";
import { programInfo, type ProgramId } from "./programs";

export type EnrollmentStatus = "active" | "needs_attention" | "completed" | "referred";

export interface Enrollment {
  program: ProgramId;
  status: EnrollmentStatus;
  since: string; // YYYY-MM-DD
  progress: string; // one line, e.g. "Weight −4.2% · 11 of 16 sessions"
  alert?: string; // why it needs attention
}

export interface ChartPatient {
  id: string; // "mem_…" for knee PT members, "pt_…" for clinic-only patients
  name: string;
  age: number;
  sex: "F" | "M";
  dob: string;
  mrn: string;
  phone: string;
  insurance: string;
  language?: string;
  allergies: string[];
  problems: Problem[];
  meds: Med[];
  vitals: Vitals[];
  labs: Lab[];
  encounters: Encounter[];
  flags: string[]; // shown in the banner: fall risk, hearing impaired, code status…
  social: string[]; // living situation, caregiver, barriers
  programs: Enrollment[]; // care programs other than the knee PT trial (that one comes from the backend)
  // Knee OA details, for prefilling the PT enrollment
  knee?: Knee;
  knee_pain?: number;
  knee_note?: string;
}

// ---------- helpers ----------

// Dates are relative to today in the clinic's time zone (as the backend's clock), so the made-up
// history reads right on any day. Negative n is in the future.
export const TODAY = () => dateStr(new Date());
const daysAgo = (n: number) => addDays(TODAY(), -n);
const fmt = (n: number, o: Intl.DateTimeFormatOptions) => new Date(`${daysAgo(n)}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
const md = (n: number) => fmt(n, { month: "numeric", day: "numeric" }); // "12/2"
const mon = (n: number) => fmt(n, { month: "short", day: "numeric" }); // "Dec 2"
const monYear = (n: number) => fmt(n, { month: "short", year: "numeric" }); // "Oct 2026"

export function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];

function dobFor(age: number, r: () => number) {
  const y = new Date().getFullYear() - age;
  const m = 1 + Math.floor(r() * 12);
  const d = 1 + Math.floor(r() * 28);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
export const mrnFor = (id: string) => `MRN ${String((hash(id) % 9000000) + 1000000)}`;
const phoneFor = (id: string) => `+1555555${String(hash(id) % 10000).padStart(4, "0")}`;

const kneeCode = (k: Knee) => (k === "both" ? "M17.0" : k === "right" ? "M17.11" : "M17.12");
const kneeProblem = (k: Knee): Problem => ({
  name: k === "both" ? "Primary osteoarthritis, both knees" : `Primary osteoarthritis, ${k} knee`,
  code: kneeCode(k),
  since: String(new Date().getFullYear() - 2),
});

// ---------- condition library ----------

type C = { p: Omit<Problem, "since">; meds: Med[]; labs?: Omit<Lab, "date">[] };
const COND = {
  htn: { p: { name: "Essential hypertension", code: "I10" }, meds: [{ name: "Lisinopril 20 mg tab", sig: "1 tab by mouth daily" }] },
  htn2: { p: { name: "Essential hypertension", code: "I10" }, meds: [{ name: "Amlodipine 10 mg tab", sig: "1 tab by mouth daily" }, { name: "Losartan 100 mg tab", sig: "1 tab by mouth daily" }] },
  t2dm: { p: { name: "Type 2 diabetes mellitus without complications", code: "E11.9" }, meds: [{ name: "Metformin 1000 mg tab", sig: "1 tab by mouth twice daily with meals" }] },
  t2dm_neuro: {
    p: { name: "Type 2 diabetes with diabetic polyneuropathy", code: "E11.42" },
    meds: [{ name: "Insulin glargine 100 units/mL pen", sig: "Inject 24 units under the skin at bedtime" }, { name: "Gabapentin 300 mg cap", sig: "1 cap by mouth three times daily" }],
  },
  prediabetes: { p: { name: "Prediabetes", code: "R73.03" }, meds: [], labs: [{ name: "Hemoglobin A1c", value: "6.1", unit: "%", range: "4.0–5.6", flag: "H" }] },
  hld: { p: { name: "Hyperlipidemia", code: "E78.5" }, meds: [{ name: "Atorvastatin 40 mg tab", sig: "1 tab by mouth at bedtime" }] },
  obesity: { p: { name: "Obesity, BMI 30–34.9", code: "E66.9" }, meds: [] },
  afib: { p: { name: "Atrial fibrillation", code: "I48.91" }, meds: [{ name: "Apixaban 5 mg tab", sig: "1 tab by mouth twice daily" }, { name: "Metoprolol succinate 50 mg tab", sig: "1 tab by mouth daily" }] },
  afib_warf: {
    p: { name: "Atrial fibrillation", code: "I48.91" },
    meds: [{ name: "Warfarin 5 mg tab", sig: "As directed by anticoagulation clinic; INR goal 2–3" }],
    labs: [{ name: "INR", value: "3.4", unit: "", range: "2.0–3.0", flag: "H" }],
  },
  ckd3a: { p: { name: "Chronic kidney disease, stage 3a", code: "N18.31" }, meds: [], labs: [{ name: "eGFR", value: "52", unit: "mL/min/1.73m²", range: ">60", flag: "L" }] },
  ckd3b: { p: { name: "Chronic kidney disease, stage 3b", code: "N18.32" }, meds: [], labs: [{ name: "eGFR", value: "38", unit: "mL/min/1.73m²", range: ">60", flag: "L" }] },
  hfref: {
    p: { name: "Heart failure with reduced ejection fraction (EF 30%)", code: "I50.22" },
    meds: [
      { name: "Sacubitril-valsartan 49-51 mg tab", sig: "1 tab by mouth twice daily" },
      { name: "Carvedilol 12.5 mg tab", sig: "1 tab by mouth twice daily with food" },
      { name: "Furosemide 40 mg tab", sig: "1 tab by mouth every morning; extra 40 mg if weight up 3 lb" },
      { name: "Empagliflozin 10 mg tab", sig: "1 tab by mouth daily" },
    ],
    labs: [{ name: "NT-proBNP", value: "2,140", unit: "pg/mL", range: "<450", flag: "H" }],
  },
  hfpef: {
    p: { name: "Heart failure with preserved ejection fraction", code: "I50.32" },
    meds: [{ name: "Furosemide 20 mg tab", sig: "1 tab by mouth daily" }, { name: "Spironolactone 25 mg tab", sig: "1 tab by mouth daily" }],
    labs: [{ name: "NT-proBNP", value: "890", unit: "pg/mL", range: "<450", flag: "H" }],
  },
  cad: { p: { name: "Coronary artery disease, s/p PCI 2019", code: "I25.10" }, meds: [{ name: "Aspirin 81 mg tab", sig: "1 tab by mouth daily" }] },
  copd: {
    p: { name: "COPD, moderate (GOLD 2)", code: "J44.9" },
    meds: [{ name: "Tiotropium 2.5 mcg inhaler", sig: "2 puffs once daily" }, { name: "Albuterol HFA 90 mcg", sig: "2 puffs every 4–6 hours as needed" }],
  },
  tobacco: { p: { name: "Nicotine dependence, cigarettes", code: "F17.210" }, meds: [] },
  osteoporosis: {
    p: { name: "Age-related osteoporosis", code: "M81.0" },
    meds: [{ name: "Alendronate 70 mg tab", sig: "1 tab by mouth weekly, upright 30 min" }, { name: "Calcium + vitamin D3 600 mg/800 IU", sig: "1 tab by mouth twice daily" }],
  },
  osteopenia: { p: { name: "Osteopenia", code: "M85.80" }, meds: [{ name: "Vitamin D3 2000 IU", sig: "1 cap by mouth daily" }] },
  mci: { p: { name: "Mild cognitive impairment", code: "G31.84" }, meds: [] },
  dementia: { p: { name: "Alzheimer's disease, moderate", code: "G30.1" }, meds: [{ name: "Donepezil 10 mg tab", sig: "1 tab by mouth at bedtime" }, { name: "Memantine 10 mg tab", sig: "1 tab by mouth twice daily" }] },
  depression: { p: { name: "Major depressive disorder, recurrent, mild", code: "F33.0" }, meds: [{ name: "Sertraline 50 mg tab", sig: "1 tab by mouth daily" }] },
  anxiety: { p: { name: "Generalized anxiety disorder", code: "F41.1" }, meds: [{ name: "Escitalopram 10 mg tab", sig: "1 tab by mouth daily" }] },
  hearing: { p: { name: "Bilateral sensorineural hearing loss", code: "H90.3" }, meds: [] },
  amd: { p: { name: "Age-related macular degeneration, both eyes", code: "H35.30" }, meds: [{ name: "AREDS2 eye vitamin", sig: "1 cap by mouth twice daily" }] },
  bph: { p: { name: "Benign prostatic hyperplasia with LUTS", code: "N40.1" }, meds: [{ name: "Tamsulosin 0.4 mg cap", sig: "1 cap by mouth at bedtime" }] },
  incontinence: { p: { name: "Urge urinary incontinence", code: "N39.41" }, meds: [] },
  parkinsons: { p: { name: "Parkinson's disease", code: "G20.A1" }, meds: [{ name: "Carbidopa-levodopa 25-100 mg tab", sig: "1.5 tabs by mouth three times daily" }] },
  orthostatic: { p: { name: "Orthostatic hypotension", code: "I95.1" }, meds: [] },
  falls: { p: { name: "History of falling", code: "Z91.81" }, meds: [] },
  hypothyroid: { p: { name: "Hypothyroidism", code: "E03.9" }, meds: [{ name: "Levothyroxine 75 mcg tab", sig: "1 tab by mouth daily, empty stomach" }] },
  gerd: { p: { name: "Gastroesophageal reflux disease", code: "K21.9" }, meds: [{ name: "Omeprazole 20 mg cap", sig: "1 cap by mouth daily before breakfast" }] },
  gout: { p: { name: "Gout", code: "M10.9" }, meds: [{ name: "Allopurinol 300 mg tab", sig: "1 tab by mouth daily" }] },
  osa: { p: { name: "Obstructive sleep apnea, on CPAP", code: "G47.33" }, meds: [] },
  insomnia: { p: { name: "Chronic insomnia", code: "G47.00" }, meds: [{ name: "Trazodone 50 mg tab", sig: "1 tab by mouth at bedtime as needed" }] },
  hip_oa: { p: { name: "Primary osteoarthritis, right hip", code: "M16.11" }, meds: [{ name: "Acetaminophen 650 mg ER tab", sig: "2 tabs by mouth every 8 hours" }] },
  anemia: { p: { name: "Anemia of chronic disease", code: "D63.8" }, meds: [], labs: [{ name: "Hemoglobin", value: "10.2", unit: "g/dL", range: "12.0–15.5", flag: "L" }] },
  stroke: { p: { name: "History of ischemic stroke, mild left hemiparesis", code: "I69.354" }, meds: [] },
  asthma: { p: { name: "Mild intermittent asthma", code: "J45.20" }, meds: [{ name: "Albuterol HFA 90 mcg/actuation", sig: "2 puffs every 4–6 hours as needed for wheeze" }] },
  lbp: { p: { name: "Chronic low back pain", code: "M54.50" }, meds: [] },
  breast_ca: { p: { name: "Personal history of breast cancer (2017, in remission)", code: "Z85.3" }, meds: [{ name: "Anastrozole 1 mg tab", sig: "1 tab by mouth daily" }] },
  aud: { p: { name: "Alcohol use disorder, in sustained remission", code: "F10.21" }, meds: [] },
  frailty: { p: { name: "Frailty", code: "R54" }, meds: [] },
  constipation: { p: { name: "Chronic constipation", code: "K59.09" }, meds: [{ name: "Polyethylene glycol 17 g", sig: "17 g in water by mouth daily" }] },
} satisfies Record<string, C>;
type CondKey = keyof typeof COND;

function vitalsSeries(r: () => number, base: { sys: number; wt: number; heightIn?: number }, n = 3): Vitals[] {
  const h = base.heightIn ?? 66;
  return Array.from({ length: n }, (_, i) => {
    const wt = base.wt + i * 2;
    return {
      date: daysAgo(i === 0 ? 20 + Math.floor(r() * 30) : i * 110 + Math.floor(r() * 20)),
      bp: `${base.sys - i * 2 + Math.floor(r() * 6)}/${74 + Math.floor(r() * 12)}`,
      hr: 62 + Math.floor(r() * 20),
      weight_lb: wt,
      bmi: Math.round(((703 * wt) / (h * h)) * 10) / 10,
    };
  });
}

function labsFor(r: () => number, conds: CondKey[]): Lab[] {
  const d = daysAgo(30 + Math.floor(r() * 40));
  const diabetic = conds.some((c) => c.startsWith("t2dm"));
  const a1c = diabetic ? 7.0 + Math.round(r() * 14) / 10 : 5.2 + Math.round(r() * 4) / 10;
  const ldl = 80 + Math.floor(r() * 70);
  const base: Lab[] = [
    { name: "Hemoglobin A1c", value: a1c.toFixed(1), unit: "%", range: "4.0–5.6", flag: a1c > 5.6 ? "H" : undefined, date: d },
    { name: "LDL cholesterol", value: String(ldl), unit: "mg/dL", range: "<100", flag: ldl >= 100 ? "H" : undefined, date: d },
    { name: "Creatinine", value: (0.7 + Math.round(r() * 4) / 10).toFixed(1), unit: "mg/dL", range: "0.6–1.2", date: d },
    { name: "eGFR", value: String(68 + Math.floor(r() * 25)), unit: "mL/min/1.73m²", range: ">60", date: d },
    { name: "Potassium", value: (3.8 + Math.round(r() * 8) / 10).toFixed(1), unit: "mmol/L", range: "3.5–5.1", date: d },
    { name: "TSH", value: (1 + Math.round(r() * 25) / 10).toFixed(1), unit: "mIU/L", range: "0.4–4.0", date: d },
  ];
  // Condition-specific results replace or add to the basics.
  for (const k of conds) {
    for (const l of (COND[k] as C).labs ?? []) {
      const i = base.findIndex((b) => b.name === l.name);
      const lab = { ...l, date: d };
      if (i >= 0) base[i] = lab;
      else base.push(lab);
    }
  }
  if (conds.includes("ckd3b")) base[2] = { ...base[2], value: "1.8", flag: "H" };
  if (conds.includes("ckd3a")) base[2] = { ...base[2], value: "1.3", flag: "H" };
  return base;
}

// ---------- knee PT members (backend) ----------

// The backend's Member has no sex, so it is looked up here: the seeded members (web/src/lib/seed.ts),
// the provider mocks, then clinic patients by name (e.g. Maria, enrolled during the demo).
const KNOWN_SEX: Record<string, "F" | "M"> = {
  "Robert Chen": "M", "Jocelyn": "M", "James Whitfield": "M", "Patricia Gomez": "F",
  "Michael Brennan": "M", "Susan Park": "F", "David Levine": "M", "Barbara Nguyen": "F",
  "Thomas Reilly": "M", "Karen Wilson": "F", "Helen Brooks": "F",
  "Dorothy Williams": "F", "James Patel": "M", "Linda Garcia": "F", "Frank Murphy": "M",
  "Susan Brooks": "F", "Harold Kim": "M",
};

export function sexOf(name: string): "F" | "M" {
  const n = name.trim();
  // Last resort for a name typed in the enroll form: a stable guess.
  return KNOWN_SEX[n] ?? PANEL.find((p) => p.name.toLowerCase() === n.toLowerCase())?.sex ?? (hash(n) % 2 ? "F" : "M");
}

const KNEE_COMORBID: CondKey[] = ["htn", "t2dm", "hld", "obesity", "gerd", "hypothyroid", "osteopenia", "hearing", "depression"];

// Chart data for a knee PT program member, generated from the backend's member record.
export function chartForMember(m: { id: string; name: string; age: number; knee: Knee; baseline_pain: number; clinical_note: string; phone: string; created_at?: string }): ChartPatient {
  const r = rng(hash(m.id));
  const n = 2 + Math.floor(r() * 3);
  const conds = [...KNEE_COMORBID].sort(() => r() - 0.5).slice(0, n);
  const enrolled = m.created_at?.slice(0, 10) ?? daysAgo(30);
  const first = m.name.split(" ")[0];
  const side = m.knee === "both" ? "bilateral knee" : `${m.knee} knee`;
  const year = new Date().getFullYear();
  return {
    id: m.id,
    name: m.name,
    age: m.age,
    sex: sexOf(m.name),
    dob: dobFor(m.age, r),
    mrn: mrnFor(m.id),
    phone: m.phone || phoneFor(m.id),
    insurance: pick(r, ["Medicare Part B", "Medicare Advantage (Humana)", "Aetna PPO", "BCBS PPO", "UnitedHealthcare Medicare"]),
    allergies: r() < 0.5 ? ["No known drug allergies"] : [pick(r, ["Penicillin (rash)", "Sulfa drugs (hives)", "Codeine (nausea)"])],
    problems: [kneeProblem(m.knee), ...conds.map((c, i) => ({ ...COND[c].p, since: String(year - 3 - i * 2) }))],
    meds: [
      ...conds.flatMap((c) => COND[c].meds),
      { name: "Acetaminophen 500 mg tab", sig: "2 tabs by mouth every 8 hours as needed for knee pain" },
      ...(r() < 0.5 ? [{ name: "Diclofenac 1% topical gel", sig: `Apply 4 g to ${side} 4 times daily as needed` }] : []),
    ],
    vitals: vitalsSeries(r, { sys: 122 + Math.floor(r() * 22), wt: 150 + Math.floor(r() * 70) }),
    labs: labsFor(r, conds),
    encounters: [
      {
        date: enrolled,
        type: "Office visit",
        reason: `${side[0].toUpperCase()}${side.slice(1)} pain`,
        note: `${first} reports ${side} pain ${m.baseline_pain}/10, worse with stairs and rising from a chair. ${m.clinical_note} Discussed options; ortho has raised knee replacement. Plan: 6-week supervised home PT trial before surgical decision. Enrolled in Knee PT program.`,
      },
      {
        date: daysAgo(120 + Math.floor(r() * 60)),
        type: "Office visit",
        reason: "Chronic disease follow-up",
        note: `Routine follow-up of ${conds.map((c) => COND[c].p.name.toLowerCase()).join(", ")}. Stable. Continue current medications. Knee pain mentioned; x-ray ordered.`,
      },
      ...(m.age >= 65
        ? [{ date: daysAgo(300 + Math.floor(r() * 60)), type: "Annual wellness visit", reason: "Medicare annual wellness", note: "Preventive care reviewed. Vaccines up to date. Fall risk screen negative. Advance directive on file." }]
        : []),
    ],
    flags: conds.includes("hearing") ? ["Hearing impaired"] : [],
    social: [],
    programs: [],
    knee: m.knee,
    knee_pain: m.baseline_pain,
    knee_note: m.clinical_note,
  };
}

// ---------- clinic panel ----------

interface Spec {
  id: string;
  name: string;
  age: number;
  sex: "F" | "M";
  insurance: string;
  language?: string;
  allergies?: string[];
  conds: CondKey[];
  extraMeds?: Med[];
  sys: number;
  wt: number;
  heightIn?: number;
  flags?: string[];
  social?: string[];
  programs?: Enrollment[];
  visits: [number, string, string, string][]; // [days ago, type, reason, note]
  labs?: (l: Lab[]) => Lab[];
  knee?: { side: Knee; pain: number; note: string; problemSince?: string };
}

function build(s: Spec): ChartPatient {
  const r = rng(hash(s.id));
  const year = new Date().getFullYear();
  const meds = [...s.conds.flatMap((c) => COND[c].meds), ...(s.extraMeds ?? [])];
  const problems: Problem[] = [
    ...(s.knee ? [kneeProblem(s.knee.side)] : []),
    ...s.conds.map((c, i) => ({ ...COND[c].p, since: String(year - 1 - ((hash(s.id + c) % 12) + i) % 14) })),
  ];
  const labs = labsFor(r, s.conds);
  return {
    id: s.id,
    name: s.name,
    age: s.age,
    sex: s.sex,
    dob: dobFor(s.age, r),
    mrn: mrnFor(s.id),
    phone: phoneFor(s.id),
    insurance: s.insurance,
    language: s.language,
    allergies: s.allergies ?? ["No known drug allergies"],
    problems,
    meds: dedupe(meds),
    vitals: vitalsSeries(r, { sys: s.sys, wt: s.wt, heightIn: s.heightIn }),
    labs: s.labs ? s.labs(labs) : labs,
    encounters: s.visits.map(([d, type, reason, note]) => ({ date: daysAgo(d), type, reason, note })),
    flags: s.flags ?? [],
    social: s.social ?? [],
    programs: s.programs ?? [],
    knee: s.knee?.side,
    knee_pain: s.knee?.pain,
    knee_note: s.knee?.note,
  };
}
const dedupe = (meds: Med[]) => meds.filter((m, i) => meds.findIndex((x) => x.name === m.name) === i);
const enr = (program: ProgramId, status: EnrollmentStatus, sinceDaysAgo: number, progress: string, alert?: string): Enrollment => ({
  program,
  status,
  since: daysAgo(sinceDaysAgo),
  progress,
  alert,
});
const setLab = (name: string, value: string, flag?: "H" | "L") => (labs: Lab[]) => labs.map((l) => (l.name === name ? { ...l, value, flag, date: daysAgo(1) } : l));

const SPECS: Spec[] = [
  {
    id: "pt_maria",
    name: "Maria Lopez",
    age: 63,
    sex: "F",
    insurance: "Medicare Advantage (Humana)",
    language: "English, Spanish",
    allergies: ["Penicillin (rash)"],
    conds: ["htn", "hld"],
    extraMeds: [
      { name: "Acetaminophen 500 mg tab", sig: "2 tabs by mouth every 8 hours as needed for knee pain" },
      { name: "Diclofenac 1% topical gel", sig: "Apply 4 g to right knee 4 times daily as needed" },
    ],
    sys: 134,
    wt: 172,
    knee: { side: "right", pain: 6, note: "Moderate OA right knee, x-ray KL grade 3. Trial PT before TKA discussion." },
    social: ["Lives with husband", "Cares for grandchildren on weekday mornings"],
    visits: [
      [14, "Imaging result", "XR right knee, 3 views", "Moderate medial joint space narrowing with osteophytes. Kellgren-Lawrence grade 3. No fracture or effusion."],
      [21, "Office visit", "Right knee pain", "Right knee pain for 2 years, worse over 6 months. Pain 6/10, worse on stairs and standing from a chair. Mild crepitus, no effusion, ROM 5–105°. Orthopedics saw her last year and raised total knee replacement. X-ray ordered. Return to discuss a PT trial."],
      [160, "Office visit", "Hypertension follow-up", "BP at goal on lisinopril. Lipids reviewed, continue atorvastatin."],
    ],
  },
  {
    id: "pt_walter",
    name: "Walter Hughes",
    age: 72,
    sex: "M",
    insurance: "Medicare Part B + Medigap G",
    conds: ["htn", "afib", "ckd3a", "bph"],
    sys: 128,
    wt: 198,
    heightIn: 70,
    flags: ["On anticoagulant"],
    programs: [enr("ccm", "active", 210, `Last care-manager call ${mon(8)} · 22 min · goals: BP log, limit NSAIDs`)],
    visits: [
      [0, "Office visit", "AFib, med review", "Rate controlled, HR 72. No bleeding. Renal function stable, apixaban dose appropriate. Refill sent. Reviewed avoiding ibuprofen."],
      [95, "Office visit", "AFib follow-up", "Rate controlled. Continue apixaban. Recheck renal function in 3 months."],
    ],
  },
  {
    id: "pt_angela",
    name: "Angela Torres",
    age: 54,
    sex: "F",
    insurance: "Aetna PPO",
    allergies: ["Sulfa drugs (hives)"],
    conds: ["t2dm", "obesity", "hld", "depression"],
    extraMeds: [{ name: "Semaglutide 0.5 mg/0.5 mL pen", sig: "Inject 0.5 mg under the skin weekly" }],
    sys: 132,
    wt: 214,
    heightIn: 64,
    social: ["Works night shifts (warehouse)", "Food insecurity screen positive"],
    labs: setLab("Hemoglobin A1c", "8.4", "H"),
    visits: [[95, "Office visit", "Diabetes follow-up", "A1c 7.6. Started semaglutide. Diet counseling; night-shift meals are hard. Referred to food pantry and dietitian. Recheck A1c in 3 months."]],
  },
  {
    id: "pt_kevin",
    name: "Kevin O'Brien",
    age: 52,
    sex: "M",
    insurance: "BCBS PPO",
    conds: ["lbp", "tobacco", "htn"],
    extraMeds: [{ name: "Nicotine patch 21 mg/24 hr", sig: "Apply 1 patch daily, rotate sites" }],
    sys: 138,
    wt: 205,
    heightIn: 71,
    programs: [enr("smoking", "active", 30, `Quit date ${mon(16)} · 16 days smoke-free · patch 21 mg`)],
    visits: [
      [32, "Office visit", "Smoking cessation", "Smokes 1 ppd x 30 yrs, ready to quit. Set quit date. Started nicotine patch, referred to tobacco treatment specialist."],
      [370, "Annual physical", "Preventive visit", "Colon cancer screening discussed; FIT kit given. Lung cancer screening eligible (30 pack-years): LDCT ordered."],
    ],
  },
  {
    id: "pt_priya",
    name: "Priya Raman",
    age: 38,
    sex: "F",
    insurance: "UnitedHealthcare",
    conds: ["asthma", "anxiety"],
    sys: 114,
    wt: 138,
    heightIn: 63,
    visits: [[200, "Office visit", "Cough", "Viral URI. Supportive care. Asthma well controlled."]],
  },
  {
    id: "pt_eleanor",
    name: "Eleanor Park",
    age: 84,
    sex: "F",
    insurance: "Medicare Advantage (Humana)",
    allergies: ["Codeine (confusion)"],
    conds: ["osteoporosis", "htn", "mci", "hearing", "falls"],
    sys: 146,
    wt: 118,
    heightIn: 61,
    flags: ["Fall risk", "Hearing impaired: speak slowly, face her", "Health care proxy: daughter (Grace)"],
    social: ["Lives alone in a 2-story house", "Daughter visits twice a week", "Stopped driving in 2024"],
    programs: [enr("falls", "needs_attention", 75, "Home safety visit done · grab bars installed · Tai Chi 1x/week", `Daughter reported a fall in the bathroom ${mon(2)}; no injury, did not call for help`)],
    visits: [
      [3, "Telephone", "Fall at home (daughter calling)", `Daughter Grace reports Eleanor slipped getting out of the shower ${md(2)}, sat on the floor ~20 min before getting up. No head strike, no new pain. Has medical alert pendant but was not wearing it. Visit scheduled.`],
      [80, "Office visit", "Fall prevention", "Timed Up and Go 15 s (high risk). Orthostatics negative. Deprescribed diphenhydramine sleep aid. Referred to fall prevention program and home safety evaluation."],
      [240, "Annual wellness visit", "Medicare annual wellness", "MoCA 22/30, stable from last year. Hearing aids recommended; cost is a barrier. Advance directive reviewed."],
    ],
  },
  {
    id: "pt_harold",
    name: "Harold Washington",
    age: 79,
    sex: "M",
    insurance: "Medicare Part B + Medigap G",
    conds: ["hfref", "cad", "t2dm", "ckd3b", "gout"],
    sys: 108,
    wt: 186,
    heightIn: 69,
    flags: [`Hospitalized for heart failure ${monYear(38)}`, "Daily weights"],
    social: ["Lives with wife (Loretta), who manages his pill box"],
    programs: [
      enr("hf", "needs_attention", 40, "Daily weights 34 of 36 days · last check-in: ankles swelling, more short of breath on stairs", "Weight up 4.6 lb in 3 days (185.0 → 189.6 lb); plan limit +3 lb"),
      enr("ccm", "active", 400, `Last care-manager call ${mon(3)} · 25 min`),
    ],
    labs: setLab("Potassium", "5.3", "H"),
    visits: [
      [30, "Hospital follow-up", "Post-discharge, CHF exacerbation", `Admitted ${md(41)}–${md(37)} for acute on chronic HFrEF, diuresed 9 lb. Now euvolemic, dry weight 185 lb. Enrolled in HF monitoring. Recheck BMP in 1 week.`],
      [140, "Office visit", "Diabetes, CKD follow-up", "A1c 7.4. eGFR 38, stable. Started empagliflozin for HF and kidney protection."],
    ],
  },
  {
    id: "pt_gloria",
    name: "Gloria Simmons",
    age: 71,
    sex: "F",
    insurance: "Medicare Advantage (Aetna)",
    conds: ["copd", "tobacco", "anxiety", "osteopenia"],
    extraMeds: [{ name: "Varenicline 1 mg tab", sig: "1 tab by mouth twice daily" }],
    sys: 128,
    wt: 132,
    heightIn: 64,
    flags: ["Home oxygen 2 L with exertion"],
    social: ["Lives with sister", "Smokes on the porch; sister also smokes"],
    programs: [enr("smoking", "active", 50, `Varenicline week 6 · down from 20 to 6 cigarettes/day · quit date ${mon(-11)}`)],
    visits: [
      [21, "Office visit", "COPD follow-up", "One exacerbation this year (prednisone, no admission). Spirometry FEV1 58%. Cutting down on varenicline; set quit date. Pulmonary rehab referral placed."],
    ],
  },
  {
    id: "pt_raymond",
    name: "Raymond Ortiz",
    age: 68,
    sex: "M",
    insurance: "Medicare Part B",
    language: "Spanish",
    conds: ["prediabetes", "obesity", "htn2", "osa"],
    sys: 142,
    wt: 228,
    heightIn: 68,
    flags: ["Interpreter: Spanish"],
    programs: [
      enr("dpp", "active", 120, "Weight −4.8% (239 → 228 lb) · 14 of 16 core sessions · Spanish-language group"),
      enr("rpm-bp", "active", 60, "7-day average 138/84 · readings on 26 of 30 days"),
    ],
    visits: [[60, "Office visit", "Hypertension, prediabetes", "BP 148/90 on two agents. A1c 6.2. Doing well in DPP. Started remote BP monitoring to guide titration. CPAP adherence 5 h/night."]],
  },
  {
    id: "pt_dolores",
    name: "Dolores Rivera",
    age: 76,
    sex: "F",
    insurance: "Medicare + Medicaid (dual eligible)",
    language: "Spanish",
    conds: ["t2dm_neuro", "htn", "depression", "amd", "hip_oa"],
    sys: 136,
    wt: 156,
    heightIn: 60,
    flags: ["Interpreter: Spanish", "Low vision: large print", "Fall risk"],
    social: ["Lives with daughter's family", "No car: needs ride to appointments (Medicaid transport)"],
    programs: [enr("ccm", "active", 300, `Last care-manager call ${mon(14)} · insulin pen with dose magnifier delivered`)],
    labs: setLab("Hemoglobin A1c", "8.1", "H"),
    visits: [
      [45, "Office visit", "Diabetes, neuropathy", "A1c 8.1. Hard to read insulin pen dose because of macular degeneration; arranged magnifier and daughter to check doses. Foot exam: decreased monofilament sensation both feet. Podiatry referral. PHQ-9 11."],
    ],
  },
  {
    id: "pt_arthur",
    name: "Arthur Klein",
    age: 88,
    sex: "M",
    insurance: "Medicare Part B + Medigap F",
    conds: ["dementia", "bph", "incontinence", "falls", "hearing"],
    sys: 124,
    wt: 152,
    heightIn: 68,
    flags: ["Dementia: history from son", "POLST: DNR, limited interventions", "Fall risk", "Hearing impaired"],
    social: ["Lives with son (David), who is his caregiver", "Caregiver strain: son asking about adult day program"],
    programs: [enr("falls", "active", 150, "Bed alarm and night lights installed · PT home visits completed")],
    visits: [
      [60, "Office visit", "Dementia follow-up", "Moderate Alzheimer's; needs help with bathing and finances. Two falls this year, both at night going to the bathroom. Tamsulosin moved to morning. Discussed goals of care; POLST completed (DNR). Caregiver resources and adult day program info given to son."],
    ],
  },
  {
    id: "pt_bernice",
    name: "Bernice Coleman",
    age: 81,
    sex: "F",
    insurance: "Medicare Advantage (UnitedHealthcare)",
    allergies: ["ACE inhibitors (cough)", "Sulfa drugs (rash)"],
    conds: ["htn2", "ckd3a", "hip_oa", "insomnia", "gerd", "hypothyroid", "osteopenia"],
    extraMeds: [
      { name: "Hydrochlorothiazide 12.5 mg cap", sig: "1 cap by mouth daily" },
      { name: "Meclizine 12.5 mg tab", sig: "1 tab by mouth as needed for dizziness" },
      { name: "Oxybutynin 5 mg tab", sig: "1 tab by mouth daily" },
    ],
    sys: 162,
    wt: 164,
    heightIn: 62,
    flags: ["Polypharmacy: 11 medications", "Beers list meds: oxybutynin, meclizine"],
    social: ["Widowed, lives alone", "Church group is main social contact"],
    programs: [
      enr("rpm-bp", "needs_attention", 90, "7-day average 158/92 · readings on 29 of 30 days", "3 readings above 170/100 this week"),
      enr("ccm", "active", 500, `Last agent check-in call ${mon(4)} · med review due`),
    ],
    visits: [[50, "Office visit", "Hypertension follow-up", "Home BP running high. Reports dizziness some mornings; taking meclizine. Medication review: 11 meds including two on the Beers list. Pharmacist review requested."]],
  },
  {
    id: "pt_luis",
    name: "Luis Mendoza",
    age: 66,
    sex: "M",
    insurance: "Medicare Part B",
    conds: ["prediabetes", "hld", "gout", "obesity"],
    sys: 130,
    wt: 212,
    heightIn: 67,
    programs: [enr("dpp", "active", 45, "Weight −1.9% · 6 of 16 sessions · missed last 2 sessions")],
    visits: [[48, "Office visit", "Prediabetes", "A1c 6.0, BMI 33. Enrolled in DPP. Gout quiet on allopurinol."]],
  },
  {
    id: "pt_june",
    name: "June Albright",
    age: 69,
    sex: "F",
    insurance: "Medicare Part B + Medigap G",
    conds: ["breast_ca", "hypothyroid", "osteopenia", "depression"],
    sys: 122,
    wt: 141,
    heightIn: 65,
    social: [`Recently widowed (${monYear(85)})`, "Lives alone", "Grief support group"],
    visits: [[35, "Office visit", "Low mood after husband's death", "Husband died in September. Sleeping poorly, eating less, lost 6 lb. PHQ-9 14, no suicidal ideation. Increased sertraline, referred to grief counseling. Follow up 4 weeks."]],
  },
  {
    id: "pt_samuel",
    name: "Samuel Brooks",
    age: 74,
    sex: "M",
    insurance: "Medicare Advantage (Humana)",
    conds: ["parkinsons", "orthostatic", "constipation", "depression"],
    sys: 118,
    wt: 160,
    heightIn: 70,
    flags: ["Fall risk", "Orthostatic: rise slowly"],
    social: ["Lives with wife", "Neurologist: Dr. Okafor (movement disorders)"],
    programs: [enr("falls", "referred", 7, `Referred ${mon(7)} · home safety visit not yet scheduled`)],
    visits: [[10, "Office visit", "Lightheaded on standing", "BP 128/76 lying, 104/68 standing. Two near-falls. Increased fluids and salt, compression stockings. Referred to fall prevention."]],
  },
  {
    id: "pt_rosa",
    name: "Rosa Delgado",
    age: 61,
    sex: "F",
    insurance: "Medicaid (Molina)",
    language: "Spanish",
    conds: ["prediabetes", "obesity", "tobacco", "lbp"],
    sys: 128,
    wt: 182,
    heightIn: 62,
    flags: ["Interpreter: Spanish"],
    programs: [
      enr("dpp", "completed", 380, "Completed: weight −6.1% · A1c 6.1 → 5.8"),
      enr("smoking", "referred", 10, `Referred ${mon(10)} · first counseling call ${mon(-4)}`),
    ],
    visits: [[14, "Office visit", "Annual physical", "Lost 11 lb in DPP and kept it off. A1c 5.8. Still smoking ½ ppd; wants to quit now. Referred to smoking cessation."]],
  },
  {
    id: "pt_vincent",
    name: "Vincent Russo",
    age: 77,
    sex: "M",
    insurance: "Medicare Part B + Medigap G",
    conds: ["stroke", "afib_warf", "htn", "hld", "depression"],
    sys: 132,
    wt: 176,
    heightIn: 69,
    flags: ["On warfarin: INR 3.4 (high)", "Fall risk"],
    social: ["Lives with wife", "Uses a cane"],
    programs: [enr("ccm", "active", 600, `Last care-manager call ${mon(12)} · anticoagulation clinic coordination`)],
    visits: [[70, "Office visit", "Stroke, AFib follow-up", "Mild residual left-sided weakness, walking with cane. On warfarin, INR managed by anticoagulation clinic. Mood low; continue sertraline."]],
  },
  {
    id: "pt_margaret",
    name: "Margaret O'Neill",
    age: 91,
    sex: "F",
    insurance: "Medicare Part B + Medigap F",
    conds: ["hfpef", "frailty", "anemia", "hearing", "osteoporosis", "ckd3a"],
    sys: 138,
    wt: 112,
    heightIn: 60,
    flags: ["Fall risk", "Hearing impaired", "POLST: full code", "Lives in assisted living"],
    social: ["Assisted living (Maple Grove), meds given by staff", "Son lives out of state; calls weekly"],
    programs: [enr("hf", "active", 200, "Weights by assisted-living staff · stable at 112 lb")],
    visits: [[90, "Office visit", "Heart failure, frailty", "Stable HFpEF on furosemide. Walks with walker in the hallway. Hgb 10.2, stable. Discussed goals: wants to stay at Maple Grove and avoid hospital."]],
  },
  {
    id: "pt_daniel",
    name: "Daniel Fitzgerald",
    age: 58,
    sex: "M",
    insurance: "Cigna PPO",
    conds: ["htn", "t2dm", "tobacco", "aud"],
    sys: 144,
    wt: 196,
    heightIn: 71,
    programs: [enr("smoking", "needs_attention", 70, `Quit ${mon(64)} · relapsed after job loss, 5 cigarettes/day`, `Reported relapse on counseling call ${mon(3)}`)],
    social: ["Laid off in November", "Sober 4 years, attends AA"],
    visits: [[40, "Office visit", "Diabetes, smoking", "A1c 7.1. Smoke-free 5 weeks on varenicline. Stressed about work. Sobriety maintained."]],
  },
  {
    id: "pt_carol",
    name: "Carol Jensen",
    age: 67,
    sex: "F",
    insurance: "Medicare Advantage (Aetna)",
    conds: ["prediabetes", "htn", "obesity", "osa"],
    sys: 136,
    wt: 190,
    heightIn: 65,
    programs: [
      enr("dpp", "active", 200, "Weight −5.4% · monthly sessions · 150 min activity/week logged"),
      enr("rpm-bp", "completed", 300, "Completed: BP at goal (128/78 average) after 3 months"),
    ],
    visits: [[100, "Office visit", "Hypertension, prediabetes", "BP at goal. A1c 5.9, down from 6.3. Keep going with DPP."]],
  },
];

// Clinic patients who are not in the knee PT program (yet).
export const PANEL: ChartPatient[] = SPECS.map(build);

export function panelPatient(id: string) {
  return PANEL.find((p) => p.id === id);
}

// ---------- schedule and inbox ----------

export interface Appointment {
  time: string;
  patient_id: string;
  name: string;
  age: number;
  sex: "F" | "M";
  type: string;
  reason: string;
  status: "Checked out" | "In room" | "Arrived" | "Scheduled";
  programs: string[]; // program short names to tag
}

// Today's clinic schedule: clinic-only patients plus a few knee PT members, chosen from the
// live member list so it works with the backend's seed data or the provider mocks.
export function todaySchedule(members: MemberSummary[]): Appointment[] {
  const tags = (x: ChartPatient) => x.programs.filter((e) => e.status !== "completed").map((e) => programInfo(e.program)!.short);
  const p = (id: string, time: string, type: string, reason: string, status: Appointment["status"], extra: string[] = []): Appointment => {
    const x = panelPatient(id)!;
    return { time, patient_id: id, name: x.name, age: x.age, sex: x.sex, type, reason, status, programs: [...extra, ...tags(x)] };
  };
  const m = (s: MemberSummary | undefined, time: string, type: string, reason: string, status: Appointment["status"]): Appointment[] =>
    s ? [{ time, patient_id: s.member_id, name: s.name, age: s.age, sex: sexOf(s.name), type, reason, status, programs: ["Knee PT"] }] : [];

  const completed = members.find((x) => x.status === "completed");
  const attention = members.find((x) => x.status === "needs_attention");

  return [
    p("pt_walter", "8:00 AM", "Follow-up", "AFib, med review", "Checked out"),
    p("pt_margaret", "8:20 AM", "Follow-up", "Heart failure, frailty", "Checked out"),
    ...m(completed, "8:40 AM", "Follow-up", "Review knee PT trial results", "Checked out"),
    p("pt_angela", "9:00 AM", "Follow-up", "Diabetes, A1c 8.4", "In room"),
    p("pt_maria", "9:30 AM", "Follow-up", "Right knee OA, discuss PT before TKA", "Arrived", ["Knee PT"]),
    p("pt_eleanor", "9:50 AM", "Follow-up", `Fall at home ${md(2)} (with daughter)`, "Arrived"),
    p("pt_harold", "10:20 AM", "Sick visit", "Weight up, short of breath", "Scheduled"),
    ...m(attention, "10:40 AM", "Sick visit", "Knee pain flare", "Scheduled"),
    p("pt_june", "11:00 AM", "Follow-up", "Depression, grief", "Scheduled"),
    p("pt_raymond", "11:20 AM", "Follow-up", "BP check (interpreter booked)", "Scheduled"),
    p("pt_arthur", "1:00 PM", "Follow-up", "Dementia, caregiver support", "Scheduled"),
    p("pt_kevin", "1:30 PM", "Annual physical", "Preventive visit", "Scheduled"),
    p("pt_bernice", "2:00 PM", "Follow-up", "High home BP, med review", "Scheduled"),
    p("pt_priya", "2:40 PM", "Telehealth", "Asthma follow-up", "Scheduled"),
    p("pt_samuel", "3:00 PM", "Follow-up", "Orthostatic dizziness", "Scheduled"),
    p("pt_dolores", "3:40 PM", "Follow-up", "Diabetes, neuropathy (interpreter booked)", "Scheduled"),
  ];
}

export interface InboxItem {
  id: string;
  kind: "Result" | "Rx refill" | "Message" | "Program" | "Imaging" | "Forms";
  program?: string; // program short name, for program alerts
  patient_id: string;
  patient: string;
  text: string;
  when: string;
  urgent?: boolean;
  alert?: AlertWithMember; // the backend alert, for knee PT items
}

const name = (id: string) => panelPatient(id)!.name;

// Clinic inbox items, including alerts from the mock care programs. Knee PT alerts come from
// the backend and are added by inboxItems().
export const CLINIC_INBOX: InboxItem[] = [
  { id: "ib-hf", kind: "Program", program: "HF monitoring", patient_id: "pt_harold", patient: name("pt_harold"), text: "Weight up 4.6 lb in 3 days (plan limit +3 lb); ankles swelling, short of breath on stairs", when: "Today 6:40 AM" },
  { id: "ib-inr", kind: "Result", patient_id: "pt_vincent", patient: name("pt_vincent"), text: "INR 3.4 (H), goal 2–3, on warfarin", when: "Today 7:05 AM" },
  { id: "ib-a1c", kind: "Result", patient_id: "pt_angela", patient: name("pt_angela"), text: "Hemoglobin A1c 8.4% (H), up from 7.6%", when: "Today 7:12 AM" },
  { id: "ib-fall", kind: "Program", program: "Falls", patient_id: "pt_eleanor", patient: name("pt_eleanor"), text: `Daughter reported a fall in the bathroom ${md(2)}; no injury, pendant not worn`, when: "Yesterday" },
  { id: "ib-bp", kind: "Program", program: "BP monitoring", patient_id: "pt_bernice", patient: name("pt_bernice"), text: "3 home readings above 170/100 this week; 7-day average 158/92", when: "Yesterday" },
  { id: "ib-smoke", kind: "Program", program: "Quit smoking", patient_id: "pt_daniel", patient: name("pt_daniel"), text: "Relapsed after job loss, 5 cigarettes/day; asking about restarting varenicline", when: mon(3) },
  { id: "ib-k", kind: "Result", patient_id: "pt_harold", patient: name("pt_harold"), text: "Potassium 5.3 (H), creatinine 1.8 (H)", when: "Yesterday" },
  { id: "ib-xr", kind: "Imaging", patient_id: "pt_maria", patient: name("pt_maria"), text: "XR right knee: moderate OA, KL grade 3", when: "2 wks ago" },
  { id: "ib-hh", kind: "Forms", patient_id: "pt_arthur", patient: name("pt_arthur"), text: "Home health plan of care to sign (PT, home safety)", when: "Yesterday" },
  { id: "ib-rx", kind: "Rx refill", patient_id: "pt_walter", patient: name("pt_walter"), text: "Apixaban 5 mg, 90-day supply requested by pharmacy", when: "Yesterday" },
  { id: "ib-msg1", kind: "Message", patient_id: "pt_june", patient: name("pt_june"), text: "\"Still not sleeping. Is it okay to take melatonin with my other pills?\"", when: "Yesterday" },
  { id: "ib-msg2", kind: "Message", patient_id: "pt_priya", patient: name("pt_priya"), text: "\"Can I get a new albuterol inhaler before my trip?\"", when: "Yesterday" },
  { id: "ib-pa", kind: "Forms", patient_id: "pt_angela", patient: name("pt_angela"), text: "Prior authorization for semaglutide renewal", when: "2 days ago" },
  { id: "ib-fit", kind: "Result", patient_id: "pt_kevin", patient: name("pt_kevin"), text: "FIT test negative", when: "3 days ago" },
];

// Everyone enrolled in a mock care program, for the program pages and the Today card.
export function programRoster(id: ProgramId) {
  return PANEL.flatMap((p) => p.programs.filter((e) => e.program === id).map((e) => ({ patient: p, enrollment: e })));
}
