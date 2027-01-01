import { describe, expect, it } from 'vitest'
import {
  LAYOUT_IDS, LAYOUTS, charToKey, codeToChar, fingerForChar, fingerOfCode, profileFingerForChar,
  normalizeProfile, scoreLayouts, suggestLayout, layoutFromLayoutMap, FINGER_OF_CODE, HOME_CODES, codeLabel,
} from '../src/training/keyboard.js'
import { localizeLesson, LESSONS, STAGES, computeProgress, evaluateRun, keysLearned, LESSON_BY_ID } from '../src/training/lessons.js'
import { generateLessonWords, generatePracticeWords, charsForCodes } from '../src/training/generator.js'
import { aggregateAnalyses, analyzeKeystrokes, areAdjacent, chanceOf, detectWeaknesses, weaknessTrend, wilsonLower } from '../src/training/analysis.js'
import { buildRecommendations } from '../src/training/recommender.js'
import { generateWords } from '../src/engine/textSources.js'
import { TypingEngine } from '../src/engine/typingEngine.js'
import { createRng } from '../src/engine/random.js'
import { simulate } from './helpers/typist.js'

describe('keyboard model', () => {
  it('every layout is internally consistent: no char on two keys, home keys exist', () => {
    for (const id of LAYOUT_IDS) {
      const seen = new Map()
      for (const [code, [lo, hi]] of Object.entries(LAYOUTS[id].map)) {
        for (const ch of new Set([lo, hi])) {
          if (code === 'Space' && ch === ' ') continue
          expect(seen.has(ch), `${id}: "${ch}" on ${code} and ${seen.get(ch)}`).toBe(false)
          seen.set(ch, code)
        }
      }
      for (const code of Object.values(HOME_CODES)) expect(LAYOUTS[id].map[code]).toBeTruthy()
    }
  })

  it('maps characters to physical keys per layout', () => {
    expect(charToKey('qwerty-us', 'a')).toEqual({ code: 'KeyA', shift: false })
    expect(charToKey('dvorak', 'e')).toEqual({ code: 'KeyD', shift: false })
    expect(charToKey('colemak', 'e').code).toBe('KeyK')
    expect(charToKey('azerty-fr', 'a').code).toBe('KeyQ')
    expect(charToKey('qwertz-de', 'z').code).toBe('KeyY')
    expect(charToKey('qwerty-us', '?')).toEqual({ code: 'Slash', shift: true })
    expect(codeToChar('qwerty-uk', 'Digit3', true)).toBe('£')
    expect(charToKey('qwerty-us', '£')).toBeNull()
  })

  it('assigns standard fingers', () => {
    expect(fingerOfCode('KeyA')).toBe('lp')
    expect(fingerOfCode('KeyF')).toBe('li')
    expect(fingerOfCode('KeyG')).toBe('li')
    expect(fingerOfCode('KeyH')).toBe('ri')
    expect(fingerOfCode('KeyL')).toBe('rr')
    expect(fingerOfCode('Semicolon')).toBe('rp')
    expect(fingerOfCode('Space')).toBe('rt')
    expect(fingerOfCode('IntlBackslash')).toBe('lp')
  })

  it('capitals need the opposite hand\'s pinky for shift', () => {
    expect(fingerForChar('qwerty-us', 'A')).toMatchObject({ finger: 'lp', shiftFinger: 'rp' })
    expect(fingerForChar('qwerty-us', 'J')).toMatchObject({ finger: 'ri', shiftFinger: 'lp' })
    expect(fingerForChar('qwerty-us', 'a').shiftFinger).toBeNull()
  })

  it('manual finger overrides are honoured', () => {
    const p = normalizeProfile({ fingerOverrides: { KeyB: 'ri' } })
    expect(profileFingerForChar(p, 'b').finger).toBe('ri')
    expect(profileFingerForChar(normalizeProfile({}), 'b').finger).toBe('li')
  })

  it('normalizeProfile repairs invalid data', () => {
    const p = normalizeProfile({ layout: 'nope', formFactor: 'x', physical: 'weird', fingerOverrides: 5 })
    expect(p).toMatchObject({ layout: 'qwerty-us', formFactor: 'full', physical: 'ansi', fingerOverrides: {} })
  })

  it('infers layout from observed (code,key) pairs, but only with strong evidence', () => {
    const obs = {}
    const add = (layout, n) => { for (const [code, [lo]] of Object.entries(LAYOUTS[layout].map)) if (code.startsWith('Key')) obs[`${code}|${lo}`] = n }
    add('dvorak', 3)
    expect(scoreLayouts(obs)[0].id).toBe('dvorak')
    expect(suggestLayout(obs, 'qwerty-us')?.id).toBe('dvorak')
    expect(suggestLayout(obs, 'dvorak')).toBeNull()
    expect(suggestLayout({ 'KeyA|a': 3 }, 'dvorak')).toBeNull() // too little evidence
  })

  it('layout map from navigator.keyboard is matched', () => {
    const m = new Map(Object.entries(LAYOUTS.colemak.map).filter(([c]) => c.startsWith('Key')).map(([c, v]) => [c, v[0]]))
    expect(layoutFromLayoutMap(m).id).toBe('colemak')
  })

  it('labels keys by what they print', () => {
    expect(codeLabel('dvorak', 'KeyS')).toBe('O')
    expect(codeLabel('qwerty-us', 'Space')).toBe('Space')
  })
})

