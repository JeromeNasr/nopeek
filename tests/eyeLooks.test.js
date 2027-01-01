// Looks and blinks. The eyelids go down in both. In a look they stay down; in a blink they start to open again at
// once. The courses used here were measured on people who typed in front of a webcam and an eye tracker
// (docs/EYE_TRACKING.md).
import { describe, expect, it } from 'vitest'
import { buildProfile } from '../src/eye/calibration.js'
import { Crossing, GazeTracker, paramsFor } from '../src/eye/classifier.js'
import { createRng } from '../src/engine/random.js'
import { calibrationSamples, frame, makeUser, steadyUser } from './helpers/gazeSim.js'

const FPS = [24, 15, 10, 5]

// [ms, how far down the lids are]: 0 = screen, 1 = as in the calibrated look at the keyboard
const BLINKS = {
  'the usual blink (middle of 14 people)': [[-67, 0.1], [0, 0.6], [67, 1], [134, 1], [200, 0.6], [267, 0.4], [334, 0.2], [400, 0.1], [600, 0]],
  'lids that open slowly': [[-67, 0.1], [0, 0.8], [67, 1.2], [134, 1.2], [200, 1], [267, 0.7], [334, 0.5], [400, 0.3], [600, 0.2], [800, 0]],
  'eyes squeezed shut': [[-67, 0.1], [0, 1.3], [67, 3], [134, 2.1], [200, 1.1], [267, 0.5], [334, 0.2], [600, 0]],
}
/** The eyes go down within 40 ms, rest there for `ms` and are back after another 80. */
const look = (ms, depth = 1) => [[-40, 0], [0, depth], [ms, depth], [ms + 80, 0]]

/** How far down the eyes are at time t: on the line between two points of the course that is under way. */
function depthAt(events, t) {
  const e = events.find((x) => t >= x.at + x.course[0][0] && t < x.at + x.course.at(-1)[0])
  if (!e) return 0
  const i = e.course.findIndex(([ms]) => e.at + ms > t)
  const [[t0, d0], [t1, d1]] = [e.course[i - 1], e.course[i]]
  return d0 + ((d1 - d0) * (t - e.at - t0)) / (t1 - t0)
}

/** Shows the events to the tracker as a camera with `fps` pictures a second would. Returns the looks it reports. */
function looks(events, { user = steadyUser(), fps = 15, sensitivity = 'balanced', seed = 'looks' } = {}) {
  const rng = createRng(seed)
  const tracker = new GazeTracker(buildProfile(calibrationSamples(user)), paramsFor(sensitivity))
  const end = events.at(-1).at + 4000
  const found = []
  for (let t = rng() * 40; t < end; t += 1000 / fps + (rng() - 0.5) * 6) {
    const depth = depthAt(events, t)
    const shift = Object.fromEntries(Object.entries(user.downDelta).map(([k, v]) => [k, v * depth]))
    for (const e of tracker.update(t, frame(user, 'screen', rng, { shift }), 140).events) {
      if (e.type === 'peek-start') found.push({ at: e.startT })
      if (e.type === 'peek-end') found.at(-1).ms = e.durationMs
    }
  }
  return found
}
/** `n` times the same course, one every 2.5 s. */
const row = (n, course, from = 4000) => Array.from({ length: n }, (_, i) => ({ at: from + i * 2500, course }))

