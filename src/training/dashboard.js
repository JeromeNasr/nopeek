// What the Progress page says. Pure functions: every statement carries the numbers it is based on, and without
// enough data nothing is said rather than guessed.

import { mean } from '../engine/stats.js'
import { pairNote } from './analysis.js'
import { codeLabel, fingerName } from './keyboard.js'
import { currentStreak, dayKey } from './goals.js'
import { MIN_BEST_ACCURACY, everydayRuns } from './records.js'

const avg = (xs) => (xs.length ? mean(xs) : null)
const num = (v) => typeof v === 'number' && Number.isFinite(v)
const LAST = 10

/** Newer half minus older half: null when there is too little to compare, 0 when luck explains the difference. */
function change(values, min) {
  const real = values.filter(num)
  if (real.length < min) return null
  const half = Math.floor(real.length / 2)
  const [older, newer] = [real.slice(0, half), real.slice(half)]
  const diff = mean(newer) - mean(older)
  const spread = Math.sqrt(sampleVariance(older) / older.length + sampleVariance(newer) / newer.length)
  return Math.abs(diff) > 2 * spread ? diff : 0
}
const sampleVariance = (xs) => {
  const m = mean(xs)
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1)
}

export function summarizeHistory(sessions, now = new Date()) {
  // speed and accuracy come from runs that can be compared, everything about practice from all of them
  const { runs, word } = everydayRuns(sessions)
  const lately = runs.slice(-LAST)
  const wpms = runs.filter((s) => (s.accuracy ?? 0) >= MIN_BEST_ACCURACY).map((s) => s.wpm).filter(num) // a fast run full of mistakes is not a best
  const trend = runs.length >= 8 ? { wpm: change(runs.map((s) => s.wpm), 8) ?? 0, accuracy: change(runs.map((s) => s.accuracy), 8) ?? 0 } : null

  const status = { measured: 0, partial: 0, unavailable: 0, disabled: 0, uncalibrated: 0, unknown: 0 }
  for (const s of sessions) {
    const k = s.tracking?.status
    if (k in status) status[k]++
    else status.unknown++ // legacy rows: eye data cannot be trusted
  }
  const measured = sessions.filter((s) => s.tracking?.status === 'measured' && num(s.tracking.discipline))
  const seen = measured.slice(-LAST).map((s) => s.tracking)

  return {
    sessions: sessions.length,
    basis: { word, count: runs.length },
    typingSeconds: sessions.reduce((a, s) => a + (s.duration_seconds ?? 0), 0),
    currentWpm: runs.at(-1)?.wpm ?? null,
    avgWpm: avg(lately.map((s) => s.wpm).filter(num)),
    bestWpm: wpms.length ? Math.max(...wpms) : null,
    avgAccuracy: avg(lately.map((s) => s.accuracy).filter(num)),
    avgConsistency: avg(runs.map((s) => s.consistency).filter(num).slice(-LAST)),
    streak: currentStreak(sessions, now),
    practiceDays: new Set(sessions.map((s) => dayKey(s.created_at))).size,
    trend,
    eye: {
      status,
      measuredSessions: measured.length,
      avgDiscipline: avg(seen.map((t) => t.discipline)),
      avgPeeksPerMin: avg(seen.map((t) => t.peeksPerMin).filter(num)),
      avgCoverage: avg(seen.map((t) => t.coverage).filter(num)),
      avgPeekMs: avg(seen.filter((t) => t.peeks > 0).map((t) => t.avgPeekMs).filter(num)),
      trend: change(measured.map((s) => s.tracking.discipline), 6),
    },
  }
}

const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1)
export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Where someone stands, in two plain sentences: { lead, more }. */
export function headline(s) {
  const { word } = s.basis
  const n = Math.min(LAST, s.basis.count)
  const at = `${count(Math.round(s.avgWpm ?? 0), 'word')} per minute${s.avgAccuracy == null ? '' : ` at ${f1(s.avgAccuracy)}% accuracy`}`
  if (n < 2) return { lead: `Your first ${word}: ${at}.`, more: 'Every run you finish is added here.' }
  const more = [`Average of your last ${n} ${word}s.`]
  if (s.bestWpm != null && Math.round(s.bestWpm) > Math.round(s.avgWpm)) more.push(`Your best so far is ${Math.round(s.bestWpm)}.`)
  return { lead: `You type ${at}.`, more: more.join(' ') }
}