describe('curriculum', () => {
  it('ids are unique, stages exist, thresholds sane', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length)
    for (const l of LESSONS) {
      expect(STAGES.some((s) => s.id === l.stage)).toBe(true)
      expect(l.pass.minAccuracy).toBeGreaterThanOrEqual(85)
      expect(l.pass.minAccuracy).toBeLessThanOrEqual(100)
      expect(l.pass.minWpm).toBeGreaterThan(0)
    }
  })

  it('does not pass a lesson that merely finishes: accuracy and speed are both required', () => {
    const l = LESSON_BY_ID['2.2']
    const base = { accuracy: 99, wpm: l.pass.minWpm + 2, correctKeys: 100, incorrectKeys: 1, backspaces: 1 }
    expect(evaluateRun(l, base).passed).toBe(true)
    expect(evaluateRun(l, { ...base, accuracy: l.pass.minAccuracy - 1 }).passed).toBe(false)
    expect(evaluateRun(l, { ...base, wpm: l.pass.minWpm - 1 }).passed).toBe(false)
    expect(evaluateRun(l, { ...base, accuracy: null }).passed).toBe(false)
  })

  it('rhythm and correction lessons check those metrics', () => {
    const rhythm = LESSON_BY_ID['4.3']
    const run = { accuracy: 98, wpm: 40, keyConsistency: 30, correctKeys: 100, incorrectKeys: 0, backspaces: 0 }
    expect(evaluateRun(rhythm, run).passed).toBe(false)
    expect(evaluateRun(rhythm, { ...run, keyConsistency: 70 }).passed).toBe(true)
    const corr = LESSON_BY_ID['4.2']
    expect(evaluateRun(corr, { accuracy: 98, wpm: 40, correctKeys: 100, incorrectKeys: 0, backspaces: 20 }).passed).toBe(false)
  })

  it('goes on with the next lesson only once one is passed', () => {
    let p = computeProgress([])
    expect(p.nextLessonId).toBe('1.1')
    p = computeProgress([{ lessonId: '1.1', passed: false, wpm: 3, accuracy: 70, at: 1 }])
    expect(p.nextLessonId).toBe('1.1') // an attempt alone does not progress
    p = computeProgress([
      { lessonId: '1.1', passed: false, wpm: 3, accuracy: 70, at: 1 },
      { lessonId: '1.1', passed: true, wpm: 12, accuracy: 95, at: 2 },
    ])
    expect(p.nextLessonId).toBe('1.2')
    expect(p.byLesson['1.1']).toMatchObject({ attempts: 2, passed: true, bestWpm: 12, bestAccuracy: 95 })
  })

  it('whoever passes a later lesson goes on from there, not back to the home row', () => {
    const passed = (...ids) => ids.map((lessonId, i) => ({ lessonId, passed: true, wpm: 40, accuracy: 98, at: i + 1 }))
    const p = computeProgress(passed('3.3'))
    expect(p.byLesson['3.3'].passed).toBe(true)
    expect(p).toMatchObject({ nextLessonId: '3.4', passedCount: 1 })
    // after the last lesson come the ones that were skipped, the most advanced first
    expect(computeProgress(passed('3.3', '6.4')).nextLessonId).toBe('6.3')
    expect(computeProgress(passed(...LESSONS.map((l) => l.id)))).toMatchObject({ nextLessonId: null, passedCount: LESSONS.length })
  })

  it('knows which keys the passed lessons cover', () => {
    const learned = (...ids) => keysLearned(computeProgress(ids.map((lessonId) => ({ lessonId, passed: true, wpm: 40, accuracy: 98, at: 1 }))))
    expect(learned()).toEqual([])
    expect(learned('1.1')).toHaveLength(8)
    expect(learned('2.2')).toEqual(expect.arrayContaining(['KeyA', 'KeyG', 'KeyE', 'KeyI']))
    expect(learned('2.2')).not.toContain('KeyR')
    expect(learned('5.1').filter((c) => c.startsWith('Key'))).toHaveLength(26)
    expect(keysLearned(computeProgress([{ lessonId: '1.1', passed: false, wpm: 3, accuracy: 70, at: 1 }]))).toEqual([])
  })
})

