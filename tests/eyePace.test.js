import { describe, expect, it } from 'vitest'
import { Pace } from '../src/eye/pace.js'

/** Times (ms) of the pictures a camera delivers: `fps` a second, each up to `jitter` ms early or late. */
function camera(fps, seconds, jitter = 0) {
  let seed = 1
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  return Array.from({ length: Math.round(fps * seconds) }, (_, i) => 1000 + (i * 1000) / fps + rnd() * jitter)
}
const used = (pace, times) => times.filter((t) => pace.ready(t) && (pace.taken(t), true))
const gaps = (times) => times.slice(1).map((t, i) => t - times[i])

describe('which camera pictures are used', () => {
  it.each([[30, 24], [30, 12], [30, 15], [29.97, 24], [25, 24], [25, 12], [60, 24], [60, 12], [24, 24]])('a camera with %i pictures a second and %i wanted: that many are used', (fps, want) => {
    for (const jitter of [0, 3]) {
      const n = used(new Pace(want), camera(fps, 60, jitter)).length / 60
      expect(Math.abs(n - want)).toBeLessThan(0.5)
    }
  })

  it('uses every picture when the camera is slower than that', () => {
    expect(used(new Pace(24), camera(15, 10, 3)).length).toBe(150)
  })

  it('takes every second picture when half of them are wanted, even if the camera is a little early or late', () => {
    const g = gaps(used(new Pace(15), camera(30, 30, 3)))
    expect(Math.min(...g)).toBeGreaterThan(55)
    expect(Math.max(...g)).toBeLessThan(80)
  })

  it('does not catch up after a pause', () => {
    const pace = new Pace(12)
    used(pace, camera(30, 5))
    const later = camera(30, 2).map((t) => t + 60_000)
    expect(used(pace, later).length).toBeLessThanOrEqual(25)
  })

  it('slows down when a picture takes long to handle, and speeds up again', () => {
    const pace = new Pace(24)
    pace.setGap(100)
    expect(used(pace, camera(30, 30)).length / 30).toBeCloseTo(10, 0)
    pace.setGap(0) // never faster than wanted
    expect(pace.gapMs).toBeCloseTo(1000 / 24, 5)
  })
})
