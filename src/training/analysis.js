// Mistake and rhythm analysis.
//
// Input is the keystroke log of the typing engine. Everything is derived from
// measured keystrokes. Important honesty note: a keyboard event tells us WHICH
// KEY was pressed (KeyboardEvent.code), never which FINGER pressed it. Finger
// statistics therefore describe "keys assigned to finger X" (under the user's
// assignment), not a detection of the finger actually used.

import { median, mean, percentile, stdDev, consistencyOf, roundTo } from '../engine/stats.js'
import { charToKey, profileFingerOfCode, DEFAULT_KEYBOARD_PROFILE } from './keyboard.js'

const MAX_DT = 2000 // longer gaps are pauses/thinking, not typing speed
const GAP_CAP = 3 // a gap counts as at most three usual gaps, or one hesitation would make a rare key look slow
/** Version of the timing in a saved analysis. Older ones had no cap, so their key and pair times are not used. */
const TIMING = 2
const MAX_BIGRAMS = 80

const bump = (obj, key, init) => (obj[key] ??= init())

/**
 * What really went wrong at each mistake. One skipped or extra letter puts every later letter of the word in
 * the wrong place, so counting wrong positions would blame keys that were pressed perfectly well.
 * Returns, per log entry, undefined (not a mistake) or:
 *   'key' another key was hit · 'skip' a letter was left out · 'swap' two letters in the wrong order
 *   'double' the previous key was pressed twice · 'echo' only wrong because of an earlier mistake in the word
 */
export function classifySlips(log) {
  const kinds = new Array(log.length)
  let wi = -1
  let wrong = [] // position in the word -> still wrong
  let shift = -1 // position from which all letters are out of place, until it is corrected
  log.forEach((e, i) => {
    if (e.type !== 'c' || e.exp == null) return
    if (e.wi !== wi) {
      wi = e.wi
      wrong = []
      shift = -1
    }
    const pos = e.pos ?? wrong.length
    wrong.length = Math.min(wrong.length, pos) // anything after this was deleted
    if (shift >= pos) shift = -1
    wrong[pos] = !e.ok
    if (e.ok) return
    if (shift >= 0 || wrong[pos - 1]) {
      kinds[i] = 'echo'
      return
    }
    const next = log[i + 1]
    const then = next?.type === 'c' && next.wi === wi && next.pos === pos + 1 ? next.ch : null
    if (e.ch === e.nexp) kinds[i] = then === e.exp ? 'swap' : 'skip'
    else kinds[i] = e.ch === e.pexp ? 'double' : 'key'
    if (kinds[i] === 'skip' || kinds[i] === 'double' || then === e.exp) shift = kinds[i] === 'swap' ? -1 : pos
  })
  return kinds
}