describe('exercise generation', () => {
  it('lesson text only uses the lesson keys (for every layout)', () => {
    for (const layout of LAYOUT_IDS) {
      for (const base of LESSONS.filter((x) => x.source === 'keys' || x.source === 'digits')) {
        const l = localizeLesson(base, layout)
        const allowed = new Set(l.source === 'digits' ? '0123456789' : charsForCodes(layout, l.keys))
        const words = generateLessonWords(l, { layout })
        expect(words.length, `${l.id}/${layout}`).toBeGreaterThanOrEqual(l.words - 6)
        for (const w of words) for (const c of w) expect(allowed.has(c), `${l.id}/${layout}: "${c}" in "${w}"`).toBe(true)
      }
    }
  })

  it('lesson instructions name the keys of the layout', () => {
    const text = (id, layout) => { const l = localizeLesson(LESSON_BY_ID[id], layout); return [l.title, l.summary, ...l.teach].join(' ') }
    expect(text('1.1', 'qwerty-us')).toContain('A S D F and J K L ;')
    expect(text('1.1', 'azerty-fr')).toContain('Q S D F and J K L M')
    expect(text('1.1', 'dvorak')).toContain('A O E U and H T N S')
    expect(text('1.1', 'spanish')).toContain('J K L Ñ')
    expect(text('3.5', 'azerty-fr')).toMatch(/digits need Shift/)
    expect(text('3.5', 'qwerty-us')).not.toMatch(/digits need Shift/)
    for (const layout of LAYOUT_IDS) for (const l of LESSONS) expect(text(l.id, layout), `${l.id}/${layout}`).not.toMatch(/\{\w+\}|undefined|null|Semicolon/)
  })

  it('every layout can type the whole alphabet and all digits, and lesson 3.3 covers every letter', () => {
    for (const layout of LAYOUT_IDS) {
      for (const c of 'abcdefghijklmnopqrstuvwxyz0123456789') expect(charToKey(layout, c), `${layout}: ${c}`).toBeTruthy()
      const keys = charsForCodes(layout, localizeLesson(LESSON_BY_ID['3.3'], layout).keys)
      for (const c of 'abcdefghijklmnopqrstuvwxyz') expect(keys, `${layout}: ${c}`).toContain(c)
    }
  })

  it('new keys are actually practised', () => {
    const l = LESSON_BY_ID['2.3']
    const text = generateLessonWords(l, { layout: 'qwerty-us' }).join('')
    expect(text).toMatch(/r/)
    expect(text).toMatch(/u/)
  })

  it('is deterministic per seed and varies across seeds', () => {
    const l = LESSON_BY_ID['2.4']
    expect(generateLessonWords(l, { seed: 'a' })).toEqual(generateLessonWords(l, { seed: 'a' }))
    expect(generateLessonWords(l, { seed: 'a' })).not.toEqual(generateLessonWords(l, { seed: 'b' }))
  })

  it('weak-key practice is dominated by the target letters', () => {
    const words = generatePracticeWords({ kind: 'keys', chars: ['q', 'z'] }, { seed: 's' })
    const hit = words.filter((w) => /[qz]/.test(w)).length
    expect(hit / words.length).toBeGreaterThan(0.8)
  })

  it('bigram practice contains the bigrams', () => {
    const words = generatePracticeWords({ kind: 'bigrams', grams: ['th', 'ou'] }, { seed: 's' })
    expect(words.filter((w) => /th|ou/.test(w)).length / words.length).toBeGreaterThan(0.8)
  })

  it('finger practice uses that finger\'s keys', () => {
    const codes = Object.keys(FINGER_OF_CODE).filter((c) => FINGER_OF_CODE[c] === 'lr')
    const words = generatePracticeWords({ kind: 'finger', fingerCodes: codes }, { seed: 's' })
    expect(words.filter((w) => /[wsx]/.test(w)).length / words.length).toBeGreaterThan(0.85)
  })

  it('numbers / punctuation / shift generators produce the right material', () => {
    expect(generatePracticeWords({ kind: 'numbers' }).join(' ')).toMatch(/\d/)
    expect(generatePracticeWords({ kind: 'punctuation' }, { count: 80 }).join(' ')).toMatch(/[.,;:?!]/)
    expect(generatePracticeWords({ kind: 'shift' }).every((w) => /^[A-Z]/.test(w))).toBe(true)
  })

  it('every practice kind returns usable words', () => {
    for (const kind of ['keys', 'bigrams', 'finger', 'accuracy', 'speed', 'rhythm', 'numbers', 'punctuation', 'shift', 'visual']) {
      const w = generatePracticeWords({ kind, chars: ['e'], grams: ['th'], fingerCodes: ['KeyA'] })
      expect(w.length, kind).toBeGreaterThanOrEqual(20)
      expect(w.every((x) => typeof x === 'string' && x.length > 0)).toBe(true)
    }
  })
})

