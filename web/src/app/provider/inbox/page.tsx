import { Suspense } from "react";
import { AgentInbox } from "../_components/AgentInbox";
import { Loading } from "../_components/ui";

export default function InboxPage() {
  return (
    <Suspense fallback={<Loading label="Loading inbox…" />}>
      <AgentInbox />
    </Suspense>
  );
}
