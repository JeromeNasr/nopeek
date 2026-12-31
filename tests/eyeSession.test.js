import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildProfile, PROFILE_FIT } from '../src/eye/calibration.js'
import { calibrationSamples, makeUser, run, scaledUser } from './helpers/gazeSim.js'

// The eye session keeps its data in localStorage; each test gets an empty one and a fresh copy of the module.
function storage(entries = {}) {
  const m = new Map(Object.entries(entries).map(([k, v]) => [`touchtype.${k}`, JSON.stringify(v)]))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size } }
}
const saved = (k) => JSON.parse(localStorage.getItem(`touchtype.${k}`))
const load = async (entries) => {
  vi.stubGlobal('localStorage', storage(entries))
  vi.resetModules()
  return (await import('../src/eye/session.js')).eye
}
const samplesOf = (user) => {
  const { screenSegments, downSegments } = calibrationSamples(user)
  return { screenSegments: [...screenSegments, screenSegments[0]], downSegments, brightness: 120 }
}
const older = ({ ...profile }) => { delete profile.fit; return profile } // earlier versions did not write `fit`
const profileOf = (s) => buildProfile({ screen: s.screenSegments.flat(), down: s.downSegments.flat(), ...s })

afterEach(() => vi.unstubAllGlobals())

describe('a calibration made by an earlier version', () => {
  it('is fitted again from its numbers, once, and keeps its date', async () => {
    const samples = samplesOf(makeUser())
    const old = older({ ...profileOf(samples), createdAt: 1_700_000_000_000 })
    old.axes = old.axes.map((a) => ({ ...a, w: a.w * 9 })) // something only a new fit puts right
    const eye = await load({ 'eye.profile.v5': old, 'eye.samples.v5': samples })
    expect(eye.getSnapshot().calibrated).toBe(true)
    expect(saved('eye.profile.v5')).toMatchObject({ fit: PROFILE_FIT, ok: true, createdAt: old.createdAt })
    expect(saved('eye.profile.v5').axes).not.toEqual(old.axes)
  })

  it('stays as it is when the new fit would not be usable', async () => {
    const old = older(profileOf(samplesOf(makeUser())))
    const eye = await load({ 'eye.profile.v5': old, 'eye.samples.v5': samplesOf(scaledUser(0.02)) })
    expect(eye.getSnapshot().calibrated).toBe(true)
    expect(saved('eye.profile.v5')).toEqual({ ...JSON.parse(JSON.stringify(old)), fit: PROFILE_FIT })
  })

  it('still works without the stored numbers', async () => {
    const old = older(profileOf(samplesOf(makeUser())))
    expect((await load({ 'eye.profile.v5': old })).getSnapshot().calibrated).toBe(true)
  })
})

describe('collecting pictures on a slow computer', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }))
  afterEach(() => vi.useRealTimers())

  // a camera that delivers `fps` pictures of `kind` per second
  async function camera(fps, kind = 'screen') {
    const user = makeUser()
    const samples = samplesOf(user)
    const eye = await load({ 'eye.profile.v5': profileOf(samples), 'eye.samples.v5': samples })
    eye.runtime = { ...eye.runtime, phase: 'running' }
    eye.tracker = { stats: { fps }, stop() {} }
    const pictures = run(user, [{ kind, ms: 60000 }], { fps, jitter: 0 })
    let i = 0
    const id = setInterval(() => eye._onFrame({ t: performance.now(), features: pictures[i++].features, brightness: 120 }), 1000 / fps)
    return { eye, stop: () => clearInterval(id) }
  }
  const timed = async (promise) => {
    const t0 = performance.now()
    let done = null
    promise.then((value) => { done = { value, ms: performance.now() - t0 } })
    while (!done && performance.now() - t0 < 20000) await vi.advanceTimersByTimeAsync(50)
    return done
  }

  it.each([[24, 1800, 1900], [5, 3000, 3600], [3, 5000, 5500]])('at %i pictures a second a correction takes %i to %i ms and is learned', async (fps, from, to) => {
    const { eye, stop } = await camera(fps)
    const r = await timed(eye.teach('screen'))
    stop()
    expect(r.value.ok).toBe(true)
    expect(r.ms).toBeGreaterThanOrEqual(from)
    expect(r.ms).toBeLessThanOrEqual(to)
    expect(saved('eye.samples.v5').screenSegments).toHaveLength(7)
  })

  it('gives up without changing anything when there is no face', async () => {
    const { eye, stop } = await camera(24, 'noface')
    const before = localStorage.getItem('touchtype.eye.samples.v5')
    const r = await timed(eye.teach('screen'))
    stop()
    expect(r.value).toBeNull()
    expect(r.ms).toBeLessThan(5600)
    expect(localStorage.getItem('touchtype.eye.samples.v5')).toBe(before)
  })

  it('blinks do not count as pictures the calibration can use, unless the lids stay low during a look', async () => {
    const eye = await load({})
    eye.tracker = { stats: {}, stop() {} }
    const u = makeUser()
    const feed = (kind, n) => run(u, [{ kind, ms: n * 50 }], { fps: 20, jitter: 0 }).slice(0, n).forEach((f) => eye._onFrame({ t: performance.now(), features: f.features, brightness: 120 }))
    eye.beginCapture()
    feed('screen', 12)
    feed('blink', 5)
    expect(eye.captureCount()).toBe(12)
    expect(eye.endCapture().samples).toHaveLength(17)
    eye.beginCapture(true)
    feed('down', 12)
    feed('down-blink', 2)
    expect(eye.captureCount()).toBe(12)
    feed('deep', 6)
    feed('down-blink', 4)
    expect(eye.captureCount()).toBe(24)
    eye.endCapture()
    expect(eye.captureCount()).toBe(0)
  })

  it('re-centres with few pictures too', async () => {
    const { eye, stop } = await camera(5)
    const r = await timed(eye.recenter())
    stop()
    expect(r.value).toBe(true)
  })

  it('many corrections never push out the calibration itself', async () => {
    const { eye, stop } = await camera(24)
    const original = saved('eye.samples.v5').screenSegments
    for (let k = 0; k < 9; k++) await timed(eye.teach('screen'))
    stop()
    const after = saved('eye.samples.v5').screenSegments
    expect(after).toHaveLength(12)
    expect(after.slice(0, 6)).toEqual(original)
  })
})