describe('mistake analysis on simulated typists', () => {
  const profile = normalizeProfile({})
  const runs = (n, opts) =>
    Array.from({ length: n }, (_, i) => {
      const words = generateWords({ count: 70, seed: `an${i}${opts.tag ?? ''}` })
      const { engine } = simulate(words, { wpm: 45, timeLimitMs: 30000, seed: `s${i}`, supplier: (m) => generateWords({ count: m, seed: `x${i}` }), ...opts })
      return { engine, analysis: analyzeKeystrokes(engine.log, profile), summary: engine.summary() }
    })

  it('flags a key the typist often misses and attributes it to the right finger', () => {
    const sess = runs(5, { errorByChar: { e: 0.35 }, baseError: 0.02 })
    const agg = aggregateAnalyses(sess.map((s) => s.analysis))
    const w = detectWeaknesses(agg, profile)
    expect(w.enoughData).toBe(true)
    expect(w.keys[0].code).toBe('KeyE')
    expect(w.keys[0].finger).toBe('lm')
    // the E→R adjacent slip should show up as a confusion
    expect(w.confusions.some((c) => c.expected === 'KeyE' && c.typed === 'KeyR' && c.adjacent)).toBe(true)
  })

  it('blames only the real mistake, not the letters after it', () => {
    const type = (word, typed) => {
      const e = new TypingEngine({ words: [word, 'end'] })
      ;[...typed].forEach((ch, i) => (ch === '<' ? e.backspace({ t: i * 150 }) : e.insertChar(ch, { t: i * 150, code: ch === ' ' ? 'Space' : `Key${ch.toUpperCase()}` })))
      const a = analyzeKeystrokes(e.log, profile)
      return { slips: a.slips, wrong: Object.keys(a.keys).filter((k) => a.keys[k].err), mix: Object.keys(a.confusions), pairs: Object.keys(a.bigrams).filter((g) => a.bigrams[g].err) }
    }
    expect(type('world', 'wrld ')).toMatchObject({ slips: { skip: 1 }, wrong: ['KeyO'], mix: [] })
    expect(type('world', 'wrold ')).toMatchObject({ slips: { swap: 1 }, wrong: [], mix: [] })
    expect(type('world', 'wworld ')).toMatchObject({ slips: { double: 1 }, wrong: [], mix: [] })
    expect(type('world', 'wprld ')).toMatchObject({ slips: { key: 1 }, wrong: ['KeyO'], mix: ['KeyO>KeyP'] })
    expect(type('world', 'wporld ')).toMatchObject({ slips: { key: 1 }, wrong: ['KeyO'], mix: ['KeyO>KeyP'] })
    // corrected, then a second real mistake in the same word
    expect(type('world', 'wpr<<orls<d ')).toMatchObject({ slips: { key: 2 }, wrong: ['KeyO', 'KeyD'], mix: ['KeyO>KeyP', 'KeyD>KeyS'] })
  })

  it('reports a letter pair only when it is worse than its weak key explains', () => {
    const key = (n, err) => ({ n, err, ms: n * 150, k: n })
    const agg = { keys: { KeyR: key(200, 30), KeyE: key(400, 4), KeyT: key(300, 3), KeyH: key(200, 2) }, bigrams: { er: key(60, 9), th: key(60, 9), he: key(60, 1) }, confusions: {}, chars: {}, shift: { n: 0, err: 0 } }
    const w = detectWeaknesses(agg, profile)
    expect(w.keys.map((k) => k.code)).toEqual(['KeyR'])
    expect(w.bigrams.map((b) => b.gram)).toEqual(['th']) // er is wrong just as often, but so is every R
  })

  it('knows how likely a number of mistakes is by chance', () => {
    expect(chanceOf(0, 50, 0.02)).toBe(1)
    expect(chanceOf(1, 10, 0.1)).toBeCloseTo(1 - 0.9 ** 10, 10)
    expect(chanceOf(2, 10, 0.1)).toBeCloseTo(1 - 0.9 ** 10 - 10 * 0.1 * 0.9 ** 9, 10)
    expect(chanceOf(1200, 20000, 0.05)).toBeLessThan(1e-6) // long histories do not underflow to "certain"
    expect(chanceOf(1000, 20000, 0.05)).toBeGreaterThan(0.4)
  })

  it('does not invent weaknesses for a clean typist', () => {
    const sess = runs(5, { baseError: 0.01, jitter: 0.08 })
    const w = detectWeaknesses(aggregateAnalyses(sess.map((s) => s.analysis)), profile)
    expect(w.keys).toEqual([])
    expect(w.fingers).toEqual([])
  })

  it('refuses to conclude anything from too little data', () => {
    const sess = runs(1, { errorByChar: { e: 0.9 } })
    const agg = aggregateAnalyses([{ ...sess[0].analysis, keys: { KeyE: { n: 5, err: 5, ms: 0, k: 0 } } }])
    expect(detectWeaknesses(agg, profile).enoughData).toBe(false)
  })

  it('detects slow transitions between specific letters', () => {
    const pool = ['the', 'that', 'this', 'with', 'other', 'and', 'for', 'are', 'was', 'not', 'you', 'all', 'can', 'her', 'one']
    const sess = Array.from({ length: 6 }, (_, i) => {
      const words = generateWords({ count: 80, seed: `slow${i}`, pool })
      const { engine } = simulate(words, { wpm: 55, jitter: 0.05, slowPairs: { th: 3.2 }, timeLimitMs: 30000, seed: `s${i}`, supplier: (m) => generateWords({ count: m, seed: `x${i}`, pool }) })
      return analyzeKeystrokes(engine.log, profile)
    })
    const w = detectWeaknesses(aggregateAnalyses(sess), profile)
    const th = w.bigrams.find((b) => b.gram === 'th')
    expect(th).toBeTruthy()
    expect(th.slowRatio).toBeGreaterThan(1.5)
    // and a normal pair is not flagged
    expect(w.bigrams.some((b) => b.gram === 'an')).toBe(false)
  })

  it('wilson bound is conservative for small samples', () => {
    expect(wilsonLower(3, 10)).toBeLessThan(0.3)
    expect(wilsonLower(30, 100)).toBeGreaterThan(wilsonLower(3, 10))
    expect(wilsonLower(0, 0)).toBe(0)
  })

  it('adjacency is physical', () => {
    expect(areAdjacent('KeyE', 'KeyR')).toBe(true)
    expect(areAdjacent('KeyE', 'KeyD')).toBe(true)
    expect(areAdjacent('KeyE', 'KeyP')).toBe(false)
  })

  it('trend recognises improvement over time', () => {
    const bad = runs(3, { errorByChar: { e: 0.4 }, baseError: 0.02, tag: 'b' })
    const good = runs(3, { errorByChar: { e: 0.02 }, baseError: 0.02, tag: 'g' })
    const t = weaknessTrend([...bad, ...good].map((s) => s.analysis), ['KeyE'])
    expect(t.status).toBe('improving')
    expect(weaknessTrend([bad[0].analysis], ['KeyE'])).toBeNull()
  })

  it('reports rhythm statistics', () => {
    const steady = runs(1, { jitter: 0.05, tag: 'r1' })[0].analysis.rhythm
    const erratic = runs(1, { jitter: 0.9, tag: 'r2' })[0].analysis.rhythm
    expect(steady.enough).toBe(true)
    expect(steady.keyConsistency).toBeGreaterThan(erratic.keyConsistency)
  })
})

