import { Suspense } from "react";
import { Loading } from "../_components/ui";
import { PatientSearch } from "./PatientSearch";

export default function PatientsPage() {
  return (
    <Suspense fallback={<Loading label="Loading patients…" />}>
      <PatientSearch />
    </Suspense>
  );
}
