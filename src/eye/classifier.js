// Gaze classification.
//
// Every frame is turned into EVIDENCE (a log-likelihood ratio: does this look more like
// my keyboard look or my screen look?) using the personal calibration. A two-state hidden
// Markov filter accumulates that evidence over time into P(keyboard):
//   * a single noisy frame cannot flip the state,
//   * a clear look flips it within a few frames,
//   * a borderline look needs more frames,
//   * frames that carry no information (blinks, bad light, half a face) simply hold it.
// A look at the keyboard (a "peek") also has to last. The lids of a blink go down in the same way, but they
// start to open again at once, often slowly. So only the time counts in which the eyes rest at that height.
//
// States
//   screen       looking at the screen
//   keyboard     confirmed look down toward the keyboard
//   away         confirmed look elsewhere (side, up, away from the desk)
//   uncertain    we cannot tell (poor measurements, or evidence that stays ambiguous)
//   unavailable  no face / camera lost

import { decisionPoint, frameLLR, lowerLid, projectScore, signalZ } from './calibration.js'

/**
 * One-Euro filter (Casiez et al.): heavy smoothing while a signal is steady, little
 * while it moves fast. Used for display meters.
 */
export class OneEuro {
  constructor(minCutoff = 1.2, beta = 0.6, dCutoff = 1) {
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff
    this.reset()
  }
  reset() {
    this.x = null
    this.dx = 0
    this.t = null
  }
  filter(x, t) {
    if (this.x == null || t <= this.t) {
      this.x = x
      this.t = t
      return x
    }
    const dt = Math.min(0.5, (t - this.t) / 1000)
    const alpha = (cut) => 1 / (1 + 1 / (2 * Math.PI * cut * dt))
    const dx = (x - this.x) / dt
    this.dx += alpha(this.dCutoff) * (dx - this.dx)
    const a = alpha(this.minCutoff + this.beta * Math.abs(this.dx))
    this.x += a * (x - this.x)
    this.t = t
    return this.x
  }
}

export const STATE = Object.freeze({
  SCREEN: 'screen',
  KEYBOARD: 'keyboard',
  AWAY: 'away',
  UNCERTAIN: 'uncertain',
  UNAVAILABLE: 'unavailable',
})

/** Pictures further apart than this are a gap in the measurement, not one long look. */
export const STALL_MS = 1000

export const SENSITIVITY = {
  relaxed: { confirmDownMs: 450, pEnter: 0.95 },
  balanced: { confirmDownMs: 220, pEnter: 0.9 },
  strict: { confirmDownMs: 150, pEnter: 0.85 },
}

export const DEFAULT_PARAMS = {
  confirmDownMs: 220, // rest at the height of the keyboard that makes a look
  pEnter: 0.9,
  // score from which the eyes are at the height of the keyboard (0 = screen, 1 = as in the calibration)
  lookHeight: 0.6,
  // eyes that go up faster than this (1 = from the keyboard to the screen in a second) are not at rest
  maxLift: 1,
  sureMs: 500, // rest that makes a look when the eyes are clearly off the screen, but not as far down as in the calibration
  pExit: 0.35,
  exitConfirmMs: 150,
  confirmAwayMs: 800,
  noFaceGraceMs: 600,
  // no pictures for this long (tab in the background, computer busy): nothing was measured
  stallMs: STALL_MS,
  // bending far down or turning away hides the face from the camera; that state is kept this long
  hiddenFaceMs: 8000,
  hiddenDipDeg: 12,
  reacquireFrames: 3,
  uncertainAfterMs: 1200,
  // Eyes that look "closed" for longer than a blink while typing are, with a webcam above
  // the screen, almost always looking down at the keys.
  closedAsDownMs: 600,
  closedLLR: 1.2,
  // eyes narrowed while the head is where it is when reading the screen
  squintLLR: -0.7,
  // HMM priors: roughly one look down every 4 s, a look lasts about 1 s
  rateToKeyboard: 0.25,
  rateToScreen: 1.0,
  yawAwayDeg: 22,
  // tilted this much more than during calibration, the head angle is no longer comparable
  rollPitchDeg: 25,
  gazeAwayH: 0.22,
  upScore: -0.9,
  // score of the eyes alone below which a bent head is not a look at the keyboard
  eyesUpScore: 0.3,
  minConfidence: 0.5,
  // posture adaptation
  adaptWindowMs: 20000,
  adaptEveryMs: 1000,
  adaptMinMs: 5000,
  adaptMinFrames: 40,
  adaptMaxOffset: 0.4,
}

