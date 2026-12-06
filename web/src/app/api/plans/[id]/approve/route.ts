// POST /api/plans/{id}/approve: the provider taps "Start program".
import type { NextRequest } from "next/server";
import { mutate } from "@/lib/data";
import { approvePlan, findMember } from "@/lib/engine";
import { handle, ok } from "@/lib/http";
import type { ApproveResponse } from "@/lib/api-types";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/plans/[id]/approve">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const appUrl = process.env.APP_URL ?? new URL(req.url).origin;
    const out = mutate((db) => {
      const plan = approvePlan(db, id, db.providers[0]?.id ?? "prov_001");
      const member = findMember(db, plan.member_id);
      return { plan, member_link: `${appUrl}/m/${member.access_token}` } satisfies ApproveResponse;
    });
    return ok(out);
  });
}
