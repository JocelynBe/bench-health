// POST /api/sessions/{id}/log?t={token}&run={time the page was opened}: appends the session page's debug lines to a local file,
// data/session-logs/{id}_{run}.log, one file per run, so a run can be read afterwards. Not in SPEC.md: a debugging aid.
import fs from "node:fs";
import path from "node:path";
import type { NextRequest } from "next/server";
import { getDb } from "@/lib/data";
import { memberByToken, NotFound } from "@/lib/engine";
import { body, fail, handle, ok, token } from "@/lib/http";
import { DATA_PATH } from "@/lib/store";

const MAX_LOG_BYTES = 20 * 1024 * 1024;
const SESSION_LOG_DIR = path.join(path.dirname(DATA_PATH), "session-logs");

export async function POST(req: NextRequest, ctx: RouteContext<"/api/sessions/[id]/log">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const db = getDb();
    const member = memberByToken(db, token(req));
    if (!db.sessions.some((s) => s.id === id && s.member_id === member.id)) throw new NotFound(`session ${id} not found for this member`);
    const { lines } = await body<{ lines?: unknown }>(req);
    if (!Array.isArray(lines) || lines.some((l) => typeof l !== "string")) return fail("lines must be an array of strings");
    fs.mkdirSync(SESSION_LOG_DIR, { recursive: true });
    const run = new URL(req.url).searchParams.get("run") ?? "";
    if (!/^\d{8}-\d{6}$/.test(run)) return fail("run must look like 20261205-094414");
    const file = path.join(SESSION_LOG_DIR, `${id}_${run}.log`);
    if (lines.length > 500 || (fs.existsSync(file) && fs.statSync(file).size > MAX_LOG_BYTES)) return fail("log is full", 413);
    fs.appendFileSync(file, lines.map((l) => `${String(l).replace(/\s*\n\s*/g, " ").slice(0, 2000)}\n`).join(""));
    return ok({ ok: true });
  });
}