export function paramsFor(sensitivity = 'balanced') {
  return { ...DEFAULT_PARAMS, ...(SENSITIVITY[sensitivity] ?? SENSITIVITY.balanced) }
}

/**
 * Confidence in a frame's measurements, 0..1. Only genuinely unusable frames fall below
 * 0.5: a face far from the camera is normal and is not penalised much.
 */
export function frameConfidence(f, brightness = null) {
  return confidenceFactors(f, brightness).reduce((q, [m]) => q * m, 1)
}

/** What lowers confidence in a frame: [multiplier, cause] pairs (cause names are used for advice in the UI). */
export function confidenceFactors(f, brightness = null) {
  const out = []
  if (f.faceWidth < 0.06) out.push([0.3, 'far'])
  else if (f.faceWidth < 0.1) out.push([0.8, 'far'])
  else if (f.faceWidth > 0.8) out.push([0.6, 'close'])
  if (f.marginFrac < -0.02) out.push([0.5, 'edge']) // part of the face is outside the frame
  if (brightness != null && brightness < 25) out.push([0.45, 'dark'])
  if ((f.eyeDisagreement ?? 0) > 0.25) out.push([0.5, 'glare']) // the two eyes disagree: glare, glasses, a hand or hair over one
  if (f.roll != null && Math.abs(f.roll) > 40) out.push([0.5, 'tilted'])
  return out
}

/** The single biggest reason a frame is hard to read, or null. */
export function lowConfidenceCause(f, brightness = null) {
  const factors = confidenceFactors(f, brightness)
  if (!factors.length) return null
  return factors.reduce((a, b) => (b[0] < a[0] ? b : a))[1]
}

/** Is this frame a blink-like eye closure (relative to this user's own eyes)? */
function isClosed(profile, f) {
  const openS = profile.screen.openness?.median ?? null
  const openD = profile.down?.openness?.median ?? openS
  const blinkD = profile.down?.blink?.median ?? profile.screen.blink?.median ?? null
  const byLids = f.openness != null && openS != null && f.openness < Math.min(openS * 0.45, (openD ?? openS) * 0.65)
  const byShape = f.blink != null && blinkD != null && f.blink > Math.max(0.7, blinkD + 0.25)
  return byLids || byShape
}

/** Heights of the lower eyelid for this user: below `raised` it is pushed up, from `normal` on it is where it always is. */
function lowerLidLevels(profile) {
  const at = (st) => st?.lowerLid?.median ?? (st?.lidTop && st?.openness ? st.lidTop.median + st.openness.median : null)
  const screen = at(profile.screen)
  const downs = [profile.down, ...(profile.protos ?? []).map((p) => p.down)].map(at).filter((x) => x != null)
  if (screen == null || screen < 0.04 || !downs.length) return null
  const down = Math.min(...downs)
  return { raised: Math.min(screen * 0.66, down - 0.02), normal: Math.min(screen * 0.8, down - 0.005) }
}

/**
 * Eyes that look shut are either shut or looking far down, and the LOWER eyelid tells which: a blink,
 * a squint or a laugh pushes it up, a look down leaves it where it is or lowers it a little.
 *   'shut'     blinking, or eyes held closed: nothing to read
 *   'squint'   eyes narrowed but open: the lids say nothing about where the eyes point
 *   'lowered'  lids over the eyes because the eyes look far down
 *   'closed'   looks shut, and it is not clear which of these it is
 *   null       eyes open as usual
 */