describe('slow keys and pairs', () => {
  const profile = normalizeProfile({})
  const typist = (seed, n, opts) => Array.from({ length: n }, (_, i) => {
    const words = generateWords({ count: 60, seed: `sk${seed}${i}` })
    return analyzeKeystrokes(simulate(words, { wpm: 50, jitter: 0.6, pause: 0.03, wordStart: 1.4, seed: `${seed}-${i}`, ...opts }).engine.log, profile)
  })
  const slowOf = (...a) => {
    const w = detectWeaknesses(aggregateAnalyses(typist(...a)), profile)
    return { keys: w.slowKeys.map((k) => k.code), pairs: w.bigrams.map((b) => b.gram) }
  }

  it('names nothing when nothing is slow, in spite of hesitations', () => {
    let named = 0
    for (let s = 0; s < 25; s++) named += Object.values(slowOf(`plain${s}`, 3)).flat().length
    expect(named).toBeLessThanOrEqual(1) // 25 typists; about ten each before
  })
  it('names the key that takes longer, and only that one', () => {
    for (const [ch, code] of [['m', 'KeyM'], ['u', 'KeyU'], ['w', 'KeyW']]) expect(slowOf(ch, 6, { slowKeys: { [ch]: 1.9 } }), ch).toEqual({ keys: [code], pairs: [] })
  })
  it('names the pair, not its second key, when the key is fine elsewhere', () => {
    for (const g of ['ou', 'er', 'nd']) {
      const r = slowOf(g, 14, { slowPairs: { [g]: 2 } })
      expect(r.pairs, g).toEqual([g])
      expect(r.keys, g).not.toContain(`Key${g[1].toUpperCase()}`)
    }
  })
  it('does not trust timings saved by older versions, but keeps their mistakes', () => {
    const old = typist('old', 6, { slowKeys: { m: 1.9 }, errorByChar: { e: 0.3 } }).map((a) => ({ ...a, timing: undefined }))
    const w = detectWeaknesses(aggregateAnalyses(old), profile)
    expect(w.slowKeys).toEqual([])
    expect(w.keys[0].code).toBe('KeyE')
  })
  it('turns into a drill for exactly those keys', () => {
    const sessions = typist('coach', 6, { slowKeys: { m: 1.9 } }).map((analysis, i) => ({ analysis, wpm: 50, accuracy: 98, consistency: 70, created_at: String(i) }))
    const r = buildRecommendations({ sessions, profile }).recs.find((x) => x.id === 'slow-keys')
    expect(r.title).toMatch(/: M$/)
    expect(r.action.spec).toMatchObject({ kind: 'keys', chars: ['m'] })
  })
  it('does not call luck an improvement', () => {
    const rng = createRng('luck')
    const same = () => Array.from({ length: 12 }, () => ({ keys: { KeyR: { n: 25, err: Array.from({ length: 25 }, () => rng() < 0.12).filter(Boolean).length } } }))
    const called = Array.from({ length: 200 }, () => weaknessTrend(same(), ['KeyR']).status).filter((x) => x !== 'steady').length
    expect(called).toBeLessThan(30) // 15%; two in three before
  })
})