/**
 * What goes well (improvements first) and what needs work.
 * @param {object} summary from summarizeHistory
 * @param {object} rec      from buildRecommendations
 * @returns {{good:Array<{text,evidence}>, bad:Array<{text,evidence,rec?:string}>, insufficient:boolean}} `rec`: the advice that helps with it
 */
export function narrative(summary, rec, profile) {
  const good = []
  const bad = []
  if (summary.sessions < 3) return { good, bad, insufficient: true }
  const { word } = summary.basis
  const over = `over your last ${Math.min(LAST, summary.basis.count)} ${word}s`
  const eyes = summary.eye

  if (summary.trend?.wpm >= 2) good.push({ text: 'You are getting faster', evidence: `+${f1(summary.trend.wpm)} WPM, newer ${word}s against older ones` })
  if (summary.trend?.accuracy >= 1) good.push({ text: 'You make fewer mistakes', evidence: `+${f1(summary.trend.accuracy)} points of accuracy, newer ${word}s against older ones` })
  if (eyes.trend >= 3) good.push({ text: 'You look down less', evidence: `Eyes on the screen +${f1(eyes.trend)} points on tracked runs` })
  for (const r of rec.recs) if (r.trend?.status === 'improving' && r.subject) good.push({ text: `${r.subject} are getting better`, evidence: `Mistakes fell from ${Math.round(r.trend.older * 100)}% to ${Math.round(r.trend.recent * 100)}%` })
  if (summary.avgAccuracy >= 96) good.push({ text: 'Accurate typing', evidence: `${f1(summary.avgAccuracy)}% ${over}` })
  if (summary.avgConsistency >= 70) good.push({ text: 'Steady pace', evidence: `Consistency ${Math.round(summary.avgConsistency)} of 100` })
  if (eyes.measuredSessions >= 3 && eyes.avgDiscipline >= 95) good.push({ text: 'Eyes on the screen', evidence: `${f1(eyes.avgDiscipline)}% of the tracked time` })
  if (summary.streak >= 3) good.push({ text: 'Regular practice', evidence: `${summary.streak} days in a row` })

  if (summary.trend?.wpm <= -2) bad.push({ text: 'Slower than before', evidence: `${f1(summary.trend.wpm).replace('-', '−')} WPM, newer ${word}s against older ones` })
  if (summary.avgAccuracy != null && summary.avgAccuracy < 94) bad.push({ text: 'Accuracy', evidence: `${f1(summary.avgAccuracy)}% ${over}. Speed comes easily from about 95%.`, rec: 'accuracy' })
  if (eyes.measuredSessions >= 3 && eyes.avgDiscipline < 90) bad.push({ text: 'Looking at the keyboard', evidence: `${f1(100 - eyes.avgDiscipline)}% of the tracked time, ${f1(eyes.avgPeeksPerMin ?? 0)} looks per minute`, rec: 'visual' })
  const w = rec.weak
  if (w?.enoughData) {
    const list = (xs) => xs.map((k) => codeLabel(profile.layout, k.code)).join(', ')
    const keys = w.keys.slice(0, 4)
    if (keys.length) bad.push({ text: `Mistakes on ${list(keys)}`, evidence: `${keys.map((k) => `${Math.round(k.rate * 100)}%`).join(', ')} wrong; ${f1(w.baselineErrorRate * 100)}% over all keys`, rec: 'weak-keys' })
    if (w.fingers.length) bad.push({ text: `Keys of your ${fingerName(w.fingers[0].finger)}`, evidence: `${Math.round(w.fingers[0].rate * 100)}% wrong over ${w.fingers[0].n} presses`, rec: 'weak-finger' })
    const slow = w.slowKeys.filter((k) => !keys.some((x) => x.code === k.code)).slice(0, 4)
    if (slow.length) bad.push({ text: `Slow to find ${list(slow)}`, evidence: `${slow.map((k) => `${k.ratio.toFixed(1)}×`).join(', ')} your usual time`, rec: 'slow-keys' })
    const pair = w.bigrams[0]
    if (pair) bad.push({ text: `Letter pairs like “${pair.gram}”`, evidence: pairNote(pair), rec: 'bigrams' })
  }
  if (summary.avgConsistency != null && summary.avgConsistency < 55) bad.push({ text: 'Uneven pace', evidence: `Consistency ${Math.round(summary.avgConsistency)} of 100`, rec: 'rhythm' })
  return { good: good.slice(0, 4), bad: bad.slice(0, 4), insufficient: false }
}
