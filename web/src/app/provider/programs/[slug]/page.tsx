import { Suspense } from "react";
import { Loading } from "../../_components/ui";
import { ProgramView } from "./ProgramView";

export default function ProgramPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ProgramView />
    </Suspense>
  );
}
