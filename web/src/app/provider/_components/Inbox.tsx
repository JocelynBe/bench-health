"use client";
import type { AlertWithMember } from "../_lib/api";
import { CLINIC_INBOX, type InboxItem } from "../_lib/ehr";
import { fmtDateTime } from "./ui";

// PT program alerts that need the doctor become inbox items next to the clinic's results,
// refills and messages. "Program complete" notices stay in the program view.
export function inboxItems(alerts: AlertWithMember[]): InboxItem[] {
  const pt: InboxItem[] = alerts
    .filter((a) => a.status === "open" && a.severity !== "info")
    .map((a) => ({
      id: a.id,
      kind: "Program",
      program: "Knee PT",
      patient_id: a.member_id,
      patient: a.member_name || a.member_id,
      text: a.message,
      when: a.created_at ? fmtDateTime(a.created_at) : "",
      urgent: a.severity === "urgent",
      alert: a,
    }));
  const rank = (i: InboxItem) => (i.urgent ? 0 : 1);
  // Urgent first; among PT alerts of the same rank, the newest first (a live escalation tops the list).
  const newest = (a: InboxItem, b: InboxItem) => (a.alert && b.alert ? (b.alert.created_at ?? "").localeCompare(a.alert.created_at ?? "") : 0);
  return [...CLINIC_INBOX.slice(0, 3), ...pt, ...CLINIC_INBOX.slice(3)].sort((a, b) => rank(a) - rank(b) || newest(a, b));
}