/** Per-session analysis object. Small enough to store as JSON on the session row. */
export function analyzeKeystrokes(log, profile = DEFAULT_KEYBOARD_PROFILE) {
  const layout = profile.layout
  const keys = {} // expected code -> {n, err, ms, k}
  const confusions = {} // "expected>typed" codes
  const bigrams = {} // "ab" -> {n, err, ms, k}
  const chars = {} // char class counters
  const slips = {} // kind of mistake -> count
  const kinds = classifySlips(log)
  const cleanGap = (e) => e.type === 'c' && e.ok && e.prevOk && e.dt != null && e.dt <= MAX_DT
  const longest = GAP_CAP * (median(log.filter(cleanGap).map((e) => e.dt)) ?? 0)
  const intervals = []
  let pauses = 0
  let extra = 0
  let shiftN = 0
  let shiftErr = 0

  for (const [i, e] of log.entries()) {
    if (e.type !== 'c' && e.type !== 's') continue
    if (e.type === 's') {
      if (e.dt != null && e.prevOk && e.dt <= MAX_DT) intervals.push(e.dt)
      continue
    }
    if (e.exp == null) {
      extra++
      continue
    }
    const kind = kinds[i]
    if (kind === 'echo') continue
    if (kind) slips[kind] = (slips[kind] ?? 0) + 1
    if (kind === 'swap') {
      // both keys were found, only the order was wrong: that is about the pair
      const b = bump(bigrams, e.exp + e.nexp, () => ({ n: 0, err: 0, ms: 0, k: 0 }))
      b.n++
      b.err++
    }
    if (kind === 'swap' || kind === 'double') continue
    const target = charToKey(layout, e.exp)
    if (!target) continue
    const k = bump(keys, target.code, () => ({ n: 0, err: 0, ms: 0, k: 0 }))
    k.n++
    if (target.shift) {
      shiftN++
      if (!e.ok) shiftErr++
    }
    const cls = /\p{Ll}/u.test(e.exp) ? 'letter' : /\p{Lu}/u.test(e.exp) ? 'upper' : /[0-9]/.test(e.exp) ? 'digit' : 'symbol'
    const cc = bump(chars, cls, () => ({ n: 0, err: 0 }))
    cc.n++
    if (!e.ok) {
      k.err++
      cc.err++
      if (kind === 'key' && e.code && e.code !== target.code) {
        const key = `${target.code}>${e.code}`
        confusions[key] = (confusions[key] ?? 0) + 1
      }
    }
    // timing only counts for clean consecutive key presses
    if (e.ok && e.prevOk && e.dt != null) {
      if (e.dt > MAX_DT) pauses++
      else {
        intervals.push(e.dt)
        // the first letter of a word is slower for everyone: the word has to be read first
        if (e.pexp != null) {
          k.ms += Math.min(e.dt, longest)
          k.k++
        }
      }
    }
    if (e.pexp != null) {
      const g = e.pexp + e.exp
      const b = bump(bigrams, g, () => ({ n: 0, err: 0, ms: 0, k: 0 }))
      b.n++
      if (!e.ok) b.err++
      else if (e.prevOk && e.dt != null && e.dt <= MAX_DT) {
        b.ms += Math.min(e.dt, longest)
        b.k++
      }
    }
  }

  // keep the most informative bigrams so rows stay small
  const bigramEntries = Object.entries(bigrams)
    .filter(([, b]) => b.n >= 2)
    .sort((a, b) => b[1].err * 3 + b[1].n - (a[1].err * 3 + a[1].n))
    .slice(0, MAX_BIGRAMS)

  return {
    v: 1,
    timing: TIMING,
    keys,
    confusions,
    bigrams: Object.fromEntries(bigramEntries),
    chars,
    shift: { n: shiftN, err: shiftErr },
    slips,
    extra,
    rhythm: rhythmStats(intervals, log, pauses),
  }
}

/** Rhythm statistics from clean inter-key intervals (ms). */
export function rhythmStats(intervals, log = [], pauses = 0) {
  if (intervals.length < 8) return { n: intervals.length, enough: false }
  const med = median(intervals)
  const m = mean(intervals)
  const sd = stdDev(intervals)
  // burstiness: fastest 5-second window vs typical window, in keys per second
  const windows = []
  const presses = log.filter((e) => (e.type === 'c' || e.type === 's')).map((e) => e.t)
  if (presses.length) {
    const last = presses[presses.length - 1]
    for (let start = 0; start + 5000 <= last + 1; start += 2500) {
      const n = presses.filter((t) => t >= start && t < start + 5000).length
      windows.push(n / 5)
    }
  }
  const burstiness = windows.length >= 3 ? roundTo(percentile(windows, 90) / Math.max(0.1, median(windows)), 2) : null
  return {
    n: intervals.length,
    enough: true,
    meanMs: roundTo(m, 1),
    medianMs: roundTo(med, 1),
    sdMs: roundTo(sd, 1),
    cov: roundTo(sd / m, 3),
    keyConsistency: consistencyOf(intervals),
    p90Ms: roundTo(percentile(intervals, 90), 1),
    longPauses: pauses,
    burstiness,
  }
}

// ---- peek triggers: fusing eye tracking with keystrokes -------------------------

/**
 * Which keys was the user typing when they looked down at the keyboard?
 * `peeks` are [{startMs, durationMs}] on the same clock as the keystroke log
 * (both start at the first keystroke). A key counts as a trigger if it was the
 * expected key during the look, or within 350 ms after the eyes came back up
 * (the key that was being searched for is usually pressed right then).
 */
export function attributePeeks(log, peeks, profile = DEFAULT_KEYBOARD_PROFILE) {
  const keys = {}
  let total = 0
  if (!peeks?.length) return { v: 1, keys, total, peeks: 0 }
  const presses = log.filter((e) => e.type === 'c' && e.exp != null)
  for (const p of peeks) {
    const from = p.startMs - 100
    const to = p.startMs + p.durationMs + 350
    const seen = new Set()
    for (const e of presses) {
      if (e.t < from) continue
      if (e.t > to) break
      const k = charToKey(profile.layout, e.exp)
      if (!k || seen.has(k.code)) continue
      seen.add(k.code)
      keys[k.code] = (keys[k.code] ?? 0) + 1
      total++
    }
  }
  return { v: 1, keys, total, peeks: peeks.length }
}

