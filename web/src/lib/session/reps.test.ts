import { describe, expect, it } from "vitest";
import { FaultDetector, MedianFilter, RepCounter, SIT_TO_STAND_RULE } from "./reps";
import { TRACKED } from "./exercises";

function run(counter: RepCounter, angles: (number | null)[]) {
  for (const a of angles) counter.update(a);
  return counter.reps;
}

describe("RepCounter, starting bent (sit to stand)", () => {
  it("counts a rep only after sitting down again", () => {
    const c = new RepCounter();
    expect(run(c, [100, 170])).toBe(0);
    expect(run(c, [100])).toBe(1);
    expect(run(c, [170, 100, 172, 98])).toBe(3);
  });
  it("does not count a rise that stops halfway", () => {
    expect(run(new RepCounter(), [100, 140, 148, 120, 100])).toBe(0);
  });
  it("ignores wobble between thresholds and untracked frames", () => {
    expect(run(new RepCounter(), [100, null, 135, 145, 170, 152, 140, null, 100])).toBe(1);
  });
  it("does not count someone who starts standing and sits once", () => {
    expect(run(new RepCounter(), [175, 100])).toBe(0);
  });
  it("keeps the range of the knee angle", () => {
    const c = new RepCounter();
    run(c, [95, 172, 101]);
    expect([c.minDeg, c.maxDeg]).toEqual([95, 172]);
  });
});

describe("RepCounter, starting straight (mini squat)", () => {
  const rule = { rest: "straight", bentBelowDeg: 150, straightAboveDeg: 162 } as const;
  it("counts down and back up as one rep", () => {
    expect(run(new RepCounter(rule), [175, 140, 175, 138, 176])).toBe(2);
  });
  it("does not count a dip that is too shallow", () => {
    expect(run(new RepCounter(rule), [175, 155, 175])).toBe(0);
  });
});

describe("MedianFilter", () => {
  it("drops a single-frame jump", () => {
    const f = new MedianFilter(3);
    expect([100, 100, 180, 100].map((v) => f.push(v))).toEqual([100, 100, 100, 100]);
  });
});

describe("FaultDetector", () => {
  const fired = (d: FaultDetector, angles: number[]) => angles.map((a) => d.update(a)).filter(Boolean).length;
  const sts = () => new FaultDetector(SIT_TO_STAND_RULE, TRACKED.sit_to_stand!.faults[0]);
  const half = [110, 145, 110];
  const full = [110, 170, 110];

  it("fires after two half stands in a row", () => {
    const d = sts();
    expect(fired(d, half)).toBe(0);
    expect(fired(d, half)).toBe(1);
  });
  it("starts over after a full stand", () => {
    expect(fired(sts(), [...half, ...full, ...half, ...full, ...half])).toBe(0);
  });
  it("ignores shifting on the chair", () => {
    expect(fired(sts(), [110, 126, 110, 128, 110, 127, 110])).toBe(0);
  });
  it("fires for small rises just past the seated line", () => {
    expect(fired(sts(), [110, 132, 110, 134, 110])).toBe(1);
  });
  it("ignores a movement already under way when the set starts", () => {
    expect(fired(sts(), [134, 110, 134, 110])).toBe(0);
  });
  it("fires for shallow mini squats, which rest straight", () => {
    const t = TRACKED.mini_squat!;
    const d = new FaultDetector(t.rule, t.faults[0]);
    expect(fired(d, [175, 155, 175, 154, 175])).toBe(1);
    expect(fired(d, [175, 140, 175, 140, 175, 140, 175])).toBe(0);
  });
});
