// Dates in the member's local time (the browser's), as YYYY-MM-DD.

export function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Parse a YYYY-MM-DD as local midnight (new Date("2026-12-05") would be UTC). */
export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** "9:00 AM" from "09:00". */
export function niceTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "tomorrow", "Monday", … relative to today. */
export function dayName(date: string, today: string): string {
  if (date === today) return "today";
  if (date === localDate(addDays(parseDate(today), 1))) return "tomorrow";
  return parseDate(date).toLocaleDateString("en-US", { weekday: "long" });
}

export function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
