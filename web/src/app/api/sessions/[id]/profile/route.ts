// GET /api/sessions/{id}/profile?t={token}[&node={id}]: the member's profile for the session's voice coach. SPEC.md section 7.2.
import type { NextRequest } from "next/server";
import type { ProfileNodeResponse, ProfileSkeletonResponse } from "@/lib/api-types";
import { preflight } from "@/lib/cors";
import { getDb } from "@/lib/data";
import { memberByToken, NotFound } from "@/lib/engine";
import { handle, ok, token } from "@/lib/http";
import { profileNode, profileSkeleton } from "@/lib/profile";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/sessions/[id]/profile">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const db = getDb();
    const member = memberByToken(db, token(req));
    if (!db.sessions.some((s) => s.id === id && s.member_id === member.id)) throw new NotFound(`session ${id} not found for this member`);
    const nodeId = new URL(req.url).searchParams.get("node");
    if (!nodeId) return ok(profileSkeleton(db, member) satisfies ProfileSkeletonResponse);
    const node = profileNode(db, member, nodeId);
    if (!node) throw new NotFound(`no profile node ${nodeId}`);
    return ok(node satisfies ProfileNodeResponse);
  });
}

export const OPTIONS = preflight;