describe('recommendations', () => {
  const profile = normalizeProfile({})
  const mk = (n, opts) =>
    Array.from({ length: n }, (_, i) => {
      const words = generateWords({ count: 70, seed: `rc${i}${opts.tag ?? ''}` })
      const { engine } = simulate(words, { wpm: 45, timeLimitMs: 30000, seed: `q${i}`, supplier: (m) => generateWords({ count: m, seed: `y${i}` }), ...opts })
      const s = engine.summary()
      return { ...s, keystrokes: s.correctKeys + s.incorrectKeys, analysis: analyzeKeystrokes(engine.log, profile), created_at: i }
    })

  it('new users are pointed to lesson 1.1', () => {
    const { recs } = buildRecommendations({ sessions: [], profile, attempts: [] })
    expect(recs[0].action).toEqual({ type: 'lesson', lessonId: '1.1' })
  })

  it('recommends a problem-key drill with evidence for a specific weak key', () => {
    const sessions = mk(5, { errorByChar: { s: 0.4 }, baseError: 0.02 })
    const { recs } = buildRecommendations({ sessions, profile, attempts: [] })
    const r = recs.find((x) => x.id === 'weak-keys')
    expect(r).toBeTruthy()
    expect(r.title).toMatch(/S/)
    expect(r.action.spec.chars).toContain('s')
    expect(r.evidence[0]).toMatch(/^S: \d+% missed over \d+ presses, mostly A instead$/)
  })

  it('a missing rhythm value is not a rhythm of zero', () => {
    const sessions = mk(4, { baseError: 0, tag: 'no-rhythm' }).map((s) => ({ ...s, accuracy: 98, consistency: null, keyConsistency: null }))
    expect(buildRecommendations({ sessions, profile, attempts: [] }).recs.map((r) => r.id)).not.toContain('rhythm')
  })

  it('suggests rhythm work for accurate but erratic typists, not accuracy work', () => {
    const sessions = mk(4, { jitter: 1.1, baseError: 0, wpm: 40, tag: 'er' })
    const { recs } = buildRecommendations({ sessions, profile, attempts: [] })
    expect(recs.some((r) => r.id === 'rhythm')).toBe(true)
    expect(recs.some((r) => r.id === 'accuracy')).toBe(false)
  })

  it('does not claim visual discipline without measured tracking', () => {
    const sessions = mk(3, { baseError: 0.01 }).map((s) => ({ ...s, tracking: { status: 'unavailable' } }))
    const { recs } = buildRecommendations({ sessions, profile, attempts: [] })
    expect(recs.some((r) => r.id === 'visual')).toBe(false)
    expect(recs.some((r) => r.id === 'enable-tracking')).toBe(true)
  })

  it('recommends eyes-up practice only when measured discipline is low', () => {
    const base = mk(3, { baseError: 0.01 })
    const low = base.map((s) => ({ ...s, tracking: { status: 'measured', discipline: 70, peeksPerMin: 6 } }))
    const high = base.map((s) => ({ ...s, tracking: { status: 'measured', discipline: 98, peeksPerMin: 0.2 } }))
    expect(buildRecommendations({ sessions: low, profile }).recs.some((r) => r.id === 'visual')).toBe(true)
    expect(buildRecommendations({ sessions: high, profile }).recs.some((r) => r.id === 'visual')).toBe(false)
  })
})

import { currentStreak, evaluateGoal, suggestGoals } from '../src/training/goals.js'

describe('goals', () => {
  const day = (offset, extra = {}) => ({ created_at: new Date(2026, 10, 8 - offset, 10).toISOString(), wpm: 40, accuracy: 96, ...extra })
  const now = new Date(2026, 10, 8, 18)
  it('streak counts consecutive days and tolerates "not yet today"', () => {
    expect(currentStreak([day(0), day(1), day(2)], now)).toBe(3)
    expect(currentStreak([day(1), day(2)], now)).toBe(2)
    expect(currentStreak([day(2), day(3)], now)).toBe(0)
    expect(currentStreak([], now)).toBe(0)
  })
  it('wpm goal only counts runs that were accurate enough', () => {
    const s = [day(0, { wpm: 80, accuracy: 80 }), day(1, { wpm: 45, accuracy: 97 })]
    expect(evaluateGoal({ type: 'wpm', target: 50 }, { sessions: s, now }).current).toBe(45)
    expect(evaluateGoal({ type: 'wpm', target: 40 }, { sessions: s, now }).done).toBe(true)
  })
  it('discipline goal uses only measured sessions and needs data', () => {
    const unmeasured = [1, 2, 3, 4].map((i) => day(i, { tracking: { status: 'unavailable' } }))
    expect(evaluateGoal({ type: 'discipline', target: 90 }, { sessions: unmeasured, now }).needsData).toBe(true)
    const measured = [1, 2, 3].map((i) => day(i, { tracking: { status: 'measured', discipline: 96 } }))
    expect(evaluateGoal({ type: 'discipline', target: 95 }, { sessions: measured, now }).done).toBe(true)
  })
  it('suggests a goal above the current best', () => {
    const g = suggestGoals({ sessions: [day(0, { wpm: 42 })], passedLessons: 4 })
    expect(g[0].type).toBe('wpm')
    expect(g[0].target).toBeGreaterThan(42)
  })
})

