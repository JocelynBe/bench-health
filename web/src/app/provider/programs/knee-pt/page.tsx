import { PatientList } from "../../_components/PatientList";

export const metadata = { title: "Knee PT trial · Westside Primary Care" };

export default function KneePtProgramPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PatientList />
    </div>
  );
}
