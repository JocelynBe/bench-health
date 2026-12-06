import { Suspense } from "react";
import { Loading } from "../../_components/ui";
import { ChartView } from "./ChartView";

export default function ChartPage() {
  return (
    <Suspense fallback={<Loading label="Opening chart…" />}>
      <ChartView />
    </Suspense>
  );
}