import { headline, narrative, summarizeHistory } from '../src/training/dashboard.js'

describe('dashboard summary and narrative', () => {
  const mkS = (i, o = {}) => ({ created_at: new Date(2026, 10, 1 + i, 10).toISOString(), wpm: 40, accuracy: 96, consistency: 70, duration_seconds: 30, tracking: { status: 'unavailable' }, ...o })
  const now = new Date(2026, 10, 20)

  it('does not fabricate eye numbers: legacy and unmeasured rows are excluded', () => {
    const rows = [
      mkS(0, { tracking: { status: 'legacy', legacyDiscipline: 100 } }),
      mkS(1, { tracking: { status: 'unavailable' } }),
      mkS(2, { tracking: { status: 'disabled' } }),
      mkS(3, { tracking: { status: 'measured', discipline: 90, peeksPerMin: 2, coverage: 0.9 } }),
    ]
    const s = summarizeHistory(rows, now)
    expect(s.eye.measuredSessions).toBe(1)
    expect(s.eye.avgDiscipline).toBe(90)
    expect(s.eye.status).toMatchObject({ measured: 1, unavailable: 1, disabled: 1, unknown: 1 })
  })

  it('reports no improvement trend until there are enough runs', () => {
    expect(summarizeHistory([mkS(0), mkS(1)], now).trend).toBeNull()
    const rows = Array.from({ length: 10 }, (_, i) => mkS(i, { wpm: 30 + i * 2 }))
    expect(summarizeHistory(rows, now).trend.wpm).toBeGreaterThan(5)
  })

  it('narrative gives evidence for each claim and stays silent without data', () => {
    const profile = normalizeProfile({})
    const few = narrative(summarizeHistory([mkS(0)], now), { recs: [], weak: null }, profile)
    expect(few.insufficient).toBe(true)
    expect(few.good).toEqual([])
    const rows = Array.from({ length: 10 }, (_, i) => mkS(i, { wpm: 30 + i * 2, accuracy: 97 + (i % 2) }))
    const n = narrative(summarizeHistory(rows, now), { recs: [], weak: { enoughData: false } }, profile)
    expect(n.good.map((g) => g.text)).toEqual(expect.arrayContaining(['You are getting faster', 'Accurate typing']))
    for (const item of n.good) expect(item.evidence).toBeTruthy()
    // no eye claims when nothing was measured
    expect([...n.good, ...n.bad].some((i) => /eyes|look/i.test(i.text))).toBe(false)
  })

  it('compares tests with tests: hard drills do not make anyone look slower', () => {
    const tests = Array.from({ length: 10 }, (_, i) => mkS(i, { mode: 'time-30', wpm: 40 + i }))
    const drills = Array.from({ length: 10 }, (_, i) => mkS(10 + i, { mode: 'practice-keys', practice_kind: 'keys', wpm: 20, accuracy: 85 }))
    const s = summarizeHistory([...tests, ...drills, mkS(20, { mode: 'time-30-code', wpm: 15 })], now)
    expect(s).toMatchObject({ sessions: 21, basis: { word: 'test', count: 10 }, bestWpm: 49, currentWpm: 49, avgWpm: 44.5 })
    expect(s.trend.wpm).toBe(5)
    expect(summarizeHistory([...tests.slice(0, 2), ...drills], now).basis).toEqual({ word: 'run', count: 12 }) // hardly any tests yet
  })

  it('only speaks of a change that luck does not explain', () => {
    const wild = [40, 62, 45, 58, 41, 60, 47, 63].map((wpm, i) => mkS(i, { wpm }))
    expect(summarizeHistory(wild, now).trend.wpm).toBe(0) // the halves differ by 1.5
    expect(narrative(summarizeHistory(wild, now), { recs: [] }, normalizeProfile({})).good.some((g) => /faster/.test(g.text))).toBe(false)
  })

  it('says where someone stands in plain sentences', () => {
    const at = (rows) => headline(summarizeHistory(rows, now))
    expect(at([mkS(0)])).toEqual({ lead: 'Your first run: 40 words per minute at 96.0% accuracy.', more: 'Every run you finish is added here.' })
    const h = at(Array.from({ length: 12 }, (_, i) => mkS(i, { mode: 'words-25', wpm: 40 + i })))
    expect(h.lead).toBe('You type 47 words per minute at 96.0% accuracy.')
    expect(h.more).toBe('Average of your last 10 tests. Your best so far is 51.')
  })
})

import { attributePeeks, peekTriggers } from '../src/training/analysis.js'

