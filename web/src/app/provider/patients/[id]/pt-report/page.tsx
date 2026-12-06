import { Suspense } from "react";
import { Loading } from "../../../_components/ui";
import { ReportView } from "./ReportView";

export const metadata = { title: "Knee PT outcome report · Westside Primary Care" };

export default function PtReportPage() {
  return (
    <Suspense fallback={<Loading label="Building report…" />}>
      <ReportView />
    </Suspense>
  );
}
