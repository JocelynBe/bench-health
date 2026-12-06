// Puts a 3D avatar with a Mixamo-style skeleton into the position of a reference frame (33 MediaPipe points).
// Each limb bone is turned so it points the way the matching body segment points; the feet stay where they are.
import { Quaternion, Vector3, type Bone, type Object3D, type SkinnedMesh } from "three";

type P = number[];
/** Reference axes (x forward, y up, z to the patient's right) to the avatar's (x to its left, y up, z forward). */
const v = (p: P) => new Vector3(-p[2], p[1], p[0]);
const mid = (a: P, b: P) => v(a).add(v(b)).multiplyScalar(0.5);
const dir = (from: Vector3, to: Vector3) => to.clone().sub(from).normalize();
/** The way a body segment points, seen from the side: the camera's sideways depth is too noisy to follow. */
const side = (from: Vector3, to: Vector3) => to.clone().sub(from).setX(0).normalize();

interface Rest {
  bone: Bone;
  /** Orientation and position in the armature's space, in the avatar's rest pose. */
  quat: Quaternion;
  pos: Vector3;
}

const NAMES = [
  "Hips", "Spine", "Spine1", "Spine2",
  "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand", "RightShoulder", "RightArm", "RightForeArm", "RightHand",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot",
] as const;
type Name = (typeof NAMES)[number];

export class AvatarPoser {
  private rest = {} as Record<Name, Rest>;
  private target = {} as Record<Name, Quaternion>;
  /** The pose shown now, kept here because the avatar's own animation rewrites its bones every frame. */
  private now = {} as Record<Name, Quaternion>;
  private nowHips = new Vector3();
  private shown = false;

  constructor(armature: Object3D) {
    // The rest pose is read from the skin's bind matrices, so it does not matter how the avatar stands now.
    let skin: SkinnedMesh | undefined;
    armature.traverse((o) => {
      if (!skin && (o as SkinnedMesh).isSkinnedMesh) skin = o as SkinnedMesh;
    });
    if (!skin) throw new Error("the avatar has no skinned mesh");
    const { bones, boneInverses } = skin.skeleton;
    for (const n of NAMES) {
      const i = bones.findIndex((b) => b.name === n);
      if (i < 0) throw new Error(`the avatar has no ${n} bone`);
      const quat = new Quaternion();
      const pos = new Vector3();
      boneInverses[i].clone().invert().decompose(pos, quat, new Vector3());
      this.rest[n] = { bone: bones[i], quat, pos };
    }
  }

  private restDir(from: Name, to: Name) {
    return dir(this.rest[from].pos, this.rest[to].pos);
  }

  /** Works out the pose for these points. `apply` then moves the avatar towards it. */
  aim(points: P[]) {
    const r = this.rest;
    const world = {} as Record<Name, Quaternion>;
    const turn = (n: Name, from: Vector3, to: Vector3) => (world[n] = new Quaternion().setFromUnitVectors(from, to).multiply(r[n].quat));

    // The trunk moves as one piece, from the hips to the shoulders.
    const hipMid = mid(points[23], points[24]);
    const trunk = new Quaternion().setFromUnitVectors(dir(r.Hips.pos, mid2(r.LeftArm.pos, r.RightArm.pos)), side(hipMid, mid(points[11], points[12])));
    for (const n of ["Hips", "Spine", "Spine1", "Spine2", "LeftShoulder", "RightShoulder"] as const) world[n] = trunk.clone().multiply(r[n].quat);

    // Both legs do the same thing in these exercises: each takes the average of the two measured legs, so the feet stay level.
    const thigh = side(v(points[23]), v(points[25])).add(side(v(points[24]), v(points[26]))).normalize();
    const shank = side(v(points[25]), v(points[27])).add(side(v(points[26]), v(points[28]))).normalize();
    for (const [upper, lower, foot] of [["LeftUpLeg", "LeftLeg", "LeftFoot"], ["RightUpLeg", "RightLeg", "RightFoot"]] as const) {
      turn(upper, this.restDir(upper, lower), thigh);
      turn(lower, this.restDir(lower, foot), shank);
      // The foot stays flat on the floor.
      world[foot] = r[foot].quat.clone();
    }
    // The arms are crossed on the chest, as the exercise asks. The camera's arm points are too noisy in depth to follow.
    const up = new Vector3(0, 1, 0).applyQuaternion(trunk);
    const fwd = new Vector3(0, 0, 1).applyQuaternion(trunk);
    const out = new Vector3(1, 0, 0).applyQuaternion(trunk);
    const arm = (upper: Name, lower: Name, hand: Name, side: 1 | -1) => {
      turn(upper, this.restDir(upper, lower), up.clone().multiplyScalar(-1).addScaledVector(fwd, 0.25).addScaledVector(out, side * 0.2).normalize());
      const d = turn(lower, this.restDir(lower, hand), out.clone().multiplyScalar(-side).addScaledVector(up, 0.75).addScaledVector(fwd, 0.45).normalize());
      world[hand] = d.clone().multiply(r[lower].quat.clone().invert()).multiply(r[hand].quat);
    };
    arm("LeftArm", "LeftForeArm", "LeftHand", 1);
    arm("RightArm", "RightForeArm", "RightHand", -1);

    this.target = world;
  }

  /** Moves the avatar a fraction `k` (0 to 1) of the way to the aimed pose. Call every rendered frame, after the avatar's own animation. */
  apply(k = 1) {
    if (!this.target.Hips) return;
    const k1 = this.shown ? k : 1;
    const world = {} as Record<Name, Quaternion>;
    for (const n of NAMES) {
      const { bone } = this.rest[n];
      const parent = world[bone.parent?.name as Name];
      const local = parent ? parent.clone().invert().multiply(this.target[n]) : this.target[n].clone();
      const q = this.shown ? this.now[n].slerp(local, k1) : (this.now[n] = local);
      bone.quaternion.copy(q);
      world[n] = parent ? parent.clone().multiply(q) : q.clone();
    }
    // The hips go where the shown legs put them above the planted feet, so the feet never slide or lift.
    const r = this.rest;
    const turned = (n: Name, to: Name) => r[to].pos.clone().sub(r[n].pos).applyQuaternion(world[n].clone().multiply(r[n].quat.clone().invert()));
    const above = (upper: Name, lower: Name, foot: Name) => r[foot].pos.clone().sub(turned("Hips", upper)).sub(turned(upper, lower)).sub(turned(lower, foot));
    this.nowHips.copy(above("LeftUpLeg", "LeftLeg", "LeftFoot").add(above("RightUpLeg", "RightLeg", "RightFoot")).multiplyScalar(0.5));
    r.Hips.bone.position.copy(this.nowHips);
    this.shown = true;
  }

  /** Hands the body back to the avatar's own animation. */
  release() {
    this.target = {} as Record<Name, Quaternion>;
    this.shown = false;
  }

  /** Where the seat of a chair goes for these points: under the hips, in the armature's space. */
  seat(points: P[]) {
    this.aim(points);
    this.shown = false;
    this.apply();
    return this.nowHips.clone();
  }
}

const mid2 = (a: Vector3, b: Vector3) => a.clone().add(b).multiplyScalar(0.5);
