// Eye-tracking orchestrator (singleton external store).
//
// Owns the camera, the gaze state machine and the per-session tally. React reads
// it through useSyncExternalStore (see useEye.js); snapshots are throttled so the
// camera pictures do not trigger 15 renders per second.

import { readJSON, removeKey, writeJSON } from '../data/localStore.js'
import { onOtherTab } from '../data/otherTabs.js'
import { buildProfile, cleanSamples, preflight, PROFILE_FIT, profileUsable } from './calibration.js'
import { GazeTracker, paramsFor, STATE } from './classifier.js'
import { withMissedLook } from './missedLook.js'
import { isLite } from '../lib/prefs.js'
import { SessionTally } from './tally.js'
import { FaceTracker } from './tracker.js'

const SETTINGS_KEY = 'eye.settings'
const PROFILE_KEY = 'eye.profile.v5'
const SAMPLES_KEY = 'eye.samples.v5' // feature numbers only (no images); lets the model be refined later
const OLD_SAMPLES_KEY = 'eye.samples.v4'
const KEEP = ['pitch', 'yaw', 'roll', 'gazeV', 'gazeH', 'gazeLid', 'lidTop', 'lookDown', 'blink', 'openness', 'faceWidth', 'marginFrac', 'eyeDisagreement']
const compact = (seg) => seg.slice(0, 90).map((f) => Object.fromEntries(KEEP.filter((k) => f[k] != null).map((k) => [k, Math.round(f[k] * 1e4) / 1e4]))) // calibration numbers only; never uploaded

const DEFAULT_SETTINGS = { enabled: false, sensitivity: 'balanced', showPreview: true, hints: true, nudge: false }

const PUSH_INTERVAL_MS = 120
const RELEASE_DELAY_MS = 3000
const HIDDEN_RELEASE_MS = 20000 // a tab in the background gives the camera back (light off, free for video calls)

function emptyLive() {
  return { state: STATE.UNAVAILABLE, label: 'none', score: null, pKeyboard: null, confidence: 0, reason: null, cause: null, candidate: null, since: null, drift: 0, z: null }
}

