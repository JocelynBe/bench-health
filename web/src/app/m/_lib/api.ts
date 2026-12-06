// Member portal (component B) API client.
//
// Talks to the backend endpoints in SPEC.md 7.3: GET /api/me, POST /api/checkins and
// POST /api/help, all authenticated by the member's token (?t=). The shapes are the shared ones
// in @/lib/api-types, so a backend change that breaks the portal fails to compile.
//
// NEXT_PUBLIC_PORTAL_MOCK=1 uses the made-up data in ./mock.ts instead, to work on the pages
// without the backend. Otherwise the portal never falls back to it.

import type { CheckinRequest, CheckinResponse, Effort, HelpReason, HelpResponse, MeResponse, Mobility } from "@/lib/api-types";
import { mockCheckin, mockHelp, mockHome } from "./mock";

export type { CheckinRequest, CheckinResponse, Effort, HelpReason, HelpResponse, MeResponse, Mobility };

const USE_MOCK = process.env.NEXT_PUBLIC_PORTAL_MOCK === "1";

/** The link's token is wrong or expired: the backend answers 404. */
export class BadLink extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers }, cache: "no-store" });
  if (res.status === 404) throw new BadLink();
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `${path} answered ${res.status}`);
  }
  return (await res.json()) as T;
}

const withToken = (path: string, token: string) => `${path}?t=${encodeURIComponent(token)}`;

export async function getHome(token: string): Promise<MeResponse> {
  if (USE_MOCK) return mockHome(token);
  return call<MeResponse>(withToken("/api/me", token));
}

export async function postCheckin(token: string, input: CheckinRequest): Promise<CheckinResponse> {
  if (USE_MOCK) return mockCheckin(token, input);
  return call<CheckinResponse>(withToken("/api/checkins", token), { method: "POST", body: JSON.stringify(input) });
}

export async function postHelp(token: string, reason: HelpReason, note = ""): Promise<HelpResponse> {
  if (USE_MOCK) return mockHelp();
  return call<HelpResponse>(withToken("/api/help", token), { method: "POST", body: JSON.stringify({ reason, note }) });
}
