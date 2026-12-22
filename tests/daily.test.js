import { describe, expect, it } from 'vitest'
import { dailyChallenge, dailyMode, dailyStatus, dailyStreak, dayKey, shiftDay } from '../src/training/daily.js'
import { slowestWords } from '../src/training/slowWords.js'

describe('daily challenge', () => {
  it('is the same for the same date and different on another', () => {
    expect(dailyChallenge('2026-12-22').words).toEqual(dailyChallenge('2026-12-22').words)
    expect(dailyChallenge('2026-12-22').words).not.toEqual(dailyChallenge('2026-12-23').words)
    for (let i = 0; i < 7; i++) {
      const c = dailyChallenge(shiftDay('2026-12-20', i))
      expect(c.words.length).toBeGreaterThan(15)
      expect(c.title).toBeTruthy()
    }
  })
  it('date helpers handle month and year ends', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28')
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
  it('status and streak come from saved sessions; an uncleared run does not count', () => {
    const run = (key, accuracy, wpm = 60) => ({ mode: dailyMode(key), accuracy, wpm })
    const s = [run('2026-12-20', 97), run('2026-12-21', 96, 70), run('2026-12-21', 99, 75), run('2026-12-22', 90, 80)]
    expect(dailyStatus(s, '2026-12-21')).toEqual({ attempts: 2, cleared: true, best: { wpm: 75, accuracy: 99 } })
    expect(dailyStatus(s, '2026-12-22').cleared).toBe(false)
    expect(dailyStreak(s, '2026-12-22')).toBe(2) // today open, yesterday and the day before cleared
    expect(dailyStreak([...s, run('2026-12-22', 98)], '2026-12-22')).toBe(3)
    expect(dailyStreak(s, '2026-12-25')).toBe(0)
    expect(dailyStreak([], '2026-12-22')).toBe(0)
  })
})

describe('slowest words', () => {
  // build a log: every word typed at 100 ms/key, except the listed ones
  function makeLog(words, slow = {}) {
    const log = []
    let t = 0
    words.forEach((w, i) => {
      const gap = slow[w] ?? 100
      for (let k = 0; k < w.length; k++) { t += gap; log.push({ t, type: 'c', ok: true }) }
      if (i < words.length - 1) { t += gap; log.push({ t, type: 's', ok: true }) }
    })
    return log
  }
  const words = 'the quick brown fox jumps over the lazy dog and then runs away from every single problem'.split(' ')
  it('finds the words typed slowly and reports how much slower than usual', () => {
    const r = slowestWords(makeLog(words, { brown: 300, problem: 260 }), words)
    expect(r.words.map((w) => w.word).slice(0, 2)).toEqual(['brown', 'problem'])
    expect(r.words[0].ratio).toBeGreaterThan(2)
    expect(r.typicalPerLetter).toBe(100)
  })
  it('says nothing for an even run, a short run, or short words', () => {
    expect(slowestWords(makeLog(words), words).words).toEqual([])
    expect(slowestWords(makeLog(words.slice(0, 5), { quick: 400 }), words.slice(0, 5)).words).toEqual([])
    const tiny = 'a to an of it is up we me be so do go no'.split(' ')
    expect(slowestWords(makeLog(tiny, { an: 500 }), tiny).words).toEqual([])
  })
})
