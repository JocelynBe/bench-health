"use client";
// The inbox, run by the care agent: every item arrives with a drafted next step that the doctor
// approves, edits or dismisses. Nothing is carried out without approval. Like Today, it is sorted
// by what needs the doctor first, and color is reserved: red for urgent, violet for the agent.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { approve, dismiss, reopen, reviseDraft, type ActionType, type Decision, type Drafted } from "../_lib/agent";
import { listAlerts } from "../_lib/api";
import { chartHref } from "../_lib/chart";
import type { InboxItem } from "../_lib/ehr";
import { useAsync } from "../_lib/useAsync";
import { useDecisions, useDrafts } from "../_lib/useInboxAgent";
import { inboxItems } from "./Inbox";
import { ErrorBox, Loading } from "./ui";

const ACTION: Record<ActionType, { label: string; done: string }> = {
  rx: { label: "Rx", done: "Sent to pharmacy" },
  order: { label: "Order", done: "Ordered" },
  message: { label: "Message", done: "Sent" },
  agent_task: { label: "Agent", done: "Handed to the agent" },
  referral: { label: "Referral", done: "Referred" },
  schedule: { label: "Schedule", done: "Scheduled" },
  note: { label: "Note", done: "Signed" },
  plan_change: { label: "PT plan", done: "Plan updated" },
};

// Decisions saved in this browser before an action type was renamed still show.
const actionOf = (t: string) => ACTION[t as ActionType] ?? { label: t === "nurse_task" ? "Agent" : t, done: "Done" };

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const Spark = () => <span className="text-violet-600">✦</span>;

type Group = "first" | "decide" | "signoff";
function groupOf(i: InboxItem, d?: Drafted): Group {
  if (i.urgent || d?.draft.risk === "high") return "first";
  if (d?.draft.sign_off_only && d.draft.risk === "low") return "signoff";
  return "decide";
}