export function readLids(profile, f) {
  const closed = isClosed(profile, f)
  const low = lowerLid(f)
  const levels = low == null ? null : lowerLidLevels(profile)
  const open = profile.screen.openness?.median
  if (levels && open && f.openness < open * 0.75) {
    if (low < levels.raised) return f.openness < open * 0.28 ? 'shut' : 'squint'
    if (closed && low >= levels.normal) return 'lowered'
  }
  return closed ? 'closed' : null
}

/** The head is where it is when reading the screen, and this user bends it for every way of peeking they showed. */
function headOnScreen(profile, f, offset) {
  const s = profile.screen.pitch
  if (!s || f.pitch == null) return false
  const x = f.pitch - s.median - (offset?.pitch ?? 0)
  const looks = profile.protos?.length ? profile.protos.map((p) => p.down) : [profile.down]
  return looks.every((d) => d?.pitch && Math.abs(d.pitch.median - s.median) > 4 * s.sd && x / (d.pitch.median - s.median) < 0.3)
}

/** The score of the eyes and lids alone: it stays the same when only the head moves. */
const eyesScore = (profile, f, offset) => projectScore(profile, { ...f, pitch: null }, offset).t

/**
 * Score one frame. Pure function: no temporal logic.
 * `tOffset` and `eyesOffset` say how far the score, and the score of the eyes alone, have moved since the calibration.
 * @returns {{ label: 'screen'|'down'|'ambiguous'|'closed'|'away'|'uncertain', t: number|null, llr: number|null, z: object, confidence: number, reason?: string }}
 */
export function scoreFrame(profile, frame, { params = DEFAULT_PARAMS, offset = null, tOffset = 0, eyesOffset = 0, brightness = null } = {}) {
  const confidence = frameConfidence(frame, brightness)
  // A strongly tilted head changes the measured head angle, but not what the eyes show: judge by the eyes alone.
  const rolled = frame.roll != null && profile.screen.roll != null && Math.abs(frame.roll - profile.screen.roll.median) > params.rollPitchDeg
  const f = rolled ? { ...frame, pitch: null } : frame
  const { t, z: rawZ } = projectScore(profile, f, offset)
  const z = signalZ(profile, f, offset)
  if (confidence < params.minConfidence) return { label: 'uncertain', t, llr: null, z, confidence, reason: 'low-confidence', cause: lowConfidenceCause(f, brightness) }
  if (t == null) return { label: 'uncertain', t: null, llr: null, z: rawZ, confidence, reason: 'no-signal' }

  // Away: head turned sideways, eyes far to the side, or looking well above the screen.
  const sYaw = profile.screen.yaw
  const yawDev = f.yaw != null && sYaw ? Math.abs(f.yaw - sYaw.median - (offset?.yaw ?? 0)) : 0
  const yawLimit = Math.max(params.yawAwayDeg, (sYaw?.sd ?? 0) * 3.5)
  if (yawDev > yawLimit) return { label: 'away', t, llr: null, z, confidence, reason: 'head-turned' }

  const lids = readLids(profile, f)
  if (lids === 'shut' || lids === 'squint') {
    // The lids cannot be read. The head can still vouch for the screen, never for the keyboard.
    const screen = lids === 'squint' && headOnScreen(profile, f, offset)
    return { label: screen ? 'screen' : 'closed', t, llr: screen ? params.squintLLR : null, z, confidence, reason: lids, cause: 'shut', raised: true }
  }
  // Shut or looking far down? A clearly bent head says "look"; otherwise the tracker decides by duration.
  if (lids === 'closed' && !(z.pitch != null && z.pitch >= 0.6)) return { label: 'closed', t, llr: null, z, confidence, reason: 'eyes-closed' }

  const sGaze = profile.screen.gazeH
  const gazeHDev = f.gazeH != null && sGaze ? Math.abs(f.gazeH - sGaze.median) : 0
  const gazeLimit = Math.max(params.gazeAwayH, (sGaze?.sd ?? 0) * 4)
  const up = t - tOffset < params.upScore
  if (up || (gazeHDev > gazeLimit && yawDev > yawLimit * 0.5)) {
    return { label: 'away', t, llr: null, z, confidence, reason: up ? 'looking-up' : 'eyes-sideways' }
  }

  // evidence, weighted by how much the measurements can be trusted
  let raw = frameLLR(profile, t, tOffset)
  if (raw == null) return { label: 'uncertain', t, llr: null, z, confidence, reason: 'no-model' }

  // A bent head whose eyes still look the way they do on the screen is thinking or nodding, not a peek.
  // (Eyes dropping while the head stays still is a real, eyes-only peek and is NOT excluded.)
  const bent = z.pitch != null && z.pitch > 0.5
  if (raw > 0 && (bent || tOffset < 0)) {
    const eyes = eyesScore(profile, f, offset)
    const eyesUp = eyes != null && eyes - (tOffset > 0 ? tOffset : eyesOffset) < params.eyesUpScore
    if (eyesUp && bent) return { label: 'uncertain', t, llr: null, z, confidence, reason: 'head-down-eyes-up' }
    // The tracker had got used to a higher head (leaning back, chin up) and the head comes down again: with
    // the eyes up, or nothing to read from them, that is the calibrated posture and not a look half way down.
    if (tOffset < 0 && (eyesUp || eyes == null)) raw = frameLLR(profile, t, 0)
  }
  const llr = raw * Math.min(1, confidence)
  const label = llr > 0.5 ? 'down' : llr < -0.5 ? 'screen' : 'ambiguous'
  return { label, t, llr, z, confidence }
}

