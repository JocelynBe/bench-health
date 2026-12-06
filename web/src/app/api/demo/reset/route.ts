// POST /api/demo/reset: back to the made-up patients and today's real date.
import { saveDb } from "@/lib/data";
import { handle, ok } from "@/lib/http";
import { buildSeedDb } from "@/lib/seed";

export async function POST() {
  return handle(() => {
    const db = buildSeedDb();
    saveDb(db);
    return ok({ ok: true, members: db.members.length });
  });
}
