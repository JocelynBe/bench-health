// Step 1, "Get ready": what to set up before today's session, from where its exercises are done.
import type { ExerciseId } from "@/lib/types";
import { Armchair, Bed, DeviceMobile, HandGrabbing, TShirt, type Icon } from "@phosphor-icons/react";

type Position = "lying" | "chair" | "standing";

const POSITION: Record<ExerciseId, Position> = {
  quad_set: "lying",
  heel_slide: "lying",
  straight_leg_raise: "lying",
  long_arc_quad: "chair",
  sit_to_stand: "chair",
  mini_squat: "standing",
  calf_raise: "standing",
};

export interface Need {
  id: string;
  icon: Icon;
  label: string;
}

/** Short, do-this-now lines: phone first, then what the exercises need, then clothes. */
export function needsFor(ids: ExerciseId[]): Need[] {
  const at = new Set(ids.map((id) => POSITION[id]));
  const out: Need[] = [{ id: "phone", icon: DeviceMobile, label: "Prop your phone up about 6 feet away" }];
  if (at.has("lying")) out.push({ id: "bed", icon: Bed, label: "Have a bed or mat to lie on" });
  if (at.has("chair")) out.push({ id: "chair", icon: Armchair, label: "Have a sturdy chair without wheels" });
  if (at.has("standing")) out.push({ id: "hold", icon: HandGrabbing, label: "Stand near a counter to hold" });
  out.push({ id: "clothes", icon: TShirt, label: "Wear shorts or loose trousers" });
  return out;
}