/** P(keyboard) follows the eyes within this time, even at 5 pictures a second. */
const LAG_MS = 600

/** Pictures further apart than this say nothing about what happened between them. */
const BRIDGE_MS = 250

/** The score never stands quite still, least of all with a poor camera. A change this many times as large as usual is a movement. */
const FLICKER_MARGIN = 2
const FLICKER_STEP = 0.002

/**
 * When a signal passes zero, and how long it rested above: the time in which it did not fall faster than `maxFall`
 * a second. At 10-24 pictures a second a quick look is only a few pictures long, so this is read from straight
 * lines between the pictures, not from the pictures alone.
 */
export class Crossing {
  constructor(maxFall = Infinity) {
    this.maxFall = maxFall
    this.reset()
  }

  reset() {
    this.t = null // the last picture
    this.x = null
    this.rose = null // when it last passed zero
    this.fell = null
    this.restMs = 0 // rest above zero since restart()
    this.blind = false
  }

  restart() {
    this.restMs = 0
  }

  /** Nothing could be read from this picture (eyes shut, face turned): the time up to the next reading does not count. */
  skip() {
    this.blind = true
  }

  /** @param {number} [noise]  a fall of this much from one picture to the next means nothing */
  update(t, x, noise = 0) {
    const { t: t0, x: x0, blind } = this
    this.t = t
    this.x = x
    this.blind = false
    if (t0 == null) return
    const gap = t - t0
    const known = gap <= BRIDGE_MS
    let above = 0
    if (x >= 0 && x0 >= 0) above = Math.min(gap, BRIDGE_MS)
    else if (x >= 0) {
      this.rose = known ? t0 + (gap * x0) / (x0 - x) : t
      above = t - this.rose
    } else if (x0 >= 0) {
      this.fell = known ? t0 + (gap * x0) / (x0 - x) : t0
      above = this.fell - t0
    }
    if (!blind && x0 - x <= (this.maxFall * gap) / 1000 + noise) this.restMs += above
  }
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))]

