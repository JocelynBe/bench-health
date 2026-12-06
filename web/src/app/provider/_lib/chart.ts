// Loads one patient's chart: the EHR data (./ehr.ts) plus their knee PT program record from the
// backend, if they have one.
import { getMember, listMembers, type MemberDetail, type MemberSummary } from "./api";
import { chartForMember, panelPatient, type ChartPatient } from "./ehr";

export interface Chart {
  patient: ChartPatient;
  program: MemberDetail | null;
}

// Which program member a clinic patient became when enrolled from their chart, kept in this
// browser: { clinicPatientId: memberId }. Survives a name edited in the enroll form.
const LINKS_KEY = "provider.clinicLinks";

function links(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(LINKS_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export function linkClinicPatient(clinicId: string, memberId: string) {
  localStorage.setItem(LINKS_KEY, JSON.stringify({ ...links(), [clinicId]: memberId }));
}

// The program member for a clinic patient: the link saved at enrollment, else (e.g. after a demo
// reset, or for a seeded member) the latest member with the same name.
export function memberForClinicPatient(p: Pick<ChartPatient, "id" | "name">, members: MemberSummary[]): MemberSummary | undefined {
  const linked = links()[p.id];
  return (
    members.find((m) => m.member_id === linked) ??
    members.filter((m) => m.name.trim().toLowerCase() === p.name.toLowerCase()).at(-1)
  );
}

export async function loadChart(id: string): Promise<Chart> {
  const clinic = panelPatient(id);
  if (clinic) {
    const match = memberForClinicPatient(clinic, await listMembers());
    return { patient: clinic, program: match ? await getMember(match.member_id) : null };
  }
  const program = await getMember(id);
  return { patient: chartForMember(program.member), program };
}

// The chart URL for a program member id or clinic patient id.
export const chartHref = (id: string, tab?: "summary" | "notes" | "meds" | "labs" | "pt") =>
  `/provider/patients/${id}${tab && tab !== "summary" ? `?tab=${tab}` : ""}`;