describe('looks and blinks', () => {
  it.each(FPS)('a quick look of 0.35 s counts, and its time is right to within a picture (%i a second)', (fps) => {
    const real = row(20, look(350))
    const found = looks(real, { fps })
    expect(found).toHaveLength(20)
    for (const [i, l] of found.entries()) {
      expect(Math.abs(l.at - real[i].at)).toBeLessThan(1000 / fps)
      expect(Math.abs(l.ms - 410)).toBeLessThan(1000 / fps) // the way down and back belongs to it
    }
  })

  it('quick looks also count with a much shakier camera', () => {
    const user = makeUser()
    const found = (ms, fps) => ['a', 'b', 'c'].reduce((n, seed) => n + looks(row(20, look(ms)), { user, fps, seed }).length, 0)
    for (const fps of [24, 15, 10]) {
      expect(found(300, fps)).toBeGreaterThan(56) // of 60
      expect(found(600, fps)).toBe(60)
    }
  })

  for (const [name, course] of Object.entries(BLINKS)) {
    it.each([24, 15, 10])(`not a look: ${name} (%i a second)`, (fps) => {
      for (const seed of ['a', 'b', 'c']) expect(looks(row(30, course), { fps, seed })).toHaveLength(0)
    })
  }

  it('at 5 pictures a second the usual blink is still told from a look (longer ones cannot be)', () => {
    expect(looks(row(90, BLINKS['the usual blink (middle of 14 people)']), { fps: 5 })).toHaveLength(0)
  })

  it('two blinks one after the other are not one look', () => {
    const usual = BLINKS['the usual blink (middle of 14 people)']
    const pairs = (apart) => row(30, usual).flatMap((e) => [{ ...e, course: usual.slice(0, 7) }, { ...e, at: e.at + apart }])
    for (const fps of [24, 15]) for (const apart of [350, 450, 600]) expect(looks(pairs(apart), { fps })).toHaveLength(0)
    for (const apart of [450, 600]) expect(looks(pairs(apart), { fps: 10 })).toHaveLength(0)
  })

  it.each(FPS)('looks still count between blinks (%i a second)', (fps) => {
    const courses = [...Object.values(BLINKS), look(350), ...Object.values(BLINKS), look(900)]
    const events = Array.from({ length: 32 }, (_, i) => ({ at: 4000 + i * 2500, course: courses[i % 8] }))
    const real = events.filter((_, i) => i % 4 === 3)
    const found = looks(events, { fps })
    expect(found).toHaveLength(8)
    for (const [i, l] of found.entries()) expect(Math.abs(l.at - real[i].at)).toBeLessThan(1000 / fps)
  })

  it.each(FPS)('a blink during a look does not end it, and one on the way down does not hide it (%i a second)', (fps) => {
    const inside = [[-40, 0], [0, 1], [500, 1], [560, 2.5], [640, 2.5], [760, 1], [1200, 1], [1280, 0]]
    const before = [[-67, 0.1], [0, 1.5], [67, 3], [134, 2.1], [200, 1.1], [700, 1], [780, 0]]
    for (const [course, ms] of [[inside, 1260], [before, 760]]) {
      const found = looks(row(10, course), { fps })
      expect(found).toHaveLength(10)
      for (const l of found) expect(Math.abs(l.ms - ms)).toBeLessThan(1000 / fps + 40)
    }
  })

  it.each(FPS)('somebody who looked further down in the calibration than while typing is noticed too (%i a second)', (fps) => {
    const found = looks(row(10, look(1200, 0.55)), { fps })
    expect(found).toHaveLength(10)
    for (const l of found) expect(Math.abs(l.ms - 1260)).toBeLessThan(150 + 1000 / fps)
  })

  it('the setting decides how quick a look may be', () => {
    // two blinks, one of them slow, for every look: [looks found, blinks taken for a look]
    const count = (ms) => ['strict', 'balanced', 'relaxed'].map((sensitivity) => {
      const events = Array.from({ length: 60 }, (_, i) => ({ at: 4000 + i * 2500, course: i % 3 === 2 ? look(ms) : Object.values(BLINKS)[i % 3] }))
      const found = looks(events, { sensitivity }).map((l) => Math.round((l.at - 4000) / 2500) % 3 === 2)
      return [found.filter(Boolean).length, found.filter((x) => !x).length]
    })
    const [strict, balanced, relaxed] = [170, 350, 700].map(count)
    expect(strict[0][0]).toBeGreaterThan(12)
    expect(strict.slice(1).map(([n]) => n)).toEqual([0, 0])
    expect(balanced.map(([n]) => n)).toEqual([20, 20, 0])
    expect(relaxed.map(([n]) => n)).toEqual([20, 20, 20])
    for (const [s, b, r] of [strict, balanced, relaxed]) {
      expect(s[1]).toBeLessThan(15) // strict also takes some of the slow blinks for looks
      expect(b[1] + r[1]).toBe(0)
    }
  })

  it('learns how much the score changes anyway from picture to picture, and forgets it with the camera off', () => {
    for (const user of [steadyUser(), makeUser()]) {
      const rng = createRng('flicker')
      const tracker = new GazeTracker(buildProfile(calibrationSamples(user)), paramsFor())
      const scores = []
      for (let t = 0; t < 30000; t += 66) {
        tracker.update(t, frame(user, 'screen', rng), 140)
        scores.push(tracker.last.t)
      }
      const changes = scores.slice(1).map((x, i) => Math.abs(x - scores[i])).sort((a, b) => a - b)
      expect(Math.abs(tracker.flicker - changes[changes.length >> 1])).toBeLessThan(0.012)
      tracker.reset()
      expect(tracker.flicker).toBe(0.01)
    }
  })
})

describe('when a signal passes zero', () => {
  const feed = (c, points) => (points.forEach(([t, x, noise]) => (x == null ? c.skip() : c.update(t, x, noise))), c)

  it('is read from the line between two pictures', () => {
    const c = feed(new Crossing(), [[0, -1], [100, 1], [200, 3], [300, -1]])
    expect(c.rose).toBe(50)
    expect(c.fell).toBe(275)
    expect(c.restMs).toBe(225)
  })

  it('adds up the time above until it starts over', () => {
    const c = feed(new Crossing(), [[0, 1], [100, 1], [200, -1], [300, 1], [400, 1]])
    expect(c.restMs).toBe(100 + 50 + 50 + 100)
    c.restart()
    feed(c, [[500, 1], [600, -1]])
    expect(c.restMs).toBe(150)
  })

  it('the time on the way back does not count, unless the fall is small or only noise', () => {
    const fall = [[0, -1], [100, 1], [200, 1], [300, 0.95], [400, 0.5], [500, -0.5]]
    const c = feed(new Crossing(1), fall)
    expect(c.fell).toBe(450)
    expect(c.restMs).toBe(50 + 100 + 100)
    expect(feed(new Crossing(1), fall.map(([t, x]) => [t, x, 0.4])).restMs).toBe(50 + 100 + 100 + 100)
    expect(feed(new Crossing(1), fall.map(([t, x]) => [t, x, 1])).restMs).toBe(50 + 100 + 100 + 100 + 50)
  })

  it('nor does the time around a picture that could not be read', () => {
    const c = feed(new Crossing(), [[0, 1], [100, 1], [200, null], [300, 1], [400, 1]])
    expect(c.restMs).toBe(200)
  })

  it('assumes nothing about the time between pictures that are far apart', () => {
    const c = feed(new Crossing(), [[0, -1], [1000, 1]])
    expect(c.rose).toBe(1000)
    expect(c.restMs).toBe(0)
    feed(c, [[2000, 1]])
    expect(c.restMs).toBe(250)
    feed(c, [[3000, -1]])
    expect(c.fell).toBe(2000)
    expect(c.restMs).toBe(250)
  })
})
