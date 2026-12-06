import { Suspense } from "react";
import { Loading } from "../../_components/ui";
import { CallView } from "./CallView";

export default function CallPage() {
  return (
    <Suspense fallback={<Loading label="Joining the call…" />}>
      <CallView />
    </Suspense>
  );
}
