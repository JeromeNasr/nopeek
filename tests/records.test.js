import { niceRange, runningAverage } from '../src/lib/chartScale.js'
import { describe, expect, it } from 'vitest'
import { compactOldSessions } from '../src/data/repo.js'
import { generatePracticeWords } from '../src/training/generator.js'
import { LESSON_BY_ID } from '../src/training/lessons.js'
import { specFromParams, specToParams } from '../src/training/practiceSpec.js'
import { awayMs, noPeekBest, personalBests, practiceCalendar, previousBest, runKind, runLabel, testMode } from '../src/training/records.js'

const run = (o) => ({ mode: 'time-30', wpm: 60, accuracy: 96, created_at: '2026-12-01T12:00:00Z', duration_seconds: 30, ...o })

describe('personal bests', () => {
  it('compare only runs of the same kind, and ignore inaccurate ones', () => {
    const s = [run({ mode: 'time-15', wpm: 90 }), run({ wpm: 60 }), run({ wpm: 70 }), run({ wpm: 120, accuracy: 60 }), run({ lesson_id: '1.1', mode: 'lesson', wpm: 20 })]
    expect(previousBest(s, 'time-30')).toBe(70)
    expect(previousBest(s, 'time-15')).toBe(90)
    expect(previousBest(s, 'words-25')).toBeNull()
    expect(runKind(run({ mode: 'daily-2026-12-22' }))).toBe('daily')
    expect(runKind(s[4])).toBe('lesson-1.1')
    expect(personalBests(s).map((r) => [r.label, r.wpm, r.runs])).toEqual([['15 seconds', 90, 1], ['30 seconds', 70, 3]])
  })
  it('keep code, quotes and punctuation apart from plain words', () => {
    const t = { mode: 'time', time: 30, source: 'words', lang: 'en' }
    const modes = [t, { ...t, punctuation: true }, { ...t, numbers: true, lang: 'es' }, { ...t, source: 'code' }, { ...t, source: 'quotes', punctuation: true }].map(testMode)
    expect(modes).toEqual(['time-30', 'time-30-mixed', 'time-30-es-mixed', 'time-30-code', 'time-30-quotes'])
    expect(modes.map((mode) => runLabel({ mode }))).toEqual(['30 seconds', '30 seconds · mixed text', '30 seconds · Español · mixed text', '30 seconds · code', '30 seconds · quotes'])
    const s = [run({ wpm: 80 }), run({ mode: 'time-30-code', wpm: 45 })]
    expect(previousBest(s, 'time-30-code')).toBe(45)
    expect(personalBests(s).map((r) => [r.label, r.wpm])).toEqual([['30 seconds', 80], ['30 seconds · code', 45]])
  })
  it('no-peek best counts only runs where tracking was reliable', () => {
    const np = (status, noPeekWords) => run({ mode: 'no-peek', tracking: { status, noPeekWords } })
    expect(noPeekBest([np('measured', 12), np('measured', 31), np('unavailable', 400)])).toBe(31)
    expect(noPeekBest([])).toBeNull()
  })
})

