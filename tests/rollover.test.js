import { describe, expect, it } from 'vitest'
import { RolloverMeter } from '../src/engine/rollover.js'
import { pairNote, rolloverShare } from '../src/training/analysis.js'
import { buildRecommendations } from '../src/training/recommender.js'
import { runLabel } from '../src/training/records.js'
import { DEFAULT_KEYBOARD_PROFILE } from '../src/training/keyboard.js'

/** n presses, one every `gap` ms, each held for `hold` ms. */
function type(m, n, gap, hold, start = 0) {
  const ev = []
  for (let i = 0; i < n; i++) ev.push([start + i * gap, 'down', `K${i % 5}`], [start + i * gap + hold, 'up', `K${i % 5}`])
  for (const [t, k, c] of ev.sort((a, b) => a[0] - b[0])) m[k](c, t)
}

describe('rollover', () => {
  it('is zero when every key is released first, and nearly all when keys overlap', () => {
    const a = new RolloverMeter(); type(a, 40, 200, 90)
    expect(a.result()).toEqual({ n: 40, over: 0 })
    const b = new RolloverMeter(); type(b, 40, 80, 110)
    expect(b.result()).toEqual({ n: 40, over: 39 })
  })
  it('ignores auto-repeat, releases that never arrive, and runs too short to judge', () => {
    const m = new RolloverMeter()
    m.down('KeyA', 0); for (let t = 500; t < 900; t += 30) m.down('KeyA', t)
    expect(m.presses).toBe(1)
    m.down('KeyB', 5000) // KeyA's release was lost
    expect(m.overlaps).toBe(0)
    m.releaseAll(); m.down('KeyC', 5050)
    expect(m.overlaps).toBe(0)
    expect(m.result()).toBeNull()
  })
  it('adds up over runs, skipping runs without it', () => {
    expect(rolloverShare([{ rollover: { n: 100, over: 20 } }, null, {}, { rollover: { n: 300, over: 180 } }])).toBe(0.5)
    expect(rolloverShare([{}])).toBeNull()
  })
})

describe('what the coach says', () => {
  it('only calls a letter pair slower when it is', () => {
    expect(pairNote({ slowRatio: 0.8, err: 8, n: 24 })).toBe('8 of 24 wrong')
    expect(pairNote({ slowRatio: 1.6, err: 0, n: 24, sameFinger: true })).toBe('1.6× slower than your usual pair, same finger twice')
  })
  it('does not send a fast typist to the home row, but does send a beginner', () => {
    const run = (wpm, accuracy) => Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, wpm, accuracy, consistency: 80, keyConsistency: 70, keystrokes: 200, backspaces: 4, created_at: `2026-01-0${i + 1}T10:00:00Z` }))
    const ids = (s) => buildRecommendations({ sessions: s, profile: DEFAULT_KEYBOARD_PROFILE }).recs.map((r) => r.id)
    expect(ids(run(110, 97))).not.toContain('next-lesson')
    expect(ids(run(25, 97))).toContain('next-lesson')
  })
  it('names runs in plain words', () => {
    expect(['words-25', 'time-30', 'daily-2026-01-01', 'custom'].map((mode) => runLabel({ mode }))).toEqual(['25 words', '30 seconds', 'Daily challenge', 'Your own text'])
    expect(runLabel({ mode: 'practice', practice_kind: 'bigrams' })).toBe('Practice · letter pairs')
  })
})
