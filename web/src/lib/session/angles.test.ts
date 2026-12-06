import { describe, expect, it } from "vitest";
import { facingAngleDeg, hipAngleDeg, JOINTS, kneeAngleDeg, type Landmark, type PoseFrame } from "./angles";

function frame(points: Record<number, [number, number, number]>, space: "world" | "landmarks" = "world"): PoseFrame {
  const list: Landmark[] = [];
  for (const [i, [x, y, z]] of Object.entries(points)) list[Number(i)] = { x, y, z, visibility: 1 };
  return { t_ms: 0, landmarks: space === "landmarks" ? list : [], world: space === "world" ? list : [] };
}

const L = JOINTS.left;
const R = JOINTS.right;

describe("knee and hip angles", () => {
  it("reads a straight leg as 180 degrees", () => {
    const f = frame({ [L.shoulder]: [0, -0.5, 0], [L.hip]: [0, 0, 0], [L.knee]: [0, 0.4, 0], [L.ankle]: [0, 0.8, 0] });
    expect(kneeAngleDeg(f, "left")).toBeCloseTo(180);
    expect(hipAngleDeg(f, "left")).toBeCloseTo(180);
  });

  it("reads a seated leg as 90 degrees at knee and hip", () => {
    const f = frame({ [R.shoulder]: [0, -0.5, 0], [R.hip]: [0, 0, 0], [R.knee]: [0.4, 0, 0], [R.ankle]: [0.4, 0.4, 0] });
    expect(kneeAngleDeg(f, "right")).toBeCloseTo(90);
    expect(hipAngleDeg(f, "right")).toBeCloseTo(90);
  });

  it("uses depth, so a thigh pointing at the camera is still 90 degrees", () => {
    const f = frame({ [L.hip]: [0, 0, 0], [L.knee]: [0, 0, -0.4], [L.ankle]: [0, 0.4, -0.4] });
    expect(kneeAngleDeg(f, "left")).toBeCloseTo(90);
  });

  it("falls back to image landmarks when there are no world landmarks", () => {
    const f = frame({ [L.hip]: [0.5, 0.5, 0], [L.knee]: [0.6, 0.5, 0], [L.ankle]: [0.6, 0.6, 0] }, "landmarks");
    expect(kneeAngleDeg(f, "left")).toBeCloseTo(90);
  });

  it("returns null when a landmark is missing", () => {
    const f = frame({ [L.hip]: [0, 0, 0], [L.knee]: [0, 0.4, 0] });
    expect(kneeAngleDeg(f, "left")).toBeNull();
    expect(kneeAngleDeg(f, "right")).toBeNull();
    expect(hipAngleDeg(f, "left")).toBeNull();
  });

  it("reads the facing angle as 0 facing the camera, 90 side-on, 45 in between", () => {
    const body = (dx: number, dz: number) =>
      frame({ [L.shoulder]: [dx, -0.5, dz], [R.shoulder]: [-dx, -0.5, -dz], [L.hip]: [dx, 0, dz], [R.hip]: [-dx, 0, -dz] });
    expect(facingAngleDeg(body(0.2, 0))).toBeCloseTo(0);
    expect(facingAngleDeg(body(0, 0.2))).toBeCloseTo(90);
    expect(facingAngleDeg(body(0.2, 0.2))).toBeCloseTo(45);
    expect(facingAngleDeg(frame({}))).toBeNull();
  });
});
