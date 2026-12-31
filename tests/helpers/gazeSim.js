// Synthetic gaze/feature generator for exercising calibration, classifier and
// tally. This is a SIMULATION: it validates the logic and its sensitivity to
// noise, not real-world webcam accuracy.
//
// What the head and eyes do in each kind of frame follows medians measured on four webcam-style
// recordings of two people (docs/EYE_TRACKING.md). The frame-to-frame noise is set several times
// higher than in those recordings, because many webcams and rooms are worse.
import { createRng } from '../../src/engine/random.js'

export const DEFAULT_USER = {
  // mean feature values when looking at the middle of the screen
  screen: { pitch: 0, yaw: 0, roll: 0, gazeV: -0.075, gazeH: 0.03, gazeLid: 0.46, lidTop: -0.24, low: 0.125, lookDown: 0.07, blink: 0.04, faceWidth: 0.36 },
  // offsets applied when looking down at the keyboard
  downDelta: { pitch: 16, gazeV: 0.065, gazeLid: -0.12, lidTop: 0.15, low: -0.01, lookDown: 0.12, blink: 0.25, yaw: 0, gazeH: 0 },
  // natural spread while reading the whole screen
  screenSpread: { pitch: 2.2, yaw: 4, gazeV: 0.04, gazeH: 0.05, gazeLid: 0.05, lidTop: 0.04, lookDown: 0.12 },
  noise: { pitch: 0.7, yaw: 0.7, gazeV: 0.005, gazeH: 0.006, gazeLid: 0.02, lidTop: 0.006, low: 0.004, lookDown: 0.04 },
}

export function makeUser(overrides = {}) {
  const u = JSON.parse(JSON.stringify(DEFAULT_USER))
  for (const [k, v] of Object.entries(overrides)) {
    if (v && typeof v === 'object') Object.assign(u[k] ?? (u[k] = {}), v)
    else u[k] = v
  }
  return u
}

/** Someone who sits still in good light in front of a good webcam, with the noise measured on the recordings. */
export const steadyUser = () => makeUser({
  screenSpread: { pitch: 0.6, yaw: 1, gazeV: 0.008, gazeH: 0.01, gazeLid: 0.01, lidTop: 0.01, lookDown: 0.04 },
  noise: { pitch: 0.15, yaw: 0.2, gazeV: 0.0015, gazeH: 0.002, gazeLid: 0.006, lidTop: 0.002, low: 0.0015, lookDown: 0.015 },
})

/** A user whose keyboard look differs from their screen look by `k` × the typical amount, on every signal. */
export function scaledUser(k, noise = 1) {
  const scale = (o, by) => Object.fromEntries(Object.entries(o).map(([key, v]) => [key, v * by]))
  return makeUser({ downDelta: scale(DEFAULT_USER.downDelta, k), noise: scale(DEFAULT_USER.noise, noise) })
}

