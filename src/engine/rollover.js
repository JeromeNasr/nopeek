// Rollover: pressing a key before the previous one is released. In Aalto and Cambridge's study of 136 million
// keystrokes (Dhakal et al., CHI 2018) the fastest typists did this for 40-70% of their key presses.

/** A key "held" longer than this is a release we never saw (window switched, system shortcut), not an overlap. */
const STALE_MS = 600
const MIN_PRESSES = 20

export class RolloverMeter {
  constructor() {
    this.reset()
  }

  reset() {
    this.presses = 0
    this.overlaps = 0
    this.held = new Map() // key code -> time of the press
  }

  /** @param {string} code  physical key  @param {number} t  ms */
  down(code, t) {
    if (!code || this.held.has(code)) {
      this.held.set(code, t) // auto-repeat, or the same key again after a missed release
      return
    }
    let overlap = false
    for (const [k, at] of this.held) {
      if (t - at > STALE_MS) this.held.delete(k)
      else overlap = true
    }
    this.presses++
    if (overlap) this.overlaps++
    this.held.set(code, t)
  }

  up(code) {
    this.held.delete(code)
  }

  /** The keyboard lost focus: releases will not arrive. */
  releaseAll() {
    this.held.clear()
  }

  /** { n, over } once there are enough key presses to mean something, else null. */
  result() {
    return this.presses >= MIN_PRESSES ? { n: this.presses, over: this.overlaps } : null
  }
}