/**
 * Temporal filter + state machine. Feed it timestamped feature frames; it emits events
 * (peek-start / peek-end / away-start / away-end / lost) and keeps `state` current.
 */
export class GazeTracker {
  constructor(profile, params = DEFAULT_PARAMS) {
    this.profile = profile
    this.params = params
    this.reset()
  }

  reset() {
    this.state = STATE.UNAVAILABLE
    this.stateSince = null
    this.pK = 0.05 // P(keyboard)
    this.lastT = null
    this.lastFaceT = null
    this.goodStreak = 0
    this.uncertainSince = null
    this.ambiguousSince = null
    this.closedSince = null
    this.closedVotes = 0
    this.hidden = null // what it means if the face disappears now: 'down' (bent far down), 'away' (turned) or unknown
    this.aboveSince = null // P(keyboard) first crossed 0.5 in this excursion
    this.aboveFrom = null
    this.enterSince = null // P(keyboard) >= pEnter continuously since
    this.belowSince = null // while in keyboard: P(keyboard) first dropped below 0.5
    this.heights = { middle: new Crossing(this.params.maxLift), look: new Crossing(this.params.maxLift) }
    this.flicker = 0.01
    this.sure = false // P(keyboard) has been >= pEnter in this excursion
    this.middle = decisionPoint(this.profile)
    this.exitSince = null
    this.awayCand = null
    this.awayExitSince = null
    this.keyboardStart = null
    this.awayStart = null
    this.offset = { pitch: 0, gazeV: 0, gazeLid: 0, lidTop: 0, openness: 0, lookDown: 0, blink: 0, yaw: 0 }
    this.tOffset = 0
    this.eyesOffset = 0
    this.window = []
    this.lastAdapt = 0
    this.last = { label: 'none', t: null, llr: null, confidence: 0 }
  }

  _set(state, t) {
    if (this.state !== state) {
      this.state = state
      this.stateSince = t
    }
  }

  /** How far the screen baseline has drifted, relative to the screen→keyboard separation (0..1+). */
  driftRatio() {
    let worst = Math.abs(this.tOffset)
    for (const a of this.profile.axes) {
      const off = Math.abs(this.offset[a.feature] ?? 0)
      worst = Math.max(worst, off / Math.abs(a.sep))
    }
    return worst
  }

