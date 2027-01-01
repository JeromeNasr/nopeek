// Cameras may hand over a picture a little early or late.
const TOLERANCE_MS = 10

/**
 * Chooses which camera pictures to use so that `fps` a second are used on average.
 *
 * A camera delivers pictures at its own rhythm, mostly one every 33 ms. "At least 42 ms after the last
 * one" would then take every second picture, 15 a second instead of 24, so this keeps a schedule instead.
 */
export class Pace {
  constructor(fps) {
    this.minGapMs = 1000 / fps
    this.gapMs = this.minGapMs
    this.due = -Infinity
  }

  /** Use fewer pictures when one takes long to handle; never more than `fps` a second. */
  setGap(ms) {
    this.gapMs = Math.max(this.minGapMs, ms)
  }

  /** Is it time to use the picture that has just arrived? */
  ready(now) {
    return now >= this.due - TOLERANCE_MS
  }

  /** That picture is used. After a pause the schedule starts again, without catching up. */
  taken(now) {
    this.due = (now - this.due > this.gapMs ? now : this.due) + this.gapMs
  }
}
