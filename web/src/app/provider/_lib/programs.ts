// Care programs in the demo EHR. Only the knee PT trial is real (backed by the API); the others
// are made-up demo data in ./ehr.ts. Kept apart from ehr.ts so the sidebar can import it cheaply.

export type ProgramId = "knee-pt" | "dpp" | "smoking" | "falls" | "rpm-bp" | "hf" | "ccm";

export interface ProgramInfo {
  id: ProgramId;
  name: string;
  short: string;
  description: string;
  eligibility: string;
}

export const PROGRAMS: ProgramInfo[] = [
  {
    id: "knee-pt",
    name: "Knee PT trial",
    short: "Knee PT",
    description: "6-week supervised home exercise trial before a knee replacement decision, with an AI coach, check-in calls and an outcome report.",
    eligibility: "Knee osteoarthritis, considering knee replacement",
  },
  {
    id: "ccm",
    name: "Chronic care management",
    short: "CCM",
    description: "Monthly care-manager calls and a shared care plan for patients with two or more chronic conditions.",
    eligibility: "2+ chronic conditions expected to last 12+ months",
  },
  {
    id: "rpm-bp",
    name: "Remote BP monitoring",
    short: "BP monitoring",
    description: "Cellular home blood pressure cuff; readings flow into the chart and the care agent follows up on out-of-range trends.",
    eligibility: "Hypertension not at goal",
  },
  {
    id: "hf",
    name: "Heart failure monitoring",
    short: "HF monitoring",
    description: "Daily weights and symptom check-ins; the care agent calls on weight gain or worsening breathlessness.",
    eligibility: "Heart failure, recent hospitalization or NYHA II–III",
  },
  {
    id: "falls",
    name: "Fall prevention",
    short: "Falls",
    description: "Home safety visit, medication review for fall risk, and a twice-weekly balance class (Tai Chi or Otago).",
    eligibility: "65+ with a fall in the last year or a positive fall-risk screen",
  },
  {
    id: "dpp",
    name: "Diabetes Prevention Program",
    short: "DPP",
    description: "CDC-recognized 12-month lifestyle program: 16 weekly sessions then monthly, aiming for 5–7% weight loss.",
    eligibility: "Prediabetes (A1c 5.7–6.4%) and BMI ≥ 25",
  },
  {
    id: "smoking",
    name: "Smoking cessation",
    short: "Quit smoking",
    description: "Counseling calls with a tobacco treatment specialist plus nicotine replacement or varenicline.",
    eligibility: "Current tobacco use, ready to quit in 30 days",
  },
];
export const programInfo = (id: string) => PROGRAMS.find((p) => p.id === id);
