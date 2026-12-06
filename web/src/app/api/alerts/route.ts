// GET /api/alerts?status=open: alerts for the provider, newest first, with the member's name.
import { getDb } from "@/lib/data";
import { handle, ok } from "@/lib/http";
import type { AlertsResponse } from "@/lib/api-types";

export async function GET(req: Request) {
  return handle(() => {
    const status = new URL(req.url).searchParams.get("status");
    const db = getDb();
    const names = new Map(db.members.map((m) => [m.id, m.name]));
    const alerts = db.alerts
      .filter((a) => !status || a.status === status)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((a) => ({ ...a, member_name: names.get(a.member_id) ?? "" }));
    return ok({ alerts } satisfies AlertsResponse);
  });
}
