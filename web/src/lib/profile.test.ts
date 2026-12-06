import { describe, expect, it } from "vitest";
import { profileNode, profileSkeleton } from "./profile";
import { buildSeedDb } from "./seed";

describe("profile nodes", () => {
  const db = buildSeedDb();
  const member = db.members[0];

  it("lists every node of the skeleton, and each one opens", () => {
    const skeleton = profileSkeleton(db, member);
    expect(skeleton.summary).toContain(member.name.split(" ")[0]);
    expect(skeleton.nodes.map((n) => n.id)).toEqual(["profile", "plan", "sessions", "checkins", "calls", "alerts", "notes"]);
    for (const n of skeleton.nodes) expect(profileNode(db, member, n.id)?.id).toBe(n.id);
  });

  it("links a node to nodes that open, and only to this member's records", () => {
    const sessions = profileNode(db, member, "sessions")!;
    expect(sessions.links.length).toBeGreaterThan(0);
    for (const l of sessions.links) expect(profileNode(db, member, l.id)?.id).toBe(l.id);
    const other = db.sessions.find((s) => s.member_id !== member.id)!;
    expect(profileNode(db, member, `session:${other.id}`)).toBeUndefined();
    expect(profileNode(db, member, "nope")).toBeUndefined();
  });

  it("shows notes written by the coach", () => {
    const withNote = { ...db, notes: [{ id: "note_1", member_id: member.id, at: "2026-12-05T10:00:00Z", by: "session_coach" as const, session_id: "ses_x", text: "Sharp pain when standing." }] };
    expect(profileNode(withNote, member, "notes")!.content).toContain("Sharp pain when standing.");
  });
});
