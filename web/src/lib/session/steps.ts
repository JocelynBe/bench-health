// Tutorial steps of an exercise and the check that the patient did each one.
import sitToStand from "./references/sit_to_stand.reference.json";

/** Joint angles in degrees. Knee and hip: 180 = straight. Trunk: forward lean from upright. */
export interface StepAngles {
  knee: number;
  hip: number;
  trunk: number;
}

export interface StepMatch {
  knee_min?: number;
  knee_max?: number;
  hip_min?: number;
  hip_max?: number;
  trunk_min?: number;
  trunk_max?: number;
}

export interface ExerciseStep {
  id: string;
  name: string;
  cue: string;
  /** "start" is done once before the reps, "rep" is part of every rep. */
  role: string;
  /** Index into the timeline of the frame that shows this step. */
  frame: number;
  t_ms: number;
  angles: StepAngles;
  match: StepMatch;
}

export interface ReferenceFrame extends StepAngles {
  t_ms: number;
  /** 33 MediaPipe Pose points, metres: x forward, y up, z to the patient's right, origin between the ankles. */
  points: number[][];
}

export interface ExerciseReference {
  exercise_id: string;
  duration_ms: number;
  steps: ExerciseStep[];
  timeline: ReferenceFrame[];
}

export const REFERENCES: Record<string, ExerciseReference> = { sit_to_stand: sitToStand };

export function stepMatched(step: ExerciseStep, a: StepAngles): boolean {
  const m = step.match;
  return (
    a.knee >= (m.knee_min ?? -Infinity) &&
    a.knee <= (m.knee_max ?? Infinity) &&
    a.hip >= (m.hip_min ?? -Infinity) &&
    a.hip <= (m.hip_max ?? Infinity) &&
    a.trunk >= (m.trunk_min ?? -Infinity) &&
    a.trunk <= (m.trunk_max ?? Infinity)
  );
}

/** Index of the step the patient is on after this frame; steps.length when all are done. */
export function advanceStep(steps: ExerciseStep[], current: number, a: StepAngles): number {
  return current < steps.length && stepMatched(steps[current], a) ? current + 1 : current;
}
