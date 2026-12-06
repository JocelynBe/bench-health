// Demo clock: every "now" in the app goes through here so /api/demo/advance can move time forward.
export const TZ = "America/New_York";

export function nowFrom(offsetMs: number): Date {
  return new Date(Date.now() + offsetMs);
}

/** Calendar date (YYYY-MM-DD) in the clinic's time zone. */
export function dateStr(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: TZ });
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round(
    (new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000,
  );
}

/** An ISO timestamp on a given calendar date at a local-ish hour (good enough for made-up history). */
export function atTime(date: string, hhmm: string): string {
  return new Date(`${date}T${hhmm}:00-05:00`).toISOString();
}
