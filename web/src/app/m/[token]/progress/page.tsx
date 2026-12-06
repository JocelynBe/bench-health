"use client";

import { use } from "react";
import { useHome } from "../../_lib/useHome";
import { BackLink, Loading, Problem } from "../../_components/ui";
import { ProgressBody } from "../../_components/ProgressBody";

// Progress: SPEC 5.2. Encouraging, not a dashboard. Step 4 of a session day shows the same cards.
export default function Progress({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const { state, reload } = useHome(token);

  if (state.kind === "loading") return <Loading />;
  if (state.kind !== "ready") return <Problem badLink={state.kind === "bad_link"} onRetry={reload} />;

  return (
    <div className="flex flex-col">
      <BackLink href={`/m/${encodeURIComponent(token)}`} />
      <h1 className="mb-10 mt-6 text-[44px] leading-[1.04] sm:text-[52px]">Your progress</h1>
      <ProgressBody h={state.home} />
    </div>
  );
}
