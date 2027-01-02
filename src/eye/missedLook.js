// The usual look of somebody who bent further down over the keys while calibrating is missed or seen late.
// In the 10-second check people look at the keys when told to, so that look can be learned.

import { median } from '../engine/stats.js'
import { buildProfile, cleanSamples } from './calibration.js'
import { DEFAULT_PARAMS, GazeTracker, scoreFrame, STATE } from './classifier.js'

/** How far the look has to go from the screen (0) towards the calibrated look (1). */
const MIN_DEPTH = 0.3
const MIN_PICTURES = { look: 15, screen: 8 }
const READABLE = ['down', 'screen', 'ambiguous'] // not shut eyes, a turned head, or a nod with the eyes up
/** Lids over the eyes are a look, and not a blink, if the head went down with them: at least this far towards the calibrated look. */
const BENT = 0.25
/** The tracker has to report this much more of the look than before, as a share of its pictures. */
const MIN_GAIN = 0.1

/** What the tracker makes of the check's pictures with a calibration: share of the look it reports, and whether it is quiet on the screen. */
function replay(profile, { look, screen, gap, params }) {
  const tracker = new GazeTracker(profile, params)
  let t = 0
  const reported = (frames) => frames.filter((f) => tracker.update((t += gap), f).state === STATE.KEYBOARD).length / frames.length
  return { quiet: reported([...screen, ...screen]) === 0, seen: reported(look) }
}

/**
 * @param {object} profile  the calibration in use
 * @param {object} data     what it was made from (see buildProfile)
 * @param {object} check
 * @param {object[]} check.look   pictures taken while the person was asked to look at the keys
 * @param {object[]} check.screen pictures taken while they looked at the screen
 * @param {number} [check.gap]    milliseconds from one picture to the next
 * @param {object} [check.params] settings of the tracker
 * @returns {object|null} the calibration fitted again with that look; null when the eyes did not clearly go down, or when
 *   the tracker would not see clearly more of the look with it
 */
export function withMissedLook(profile, data, { look, screen, gap = 66, params = DEFAULT_PARAMS }) {
  const read = (frames) => frames
    .map((f) => scoreFrame(profile, f))
    .filter((r) => (READABLE.includes(r.label) && !r.raised) || (r.reason === 'eyes-closed' && r.z.pitch >= BENT))
    .map((r) => r.t)
  const down = read(cleanSamples(look, { lookingDown: true }))
  const on = read(cleanSamples(screen))
  if (on.length < MIN_PICTURES.screen || down.length < Math.max(MIN_PICTURES.look, look.length * 0.6)) return null
  if (!(median(down) - median(on) >= MIN_DEPTH)) return null

  const next = buildProfile({ ...data, down: [...data.down, ...look], downSegments: [...data.downSegments, look] })
  if (!next.ok) return null
  const check = { look, screen, gap, params }
  const before = replay(profile, check), after = replay(next, check)
  return after.quiet && after.seen >= before.seen + MIN_GAIN ? next : null
}