  /**
   * @param {number} t ms timestamp
   * @param {object|null} features from extractFeatures, or null when no face
   * @param {number|null} brightness
   */
  update(t, features, brightness = null) {
    const p = this.params
    const events = []
    const emit = (e) => events.push(e)
    if (this.lastT != null && t - this.lastT > p.stallMs) this._lose(this.lastT, emit)
    const dt = this.lastT == null ? 50 : Math.max(0, Math.min(500, t - this.lastT))
    this.lastT = t

    if (!features) {
      this.goodStreak = 0
      this.closedSince = null
      if (this.hidden === 'down' && this.state !== STATE.KEYBOARD && this.enterSince != null && t - this.enterSince >= p.confirmDownMs) this._confirmLook(t, emit)
      if (this.hidden === 'away' && this.awayCand && t - this.awayCand.since >= p.confirmAwayMs) this._confirmAway(t, emit)
      if (this.lastFaceT == null || t - this.lastFaceT > (this.hidden ? p.hiddenFaceMs : p.noFaceGraceMs)) this._lose(this.lastFaceT ?? t, emit)
      this.last = { label: 'none', t: null, llr: null, confidence: 0 }
      return this._out(events)
    }
    this.lastFaceT = t

    const frame = scoreFrame(this.profile, features, { params: p, offset: this.offset, tOffset: this.tOffset, eyesOffset: this.eyesOffset, brightness })
    this.last = frame

    if (this.state === STATE.UNAVAILABLE) {
      if (frame.label === 'uncertain') {
        this.goodStreak = 0
        return this._out(events)
      }
      this.goodStreak++
      if (this.goodStreak < p.reacquireFrames) return this._out(events)
      this.pK = 0.05
      this._set(STATE.UNCERTAIN, t)
    }

    // ---- evidence ------------------------------------------------------------------
    let llr = frame.llr
    if (frame.label === 'closed') {
      if (this.closedSince == null) {
        this.closedSince = t
        this.closedVotes = 0
      }
      this.closedVotes += frame.raised ? 1 : -1 // did the lower lid close the eyes, for most of the time?
      if (!frame.raised && this.closedVotes < 0 && t - this.closedSince >= p.closedAsDownMs) llr = p.closedLLR
    } else {
      this.closedSince = null
    }
    // blinking or squinting during a look, with the head still down: the look goes on
    const bent = frame.z?.pitch != null && frame.z.pitch >= 0.6
    const holds = frame.raised && bent && this.state === STATE.KEYBOARD

    if (!holds) {
      // HMM predict (continuous-time switching) then update with this frame's evidence
      const a = 1 - Math.exp(-(dt / 1000) * p.rateToScreen)
      const b = 1 - Math.exp(-(dt / 1000) * p.rateToKeyboard)
      let pk = this.pK * (1 - a) + (1 - this.pK) * b
      if (llr != null && frame.label !== 'away') {
        const odds = (pk / (1 - pk)) * Math.exp(llr)
        pk = odds / (1 + odds)
      }
      this.pK = Math.min(1 - 1e-4, Math.max(1e-4, pk))
    }

    const eyesUp = frame.reason === 'head-down-eyes-up'
    if (eyesUp || (llr != null && frame.t != null && !frame.raised)) {
      const x = eyesUp ? 0 : frame.t - this.tOffset
      this._followFlicker(t, x - this.middle)
      const noise = FLICKER_MARGIN * this.flicker
      this.heights.middle.update(t, x - this.middle, noise)
      this.heights.look.update(t, x - p.lookHeight, noise)
    } else {
      this.heights.middle.skip()
      this.heights.look.skip()
    }
    // A look counts once the eyes have rested at the height of the keyboard for long enough. Somebody who looked
    // further down in the calibration than they do now does not reach that height: they have to rest longer. For a
    // quick look, the picture that shows its end can be the one that shows that it was long enough.
    const rested = this.heights.look.restMs >= p.confirmDownMs || this.heights.middle.restMs >= Math.max(p.confirmDownMs, p.sureMs)
    if (this.heights.middle.x < 0) {
      // back at the height of the screen, if only between two blinks: the next time down counts from zero
      this.heights.middle.restart()
      this.heights.look.restart()
    }

    if (frame.llr != null && frame.confidence >= 0.7 && !frame.raised) this._adapt(t, frame.t, eyesScore(this.profile, features, this.offset))

    const dip = features.pitch != null && this.profile.screen.pitch ? Math.abs(features.pitch - this.profile.screen.pitch.median - this.offset.pitch) : 0
    this.hidden = frame.reason === 'head-turned' ? 'away' : bent && dip >= p.hiddenDipDeg && this.pK >= p.pEnter ? 'down' : null

    // ---- away ----------------------------------------------------------------------
    if (frame.label === 'away') {
      this.awayExitSince = null
      if (this.state !== STATE.AWAY) {
        this.awayCand ??= { since: t, from: this.state }
        if (t - this.awayCand.since >= p.confirmAwayMs) this._confirmAway(t, emit)
      }
      this.uncertainSince = null
      return this._out(events)
    }
    if (frame.label !== 'closed') this.awayCand = null // people blink while they turn their head
    if (this.state === STATE.AWAY && llr != null && this.pK < 0.5) {
      this.awayExitSince ??= t
      if (t - this.awayExitSince >= p.exitConfirmMs) this._endPeriod(this.awayExitSince, emit, STATE.SCREEN)
    }

    // ---- frames we cannot use --------------------------------------------------------
    if (llr == null && !holds) {
      this.uncertainSince ??= t
      if (t - this.uncertainSince >= p.uncertainAfterMs) {
        this._endPeriod(this.uncertainSince, emit, STATE.UNCERTAIN)
        this._clearKeyboardCandidate()
      }
    } else {
      this.uncertainSince = null
    }

    // ---- keyboard ------------------------------------------------------------------
    if (this.state === STATE.KEYBOARD) {
      if (this.pK < 0.5) this.belowSince ??= this._changedAt(t, 'fell')
      else this.belowSince = null
      if (this.pK <= p.pExit) {
        this.exitSince ??= t
        if (t - this.exitSince >= p.exitConfirmMs) this._endPeriod(this.belowSince ?? this.exitSince, emit, STATE.SCREEN)
      } else {
        this.exitSince = null
      }
      return this._out(events)
    }

    if (this.pK >= 0.5 && this.aboveSince == null) {
      this.aboveSince = this._changedAt(t, 'rose')
      this.aboveFrom = this.state
    }
    if (this.pK >= p.pEnter) {
      this.enterSince ??= t
      this.sure = true
    } else {
      this.enterSince = null
    }
    if (this.sure && rested) {
      this._confirmLook(t, emit)
      return this._out(events)
    }
    if (this.pK < 0.5) this._clearKeyboardCandidate()

    if (llr != null && this.state !== STATE.AWAY) {
      if (this.pK < 0.5) {
        this._set(STATE.SCREEN, t)
      } else {
        // probability stuck between "screen" and a confirmed look: say so honestly
        this.ambiguousSince ??= t
        if (t - this.ambiguousSince >= p.uncertainAfterMs && this.state === STATE.SCREEN) this._set(STATE.UNCERTAIN, t)
      }
    }
    return this._out(events)
  }