export function AgentInbox() {
  const params = useSearchParams();
  const router = useRouter();
  const { data: alerts, error, reload } = useAsync(listAlerts, "inbox");
  const decided = useDecisions();
  const open = alerts ? inboxItems(alerts).filter((i) => !decided[i.id]) : null;
  const { drafts, update } = useDrafts(open);
  const [tab, setTab] = useState<"review" | "done">("review");
  const [bulk, setBulk] = useState<"idle" | "confirm" | "busy">("idle");

  if (error) return <ErrorBox error={error} />;
  if (!open) return <Loading label="Loading inbox…" />;

  const done = Object.entries(decided)
    .map(([id, d]) => ({ id, ...d }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const ready = open.filter((i) => drafts[i.id]);
  const fromClaude = ready.some((i) => drafts[i.id].draft.source === "claude");
  const groups: Record<Group, InboxItem[]> = { first: [], decide: [], signoff: [] };
  for (const i of open) groups[groupOf(i, drafts[i.id])].push(i);
  const ordered = [...groups.first, ...groups.decide, ...groups.signoff];

  const selectedId = params.get("item") ?? (tab === "review" ? ordered[0]?.id : done[0]?.id);
  const select = (id: string) => router.replace(`/provider/inbox?item=${id}`, { scroll: false });
  const current = open.find((i) => i.id === selectedId);
  const currentDone = !current ? done.find((d) => d.id === selectedId) : undefined;

  async function approveAll() {
    setBulk("busy");
    for (const i of groups.signoff) {
      const { draft } = drafts[i.id];
      await approve(i, draft, draft.actions.filter((a) => a.text.trim())).catch(() => {});
    }
    setBulk("idle");
    reload();
  }

  const row = (i: InboxItem) => <Row key={i.id} item={i} drafted={drafts[i.id]} active={i.id === selectedId} onClick={() => select(i.id)} />;

  return (
    <div className="mx-auto max-w-7xl">
      <header className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Inbox</h1>
        <p className="text-sm text-slate-500">
          {open.length} to review · <Spark /> next steps drafted for {ready.length}
          {ready.length < open.length && <span className="text-slate-400"> (drafting…)</span>}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <section className="min-w-0">
          <div className="mb-3 flex gap-4 border-b border-slate-200 text-sm">
            {(["review", "done"] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTab(t);
                  router.replace("/provider/inbox", { scroll: false });
                }}
                className={`-mb-px pb-2 font-medium ${tab === t ? "border-b-2 border-slate-900 text-slate-900" : "text-slate-500 hover:text-slate-800"}`}
              >
                {t === "review" ? `To review ${open.length}` : `Done ${done.length}`}
              </button>
            ))}
          </div>

          <div className="max-h-[calc(100vh-200px)] space-y-5 overflow-y-auto pr-1">
            {tab === "review" && (
              <>
                {groups.first.length > 0 && (
                  <ListGroup
                    title={
                      <>
                        Needs you first <span className="ml-1.5 rounded-full bg-red-600 px-1.5 text-[11px] font-semibold text-white">{groups.first.length}</span>
                      </>
                    }
                  >
                    {groups.first.map(row)}
                  </ListGroup>
                )}
                {groups.decide.length > 0 && <ListGroup title={`To decide · ${groups.decide.length}`}>{groups.decide.map(row)}</ListGroup>}
                {groups.signoff.length > 0 && (
                  <ListGroup
                    title={`Just sign off · ${groups.signoff.length}`}
                    action={
                      bulk === "confirm" ? (
                        <span className="flex items-center gap-2 normal-case tracking-normal">
                          <button onClick={approveAll} className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700">
                            Approve {groups.signoff.length}
                          </button>
                          <button onClick={() => setBulk("idle")} className="text-xs font-normal text-slate-500 hover:text-slate-800">
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          disabled={bulk === "busy"}
                          onClick={() => setBulk("confirm")}
                          className="text-xs font-medium normal-case tracking-normal text-slate-700 hover:text-slate-900 hover:underline disabled:opacity-50"
                        >
                          {bulk === "busy" ? "Approving…" : "Approve all"}
                        </button>
                      )
                    }
                  >
                    {groups.signoff.map(row)}
                  </ListGroup>
                )}
                {open.length === 0 && <p className="py-6 text-sm text-slate-500">All caught up.</p>}
              </>
            )}
            {tab === "done" &&
              (done.length ? (
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white">
                  {done.map((d) => (
                    <li key={d.id}>
                      <button onClick={() => select(d.id)} className={`block w-full px-4 py-3 text-left hover:bg-slate-50 ${d.id === selectedId ? "bg-slate-100" : ""}`}>
                        <div className="flex justify-between gap-2 text-sm">
                          <span className="font-semibold text-slate-900">{d.item.patient}</span>
                          <span className="text-xs text-slate-400">
                            {d.status === "approved" ? "Approved" : "Dismissed"} {fmtTime(d.at)}
                          </span>
                        </div>
                        <p className="truncate text-sm text-slate-500">{d.summary || d.item.text}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-sm text-slate-500">Nothing approved yet.</p>
              ))}
          </div>
        </section>

        <section className="min-w-0 lg:pt-9">
          {current ? (
            <Detail
              key={current.id}
              item={current}
              drafted={drafts[current.id]}
              onUpdate={(v) => update(current, v)}
              onDone={() => {
                const next = ordered.find((i) => i.id !== current.id);
                if (next) select(next.id);
                if (current.alert) reload();
              }}
            />
          ) : currentDone ? (
            <DoneDetail id={currentDone.id} d={currentDone} />
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">Select an item.</div>
          )}
          {!fromClaude && ready.length > 0 && <p className="mt-2 text-xs text-slate-400">Claude is offline, so drafts come from the clinic&apos;s protocols.</p>}
        </section>
      </div>
    </div>
  );
}

function ListGroup({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
        <h2 className="flex items-center">{title}</h2>
        {action}
      </div>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white">{children}</ul>
    </div>
  );
}

function Row({ item, drafted, active, onClick }: { item: InboxItem; drafted?: Drafted; active: boolean; onClick: () => void }) {
  const d = drafted?.draft;
  const urgent = groupOf(item, drafted) === "first";
  return (
    <li>
      <button
        onClick={onClick}
        className={`block w-full border-l-[3px] px-3.5 py-2.5 text-left ${urgent ? "border-l-red-500" : "border-l-transparent"} ${active ? "bg-slate-100" : "hover:bg-slate-50"}`}
      >
        <div className="flex items-baseline gap-2 text-sm">
          <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{item.patient}</span>
          <span className="shrink-0 text-xs text-slate-400">
            {item.program ?? item.kind} · {item.when}
          </span>
        </div>
        <p className="truncate text-sm text-slate-600">{item.text}</p>
        <p className="truncate text-[13px] text-slate-500">
          {d ? (
            <>
              <Spark /> {d.summary}
            </>
          ) : (
            <span className="animate-pulse">
              <Spark /> Drafting…
            </span>
          )}
        </p>
      </button>
    </li>
  );
}

function Detail({ item, drafted, onUpdate, onDone }: { item: InboxItem; drafted?: Drafted; onUpdate: (v: Drafted) => void; onDone: () => void }) {
  const draft = drafted?.draft;
  const [actions, setActions] = useState<(Decision["actions"][number] & { on: boolean })[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState("");
  const [busy, setBusy] = useState<null | "approve" | "dismiss" | "revise">(null);
  const [err, setErr] = useState<string | null>(null);
  const rows = actions ?? draft?.actions.map((a) => ({ ...a, on: true })) ?? [];
  const n = rows.filter((a) => a.on).length;
  const urgent = groupOf(item, drafted) === "first";
  const patient = drafted?.ctx.patient;

  async function run(kind: "approve" | "dismiss") {
    if (!draft) return;
    setBusy(kind);
    setErr(null);
    try {
      if (kind === "approve") await approve(item, draft, rows.filter((a) => a.on && a.text.trim()).map(({ type, text }) => ({ type, text })));
      else await dismiss(item, draft);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  }

  async function revise() {
    if (!draft || !drafted || !ask.trim()) return;
    setBusy("revise");
    setErr(null);
    try {
      const next = await reviseDraft(item, drafted.ctx, draft, ask.trim());
      onUpdate({ ...drafted, draft: next });
      setActions(null);
      setAsk("");
    } catch {
      setErr("The agent is offline right now. Edit the draft by hand instead.");
    } finally {
      setBusy(null);
    }
  }

  const tab = item.program === "Knee PT" ? "pt" : item.kind === "Result" ? "labs" : item.kind === "Rx refill" ? "meds" : undefined;

  return (
    <div className={`overflow-hidden rounded-xl border border-slate-200/80 bg-white ${urgent ? "border-l-[3px] border-l-red-500" : ""}`}>
      {/* What came in */}
      <div className="border-b border-slate-100 px-5 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <Link href={chartHref(item.patient_id, tab)} className="text-lg font-semibold text-slate-900 hover:underline">
            {item.patient}
          </Link>
          <span className="shrink-0 text-xs text-slate-400">
            {item.program ?? item.kind} · {item.when}
          </span>
        </div>
        {patient && (
          <p className="text-xs text-slate-500">
            {patient.age}
            {patient.sex} · {patient.mrn}
            {patient.allergies.some((a) => !/no known/i.test(a)) && <span className="text-slate-700"> · Allergies: {patient.allergies.join(", ")}</span>}
          </p>
        )}
        <p className="mt-2 text-[15px] text-slate-800">{item.text}</p>
      </div>

      {/* What the agent suggests */}
      <div className="px-5 py-4">
        {!draft ? (
          <p className="animate-pulse text-sm text-slate-500">
            <Spark /> The agent is reading the chart and drafting a next step…
          </p>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-xs text-slate-400">
                <Spark /> {draft.source === "claude" ? "Drafted by Claude" : "Drafted from clinic protocol"}
                {draft.risk === "high" && <span className="font-medium text-red-700"> · Urgent</span>}
              </p>
              <p className="mt-1 text-[15px] font-semibold text-slate-900">{draft.summary}</p>
            </div>

            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {rows.map((a, k) => (
                <li key={k} className="flex items-start gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    checked={a.on}
                    onChange={(e) => setActions(rows.map((r, j) => (j === k ? { ...r, on: e.target.checked } : r)))}
                    className="mt-1"
                    aria-label={`Include: ${a.text}`}
                  />
                  <span className="mt-0.5 w-16 shrink-0 text-xs text-slate-400">{actionOf(a.type).label}</span>
                  {editing ? (
                    <textarea
                      value={a.text}
                      rows={2}
                      onChange={(e) => {
                        const next = rows.map((r, j) => (j === k ? { ...r, text: e.target.value } : r));
                        setActions(next);
                        // Kept with the draft, so the edit is still there after leaving this item.
                        if (drafted && draft) onUpdate({ ...drafted, draft: { ...draft, actions: next.map(({ type, text }) => ({ type, text })) } });
                      }}
                      className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  ) : (
                    <span className={`text-sm ${a.on ? "text-slate-800" : "text-slate-400 line-through"}`}>{a.text}</span>
                  )}
                </li>
              ))}
            </ul>

            <p className="text-sm text-slate-600">
              <span className="font-medium text-slate-900">Why: </span>
              {draft.reasoning}
            </p>
            {draft.facts.length > 0 && <p className="text-xs text-slate-400">Based on: {draft.facts.join(" · ")}</p>}
            {draft.links && draft.links.length > 0 && (
              <div className="flex gap-4 text-sm">
                {draft.links.map((l) => (
                  <Link key={l.href} href={l.href} className="font-medium text-slate-900 underline decoration-slate-300 hover:decoration-slate-900">
                    {l.label} →
                  </Link>
                ))}
              </div>
            )}

            {err && <p className="text-sm text-red-700">{err}</p>}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <button
                disabled={!!busy || n === 0}
                onClick={() => run("approve")}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {busy === "approve" ? "Approving…" : `Approve ${n} action${n === 1 ? "" : "s"}`}
              </button>
              <button onClick={() => setEditing((e) => !e)} className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
                {editing ? "Done editing" : "Edit"}
              </button>
              <button disabled={!!busy} onClick={() => run("dismiss")} className="rounded-md px-3 py-2 text-sm text-slate-500 hover:text-slate-800">
                {busy === "dismiss" ? "Dismissing…" : "Dismiss"}
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  revise();
                }}
                className="ml-auto flex min-w-[240px] flex-1 gap-1.5"
              >
                <input
                  value={ask}
                  onChange={(e) => setAsk(e.target.value)}
                  placeholder="Ask the agent to change it…"
                  className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
                <button disabled={!!busy || !ask.trim()} className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50">
                  {busy === "revise" ? "Revising…" : "Revise"}
                </button>
              </form>
            </div>
            <p className="text-[11px] text-slate-400">The agent only drafts. Nothing is sent, ordered or changed until you approve.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function DoneDetail({ id, d }: { id: string; d: Decision }) {
  const pt = id.startsWith("alt_");
  return (
    <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <Link href={chartHref(d.item.patient_id, pt ? "pt" : undefined)} className="text-lg font-semibold text-slate-900 hover:underline">
          {d.item.patient}
        </Link>
        <span className="text-sm text-slate-500">
          {d.status === "approved" ? "✓ Approved" : "Dismissed"} at {fmtTime(d.at)}
        </span>
      </div>
      <p className="text-slate-700">{d.item.text}</p>
      {d.summary && (
        <p className="font-medium text-slate-900">
          <Spark /> {d.summary}
        </p>
      )}
      {d.actions.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {d.actions.map((a, n) => (
            <li key={n} className="flex items-start gap-3 px-3 py-2 text-sm">
              <span className="mt-0.5 w-16 shrink-0 text-xs text-slate-400">{actionOf(a.type).label}</span>
              <span className="flex-1 text-slate-700">{a.text}</span>
              <span className="shrink-0 text-xs text-slate-500">✓ {actionOf(a.type).done}</span>
            </li>
          ))}
        </ul>
      )}
      {!pt && (
        <button onClick={() => reopen(id)} className="text-sm text-slate-500 hover:text-slate-800 hover:underline">
          Undo: move back to To review
        </button>
      )}
    </div>
  );
}
