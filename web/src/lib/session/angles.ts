// Joint angles from one frame of tracked body landmarks.
// Landmark order is MediaPipe Pose (33 points).

export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface PoseFrame {
  t_ms: number;
  /** Image coordinates, 0 to 1. */
  landmarks: Landmark[];
  /** Metres, origin between the hips. Empty when the model gives none. */
  world: Landmark[];
}

export type Side = "left" | "right";

export const JOINTS = {
  left: { shoulder: 11, hip: 23, knee: 25, ankle: 27 },
  right: { shoulder: 12, hip: 24, knee: 26, ankle: 28 },
} as const;

/** Angle at b between a and c, in degrees (180 = straight). */
export function angleDeg(a: Landmark, b: Landmark, c: Landmark): number | null {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const nu = Math.hypot(...u);
  const nv = Math.hypot(...v);
  if (!nu || !nv) return null;
  const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (nu * nv);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

function jointAngle(frame: PoseFrame, a: number, b: number, c: number): number | null {
  const points = frame.world.length ? frame.world : frame.landmarks;
  const [pa, pb, pc] = [points[a], points[b], points[c]];
  if (!pa || !pb || !pc) return null;
  return angleDeg(pa, pb, pc);
}

/** Knee angle between hip and ankle: about 180 standing, about 90 seated. */
export function kneeAngleDeg(frame: PoseFrame, side: Side): number | null {
  const j = JOINTS[side];
  return jointAngle(frame, j.hip, j.knee, j.ankle);
}

/** Hip angle between shoulder and knee: about 180 standing upright. */
export function hipAngleDeg(frame: PoseFrame, side: Side): number | null {
  const j = JOINTS[side];
  return jointAngle(frame, j.shoulder, j.hip, j.knee);
}

/**
 * How far the body is turned away from the camera: 0 = facing it, 90 = side-on.
 * Needs world landmarks; averages the shoulder line and the hip line.
 */
export function facingAngleDeg(frame: PoseFrame): number | null {
  const turn = (a?: Landmark, b?: Landmark) =>
    a && b ? (Math.atan2(Math.abs(a.z - b.z), Math.abs(a.x - b.x)) * 180) / Math.PI : null;
  const w = frame.world;
  const parts = [turn(w[JOINTS.left.shoulder], w[JOINTS.right.shoulder]), turn(w[JOINTS.left.hip], w[JOINTS.right.hip])].filter(
    (v): v is number => v !== null,
  );
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

/** How far the trunk (hips to shoulders) leans away from upright, in degrees. Needs world landmarks. */
export function trunkLeanDeg(frame: PoseFrame): number | null {
  const w = frame.world;
  const [ls, rs, lh, rh] = [w[JOINTS.left.shoulder], w[JOINTS.right.shoulder], w[JOINTS.left.hip], w[JOINTS.right.hip]];
  if (!ls || !rs || !lh || !rh) return null;
  const d = { x: (ls.x + rs.x - lh.x - rh.x) / 2, y: (ls.y + rs.y - lh.y - rh.y) / 2, z: (ls.z + rs.z - lh.z - rh.z) / 2 };
  // y points down in MediaPipe, so upright is -y.
  return (Math.atan2(Math.hypot(d.x, d.z), -d.y) * 180) / Math.PI;
}