  /** Learns how much the score usually changes from one picture to the next while the eyes are on the screen (the middle value). */
  _followFlicker(t, x) {
    const last = this.heights.middle
    if (x >= 0 || !(last.x < 0) || last.blind || t - last.t > BRIDGE_MS) return
    this.flicker += Math.abs(x - last.x) > this.flicker ? FLICKER_STEP : -Math.min(this.flicker, FLICKER_STEP)
  }

  /** When the eyes went down ('rose') or came back ('fell'), now that P(keyboard) has followed. */
  _changedAt(t, how) {
    const at = this.heights.middle[how]
    return at != null && t - at <= LAG_MS ? at : t
  }

  _confirmLook(t, emit) {
    const startT = this.aboveSince ?? this.enterSince
    const from = this.aboveFrom ?? this.state
    if (this.state === STATE.AWAY) this._endPeriod(startT, emit, STATE.UNCERTAIN)
    this._clearKeyboardCandidate()
    this._set(STATE.KEYBOARD, startT)
    this.keyboardStart = startT
    this.belowSince = null
    this.exitSince = null
    emit({ type: 'peek-start', startT, confirmedAt: t, from })
  }

  _confirmAway(t, emit) {
    const { since, from } = this.awayCand
    this.awayCand = null
    if (this.state === STATE.KEYBOARD) this._endPeriod(since, emit, STATE.UNCERTAIN)
    this._clearKeyboardCandidate()
    this._set(STATE.AWAY, since)
    this.awayStart = since
    emit({ type: 'away-start', startT: since, confirmedAt: t, from })
  }

  _clearKeyboardCandidate() {
    this.aboveSince = null
    this.aboveFrom = null
    this.enterSince = null
    this.ambiguousSince = null
    this.sure = false
  }

  _clearCandidates() {
    this._clearKeyboardCandidate()
    this.heights.middle.reset()
    this.heights.look.reset()
    this.awayCand = null
    this.awayExitSince = null
    this.uncertainSince = null
    this.closedSince = null
  }

