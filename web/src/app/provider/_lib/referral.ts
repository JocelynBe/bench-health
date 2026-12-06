"use client";
// Referral to orthopedic surgery when a knee PT trial ends without improvement. For the demo the
// surgeon list is made up and the sent referral is kept in this browser; nothing goes to the
// backend yet.
import { useMemo, useSyncExternalStore } from "react";
import { outcomeOf } from "@/lib/rules";
import type { MemberSummary } from "./api";

export interface Surgeon {
  name: string;
  practice: string;
  network: string;
  distance: string;
  next_opening: string;
}

// Made-up surgeons, not real people or practices.
export const SURGEONS: Surgeon[] = [
  { name: "Dr. Anita Rao", practice: "Hudson Orthopedic Associates", network: "In network", distance: "2.1 mi", next_opening: "Dec 18" },
  { name: "Dr. Marcus Feld", practice: "Riverside Joint Center", network: "In network", distance: "3.4 mi", next_opening: "Dec 22" },
];

/** A finished program where the therapy was tried properly and pain didn't come down. */
export function needsReferral(m: MemberSummary): boolean {
  if (m.status !== "completed") return false;
  const drop = m.last_pain == null ? null : m.baseline_pain - m.last_pain;
  return outcomeOf(m.adherence, drop) === "not_improving";
}

export interface SentReferral {
  surgeon: Surgeon;
  at: string;
}

const KEY = "provider.referrals";

function all(): Record<string, SentReferral> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, SentReferral>;
  } catch {
    return {};
  }
}

export function sendReferral(memberId: string, surgeon: Surgeon) {
  localStorage.setItem(KEY, JSON.stringify({ ...all(), [memberId]: { surgeon, at: new Date().toISOString() } }));
  window.dispatchEvent(new Event("referrals"));
}

function subscribe(cb: () => void) {
  window.addEventListener("referrals", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("referrals", cb);
    window.removeEventListener("storage", cb);
  };
}

/** Referrals sent from this browser, by member id. */
export function useReferrals(): Record<string, SentReferral> {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? "{}", () => "{}");
  return useMemo(() => {
    try {
      return JSON.parse(raw) as Record<string, SentReferral>;
    } catch {
      return {};
    }
  }, [raw]);
}
