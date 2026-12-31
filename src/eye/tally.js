// Session-level accounting of where the eyes were, with an explicit distinction
// between measured time and time we could not measure. Unavailable or uncertain
// time is NEVER counted as good visual discipline.

import { STALL_MS, STATE } from './classifier.js'

export const TRACKING_STATUS = Object.freeze({
  DISABLED: 'disabled', // the user turned tracking off
  UNCALIBRATED: 'uncalibrated', // no usable calibration, so nothing is scored
  UNAVAILABLE: 'unavailable', // tracking on but too little was measured
  PARTIAL: 'partial', // some, but not enough to score
  MEASURED: 'measured', // enough reliable coverage to score
})

export const MIN_COVERAGE_MEASURED = 0.7
export const MIN_COVERAGE_PARTIAL = 0.3

const BUCKETS = ['screen', 'keyboard', 'away', 'uncertain', 'unavailable', 'glanceKeyboard', 'glanceAway']

/**
 * Longest stretch of a run without a keyboard look, in ms.
 * @param {{startMs:number,durationMs:number}[]} peeks  keyboard looks, ms from run start
 * @param {number} runMs  length of the run
 */
export function longestStretch(peeks, runMs) {
  let best = 0
  let prevEnd = 0
  for (const p of [...peeks].sort((a, b) => a.startMs - b.startMs)) {
    best = Math.max(best, p.startMs - prevEnd)
    prevEnd = Math.max(prevEnd, p.startMs + p.durationMs)
  }
  return Math.max(best, runMs - prevEnd, 0)
}

export class SessionTally {
  constructor({ enabled = true, calibrated = true } = {}) {
    this.enabled = enabled
    this.calibrated = calibrated
    this.ms = Object.fromEntries(BUCKETS.map((b) => [b, 0]))
    this.peeks = []
    this.causes = {} // why uncertain/unavailable time was lost: ms per cause
    this.glances = 0
    this.awayEpisodes = 0
    this.lastT = null
    this.startT = null
    this.quality = null
  }

  _bucketOfState(state) {
    if (state === STATE.SCREEN) return 'screen'
    if (state === STATE.KEYBOARD) return 'keyboard'
    if (state === STATE.AWAY) return 'away'
    if (state === STATE.UNCERTAIN) return 'uncertain'
    return 'unavailable'
  }

  _move(src, to, ms) {
    const m = Math.max(0, Math.min(ms, this.ms[src]))
    this.ms[src] -= m
    this.ms[to] += m
    return m
  }

  /** A look that began before the run started only counts from the start of the run. */
  _addPeek(startT, durationMs) {
    const lead = Math.max(0, this.startT - startT)
    const dur = durationMs - lead
    if (dur <= 0) return
    this.peeks.push({ startMs: Math.max(0, startT - this.startT), durationMs: dur })
  }

  _cause(c, ms) {
    this.causes[c] = (this.causes[c] ?? 0) + ms
  }

