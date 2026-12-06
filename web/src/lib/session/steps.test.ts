import { describe, expect, it } from "vitest";
import { REFERENCES, advanceStep, stepMatched } from "./steps";

const ref = REFERENCES.sit_to_stand;

describe("sit to stand reference", () => {
  it("has the four steps in order, each matching its own frame", () => {
    expect(ref.steps.map((s) => s.id)).toEqual(["sit", "lean_forward", "stand_up", "sit_down"]);
    for (const s of ref.steps) expect(stepMatched(s, ref.timeline[s.frame])).toBe(true);
  });

  it("passes every step in order when the reference rep is played", () => {
    let step = 0;
    for (const f of ref.timeline) step = advanceStep(ref.steps, step, f);
    expect(step).toBe(ref.steps.length);
  });

  it("does not pass lean forward when the patient stays upright", () => {
    const lean = ref.steps[1];
    expect(stepMatched(lean, { knee: 100, hip: 100, trunk: 5 })).toBe(false);
  });

  it("does not pass stand up when the hips stay bent", () => {
    const stand = ref.steps[2];
    expect(stepMatched(stand, { knee: 170, hip: 140, trunk: 30 })).toBe(false);
  });
});
