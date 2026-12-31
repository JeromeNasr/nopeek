// Personal bests per kind of run, and a practice calendar. Pure functions over saved sessions.
import { LANGUAGES } from '../data/languages.js'
import { dayKey } from './goals.js'

/**
 * What a test is saved as, for example time-30, time-30-es or words-25-code. Texts that are not equally hard have
 * their own records: other languages, code, quotes, and words mixed with punctuation or numbers.
 */
export function testMode(t) {
  const words = t.source === 'words' || !t.source
  const text = words ? (t.punctuation || t.numbers ? 'mixed' : '') : t.source
  return [t.mode, t.mode === 'time' ? t.time : t.words, words && t.lang && t.lang !== 'en' ? t.lang : '', text].filter(Boolean).join('-')
}

/** Only runs of the same kind are comparable: a 15-second sprint is not a two-minute test. */
export function runKind(s) {
  if (s.lesson_id) return `lesson-${s.lesson_id}`
  const m = s.mode ?? 'unknown'
  if (m.startsWith('daily-')) return 'daily'
  return m
}

export const MIN_BEST_ACCURACY = 90

/** Best speed among earlier runs of the same kind at 90%+ accuracy, or null when there is none. */
export function previousBest(sessions, kind) {
  let best = null
  for (const s of sessions) {
    if (runKind(s) !== kind || !(s.wpm > 0) || (s.accuracy ?? 0) < MIN_BEST_ACCURACY) continue
    if (best == null || s.wpm > best) best = s.wpm
  }
  return best
}

const TEST_KINDS = /^(?:(time|words)-(\d+)(?:-([a-z]{2}))?(?:-(code|quotes|mixed))?|daily)$/
const TEXTS = { code: 'code', quotes: 'quotes', mixed: 'mixed text' }

const isEveryday = (s) => /^(time|words)-\d+(?!.*-code$)/.test(runKind(s))
/**
 * Runs whose speed can be compared over time. Lessons, drills, code and the daily challenge are harder than ordinary text on
 * purpose, so someone who practises a lot would look slower. They only count while there are hardly any tests.
 */
export function everydayRuns(sessions, min = 5) {
  const tests = sessions.filter(isEveryday)
  return tests.length >= min ? { runs: tests, word: 'test' } : { runs: sessions, word: 'run' }
}
/** The same for "lately": the tests among the last runs, or simply the last runs. */
export function recentRuns(sessions, n = 10) {
  const tests = sessions.slice(-4 * n).filter(isEveryday).slice(-n)
  return tests.length >= 3 ? tests : sessions.slice(-n)
}
function kindLabel(k) {
  const [, type, n, lang, text] = TEST_KINDS.exec(k)
  if (!type) return 'Daily challenge'
  return [`${n} ${type === 'time' ? 'seconds' : 'words'}`, lang && (LANGUAGES[lang] ?? lang), TEXTS[text]].filter(Boolean).join(' · ')
}
/** A short name for any saved run, as shown in lists. */
export function runLabel(s) {
  if (s.lesson_id) return `Lesson ${s.lesson_id}`
  if (s.practice_kind) return `Practice · ${PRACTICE_LABEL[s.practice_kind] ?? s.practice_kind}`
  if (s.mode === 'no-peek') return `No-peek · ${s.tracking?.noPeekWords ?? '?'} words`
  const kind = runKind(s)
  return TEST_KINDS.test(kind) ? kindLabel(kind) : kind === 'custom' ? 'Your own text' : kind
}
const PRACTICE_LABEL = { keys: 'chosen keys', finger: 'one finger', bigrams: 'letter pairs', words: 'slow words', shift: 'capitals', visual: 'eyes up' }
function kindOrder(k) {
  const [, type, n, lang, text] = TEST_KINDS.exec(k)
  if (!type) return 9e6
  return (lang ? 2e6 : 0) + (text ? 4e6 : 0) + (type === 'time' ? 0 : 1e6) + Number(n)
}

/** One row per kind of test: { kind, label, wpm, accuracy, at, runs }. */
export function personalBests(sessions) {
  const by = {}
  for (const s of sessions) {
    const kind = runKind(s)
    if (!TEST_KINDS.test(kind)) continue
    const row = (by[kind] ??= { kind, label: kindLabel(kind), wpm: null, accuracy: null, at: null, runs: 0 })
    row.runs++
    if (s.wpm > 0 && (s.accuracy ?? 0) >= MIN_BEST_ACCURACY && (row.wpm == null || s.wpm > row.wpm)) {
      row.wpm = s.wpm
      row.accuracy = s.accuracy
      row.at = s.created_at
    }
  }
  return Object.values(by).filter((r) => r.wpm != null).sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind))
}

/** Most words typed in a verified no-peek run, or null. */
export function noPeekBest(sessions) {
  const words = sessions.filter((s) => s.mode === 'no-peek' && s.tracking?.status === 'measured').map((s) => s.tracking.noPeekWords ?? 0)
  return words.length ? Math.max(...words) : null
}

/**
 * Practice calendar: whole weeks (Monday first) ending with the current week.
 * @returns {Array<Array<{key:string, runs:number, minutes:number, future:boolean}>>} weeks of 7 days
 */
export function practiceCalendar(sessions, { weeks = 20, now = new Date() } = {}) {
  const by = {}
  for (const s of sessions) {
    const d = (by[dayKey(s.created_at)] ??= { runs: 0, seconds: 0 })
    d.runs++
    d.seconds += s.duration_seconds ?? 0
  }
  const today = dayKey(now)
  const mondayOffset = (now.getDay() + 6) % 7
  const out = []
  for (let w = 0; w < weeks; w++) {
    const week = []
    for (let d = 0; d < 7; d++) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset - (weeks - 1 - w) * 7 + d, 12)
      const key = dayKey(date)
      week.push({ key, runs: by[key]?.runs ?? 0, minutes: Math.round(((by[key]?.seconds ?? 0) / 60) * 10) / 10, future: key > today })
    }
    out.push(week)
  }
  return out
}

const AWAY_GAP_MS = 7000

/** Time in a run spent not typing at all: pauses over 7 s, including at the end of a timed test. */
export function awayMs(log, durationMs) {
  let last = 0
  let away = 0
  for (const t of [...log.map((k) => k.t), durationMs]) {
    if (t - last > AWAY_GAP_MS) away += t - last
    last = t
  }
  return away
}
