// Counts repetitions from the knee angle (180 = straight leg).
// A rep is: leave the resting position, reach the other one, and come back.
// Thresholds are drafts, not reviewed by a physical therapist.

export interface RepRule {
  /** Position the exercise starts and ends in. */
  rest: "bent" | "straight";
  bentBelowDeg: number;
  straightAboveDeg: number;
}

// 162: in the patient's own runs every full stand peaked at 168 to 176 degrees and the low ones at 162 or less.
export const SIT_TO_STAND_RULE: RepRule = { rest: "bent", bentBelowDeg: 130, straightAboveDeg: 162 };

export type KneeState = "unknown" | "bent" | "straight";

export class RepCounter {
  state: KneeState = "unknown";
  reps = 0;
  /** Largest and smallest knee angle seen since the start. */
  maxDeg: number | null = null;
  minDeg: number | null = null;
  private leftRest = false;

  constructor(readonly rule: RepRule = SIT_TO_STAND_RULE) {}

  update(kneeDeg: number | null): void {
    if (kneeDeg === null) return;
    this.maxDeg = Math.max(this.maxDeg ?? kneeDeg, kneeDeg);
    this.minDeg = Math.min(this.minDeg ?? kneeDeg, kneeDeg);
    const next: KneeState = kneeDeg < this.rule.bentBelowDeg ? "bent" : kneeDeg > this.rule.straightAboveDeg ? "straight" : this.state;
    if (next === this.state) return;
    const wasResting = this.state === this.rule.rest;
    this.state = next;
    if (next !== this.rule.rest) this.leftRest = wasResting;
    else if (this.leftRest) {
      this.reps += 1;
      this.leftRest = false;
    }
  }
}

/**
 * A way of doing a rep wrong that the knee angle shows: the patient moves away from the resting position,
 * clearly trying (passes attemptDeg), but turns back before reaching fullDeg.
 */
export interface Fault {
  id: string;
  /** Knee angle that shows an attempt has started. */
  attemptDeg: number;
  /** Knee angle a correct rep reaches. */
  fullDeg: number;
  /** How many attempts in a row fall short before the patient is told. */
  inARow: number;
  /** Shown on screen. */
  cue: string;
  /** Told to the voice coach, who puts it in their own words. */
  coach: string;
}

/** Watches each movement away from the resting position and reports when a fault repeats. */
export class FaultDetector {
  /** Faulty attempts in a row so far. */
  streak = 0;
  /** The last movement away from rest that ended, for the debug log. A new object each time. */
  last: { peakDeg: number; result: "too_small" | "full" | "short" } | null = null;
  private extreme: number | null = null;
  // A movement only counts once the patient has been at rest: a set can start while they are still settling.
  private rested = false;

  constructor(private rule: RepRule, private fault: Fault) {}

  /** Forgets the attempts so far. */
  reset() {
    this.streak = 0;
    this.extreme = null;
    this.rested = false;
  }

  /** Returns true on the frame where the fault has just repeated `inARow` times. */
  update(kneeDeg: number | null): boolean {
    if (kneeDeg === null) return false;
    const up = this.rule.rest === "bent";
    const atRest = up ? kneeDeg < this.rule.bentBelowDeg : kneeDeg > this.rule.straightAboveDeg;
    if (!atRest) {
      if (!this.rested) return false;
      this.extreme = this.extreme === null ? kneeDeg : up ? Math.max(this.extreme, kneeDeg) : Math.min(this.extreme, kneeDeg);
      return false;
    }
    this.rested = true;
    const e = this.extreme;
    this.extreme = null;
    if (e === null) return false;
    const beyond = (limit: number) => (up ? e >= limit : e <= limit);
    const peakDeg = Math.round(e);
    if (!beyond(this.fault.attemptDeg)) {
      this.last = { peakDeg, result: "too_small" };
      return false;
    }
    if (beyond(this.fault.fullDeg)) {
      this.last = { peakDeg, result: "full" };
      this.streak = 0;
      return false;
    }
    this.last = { peakDeg, result: "short" };
    this.streak += 1;
    if (this.streak < this.fault.inARow) return false;
    this.streak = 0;
    return true;
  }
}

/** Median of the last few readings, to drop single-frame jumps. */
export class MedianFilter {
  private values: number[] = [];
  constructor(private size = 5) {}

  push(value: number | null): number | null {
    if (value === null) return null;
    this.values.push(value);
    if (this.values.length > this.size) this.values.shift();
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }
}