  /**
   * Feed each tracker output. The time since the previous picture goes to the state the tracker is in
   * now. Looks are confirmed a moment after they begin and end, so the pictures in between, which
   * went to the state before, are then moved to where they belong.
   */
  update(t, out) {
    if (this.startT == null) this.startT = t
    const prev = this.lastT
    const now = this._bucketOfState(out.state)
    if (prev != null && t > prev) {
      const dt = t - prev
      // a long gap means frames stopped arriving (tab hidden, stalled): not measured
      const bucket = dt > STALL_MS ? 'unavailable' : now
      this.ms[bucket] += dt
      if (bucket === 'uncertain') this._cause(out.cause ?? 'unclear', dt)
      else if (bucket === 'unavailable') this._cause(dt > STALL_MS ? 'stalled' : out.cause ?? 'no-face', dt)
    }
    this.lastT = t
    const since = (from) => (prev == null ? 0 : prev - Math.max(from, this.startT))
    let ended = false
    for (const e of out.events ?? []) {
      switch (e.type) {
        case 'peek-end':
        case 'away-end':
        case 'lost': {
          if (e.type === 'peek-end') this._addPeek(e.startT, e.durationMs)
          else if (e.type === 'away-end') this.awayEpisodes++
          const m = this._move(e.type === 'peek-end' ? 'keyboard' : e.type === 'away-end' ? 'away' : this._bucketOfState(e.from), now, since(e.endT))
          if (now === 'uncertain' || now === 'unavailable') this._cause(out.cause ?? (now === 'unavailable' ? 'no-face' : 'unclear'), m)
          ended = true
          break
        }
        case 'peek-start':
        case 'away-start':
          // when one look turns straight into another, ending the first has moved the time already
          if (!ended) this._move(this._bucketOfState(e.from ?? STATE.SCREEN), now, since(e.startT))
          break
        case 'glance':
          if (e.kind === 'keyboard') this.glances++
          this._move(this._bucketOfState(e.from ?? STATE.SCREEN), e.kind === 'keyboard' ? 'glanceKeyboard' : 'glanceAway', Math.min(e.durationMs, t - this.startT))
          break
        default:
          break
      }
    }
  }

  /** Close any open keyboard period at time t (end of session). */
  finish(t, tracker = null) {
    if (tracker && tracker.state === STATE.KEYBOARD && tracker.keyboardStart != null) {
      this._addPeek(tracker.keyboardStart, t - tracker.keyboardStart)
    }
    return this.summary()
  }

  summary() {
    const m = this.ms
    const total = Object.values(m).reduce((a, b) => a + b, 0)
    const measured = m.screen + m.keyboard + m.away + m.glanceKeyboard + m.glanceAway
    const coverage = total > 0 ? measured / total : 0

    let status
    if (!this.enabled) status = TRACKING_STATUS.DISABLED
    else if (!this.calibrated) status = TRACKING_STATUS.UNCALIBRATED
    else if (total < 5000 || coverage < MIN_COVERAGE_PARTIAL) status = TRACKING_STATUS.UNAVAILABLE
    else if (coverage < MIN_COVERAGE_MEASURED) status = TRACKING_STATUS.PARTIAL
    else status = TRACKING_STATUS.MEASURED

    const scored = status === TRACKING_STATUS.MEASURED
    const keyboardMs = m.keyboard
    const peekMs = this.peeks.map((p) => p.durationMs)
    const r1 = (v) => Math.round(v * 10) / 10
    return {
      status,
      totalMs: Math.round(total),
      measuredMs: Math.round(measured),
      coverage: r1(coverage * 100) / 100,
      screenMs: Math.round(m.screen),
      keyboardMs: Math.round(keyboardMs),
      awayMs: Math.round(m.away),
      uncertainMs: Math.round(m.uncertain),
      unavailableMs: Math.round(m.unavailable),
      peeks: this.peeks.length,
      glances: this.glances,
      awayEpisodes: this.awayEpisodes,
      avgPeekMs: peekMs.length ? Math.round(peekMs.reduce((a, b) => a + b, 0) / peekMs.length) : null,
      longestPeekMs: peekMs.length ? Math.round(Math.max(...peekMs)) : null,
      // Only present when enough of the session was reliably measured
      discipline: scored && measured > 0 ? r1((1 - keyboardMs / measured) * 100) : null,
      peeksPerMin: scored && measured > 0 ? r1(this.peeks.length / (measured / 60000)) : null,
      calibrationLevel: this.quality ?? null,
      // when each keyboard look happened (ms from the first keystroke); used to find peek-trigger keys
      lostCauses: Object.fromEntries(Object.entries(this.causes).filter(([, v]) => v >= 1500).map(([k, v]) => [k, Math.round(v)])),
      longestEyesUpMs: scored && this.startT != null && this.lastT != null ? Math.round(longestStretch(this.peeks, this.lastT - this.startT)) : null,
      peekTimes: this.peeks.slice(0, 80).map((p) => ({ startMs: Math.round(p.startMs), durationMs: Math.round(p.durationMs) })),
    }
  }
}
