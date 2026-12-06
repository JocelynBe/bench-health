// PATCH /api/alerts/{id} { status: "acknowledged" | "resolved" }
import type { NextRequest } from "next/server";
import { mutate } from "@/lib/data";
import { NotFound } from "@/lib/engine";
import { body, fail, handle, ok } from "@/lib/http";
import type { Alert } from "@/lib/types";

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/alerts/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { status } = await body<{ status: Alert["status"] }>(req);
    if (!["open", "acknowledged", "resolved"].includes(status)) return fail("status must be open, acknowledged or resolved");
    const alert = mutate((db) => {
      const a = db.alerts.find((x) => x.id === id);
      if (!a) throw new NotFound(`alert ${id} not found`);
      a.status = status;
      return a;
    });
    return ok({ alert });
  });
}
