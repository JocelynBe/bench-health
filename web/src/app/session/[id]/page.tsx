"use client";

import { use } from "react";
import { Session } from "../_components/Session";

// Video session (SPEC.md 7.2): opened from the member portal's "Start exercises" link, /session/{id}?t={token}.
export default function SessionPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  const { id } = use(props.params);
  const { t } = use(props.searchParams);
  return <Session sessionId={id} token={t ?? ""} />;
}