class EyeSession {
  constructor() {
    this.listeners = new Set()
    this.settings = { ...DEFAULT_SETTINGS, ...(readJSON(SETTINGS_KEY) ?? {}) }
    this.profile = readJSON(PROFILE_KEY)
    if (this.profile && !profileUsable(this.profile)) this.profile = this.profile?.ok === false ? this.profile : null
    if (!this.profile) this._upgradeFromStoredSamples()
    else if (this.profile.ok && this.profile.fit !== PROFILE_FIT) this._refit()
    this.runtime = { phase: 'off', error: null, fps: 0, inferenceMs: 0, delegate: null }
    this.live = emptyLive()
    this.issues = []
    this.mode = 'idle'
    this.face = false
    this.tracker = null
    this.gaze = null
    this.tally = null
    this.sessionSummary = null
    this.consumers = 0
    this._releaseTimer = null
    this._capture = null
    this._lastPush = 0
    this._lastIssue = 0
    this._starting = null
    this.snapshot = this._buildSnapshot()
    this._rebuildGaze()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => this._onVisibility())
    onOtherTab(SETTINGS_KEY, () => this._fromOtherTab())
    onOtherTab(PROFILE_KEY, () => this._fromOtherTab())
  }

  /** Settings or calibration changed in another tab: use them here too. Never starts the camera by itself. */
  _fromOtherTab() {
    this.settings = { ...DEFAULT_SETTINGS, ...(readJSON(SETTINGS_KEY) ?? {}) }
    const profile = readJSON(PROFILE_KEY)
    this.profile = profileUsable(profile) ? profile : null
    this._rebuildGaze()
    if (!this.settings.enabled) this.stop()
    this._emit()
  }

  _onVisibility() {
    clearTimeout(this._hiddenTimer)
    if (document.hidden) {
      this._hiddenTimer = setTimeout(() => {
        if (document.hidden && this.mode === 'idle' && !this._capture) this.stop()
      }, HIDDEN_RELEASE_MS)
    } else if (this.consumers > 0 && this.settings.enabled && this.runtime.phase === 'off') this.start().catch(() => {})
  }

  /**
   * A new tracking model can be refitted from the calibration NUMBERS kept from an
   * earlier version, so an update does not force everyone to recalibrate.
   */
  _upgradeFromStoredSamples() {
    const old = readJSON(OLD_SAMPLES_KEY)
    if (!old?.screenSegments?.length || !old?.downSegments?.length) return
    try {
      const profile = buildProfile(this._dataFrom({ ...old, brightness: old.brightness ?? null }))
      writeJSON(SAMPLES_KEY, old)
      if (profile.ok) writeJSON(PROFILE_KEY, profile)
      this.profile = profile
    } catch {
      /* keep going uncalibrated */
    }
    removeKey(OLD_SAMPLES_KEY)
  }

  /** Profiles are fitted better now than when this one was made: fit its numbers again, once. */
  _refit() {
    const samples = readJSON(SAMPLES_KEY)
    if (!samples?.screenSegments?.length || !samples?.downSegments?.length) return
    try {
      const next = buildProfile(this._dataFrom(samples))
      // a working calibration is never replaced by one that does not work
      this.profile = next.ok ? { ...next, createdAt: this.profile.createdAt } : { ...this.profile, fit: PROFILE_FIT }
      writeJSON(PROFILE_KEY, this.profile)
    } catch {
      /* keep the profile there is */
    }
  }

  // ---- store plumbing ------------------------------------------------------

  subscribe = (cb) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  getSnapshot = () => this.snapshot

  _buildSnapshot() {
    return {
      settings: this.settings,
      profile: this.profile,
      calibrated: profileUsable(this.profile),
      runtime: this.runtime,
      live: this.live,
      issues: this.issues,
      mode: this.mode,
      session: this.sessionSummary,
      face: this.face,
    }
  }

  _emit() {
    this.snapshot = this._buildSnapshot()
    for (const cb of this.listeners) cb()
  }

  // ---- settings & profile ---------------------------------------------------

  setSettings(patch) {
    this.settings = { ...this.settings, ...patch }
    writeJSON(SETTINGS_KEY, this.settings)
    if (patch.sensitivity) this._rebuildGaze()
    if (patch.enabled === false) this.stop()
    this._emit()
  }

  _rebuildGaze() {
    this.gaze = profileUsable(this.profile) ? new GazeTracker(this.profile, paramsFor(this.settings.sensitivity)) : null
  }

  /**
   * Build and store a profile from labelled capture arrays. Returns the new profile; if it
   * is not usable but a working calibration exists, the working one stays active and the
   * returned profile carries `keptPrevious: true`.
   */
  finishCalibration(data) {
    const samples = { screenSegments: (data.screenSegments ?? []).map(compact), downSegments: (data.downSegments ?? []).map(compact), brightness: data.brightness ?? null }
    const previous = profileUsable(this.profile) ? this.profile : null
    const profile = buildProfile(this._dataFrom(samples))
    if (!profile.ok && previous) {
      this._emit()
      return { ...profile, keptPrevious: true }
    }
    writeJSON(SAMPLES_KEY, samples)
    this._setProfile(profile)
    return profile
  }

  _dataFrom(samples) {
    return { screen: samples.screenSegments.flat(), down: samples.downSegments.flat(), screenSegments: samples.screenSegments, downSegments: samples.downSegments, brightness: samples.brightness }
  }

  _setProfile(profile) {
    this.profile = profile
    if (profile.ok) writeJSON(PROFILE_KEY, profile)
    else removeKey(PROFILE_KEY)
    this._rebuildGaze()
    this._emit()
  }

  /**
   * Teach the tracker from a correction: capture a short burst while the user really is
   * looking at the screen / keyboard, add it to the stored calibration data and refit.
   * @param {'screen'|'down'} label
   */
  async teach(label, { delayMs = 0, ms = 1800, onStart, onEnd } = {}) {
    const stored = readJSON(SAMPLES_KEY)
    if (!stored || this.runtime.phase !== 'running') return null
    await new Promise((resolve) => setTimeout(resolve, delayMs))
    onStart?.()
    const { samples } = await this._collect(ms, 16, label === 'down')
    onEnd?.()
    if (samples.length < 12) return null
    const next = this._withCorrection(stored, label === 'down' ? 'downSegments' : 'screenSegments', samples)
    const profile = buildProfile(this._dataFrom(next))
    // a correction must never destroy a working calibration
    if (profile.ok) {
      writeJSON(SAMPLES_KEY, next)
      this._setProfile(profile)
    }
    return profile
  }

  /** The calibration itself always stays, together with the latest corrections. */
  _withCorrection(stored, key, samples) {
    const first = key === 'downSegments' ? 2 : 6
    return { ...stored, [key]: [...stored[key].slice(0, first), ...[...stored[key].slice(first), compact(samples)].slice(-6)] }
  }

  /**
   * Add the look of the 10-second check to the calibration, if the tracker missed a good part of it and would not miss it then.
   * @returns {boolean} whether the calibration has changed
   */
  learnLook(look, screen) {
    const stored = readJSON(SAMPLES_KEY)
    if (!stored || !profileUsable(this.profile)) return false
    const { downSegments } = this._withCorrection(stored, 'downSegments', look)
    const before = { ...stored, downSegments: downSegments.slice(0, -1) }
    const check = { look: downSegments.at(-1), screen, gap: 1000 / (this.runtime.fps || 15), params: paramsFor(this.settings.sensitivity) }
    const profile = withMissedLook(this.profile, this._dataFrom(before), check)
    if (!profile) return false
    writeJSON(SAMPLES_KEY, { ...stored, downSegments })
    this._setProfile(profile)
    return true
  }

  /** Collects pictures of the face for `ms`, and longer (up to three times) when a slow computer delivers few of them. */
  _collect(ms, frames, lookingDown = false) {
    this.beginCapture(lookingDown)
    const t0 = performance.now()
    return new Promise((resolve) => {
      const check = () => {
        const t = performance.now() - t0
        if (t >= ms && (this.captureCount() >= frames || t >= ms * 3)) resolve(this.endCapture())
        else setTimeout(check, 50)
      }
      setTimeout(check, ms)
    })
  }

  /** Numbers only (no images or landmarks): safe to share when asking for help tuning. */
  diagnostics() {
    const p = this.profile
    return {
      app: 'touchtype', at: new Date().toISOString(),
      runtime: this.runtime, settings: this.settings, live: this.live,
      adaptation: this.gaze ? { tOffset: this.gaze.tOffset, offsets: this.gaze.offset } : null,
      lastFrame: this.lastFeatures ?? null,
      profile: p && { version: p.version, ok: p.ok, quality: p.quality, emission: p.emission, thresholds: p.thresholds, counts: p.counts, brightness: p.brightness,
        axes: p.axes, protos: p.protos?.map((x) => x.axes), screen: p.screen, down: p.down },
    }
  }

  /** Capture ~1.5 s of screen-looking and re-centre the baseline (after a posture change). */
  async recenter(ms = 1500) {
    if (!this.gaze || this.runtime.phase !== 'running') return false
    const { samples } = await this._collect(ms, 12)
    const ok = this.gaze ? this.gaze.recenter(samples) : false
    this._emit()
    return ok
  }

  clearCalibration() {
    this.profile = null
    removeKey(PROFILE_KEY)
    removeKey(SAMPLES_KEY)
    this._rebuildGaze()
    this._emit()
  }

  // ---- camera lifecycle ------------------------------------------------------

  /** Consumers (pages) acquire tracking; the camera closes shortly after the last one leaves. */
  acquire() {
    this.consumers++
    clearTimeout(this._releaseTimer)
    if (this.settings.enabled) this.start().catch(() => {})
    let released = false
    return () => {
      if (released) return
      released = true
      this.consumers--
      if (this.consumers <= 0) {
        clearTimeout(this._releaseTimer)
        this._releaseTimer = setTimeout(() => {
          if (this.consumers <= 0) this.stop()
        }, RELEASE_DELAY_MS)
      }
    }
  }

  async start() {
    if (this.runtime.phase === 'running') return
    if (this._starting) return this._starting
    this.runtime = { ...this.runtime, phase: 'starting', error: null }
    this._emit()
    // 15 pictures a second find as many looks as 24 (docs/EYE_TRACKING.md); light mode uses 10 and a third less CPU
    this.tracker = new FaceTracker({ targetFps: isLite() ? 10 : 15 })
    const tracker = this.tracker
    tracker.onFrame((f) => this._onFrame(f))
    tracker.onError((e) => {
      if (this.tracker !== tracker) return
      this.runtime = { ...this.runtime, phase: 'error', error: e }
      this.live = emptyLive()
      this._emit()
    })
    // stop() may replace or drop this tracker while it starts; a stale start must not touch the state
    const starting = (this._starting = tracker
      .start()
      .then(() => {
        if (this.tracker !== tracker) return
        this.runtime = { ...this.runtime, phase: 'running', error: null, delegate: tracker.stats.delegate }
        this._emit()
      })
      .catch((err) => {
        if (this.tracker !== tracker) return
        this.tracker = null
        this.runtime = { ...this.runtime, phase: 'error', error: { code: err.code ?? 'unsupported', message: err.message ?? String(err) } }
        this._emit()
        throw err
      })
      .finally(() => {
        if (this._starting === starting) this._starting = null
      }))
    return starting
  }

  stop() {
    const old = this.tracker
    this.tracker = null
    this._starting = null
    old?.stop()
    this.runtime = { ...this.runtime, phase: 'off', error: null, fps: 0 }
    this.live = emptyLive()
    this.issues = []
    this.face = false
    this.mode = 'idle'
    this._capture = null
    this.gaze?.reset()
    this._emit()
  }

  getStream() {
    return this.tracker?.stream ?? null
  }

  setMode(mode) {
    this.mode = mode
    this.issues = []
    this._emit()
  }

  // ---- calibration capture ----------------------------------------------------

  /** @param {boolean} [lookingDown] the user is asked to look at the keyboard meanwhile */
  beginCapture(lookingDown = false) {
    this._capture = { samples: [], brightness: [], lookingDown }
  }

  endCapture() {
    const c = this._capture
    this._capture = null
    if (!c) return { samples: [], brightness: null }
    const b = c.brightness.filter((x) => x != null)
    return { samples: c.samples, brightness: b.length ? b.reduce((x, y) => x + y, 0) / b.length : null }
  }

  /** How many pictures the calibration can really use so far: blinks and misread faces do not count. */
  captureCount() {
    const c = this._capture
    return c ? cleanSamples(c.samples, c).length : 0
  }

  // ---- typing sessions ----------------------------------------------------------

  startSession(t = performance.now()) {
    const calibrated = profileUsable(this.profile)
    this.tally = new SessionTally({ enabled: this.settings.enabled, calibrated })
    this.tally.quality = calibrated ? this.profile.quality.level : null
    this.tally.startT = t
    this.tally.lastT = t
    if (this.gaze && this.runtime.phase === 'running') {
      // seed the tally with the current state so the first interval is attributed correctly
      this.tally.lastT = t
    }
    this.sessionSummary = null
  }

  endSession(t = performance.now()) {
    if (!this.tally) return new SessionTally({ enabled: this.settings.enabled, calibrated: false }).summary()
    // time since the last frame has no measurement behind it
    const lastFrame = this.tally.lastT ?? t
    if (t - lastFrame > 1000) this.tally.ms.unavailable += t - lastFrame
    const summary = this.tally.finish(Math.min(t, lastFrame), this.gaze)
    this.sessionSummary = summary
    this.tally = null
    this._emit()
    return summary
  }

  /** Milliseconds since the last keyboard look in the current run (0 while looking down); null if not tracking. */
  eyesUpMs(now = performance.now()) {
    if (!this.tally || !this.gaze || this.runtime.phase !== 'running') return null
    if (this.live.state === STATE.KEYBOARD) return 0
    const last = this.tally.peeks.reduce((m, p) => Math.max(m, p.startMs + p.durationMs), 0)
    return Math.max(0, now - ((this.tally.startT ?? now) + last))
  }

  // ---- frame handling -------------------------------------------------------------

  _onFrame({ t, features, brightness }) {
    const tracker = this.tracker
    if (!tracker) return
    let dirty = false

    if (this._capture) {
      if (features && this._capture.samples.length < 600) this._capture.samples.push(features)
      this._capture.brightness.push(brightness)
    }

    this.lastFeatures = features // latest frame, for diagnostics
    const face = features != null
    if (face !== this.face) {
      this.face = face
      dirty = true
    }

    if (this.mode === 'positioning' && t - this._lastIssue > 250) {
      this._lastIssue = t
      this.issues = preflight(features, brightness)
      this.lastFeatures = features
      dirty = true
    }

    if (this.gaze) {
      const out = this.gaze.update(t, features, brightness)
      this.tally?.update(t, out)
      const changed = out.state !== this.live.state || out.events.length > 0
      if (changed || t - this._lastPush > PUSH_INTERVAL_MS) {
        this.live = {
          state: out.state, label: out.label, score: out.score, pKeyboard: out.pKeyboard, confidence: out.confidence,
          reason: out.reason ?? null, cause: out.cause ?? null, candidate: out.candidate, since: out.since, z: out.z ?? null,
          drift: this.gaze.driftRatio(),
        }
        dirty = true
      }
    }

    if (dirty || t - this._lastPush > 1000) {
      this._lastPush = t
      this.runtime = { ...this.runtime, fps: tracker.stats.fps, inferenceMs: tracker.stats.inferenceMs, delegate: tracker.stats.delegate, thread: tracker.stats.thread }
      this._emit()
    }
  }
}

export const eye = new EyeSession()

// dev-only handle for debugging and automated tests
if (import.meta.env?.DEV && typeof window !== 'undefined') window.__eye = eye
