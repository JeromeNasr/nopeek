// Daily challenge: everyone with the same calendar date gets the same text. A day is "cleared"
// with a finished run at 95% accuracy or better. All of it is derived from saved sessions.
import { english } from '../data/english.js'
import { codeWords, generateWords, quoteWords } from '../engine/textSources.js'

export const CLEAR_ACCURACY = 95

/** Local calendar date as YYYY-MM-DD. */
export function dayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const parse = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const shiftDay = (key, days) => dayKey(new Date(parse(key).getFullYear(), parse(key).getMonth(), parse(key).getDate() + days))

const pool = () => english.slice(0, 900)
const DEFS = [
  { title: 'Sunday quote', blurb: 'A real sentence. Rhythm over speed.', make: (s) => quoteWords(s).slice(0, 28) },
  { title: 'Plain start', blurb: 'Thirty common words. Keep it clean.', make: (s) => generateWords({ count: 30, seed: s, pool: pool() }) },
  { title: 'Number crunch', blurb: 'Digits mixed into the words. Stay on the number row.', make: (s) => generateWords({ count: 30, seed: s, pool: pool(), numbers: true }) },
  { title: 'Punctuation day', blurb: 'Capitals, commas and full stops.', make: (s) => generateWords({ count: 30, seed: s, pool: pool(), punctuation: true }) },
  { title: 'Marathon', blurb: 'Fifty words. Hold your rhythm to the end.', make: (s) => generateWords({ count: 50, seed: s, pool: pool() }) },
  { title: 'Code Friday', blurb: 'Brackets, operators and symbols.', make: (s) => codeWords(s, 24) },
  { title: 'Saturday quote', blurb: 'A real sentence, no rush.', make: (s) => quoteWords(s).slice(0, 28) },
]

/** The challenge for a date key. Same key, same words. */
export function dailyChallenge(key = dayKey()) {
  const def = DEFS[parse(key).getDay()]
  const seed = `daily:${key}`
  return { key, title: def.title, blurb: def.blurb, goal: CLEAR_ACCURACY, words: def.make(seed) }
}

export const dailyMode = (key) => `daily-${key}`

/** Attempts, best run and whether the day is cleared, from saved sessions. */
export function dailyStatus(sessions, key = dayKey()) {
  const runs = sessions.filter((s) => s.mode === dailyMode(key))
  const cleared = runs.filter((s) => (s.accuracy ?? 0) >= CLEAR_ACCURACY)
  const pool = cleared.length ? cleared : runs
  const best = pool.reduce((b, s) => (!b || s.wpm > b.wpm ? s : b), null)
  return { attempts: runs.length, cleared: cleared.length > 0, best: best && { wpm: Math.round(best.wpm), accuracy: best.accuracy } }
}

/** Consecutive cleared days ending today (or yesterday, while today is still open). */
export function dailyStreak(sessions, today = dayKey()) {
  const clearedDays = new Set(sessions.filter((s) => typeof s.mode === 'string' && s.mode.startsWith('daily-') && (s.accuracy ?? 0) >= CLEAR_ACCURACY).map((s) => s.mode.slice(6)))
  let day = clearedDays.has(today) ? today : shiftDay(today, -1)
  let n = 0
  while (clearedDays.has(day)) {
    n++
    day = shiftDay(day, -1)
  }
  return n
}
