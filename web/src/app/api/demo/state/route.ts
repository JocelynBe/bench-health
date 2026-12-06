// GET /api/demo/state: the demo clock and handy links.
import { getDb, now, today } from "@/lib/data";
import { handle, ok } from "@/lib/http";

export async function GET() {
  return handle(() => {
    const db = getDb();
    return ok({
      now: now(db).toISOString(),
      today: today(db),
      clock_offset_days: Math.round(db.settings.clock_offset_ms / 86_400_000),
      members: db.members.map((m) => ({ id: m.id, name: m.name, persona: m.demo_persona, member_link: `/m/${m.access_token}` })),
    });
  });
}