  _endPeriod(endT, emit, next) {
    if (this.state === STATE.KEYBOARD) {
      emit({ type: 'peek-end', startT: this.keyboardStart, endT, durationMs: Math.max(0, endT - this.keyboardStart) })
      this.keyboardStart = null
    } else if (this.state === STATE.AWAY) {
      emit({ type: 'away-end', startT: this.awayStart, endT, durationMs: Math.max(0, endT - this.awayStart) })
      this.awayStart = null
    } else if (this.state === STATE.SCREEN && next !== STATE.SCREEN) {
      emit({ type: 'lost', from: this.state, endT }) // nothing usable since endT: that time was not spent on the screen
    }
    this.exitSince = null
    this.belowSince = null
    this.awayExitSince = null
    this._set(next, endT)
  }

  /** Nothing has been measured since `lastSeen`: whatever was going on ends there. */
  _lose(lastSeen, emit) {
    this._endPeriod(lastSeen, emit, STATE.UNAVAILABLE)
    this._clearCandidates()
    this.hidden = null
    this.goodStreak = 0
    this.pK = 0.05
  }

  /**
   * Follow posture changes (leaning in, slouching, moving the laptop). The 15th percentile
   * of recent scores is where "looking at the screen" now sits, as long as the user spends at
   * least ~15 % of the time on the screen. Large, keyboard-sized shifts are never absorbed, so
   * someone who peeks constantly does not teach the tracker that peeking is normal.
   * The eyes alone get their own offset. It follows a camera that now sits elsewhere, but not a head held
   * higher for a while, and that is how scoreFrame tells the way back to the old posture from a look down.
   */
  _adapt(t, rawT, eyesT) {
    const p = this.params
    this.window.push({ at: t, v: rawT, eyes: eyesT })
    let drop = 0
    while (drop < this.window.length && t - this.window[drop].at > p.adaptWindowMs) drop++
    if (drop) this.window.splice(0, drop)
    if (t - this.lastAdapt < p.adaptEveryMs || this.window.length < p.adaptMinFrames || t - this.window[0].at < p.adaptMinMs) return
    this.lastAdapt = t
    const vals = this.window.map((x) => x.v - this.tOffset).sort((x, y) => x - y)
    const p15 = quantile(vals, 0.15)
    let next = this.tOffset
    if (p15 > 0.12 && p15 < 0.55) next += 0.3 * (p15 - 0.05)
    else if (p15 < -0.3) next += 0.3 * (p15 + 0.1)
    this.tOffset = Math.max(-p.adaptMaxOffset, Math.min(p.adaptMaxOffset, next))
    const eyes = this.window.map((x) => x.eyes).filter((x) => x != null).sort((x, y) => x - y)
    const low = eyes.length ? quantile(eyes, 0.15) + 0.1 : 0
    this.eyesOffset = low < -0.2 ? low : 0
  }

  /**
   * Instantly re-centre the screen baseline from a short burst of frames captured
   * while the user looks at the screen (after shifting in the chair, moving the laptop…).
   */
  recenter(samples) {
    const ok = samples.filter(Boolean)
    if (ok.length < 8) return false
    for (const key of Object.keys(this.offset)) {
      const base = this.profile.screen[key]
      const vals = ok.map((f) => f[key]).filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
      if (!base || !vals.length) continue
      this.offset[key] = vals[vals.length >> 1] - base.median
    }
    this.tOffset = 0
    this.eyesOffset = 0
    this.window = []
    this.pK = 0.05
    return true
  }

  /** Kept for callers of the previous API; adaptation now happens inside update(). */
  adaptFrom() {}

  _out(events) {
    return {
      state: this.state,
      since: this.stateSince,
      label: this.last.label,
      score: this.last.t ?? null,
      pKeyboard: this.pK,
      confidence: this.last.confidence ?? 0,
      reason: this.last.reason,
      cause: this.last.cause ?? null,
      z: this.last.z ?? null,
      candidate: this.aboveSince != null ? 'down' : this.awayCand ? 'away' : null,
      events,
    }
  }
}
