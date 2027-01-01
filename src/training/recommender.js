// Turns measured session history into ranked, evidence-backed recommendations.
// Nothing here is estimated without data: each recommendation lists the numbers
// it is based on, and categories with too little data say so instead.

import { mean } from '../engine/stats.js'
import { aggregateAnalyses, detectWeaknesses, pairNote, peekTriggers, rolloverShare, weaknessTrend } from './analysis.js'
import { codeLabel, codeToChar, fingerName, profileFingerOfCode } from './keyboard.js'
import { LESSON_BY_ID, computeProgress, localizeLesson } from './lessons.js'
import { recentRuns } from './records.js'

const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`
const RECENT = 12

/**
 * @param {object} input
 * @param {Array} input.sessions     chronological, each: { wpm, accuracy, consistency, keyConsistency, backspaces, keystrokes, analysis, tracking, ... }
 * @param {object} input.profile     keyboard profile
 * @param {Array} input.attempts     lesson attempts for progress
 */
export function buildRecommendations({ sessions, profile, attempts = [] }) {
  const recs = []
  const progress = computeProgress(attempts)
  const recent = recentRuns(sessions, RECENT) // drills are hard on purpose: judge speed and accuracy on tests if there are any
  const analyses = sessions.map((s) => s.analysis).filter(Boolean)
  const agg = aggregateAnalyses(analyses.slice(-30))
  const weak = detectWeaknesses(agg, profile)
  const layout = profile.layout
  const label = (code) => codeLabel(layout, code)
  const names = (list) => list.map((k) => label(k.code)).join(', ')
  const charOf = (code) => codeToChar(layout, code, false)

  if (sessions.length === 0) {
    recs.push({
      id: 'start', priority: 100, kind: 'lesson', title: 'Lesson 1.1: Home position',
      reason: 'It takes about two minutes and shows where your fingers rest.',
      evidence: [], action: { type: 'lesson', lessonId: '1.1' },
    })
    return { recs, weak, progress, agg }
  }

  const acc = mean(recent.map((s) => s.accuracy).filter((v) => v != null))
  const wpm = mean(recent.map((s) => s.wpm))
  const known = (key) => recent.map((s) => s[key]).filter((v) => v != null)
  const average = (key) => (known(key).length ? mean(known(key)) : null) // very short runs have no rhythm
  const cons = average('consistency')
  const keyCons = average('keyConsistency')
  const totalKeys = recent.reduce((s, x) => s + (x.keystrokes ?? 0), 0)
  const totalBack = recent.reduce((s, x) => s + (x.backspaces ?? 0), 0)

  const roll = rolloverShare(recent.map((s) => s.analysis))

  // 1. Weak keys
  const missed = weak.enoughData ? weak.keys.slice(0, 4) : []
  if (missed.length) {
    const one = missed.length === 1
    const instead = (k) => {
      const c = weak.confusions.find((x) => x.expected === k.code)
      return c ? `, mostly ${label(c.typed)} instead` : ''
    }
    recs.push({
      id: 'weak-keys', priority: 90, kind: 'keys', subject: `Mistakes on ${names(missed)}`,
      title: `Practise the key${one ? '' : 's'} you miss most: ${names(missed)}`,
      reason: `You miss ${one ? 'it' : 'them'} clearly more often than your other keys. Over all keys it is ${pct(weak.baselineErrorRate, 1)}.`,
      evidence: missed.map((k) => `${label(k.code)}: ${pct(k.rate)} missed over ${k.n} presses${instead(k)}`),
      trend: weaknessTrend(analyses, missed.map((k) => k.code)),
      action: { type: 'practice', label: `Drill ${names(missed)}`, spec: { kind: 'keys', chars: missed.map((k) => charOf(k.code)).filter(Boolean) } },
    })
  }

  // 2. A finger whose keys are weak beyond the ones named above
  if (weak.fingers.length) {
    const f = weak.fingers[0]
    const codes = Object.keys(agg.keys).filter((c) => profileFingerOfCode(profile, c) === f.finger)
    const finger = fingerName(f.finger)
    recs.push({
      id: 'weak-finger', priority: 85, kind: 'finger', subject: `Mistakes of your ${finger}`,
      title: `Train your ${finger}`,
      reason: 'The keys it should press are missed clearly more often than the rest. (Browsers see which key was pressed, not which finger did it.)',
      evidence: [`${pct(f.rate, 1)} missed over ${f.n} presses of its keys`],
      trend: weaknessTrend(analyses, codes),
      action: { type: 'practice', label: `Drill your ${finger}`, spec: { kind: 'finger', fingerCodes: codes, label: `Keys of your ${finger}` } },
    })
  }

  // 2b. Keys that are typed correctly, but take long to find
  const slow = weak.slowKeys.filter((k) => !missed.some((x) => x.code === k.code)).slice(0, 4)
  if (slow.length) {
    recs.push({
      id: 'slow-keys', priority: 74, kind: 'keys',
      title: `Find ${slow.length === 1 ? 'this key' : 'these keys'} faster: ${names(slow)}`,
      reason: `You usually hit ${slow.length === 1 ? 'it' : 'them'}, but only after a moment of searching.`,
      evidence: slow.map((k) => `${label(k.code)}: ${k.ratio.toFixed(1)}× your usual time, over ${k.n} presses`),
      action: { type: 'practice', label: `Drill ${names(slow)}`, spec: { kind: 'keys', chars: slow.map((k) => charOf(k.code)).filter(Boolean), label: 'Keys you search for' } },
    })
  }

  // 3. Slow / error-prone transitions
  if (weak.bigrams.length) {
    const top = weak.bigrams.slice(0, 5)
    recs.push({
      id: 'bigrams', priority: 75, kind: 'bigrams',
      title: `Smooth out letter pairs: ${top.map((b) => b.gram).join(', ')}`,
      reason: 'You type each of these letters fine, but not one after the other.',
      evidence: top.map((b) => `${b.gram}: ${pairNote(b)}`),
      action: { type: 'practice', label: 'Drill these pairs', spec: { kind: 'bigrams', grams: top.map((b) => b.gram) } },
    })
  }

  // 4. Neighbouring keys, unless the drill above already covers them
  const adj = weak.confusions.filter((c) => c.adjacent && !missed.some((k) => k.code === c.expected)).slice(0, 3)
  if (adj.length && adj[0].n >= 8) {
    recs.push({
      id: 'adjacent', priority: 60, kind: 'accuracy',
      title: `Hitting the key next door: ${adj.map((c) => `${label(c.typed)} for ${label(c.expected)}`).join(', ')}`,
      reason: 'Usually a sign of hurrying, or of hands that have drifted off the home row.',
      evidence: adj.map((c) => `${label(c.typed)} instead of ${label(c.expected)}: ${c.n} times`),
      action: { type: 'practice', label: 'Drill these keys', spec: { kind: 'keys', chars: [...new Set(adj.flatMap((c) => [charOf(c.expected), charOf(c.typed)]).filter(Boolean))] } },
    })
  }

  // 4b. Letters in the wrong order
  const slipTotal = Object.values(agg.slips).reduce((a, b) => a + b, 0)
  const swaps = agg.slips.swap ?? 0
  if (swaps >= 8 && swaps / slipTotal >= 0.25) {
    recs.push({
      id: 'swaps', priority: 62, kind: 'rhythm', title: 'Letters in the wrong order',
      reason: 'You find both keys, but press them in the wrong order. Usually one hand gets ahead of the other, and an even beat helps.',
      evidence: [`${swaps} of ${slipTotal} recent mistakes were two swapped letters`],
      action: { type: 'practice', label: 'Rhythm practice', spec: { kind: 'rhythm' } },
    })
  }

  // 5. Accuracy
  if (Number.isFinite(acc) && acc < 94) {
    recs.push({
      id: 'accuracy', priority: 88, kind: 'accuracy', title: 'Slow down: accuracy first',
      reason: `Your recent accuracy is ${acc.toFixed(1)}%. Every correction costs several key presses, so fewer mistakes will make you faster.`,
      evidence: [`Average of your last ${recent.length} runs: ${acc.toFixed(1)}% accuracy at ${Math.round(wpm)} WPM`],
      action: { type: 'practice', label: 'Accuracy practice', spec: { kind: 'accuracy' } },
    })
  }

  // 6. Corrections
  if (totalKeys > 200 && totalBack / totalKeys > 0.12) {
    recs.push({
      id: 'corrections', priority: 65, kind: 'accuracy', title: 'Correct less',
      reason: 'So many corrections usually mean rushing. Go a little slower and get the letter right the first time.',
      evidence: [`${pct(totalBack / totalKeys, 1)} of your key presses were Backspace`],
      lessonId: '4.2', action: { type: 'lesson', lessonId: '4.2' },
    })
  }

  // 7. Rhythm / consistency
  if (Number.isFinite(acc) && acc >= 95 && ((Number.isFinite(keyCons) && keyCons < 55) || (Number.isFinite(cons) && cons < 55))) {
    recs.push({
      id: 'rhythm', priority: 80, kind: 'rhythm', title: 'Type with an even beat',
      reason: 'Your accuracy is good, but your pace is uneven. Even timing is what turns accuracy into speed.',
      evidence: [
        Number.isFinite(keyCons) ? `Evenness between keys: ${keyCons.toFixed(0)} of 100` : null,
        Number.isFinite(cons) ? `Consistency of your speed: ${cons.toFixed(0)} of 100` : null,
      ].filter(Boolean),
      action: { type: 'practice', label: 'Rhythm practice', spec: { kind: 'rhythm' } },
    })
  }

  // 8. Numbers / punctuation / shift
  for (const c of weak.classes) {
    const map = { digit: ['numbers', 'Numbers'], symbol: ['punctuation', 'Punctuation and symbols'], upper: ['shift', 'Capital letters'] }
    const m = map[c.cls]
    if (!m) continue
    recs.push({
      id: `class-${c.cls}`, priority: 55, kind: m[0], title: `Practise ${m[1].toLowerCase()}`,
      reason: `${m[1]} are mistyped more often than ordinary letters.`,
      evidence: [`${pct(c.rate, 0)} errors over ${c.n} presses`],
      action: { type: 'practice', label: `${m[1]} practice`, spec: { kind: m[0] } },
    })
  }
  if (weak.shift && !recs.some((r) => r.id === 'class-upper')) {
    recs.push({
      id: 'shift', priority: 50, kind: 'shift', title: 'Use Shift with the opposite pinky',
      reason: 'Capital letters and shifted symbols cause extra errors.',
      evidence: [`${pct(weak.shift.rate, 0)} errors on shifted characters`],
      action: { type: 'practice', label: 'Capitals practice', spec: { kind: 'shift' } },
    })
  }

  // 9. Visual discipline
  const tracked = sessions.slice(-RECENT).filter((s) => s.tracking?.status === 'measured' && s.tracking.discipline != null)
  if (tracked.length >= 2) {
    const disc = mean(tracked.map((s) => s.tracking.discipline))
    const peeks = mean(tracked.map((s) => s.tracking.peeksPerMin ?? 0))
    if (disc < 90) {
      recs.push({
        id: 'visual', priority: 70, kind: 'visual', title: 'Keep your eyes on the screen',
        reason: 'You still check the keyboard fairly often. Slower, easier text is the best place to practise trusting your fingers.',
        evidence: [`${disc.toFixed(0)}% of the measured time on screen over ${tracked.length} tracked runs`, `${peeks.toFixed(1)} keyboard looks per minute`],
        action: { type: 'practice', label: 'Eyes-up drill', spec: { kind: 'visual' } },
      })
    }
  } else {
    recs.push({
      id: 'enable-tracking', priority: 30, kind: 'setup', title: 'Find out how often you look down',
      reason: 'With eye tracking on, TouchType shows which keys make you look at the keyboard. Setting it up takes about a minute, and no picture leaves your device.',
      evidence: [], action: { type: 'route', to: '/setup#eye', label: 'Set up eye tracking' },
    })
  }

  // 9b. Peek triggers: the keys you look down for
  const triggers = peekTriggers(agg).slice(0, 4)
  if (triggers.length) {
    recs.push({
      id: 'peek-keys', priority: 86, kind: 'keys',
      title: `Learn by feel what you look down for: ${names(triggers)}`,
      reason: `Your eyes drop to the keyboard around ${triggers.length === 1 ? 'this key' : 'these keys'} far more often than around others.`,
      evidence: triggers.map((k) => `${label(k.code)}: ${k.looks} looks over ${k.presses} presses, ${k.lift.toFixed(1)}× its share`),
      action: { type: 'practice', label: `Drill ${names(triggers)}`, spec: { kind: 'keys', chars: triggers.map((k) => charOf(k.code)).filter(Boolean), label: 'Keys you look for' } },
    })
  }

  // 10. Speed (only when accuracy is solid)
  if (Number.isFinite(acc) && acc >= 96 && (!Number.isFinite(cons) || cons >= 55)) {
    recs.push({
      id: 'speed', priority: 45, kind: 'speed', title: 'Push your speed',
      reason: `You are accurate (${acc.toFixed(1)}%) and steady, so you can safely try to go faster.`,
      evidence: [
        `Recent average ${Math.round(wpm)} WPM`,
        roll != null && roll < 0.25 ? `You overlap ${pct(roll)} of your key presses. The fastest typists overlap 40–70%: start the next key before the last one is back up.` : null,
      ].filter(Boolean),
      action: { type: 'practice', label: 'Speed practice', spec: { kind: 'speed' } },
    })
  }

  // 11. Next lesson. Someone who never opened a lesson and already types fast does not need the home row.
  const pastBasics = progress.passedCount === 0 && wpm >= 60 && acc >= 92
  if (progress.nextLessonId && !pastBasics) {
    const l = localizeLesson(LESSON_BY_ID[progress.nextLessonId], layout)
    recs.push({
      id: 'next-lesson', priority: 72, kind: 'lesson', title: `Next lesson: ${l.id} ${l.title}`,
      reason: `${progress.passedCount} of ${progress.total} lessons passed. ${l.summary}`,
      evidence: [`Target: ${l.pass.minAccuracy}% accuracy at ${l.pass.minWpm}+ WPM`],
      action: { type: 'lesson', lessonId: l.id },
    })
  }

  recs.sort((a, b) => b.priority - a.priority)
  return { recs, weak, progress, agg, triggers }
}
