// How each exercise is counted by the camera. Exercises not listed here are not tracked:
// the patient follows the instructions and marks them done.
// All numbers are drafts, not reviewed by a physical therapist.
import type { ExerciseId } from "@/lib/types";
import type { Fault, KneeState, RepRule } from "./reps";
import { SIT_TO_STAND_RULE } from "./reps";

export interface TrackedExercise {
  rule: RepRule;
  /** How to stand or sit relative to the camera. */
  position: string;
  /** What to do next, by current knee state. "{knee}" becomes "left" / "right". */
  prompt: Record<KneeState, string>;
  /** Mistakes the camera can recognise. One per exercise for now. */
  faults: Fault[];
}

export const TRACKED: Partial<Record<ExerciseId, TrackedExercise>> = {
  sit_to_stand: {
    rule: SIT_TO_STAND_RULE,
    position: "Sit on your chair, turned halfway between facing the screen and facing sideways.",
    prompt: { unknown: "Sit down to begin", bent: "Stand up", straight: "Sit back down slowly" },
    faults: [{
      id: "not_standing_fully",
      attemptDeg: 125,
      fullDeg: SIT_TO_STAND_RULE.straightAboveDeg,
      inARow: 2,
      cue: "Stand all the way up",
      coach: "The patient rose from the chair but did not stand all the way up, with knees and hips still bent, twice in a row.",
    }],
  },
  long_arc_quad: {
    rule: { rest: "bent", bentBelowDeg: 125, straightAboveDeg: 150 },
    position: "Sit on your chair, turned halfway, with your {knee} leg nearer the screen.",
    prompt: { unknown: "Sit with both feet on the floor", bent: "Straighten your {knee} knee", straight: "Lower it slowly" },
    faults: [{
      id: "leg_not_straight",
      attemptDeg: 135,
      fullDeg: 155,
      inARow: 2,
      cue: "Straighten your knee all the way",
      coach: "The patient lifted the foot but did not straighten the knee fully, twice in a row.",
    }],
  },
  mini_squat: {
    rule: { rest: "straight", bentBelowDeg: 150, straightAboveDeg: 162 },
    position: "Stand facing the screen, with a counter or chair back beside you to hold.",
    prompt: { unknown: "Stand up straight to begin", straight: "Bend your knees a little", bent: "Stand up straight" },
    faults: [{
      id: "squat_too_shallow",
      attemptDeg: 158,
      fullDeg: 148,
      inARow: 2,
      cue: "Bend your knees a little more",
      coach: "The patient bent the knees only slightly, less than a mini squat, twice in a row.",
    }],
  },
};

export const REST_SECONDS = 20;
