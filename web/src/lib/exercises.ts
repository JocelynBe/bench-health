// Exercise library: SPEC.md section 5.6. Jocelyn's video session picks the final list;
// keep these IDs in sync with her pose-tracking definitions.
import type { ExerciseId } from "./types";

export interface ExerciseInfo {
  id: ExerciseId;
  name: string;
  // Plain-language instructions per level (index 0 = level 1). "{knee}" becomes "right" / "left".
  levels: [string, string, string];
}

export const EXERCISES: Record<ExerciseId, ExerciseInfo> = {
  quad_set: {
    id: "quad_set",
    name: "Quad set",
    levels: [
      "Lie on your back with your {knee} leg straight. Tighten the muscle on top of your thigh and press the back of your knee down. Hold, then relax.",
      "Sit with your {knee} leg straight out in front of you. Tighten your thigh and press your knee down. Hold, then relax.",
      "Same as before, but hold longer before you relax.",
    ],
  },
  heel_slide: {
    id: "heel_slide",
    name: "Heel slide",
    levels: [
      "Lie on your back. Slowly slide your {knee} heel a little way toward you, then straighten your leg again.",
      "Lie on your back. Slide your {knee} heel toward you as far as is comfortable, then straighten.",
      "Same as before, with more repetitions and a short pause when your knee is most bent.",
    ],
  },
  straight_leg_raise: {
    id: "straight_leg_raise",
    name: "Straight-leg raise",
    levels: [
      "Lie on your back, other knee bent. Keep your {knee} leg straight and lift it to the height of your other knee. Lower slowly.",
      "Same as before, and hold your leg up for a few seconds before lowering.",
      "Same as before, with a light ankle weight.",
    ],
  },
  long_arc_quad: {
    id: "long_arc_quad",
    name: "Seated knee extension",
    levels: [
      "Sit in a chair. Slowly straighten your {knee} knee until your leg is out in front of you, then lower it.",
      "Same as before, and hold your leg straight for a few seconds at the top.",
      "Same as before, with a light ankle weight.",
    ],
  },
  sit_to_stand: {
    id: "sit_to_stand",
    name: "Sit to stand",
    levels: [
      "Sit near the front of a sturdy chair. Stand up, using your hands on the armrests if you need to. Sit back down slowly.",
      "Same as before, with your arms crossed over your chest.",
      "Same as before, from a lower chair, sitting down slowly.",
    ],
  },
  mini_squat: {
    id: "mini_squat",
    name: "Mini squat",
    levels: [
      "Hold a counter. Bend your knees a little, as if starting to sit, then stand up straight.",
      "Hold a counter. Bend your knees a bit deeper, then stand up straight.",
      "Same as before, going down slowly for a count of three.",
    ],
  },
  calf_raise: {
    id: "calf_raise",
    name: "Calf raise",
    levels: [
      "Hold a counter. Rise up onto your toes with both feet, then lower slowly.",
      "Same as before, lowering slowly for a count of three.",
      "Same as before, standing on your {knee} leg only.",
    ],
  },
};

export function instructionsFor(id: ExerciseId, level: number, knee: string): string {
  const side = knee === "both" ? "" : knee;
  const text = EXERCISES[id].levels[Math.min(Math.max(level, 1), 3) - 1];
  return text.replaceAll("{knee} ", side ? `${side} ` : "");
}