/**
 * Keys that attract looks out of proportion to how often they are typed.
 * @returns {Array<{code, looks, presses, lift}>}
 */
export function peekTriggers(agg, minLooks = 3) {
  const totalLooks = Object.values(agg.peekKeys ?? {}).reduce((a, b) => a + b, 0)
  const totalPresses = Object.values(agg.keys ?? {}).reduce((a, s) => a + s.n, 0)
  if (totalLooks < 6 || totalPresses < 100) return []
  const out = []
  for (const [code, looks] of Object.entries(agg.peekKeys)) {
    const presses = agg.keys[code]?.n ?? 0
    if (looks < minLooks || presses === 0) continue
    const lift = looks / totalLooks / (presses / totalPresses)
    if (lift >= 1.5) out.push({ code, looks, presses, lift })
  }
  return out.sort((a, b) => b.lift * Math.sqrt(b.looks) - a.lift * Math.sqrt(a.looks))
}

// ---- aggregation -----------------------------------------------------------

function mergeStat(into, from, timed = true) {
  into.n += from.n
  into.err += from.err
  if (!timed) return
  into.ms += from.ms
  into.k += from.k
}

/** Merge many per-session analyses into a single aggregate. */
export function aggregateAnalyses(list) {
  const agg = { sessions: 0, keys: {}, confusions: {}, bigrams: {}, chars: {}, shift: { n: 0, err: 0 }, slips: {}, extra: 0, peekKeys: {} }
  for (const a of list) {
    if (!a || a.v !== 1) continue
    agg.sessions++
    const timed = a.timing === TIMING
    for (const [c, s] of Object.entries(a.keys ?? {})) mergeStat(bump(agg.keys, c, () => ({ n: 0, err: 0, ms: 0, k: 0 })), s, timed)
    for (const [c, n] of Object.entries(a.confusions ?? {})) agg.confusions[c] = (agg.confusions[c] ?? 0) + n
    for (const [g, s] of Object.entries(a.bigrams ?? {})) mergeStat(bump(agg.bigrams, g, () => ({ n: 0, err: 0, ms: 0, k: 0 })), s, timed)
    for (const [c, s] of Object.entries(a.chars ?? {})) {
      const t = bump(agg.chars, c, () => ({ n: 0, err: 0 }))
      t.n += s.n
      t.err += s.err
    }
    agg.shift.n += a.shift?.n ?? 0
    agg.shift.err += a.shift?.err ?? 0
    agg.extra += a.extra ?? 0
    for (const [c, n] of Object.entries(a.slips ?? {})) agg.slips[c] = (agg.slips[c] ?? 0) + n
    for (const [c, n] of Object.entries(a.peek?.keys ?? {})) agg.peekKeys[c] = (agg.peekKeys[c] ?? 0) + n
  }
  return agg
}

/** "1.6× slower than your usual pair, 3 of 24 wrong", naming only what is actually worse than usual. */
export function pairNote(b) {
  return [
    b.slowRatio >= 1.2 ? `${b.slowRatio.toFixed(1)}× slower than your usual pair` : null,
    b.err ? `${b.err} of ${b.n} wrong` : null,
    b.sameFinger ? 'same finger twice' : null,
  ].filter(Boolean).join(', ')
}

/** Share of key presses that overlapped the one before, over several runs; null without data. */
export function rolloverShare(analyses) {
  let n = 0
  let over = 0
  for (const a of analyses) {
    n += a?.rollover?.n ?? 0
    over += a?.rollover?.over ?? 0
  }
  return n > 0 ? over / n : null
}

// ---- geometry: are two physical keys neighbours? ----------------------------

const GRID = {}
;[
  ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'],
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'],
].forEach((row, r) => row.forEach((code, c) => (GRID[code] = { r, c: c + [0, 0.5, 0.75, 1.25][r] })))

export function areAdjacent(a, b) {
  const A = GRID[a]
  const B = GRID[b]
  if (!A || !B || a === b) return false
  return Math.abs(A.r - B.r) <= 1 && Math.abs(A.c - B.c) <= 1.3
}

// ---- weakness detection ------------------------------------------------------

/** Wilson lower bound: a conservative estimate of a true error rate. */
export function wilsonLower(errors, n, z = 1.64) {
  if (n === 0) return 0
  const p = errors / n
  const denom = 1 + (z * z) / n
  const centre = p + (z * z) / (2 * n)
  const margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))
  return Math.max(0, (centre - margin) / denom)
}

