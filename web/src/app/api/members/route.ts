// GET /api/members: provider's patient list. POST /api/members: enroll a patient and draft a plan.
import { getDb, mutate, now } from "@/lib/data";
import { generatePlan } from "@/lib/careplan";
import { memberSummary } from "@/lib/engine";
import { body, fail, handle, ok } from "@/lib/http";
import { newId, newToken } from "@/lib/ids";
import type { EnrollRequest, EnrollResponse, MembersResponse } from "@/lib/api-types";
import type { Member } from "@/lib/types";

const ORDER = { needs_attention: 0, draft: 1, active: 2, completed: 3, stopped: 4 };

export async function GET() {
  return handle(() => {
    const db = getDb();
    const list = db.members.map((m) => memberSummary(db, m)).sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
    return ok({ members: list, open_alerts: db.alerts.filter((a) => a.status === "open").length } satisfies MembersResponse);
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<EnrollRequest>(req);
    const missing = (["name", "phone", "age", "knee", "baseline_pain"] as const).filter((k) => b[k] === undefined || b[k] === "");
    if (missing.length) return fail(`missing: ${missing.join(", ")}`);
    if (!["left", "right", "both"].includes(b.knee)) return fail("knee must be left, right or both");
    const db = getDb();
    const member: Member = {
      id: newId("mem"),
      name: b.name.trim(),
      phone: b.phone.trim(),
      age: Number(b.age),
      knee: b.knee,
      baseline_pain: Math.max(0, Math.min(10, Number(b.baseline_pain))),
      clinical_note: b.clinical_note?.trim() ?? "",
      provider_id: db.providers[0]?.id ?? "prov_001",
      access_token: newToken(),
      preferred_time: b.preferred_time ?? "09:00",
      created_at: now(db).toISOString(),
      demo_persona: "live",
    };
    // Claude call happens outside mutate(), so a slow answer doesn't hold the data file.
    const plan = await generatePlan(member, { weeks: b.weeks, sessions_per_week: b.sessions_per_week });
    mutate((d) => {
      d.members.push(member);
      d.plans.push(plan);
    });
    return ok({ member, plan } satisfies EnrollResponse, 201);
  });
}
