// GET /api/members/{id}: everything the provider's detail page needs.
import type { NextRequest } from "next/server";
import { getDb, today } from "@/lib/data";
import { currentPlan, findMember, memberSummary } from "@/lib/engine";
import { handle, ok } from "@/lib/http";
import type { MemberDetailResponse } from "@/lib/api-types";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/members/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const db = getDb();
    const member = findMember(db, id);
    const appUrl = process.env.APP_URL ?? new URL(req.url).origin;
    return ok({
      today: today(db),
      member,
      member_link: `${appUrl}/m/${member.access_token}`,
      summary: memberSummary(db, member),
      plan: currentPlan(db, id) ?? null,
      sessions: db.sessions.filter((s) => s.member_id === id).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for)),
      checkins: db.checkins.filter((c) => c.member_id === id).sort((a, b) => a.at.localeCompare(b.at)),
      calls: db.calls.filter((c) => c.member_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
      alerts: db.alerts.filter((a) => a.member_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    } satisfies MemberDetailResponse);
  });
}