/** Probability of at least `errors` mistakes in `n` presses if the true error rate were `p`. */
export function chanceOf(errors, n, p) {
  let log = n * Math.log(1 - p) // logarithms: the terms get too small for ordinary numbers
  let below = 0
  for (let i = 0; i < errors; i++) {
    below += Math.exp(log)
    log += Math.log((n - i) / (i + 1)) + Math.log(p / (1 - p))
  }
  return Math.max(0, 1 - below)
}

/**
 * Is this part (a key, a finger, a pair) really worse than the rest of someone's typing, or just unlucky?
 * With 26 keys, something always looks bad by chance. The limits were chosen with simulated typists whose
 * weak keys are known (docs/REPORT.md, section 30).
 * `expected`: an error rate that is already explained by something else.
 */
function clearlyWorse(part, totalN, totalErr, limit = 0.02, expected = 0) {
  const others = (totalErr - part.err) / Math.max(1, totalN - part.n)
  return chanceOf(part.err, part.n, Math.min(0.9, Math.max(0.015, others * 1.2, expected))) < limit
}

/**
 * How much slower a key or pair is at the very least: the measured ratio minus what chance alone can do. Single gaps vary by
 * about 45% around their average. The limits were chosen with simulated typists whose slow keys and pairs are known
 * (docs/REPORT.md, section 31).
 */
const surelySlower = (ratio, k, sure = 1.64) => ratio * (1 - (0.45 * sure) / Math.sqrt(k)) > 1.2

const KEY_MIN = 10
const BIGRAM_MIN = 6
/** Three of 60 wrong says more than two of 8, so rank by the cautious estimate. */
const pairScore = (b) => wilsonLower(b.err, b.n) + (b.slowRatio ?? 0) / 4

/**
 * Finds statistically supported weaknesses. Requires minimum sample sizes and
 * compares against the user's own baseline so a slow typist is not flagged for
 * being slow overall.
 */