export function gaussian(rng) {
  let u = 0
  let v = 0
  while (u === 0) u = rng()
  while (v === 0) v = rng()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/**
 * One frame's features.
 *   'screen' | 'screen-low'   reading the screen, or its bottom edge
 *   'down'                    a look at the keyboard
 *   'deep'                    a deep look: the head bent far down, the lids nearly closed
 *   'deepEyes'                a deep look with the eyes only: the lids nearly closed, the head still
 *   'nod'                     the head dips (thinking), the eyes stay on the screen
 *   'away' | 'up'             looking to the side, or above the screen
 *   'chin-up'                 leaning back with the chin up, the eyes still on the screen
 *   'blink' | 'down-blink'    eyes shut: the lower lid moves up to meet the upper one (head level, or bent as in a look)
 *   'squint'                  eyes narrowed by both lids, still looking at the screen
 *   'tilt'                    head tilted far to the side, looking at the screen
 *   'noface'                  no face in the picture
 */
export function frame(user, kind, rng, { spread = true, shift = {} } = {}) {
  if (kind === 'noface') return null
  const s = user.screen
  const d = user.downDelta
  const sp = user.screenSpread
  const n = user.noise
  const g = () => gaussian(rng)
  // where on the screen the user happens to be looking (uniform within spread)
  const look = spread ? { x: (rng() - 0.5) * 2, y: (rng() - 0.5) * 2 } : { x: 0, y: 0 }
  const f = {
    pitch: s.pitch + look.y * sp.pitch * 0.5 + n.pitch * g(),
    yaw: s.yaw + look.x * sp.yaw * 0.5 + n.yaw * g(),
    roll: s.roll + 0.5 * g(),
    gazeV: s.gazeV + look.y * sp.gazeV * 0.5 + n.gazeV * g(),
    gazeH: s.gazeH + look.x * sp.gazeH * 0.5 + n.gazeH * g(),
    gazeLid: s.gazeLid + look.y * sp.gazeLid * 0.5 + n.gazeLid * g(),
    lidTop: s.lidTop + look.y * sp.lidTop * 0.5 + n.lidTop * g(),
    low: s.low + n.low * g(), // lower eyelid; not a feature itself, it gives the opening of the eye below
    lookDown: s.lookDown + look.y * sp.lookDown * 0.5 + n.lookDown * g(),
    blink: s.blink + 0.02 * g(),
    faceWidth: s.faceWidth + 0.003 * g(),
    marginFrac: 0.2,
    eyeDisagreement: Math.abs(0.01 * g()),
  }
  const add = (delta, by = 1) => {
    for (const k of Object.keys(delta)) f[k] += delta[k] * by
  }
  switch (kind) {
    case 'down':
      add(d)
      break
    case 'deep':
      add(d, 1.2)
      f.pitch += d.pitch
      f.lidTop = s.lidTop + 0.25 + n.lidTop * g()
      f.low = s.low + 0.02 + n.low * g()
      f.blink = 0.5
      break
    case 'deepEyes':
      add({ gazeV: 0.08, gazeLid: -0.2, lidTop: 0.23, low: -0.005, lookDown: 0.15, blink: 0.45 })
      f.pitch += d.pitch * 0.1
      break
    case 'screen-low': // reading the bottom edge of the screen
      for (const k of ['pitch', 'gazeV', 'gazeLid', 'lidTop', 'lookDown']) f[k] += sp[k] * 0.45
      break
    case 'nod':
      f.pitch += d.pitch * 0.9
      add({ gazeV: -0.02, lidTop: -0.015, low: 0.01, lookDown: -0.13 })
      break
    case 'chin-up':
      add({ pitch: -14, gazeV: -0.015, lidTop: -0.02, low: -0.015, lookDown: 0.15 })
      break
    case 'away':
      f.yaw += 40
      f.gazeH += 0.3
      break
    case 'up':
      add(d, -1.4)
      break
    case 'blink':
    case 'down-blink':
      if (kind === 'down-blink') f.pitch += d.pitch
      add({ gazeV: 0.05, gazeLid: -0.4, lookDown: 0.5, blink: 0.75 })
      f.low = s.low * 0.5 + n.low * g()
      f.lidTop = f.low - 0.055 + n.lidTop * g()
      break
    case 'squint':
      add({ gazeV: 0.05, gazeLid: -0.18, lookDown: 0.4, blink: 0.48 })
      f.low = s.low * 0.52 + n.low * g()
      f.lidTop = f.low - 0.14 + n.lidTop * g()
      break
    case 'tilt':
      f.roll += 45
      f.pitch += d.pitch * 0.8
      f.yaw += 8
      break
    default:
      break
  }
  for (const [k, v] of Object.entries(shift)) f[k] += v
  const { low, ...features } = f
  return { ...features, openness: Math.max(0.01, low - f.lidTop) }
}

/**
 * Run a scenario [{kind, ms, brightness?}] at `fps` and return frames
 * [{t, features, brightness}], starting at t0.
 */
export function run(user, scenario, { fps = 20, seed = 'g', t0 = 0, jitter = 0.15 } = {}) {
  const rng = createRng(seed)
  const out = []
  let t = t0
  const step = 1000 / fps
  for (const seg of scenario) {
    const end = t + seg.ms
    // 'screen' segments re-pick a gaze target slowly, like reading
    while (t < end) {
      const features = frame(user, seg.kind, rng, { shift: seg.shift })
      out.push({ t, features, brightness: seg.brightness ?? 140, kind: seg.kind })
      t += step * (1 + (rng() - 0.5) * 2 * jitter)
    }
  }
  return out
}

/** Calibration capture: screen sweep (5 targets) then down. */
export function calibrationSamples(user, { seed = 'cal', frames = 120 } = {}) {
  const rng = createRng(seed)
  const targets = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]
  const screen = []
  for (let i = 0; i < frames; i++) {
    const [x, y] = targets[i % 5]
    const sp = user.screenSpread
    const at = { pitch: y * sp.pitch, yaw: x * sp.yaw, gazeV: y * sp.gazeV, gazeH: x * sp.gazeH, gazeLid: y * sp.gazeLid, lookDown: y * sp.lookDown, lidTop: y * sp.lidTop }
    const shift = Object.fromEntries(Object.entries(at).map(([k, v]) => [k, v * 0.5]))
    screen.push(frame(user, 'screen', rng, { spread: false, shift }))
  }
  const down = Array.from({ length: frames }, () => frame(user, 'down', rng, { spread: false }))
  // segments mirror the real wizard: 5 dots (+ typing) for screen, 2 captures for keyboard
  const screenSegments = [0, 1, 2, 3, 4].map((k) => screen.filter((_, i) => i % 5 === k))
  const downSegments = [down.slice(0, frames >> 1), down.slice(frames >> 1)]
  return { screen, down, screenSegments, downSegments }
}