describe('peek triggers (eye tracking fused with keystrokes)', () => {
  const profile = normalizeProfile({})
  const key = (t, exp) => ({ t, type: 'c', exp, ch: exp, ok: true })
  it('attributes a look to the keys typed during and just after it', () => {
    const log = [key(0, 'a'), key(200, 's'), key(1500, 'b'), key(1800, 'e'), key(5000, 't')]
    const r = attributePeeks(log, [{ startMs: 900, durationMs: 700 }], profile)
    expect(r.keys).toEqual({ KeyB: 1, KeyE: 1 })
    expect(r.peeks).toBe(1)
    expect(attributePeeks(log, [], profile).total).toBe(0)
  })
  it('flags keys looked at out of proportion to their frequency, and needs enough evidence', () => {
    const keys = { KeyE: { n: 300, err: 0, ms: 0, k: 0 }, KeyB: { n: 20, err: 0, ms: 0, k: 0 }, KeyT: { n: 200, err: 0, ms: 0, k: 0 } }
    const t = peekTriggers({ keys, peekKeys: { KeyB: 6, KeyE: 4, KeyT: 2 } })
    expect(t[0].code).toBe('KeyB')
    expect(t.some((x) => x.code === 'KeyE')).toBe(false) // common key, proportionate looks
    expect(peekTriggers({ keys, peekKeys: { KeyB: 2 } })).toEqual([])
  })
  it('produces a recommendation with evidence', () => {
    const analysis = { v: 1, keys: { KeyE: { n: 300, err: 0, ms: 0, k: 0 }, KeyB: { n: 20, err: 0, ms: 0, k: 0 } }, confusions: {}, bigrams: {}, chars: {}, shift: { n: 0, err: 0 }, extra: 0, peek: { keys: { KeyB: 7, KeyE: 3 } } }
    const sessions = [1, 2, 3].map((i) => ({ wpm: 40, accuracy: 96, consistency: 70, keystrokes: 320, backspaces: 3, analysis, created_at: String(i) }))
    const { recs } = buildRecommendations({ sessions, profile })
    const r = recs.find((x) => x.id === 'peek-keys')
    expect(r.title).toMatch(/B/)
    expect(r.action.spec.chars).toEqual(['b'])
  })
})

import { buildDailyPlan } from '../src/training/dailyPlan.js'

describe('daily plan', () => {
  const now = new Date(2026, 10, 8, 18)
  const at = (h, o = {}) => ({ created_at: new Date(2026, 10, 8, h).toISOString(), wpm: 40, accuracy: 96, mode: 'practice-accuracy', practice_kind: 'accuracy', ...o })
  const progress = { nextLessonId: '2.1' }
  it('starts unticked and points newcomers at the next lesson', () => {
    const p = buildDailyPlan({ sessions: [], rec: { recs: [] }, progress, now })
    expect(p.doneCount).toBe(0)
    expect(p.steps[1].action).toEqual({ type: 'lesson', lessonId: '2.1' })
  })
  it('ticks steps from sessions recorded today only', () => {
    const yesterday = { ...at(10), created_at: new Date(2026, 10, 7, 10).toISOString() }
    expect(buildDailyPlan({ sessions: [yesterday], rec: { recs: [] }, progress, now }).doneCount).toBe(0)
    const p = buildDailyPlan({ sessions: [at(9), at(10, { lesson_id: '2.1', practice_kind: null, mode: 'lesson-2.1' }), at(11, { mode: 'time-30', practice_kind: null })], rec: { recs: [] }, progress, now })
    expect(p.steps.map((s) => s.done)).toEqual([true, true, true])
  })
  it('uses the top personalised drill once there is history', () => {
    const drill = { title: 'Drill your problem keys: E', reason: 'x', action: { type: 'practice', spec: { kind: 'keys', chars: ['e'] } } }
    const hist = [1, 2, 3].map((d) => ({ ...at(9), created_at: new Date(2026, 10, 8 - d, 9).toISOString() }))
    const p = buildDailyPlan({ sessions: hist, rec: { recs: [drill] }, progress, now })
    expect(p.steps[1].title).toMatch(/problem keys/)
  })
})

describe('keyboard heatmap', () => {
  it('rates mistakes and slowness per key, ignoring keys with too few presses', async () => {
    const { keyHeat } = await import('../src/training/heatmap.js')
    const keys = {
      KeyA: { n: 100, err: 0, ms: 6000, k: 100 },
      KeyS: { n: 100, err: 2, ms: 6200, k: 100 },
      KeyD: { n: 100, err: 5, ms: 6100, k: 100 },
      KeyF: { n: 100, err: 1, ms: 5900, k: 100 },
      KeyG: { n: 100, err: 40, ms: 14000, k: 100 },
      KeyH: { n: 3, err: 3, ms: 900, k: 3 },
    }
    const e = keyHeat({ keys }, 'errors')
    expect(e.heat.KeyA).toBe(0)
    expect(e.heat.KeyG).toBe(1)
    expect(e.heat.KeyH).toBeUndefined()
    expect(e.heat.KeyD).toBeGreaterThan(e.heat.KeyS)
    const s = keyHeat({ keys }, 'speed')
    expect(s.heat.KeyG).toBe(1)
    expect(s.heat.KeyA).toBe(0)
    expect(s.baseline).toBeGreaterThan(50)
    expect(keyHeat({ keys: {} }, 'speed').baseline).toBeNull()
  })
})