export function detectWeaknesses(agg, profile = DEFAULT_KEYBOARD_PROFILE) {
  const layout = profile.layout
  const out = { enoughData: false, keys: [], slowKeys: [], confusions: [], fingers: [], bigrams: [], classes: [], shift: null }
  let totalN = 0
  let totalErr = 0
  const keyMeans = []
  for (const s of Object.values(agg.keys)) {
    totalN += s.n
    totalErr += s.err
    if (s.k >= 5) keyMeans.push(s.ms / s.k)
  }
  out.totalPresses = totalN
  if (totalN < 150) return out
  out.enoughData = true
  const baseErr = totalErr / totalN
  const baseMs = keyMeans.length ? median(keyMeans) : null
  out.baselineErrorRate = baseErr
  out.baselineKeyMs = baseMs

  // pairs come first: a key that is only slow inside one pair is not a slow key
  const inSlowPairs = {} // second key -> time and presses inside slow pairs
  const bigramMs = Object.values(agg.bigrams).filter((b) => b.k >= 3).map((b) => b.ms / b.k)
  const bgBase = bigramMs.length ? median(bigramMs) : null
  for (const [g, b] of Object.entries(agg.bigrams)) {
    if (b.n < BIGRAM_MIN) continue
    const slow = bgBase && b.k >= BIGRAM_MIN ? b.ms / b.k / bgBase : null
    const errRate = b.err / b.n
    const kA = charToKey(layout, g[0])
    const kB = charToKey(layout, g[1])
    const fa = kA && profileFingerOfCode(profile, kA.code)
    const fb = kB && profileFingerOfCode(profile, kB.code)
    const sameFinger = !!fa && fa === fb && g[0] !== g[1]
    // a pair with a weak key in it is no news: it has to be worse than its second key alone
    const key = kB && agg.keys[kB.code]
    const wrong = b.err >= 3 && clearlyWorse(b, totalN, totalErr, 0.02, key?.n >= KEY_MIN ? key.err / key.n : 0)
    // the same key inside other pairs, if it was pressed often enough there
    const elsewhere = key && key.k - b.k >= 8 ? b.ms / b.k / ((key.ms - b.ms) / (key.k - b.k)) : slow
    const isSlow = slow > 1.4 && surelySlower(Math.min(slow, elsewhere), b.k, 2.2) // stricter: there are far more pairs than keys
    if (isSlow) mergeStat(bump(inSlowPairs, kB?.code, () => ({ n: 0, err: 0, ms: 0, k: 0 })), b)
    if (isSlow || wrong) {
      out.bigrams.push({ gram: g, n: b.n, err: b.err, errRate, meanMs: b.k ? b.ms / b.k : null, slowRatio: slow, sameFinger })
    }
  }
  out.bigrams.sort((a, b) => pairScore(b) - pairScore(a))

  for (const [code, s] of Object.entries(agg.keys)) {
    if (s.n < KEY_MIN) continue
    const rate = s.err / s.n
    const lower = wilsonLower(s.err, s.n)
    if (s.err >= 3 && clearlyWorse(s, totalN, totalErr)) {
      out.keys.push({ code, n: s.n, err: s.err, rate, lower, finger: profileFingerOfCode(profile, code), score: lower - baseErr })
    }
    const k = s.k - (inSlowPairs[code]?.k ?? 0)
    if (baseMs && k >= 8) {
      const meanMs = (s.ms - (inSlowPairs[code]?.ms ?? 0)) / k
      const ratio = meanMs / baseMs
      if (ratio > 1.3 && surelySlower(ratio, k)) out.slowKeys.push({ code, meanMs, ratio, n: k, finger: profileFingerOfCode(profile, code) })
    }
  }
  out.keys.sort((a, b) => b.score - a.score)
  out.slowKeys.sort((a, b) => b.ratio - a.ratio)

  for (const [pair, n] of Object.entries(agg.confusions)) {
    if (n < 3) continue
    const [exp, typed] = pair.split('>')
    out.confusions.push({
      expected: exp,
      typed,
      n,
      adjacent: areAdjacent(exp, typed),
      sameHand: profileFingerOfCode(profile, exp)?.[0] === profileFingerOfCode(profile, typed)?.[0],
      expectedFinger: profileFingerOfCode(profile, exp),
      typedFinger: profileFingerOfCode(profile, typed),
    })
  }
  out.confusions.sort((a, b) => b.n - a.n)

  // finger (key-ownership) aggregates
  const fingerAgg = {}
  for (const [code, s] of Object.entries(agg.keys)) {
    const f = profileFingerOfCode(profile, code)
    if (!f) continue
    mergeStat(bump(fingerAgg, f, () => ({ n: 0, err: 0, ms: 0, k: 0 })), s)
  }
  out.fingerStats = fingerAgg
  for (const [f, all] of Object.entries(fingerAgg)) {
    // the keys named above are no news: is this finger still worse without them?
    const s = { ...all }
    for (const k of out.keys) {
      if (k.finger !== f) continue
      s.n -= k.n
      s.err -= k.err
    }
    if (s.n >= 40 && s.err / s.n >= 0.04 && clearlyWorse(s, totalN, totalErr, 0.01)) out.fingers.push({ finger: f, n: all.n, err: all.err, rate: all.err / all.n })
  }
  out.fingers.sort((a, b) => b.rate - a.rate)

  for (const [cls, s] of Object.entries(agg.chars)) {
    if (s.n >= 25 && s.err / s.n > Math.max(0.06, baseErr * 1.6) && clearlyWorse(s, totalN, totalErr)) out.classes.push({ cls, n: s.n, rate: s.err / s.n })
  }
  if (agg.shift.n >= 20 && agg.shift.err / agg.shift.n > Math.max(0.08, baseErr * 1.6) && clearlyWorse(agg.shift, totalN, totalErr)) {
    out.shift = { n: agg.shift.n, rate: agg.shift.err / agg.shift.n }
  }
  return out
}

/** Error rate for a set of key codes over a list of session analyses (null if too little data). */
export function errorRateForKeys(analyses, codes, minN = 10) {
  let n = 0
  let err = 0
  for (const a of analyses) {
    for (const c of codes) {
      const s = a?.keys?.[c]
      if (s) {
        n += s.n
        err += s.err
      }
    }
  }
  return n >= minN ? { rate: err / n, n } : null
}

/**
 * Has a weakness improved? Compares the older half of the sessions with the
 * most recent ones; returns null unless both sides have enough data.
 */
export function weaknessTrend(analyses, codes) {
  if (analyses.length < 4) return null
  const mid = Math.floor(analyses.length / 2)
  const older = errorRateForKeys(analyses.slice(0, mid), codes, 12)
  const recent = errorRateForKeys(analyses.slice(mid), codes, 12)
  if (!older || !recent) return null
  const delta = recent.rate - older.rate
  // small samples swing a lot: only call it a change when chance would do this about one time in ten (both directions together)
  const all = (older.rate * older.n + recent.rate * recent.n) / (older.n + recent.n)
  const z = delta / Math.sqrt(Math.max(1e-9, all * (1 - all) * (1 / older.n + 1 / recent.n)))
  const status = z < -1.64 ? 'improving' : z > 1.64 ? 'worsening' : 'steady'
  return { older: older.rate, recent: recent.rate, delta, status }
}