describe('practice calendar', () => {
  it('has whole Monday-first weeks ending this week, with minutes per day', () => {
    const now = new Date(2026, 11, 23, 10) // a Wednesday
    const s = [run({ created_at: new Date(2026, 11, 23, 9).toISOString(), duration_seconds: 60 }), run({ created_at: new Date(2026, 11, 23, 9, 5).toISOString(), duration_seconds: 30 }), run({ created_at: new Date(2026, 11, 14, 9).toISOString() })]
    const cal = practiceCalendar(s, { weeks: 3, now })
    expect(cal).toHaveLength(3)
    expect(cal[2].map((d) => d.key)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'])
    expect(cal[2][2]).toEqual({ key: '2026-12-23', runs: 2, minutes: 1.5, future: false })
    expect(cal[2][3].future).toBe(true)
    expect(cal[1][0].runs).toBe(1)
  })
})

describe('long histories', () => {
  it('older runs lose the key-by-key detail but keep their result; new ones are untouched', () => {
    const list = Array.from({ length: 30 }, (_, i) => run({ id: String(i), created_at: new Date(2026, 0, 1 + i).toISOString(), wpm: 40 + i, analysis: { v: 1 }, wpm_history: [1], tracking: { status: 'measured', peekTimes: [1], noPeekWords: 9 } }))
    const out = compactOldSessions(list, 10)
    expect(out).toHaveLength(30)
    expect(out.filter((s) => s.analysis)).toHaveLength(10)
    expect(out[29]).toBe(list[29])
    expect(out[0]).toMatchObject({ wpm: 40, analysis: null, tracking: { status: 'measured', noPeekWords: 9 } })
    expect(out[0].tracking.peekTimes).toBeUndefined()
    expect(list[0].analysis).toEqual({ v: 1 }) // input not mutated
  })
})

describe('drilling exact words', () => {
  it('survives the URL and repeats only those words, never twice in a row', () => {
    const spec = specFromParams(new URLSearchParams(specToParams({ kind: 'words', words: ['common', 'system', "don't"] })))
    expect(spec.words).toEqual(['common', 'system', "don't"])
    const w = generatePracticeWords(spec, { seed: 'a', count: 40 })
    expect(new Set(w)).toEqual(new Set(spec.words))
    expect(w.length).toBe(18)
    expect(w.some((x, i) => i && x === w[i - 1])).toBe(false)
  })
  it('ignores junk in the link', () => {
    expect(specFromParams(new URLSearchParams('kind=words&words=<img>,ok,1;2')).words).toEqual(['ok'])
  })
  it('opens a normal drill when a link is cut off or edited', () => {
    for (const q of ['kind=keys', 'kind=keys&chars=', 'kind=keys&chars=😀', 'kind=bigrams&grams=', 'kind=finger&codes=Nope', 'kind=words&words=', 'kind=zzz', 'kind=constructor']) {
      const spec = specFromParams(new URLSearchParams(q))
      expect(spec.kind, q).toBe('accuracy')
      for (const w of generatePracticeWords(spec)) expect(w).not.toMatch(/undefined/)
    }
    expect(specFromParams(new URLSearchParams('kind=finger&codes=KeyF,Nope')).fingerCodes).toEqual(['KeyF'])
    expect(LESSON_BY_ID.constructor ?? LESSON_BY_ID.toString).toBeUndefined()
  })
})

describe('chart numbers', () => {
  it('fit a tidy axis around the values', () => {
    expect(niceRange([41, 67])).toEqual([40, 70])
    expect(niceRange([52, 53])).toEqual([50, 60])
    expect(niceRange([3, 9])).toEqual([0, 10])
    expect(niceRange([91, 99.4], { max: 100 })).toEqual([90, 100])
    expect(niceRange([84, 99], { max: 100 })).toEqual([80, 100])
    expect(niceRange([12, 100], { max: 100 })).toEqual([0, 100])
    expect(niceRange([], { max: 100 })).toEqual([0, 10])
    for (let i = 0; i < 300; i++) {
      const lo = (i * 7) % 160, hi = lo + ((i * 13) % 90)
      const [a, b] = niceRange([lo, hi])
      expect(a <= lo && b >= hi && Number.isInteger((a + b) / 2), `${lo}–${hi} → ${a}–${b}`).toBe(true)
    }
  })
  it('average each run with the ones before it', () => {
    expect(runningAverage([10, 20, 30, 40], 2)).toEqual([10, 15, 25, 35])
    expect(runningAverage([10, null, 20])).toEqual([10, null, 15])
  })
})

describe('runs that were walked away from', () => {
  it('count long pauses, in the middle and at the end, but not normal hesitation', () => {
    const keys = (...ts) => ts.map((t) => ({ t }))
    expect(awayMs(keys(0, 500, 5000, 9000), 10000)).toBe(0)
    expect(awayMs(keys(0, 1000), 30000)).toBe(29000)
    expect(awayMs(keys(0, 12000, 12500), 13000)).toBe(12000)
  })
})

describe('when browser storage is full', () => {
  it('can drop all key-by-key detail and still keep every result', () => {
    const s = [1, 2, 3].map((d) => ({ id: `${d}`, created_at: `2026-12-0${d}T12:00:00Z`, wpm: 60, analysis: { keys: {} }, wpm_history: [1] }))
    expect(compactOldSessions(s, 0).map((x) => [x.wpm, x.analysis])).toEqual([[60, null], [60, null], [60, null]])
    expect(compactOldSessions(s, 2).filter((x) => x.analysis).map((x) => x.id)).toEqual(['2', '3'])
  })
})
