// POST /api/demo/advance?days=N: move the demo clock forward. Made-up patients do (or skip)
// their sessions for the days that pass; the live member does nothing, so they miss sessions.
import { mutate, today } from "@/lib/data";
import { evaluateAll, markMissed } from "@/lib/engine";
import { fail, handle, ok } from "@/lib/http";
import { simulateDays } from "@/lib/seed";

export async function POST(req: Request) {
  return handle(() => {
    const days = Number(new URL(req.url).searchParams.get("days") ?? "1");
    if (!Number.isInteger(days) || days < 1 || days > 60) return fail("days must be 1-60");
    const out = mutate((db) => {
      const from = today(db);
      db.settings.clock_offset_ms += days * 86_400_000;
      const to = today(db);
      simulateDays(db, from, to, "9999-12-31");
      markMissed(db);
      const calls = evaluateAll(db);
      return { from, to, calls_started: calls.map((c) => ({ id: c.id, member_id: c.member_id, reason: c.trigger_detail })) };
    });
    return ok(out);
  });
}
