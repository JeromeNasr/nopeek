// Structured touch-typing curriculum.
//
// Lessons are defined in terms of PHYSICAL keys (KeyboardEvent.code) so that the
// same curriculum works for QWERTY, Dvorak, Colemak, AZERTY and QWERTZ: "home
// row" always means the keys under the resting fingers, whatever they print.
//
// Progress is never granted for merely finishing a lesson: a lesson is passed
// by a run that meets its measured accuracy / speed / consistency targets.

import { HOME_ROW_CODES, charToKey, codeLabel } from './keyboard.js'

const HOME = HOME_ROW_CODES // KeyA KeyS KeyD KeyF KeyJ KeyK KeyL Semicolon
const HOME_EXT = [...HOME, 'KeyG', 'KeyH']
const add = (base, ...more) => [...new Set([...base, ...more])]

const TOP_ROW = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP']
const BOTTOM_ROW = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM']
const NUMBER_ROW = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0']
const PUNCT = ['Comma', 'Period', 'Slash', 'Quote', 'Minus']

let acc = HOME_EXT
const step = (...codes) => (acc = add(acc, ...codes))
const k2 = step('KeyE', 'KeyI')
const k3 = step('KeyR', 'KeyU')
const k4 = step('KeyT', 'KeyO')
const k5 = step('KeyN', 'KeyC')
const k6 = step('KeyW', 'KeyM')
const k7 = step('KeyP', 'KeyB')
const allLetters = add(acc, ...TOP_ROW, ...BOTTOM_ROW)

export const STAGES = [
  { id: 1, title: 'Keyboard familiarity', blurb: 'Where your fingers rest and which finger owns which key.' },
  { id: 2, title: 'Basic touch typing', blurb: 'Home row first, then reach for neighbouring keys one pair at a time.' },
  { id: 3, title: 'Full keyboard', blurb: 'Upper and lower rows, capitals, numbers and punctuation.' },
  { id: 4, title: 'Accuracy', blurb: 'Clean, even typing: fewer repeated mistakes and fewer corrections.' },
  { id: 5, title: 'Speed', blurb: 'Build pace on common words without giving up accuracy.' },
  { id: 6, title: 'Real-world typing', blurb: 'Paragraphs, email, code and technical vocabulary.' },
]

/**
 * source:
 *  'keys'   - words/pseudo-words built only from `keys` (focus keys weighted up)
 *  'corpus' - prose / code from the corpus, optionally capitalised / punctuated
 */
export const LESSONS = [
  // ---- Stage 1 ----
  {
    id: '1.1', stage: 1, title: 'Home position',
    summary: 'Rest your fingers on {KeyA} {KeyS} {KeyD} {KeyF} and {KeyJ} {KeyK} {KeyL} {Semicolon} and learn to return there.',
    teach: [
      'Left hand: little finger on {KeyA}, then ring, middle and index on {KeyS}, {KeyD}, {KeyF}. Right hand: index on {KeyJ}, then middle, ring and little finger on {KeyK}, {KeyL} and {Semicolon}.',
      'Feel the small bumps on {KeyF} and {KeyJ} – they let you find home without looking.',
      'Thumbs rest lightly over the space bar. Wrists stay relaxed and floating, not resting on the desk edge.',
    ],
    source: 'keys', keys: HOME, focus: HOME, words: 28, wordLen: [2, 4],
    pass: { minAccuracy: 90, minWpm: 6 }, showKeyboard: true, guided: true,
  },
  {
    id: '1.2', stage: 1, title: 'Index fingers reach {KeyG} and {KeyH}',
    summary: 'Your index fingers each own a second column in the middle.',
    teach: [
      'Left index covers {KeyF} and {KeyG}; right index covers {KeyJ} and {KeyH}. Reach, press, and return to {KeyF} / {KeyJ}.',
      'Keep the other fingers anchored on the home row while one finger reaches.',
    ],
    source: 'keys', keys: HOME_EXT, focus: ['KeyG', 'KeyH'], words: 30, wordLen: [2, 5],
    pass: { minAccuracy: 92, minWpm: 8 }, showKeyboard: true, guided: true,
  },
  // ---- Stage 2 ----
  {
    id: '2.1', stage: 2, title: 'Home row words',
    summary: 'Real words using only the home row.',
    teach: ['Type from muscle memory. If you have to search for a key, slow down rather than look down.'],
    source: 'keys', keys: HOME_EXT, focus: HOME_EXT, words: 30, wordLen: [3, 6],
    pass: { minAccuracy: 93, minWpm: 12 }, showKeyboard: true,
  },
  {
    id: '2.2', stage: 2, title: 'Add {KeyE} and {KeyI}', summary: 'Middle fingers reach up.',
    teach: ['{KeyE} is the left middle finger reaching up from {KeyD}. {KeyI} is the right middle finger reaching up from {KeyK}.'],
    source: 'keys', keys: k2, focus: ['KeyE', 'KeyI'], words: 32, wordLen: [3, 6],
    pass: { minAccuracy: 94, minWpm: 14 }, showKeyboard: true,
  },
  {
    id: '2.3', stage: 2, title: 'Add {KeyR} and {KeyU}', summary: 'Index fingers reach up.',
    teach: ['{KeyR} is the left index above {KeyF}. {KeyU} is the right index above {KeyJ}.'],
    source: 'keys', keys: k3, focus: ['KeyR', 'KeyU'], words: 32, wordLen: [3, 6],
    pass: { minAccuracy: 94, minWpm: 15 }, showKeyboard: true,
  },
  {
    id: '2.4', stage: 2, title: 'Add {KeyT} and {KeyO}', summary: 'Index reaches {KeyT}; ring finger reaches {KeyO}.',
    teach: ['{KeyT} belongs to the left index (up and right of {KeyF}). {KeyO} belongs to the right ring finger.'],
    source: 'keys', keys: k4, focus: ['KeyT', 'KeyO'], words: 34, wordLen: [3, 6],
    pass: { minAccuracy: 94, minWpm: 16 }, showKeyboard: true,
  },
  {
    id: '2.5', stage: 2, title: 'Add {KeyN} and {KeyC}', summary: 'Index {KeyN} below {KeyJ}; middle {KeyC} below {KeyD}.',
    teach: ['{KeyN} is the right index dropping down from {KeyJ}. {KeyC} is the left middle finger dropping down from {KeyD}.'],
    source: 'keys', keys: k5, focus: ['KeyN', 'KeyC'], words: 34, wordLen: [3, 6],
    pass: { minAccuracy: 94, minWpm: 17 }, showKeyboard: true,
  },
  {
    id: '2.6', stage: 2, title: 'Add {KeyW} and {KeyM}', summary: 'Ring finger up for {KeyW}; right index across for {KeyM}.',
    teach: ['{KeyW} is the left ring finger above {KeyS}. {KeyM} is the right index below and right of {KeyJ}.'],
    source: 'keys', keys: k6, focus: ['KeyW', 'KeyM'], words: 36, wordLen: [3, 7],
    pass: { minAccuracy: 94, minWpm: 18 }, showKeyboard: true,
  },
  {
    id: '2.7', stage: 2, title: 'Add {KeyP} and {KeyB}', summary: 'Little finger {KeyP}; left index {KeyB}.',
    teach: ['{KeyP} is the right little finger above {Semicolon}. {KeyB} is the left index reaching down and right of {KeyF}.'],
    source: 'keys', keys: k7, focus: ['KeyP', 'KeyB'], words: 36, wordLen: [3, 7],
    pass: { minAccuracy: 94, minWpm: 18 }, showKeyboard: true,
  },
  {
    id: '2.8', stage: 2, title: 'Common letter combinations',
    summary: 'The pairs and triples that turn up in every sentence.',
    teach: ['Common combinations become single "chunks" in your fingers. Aim for an even beat, not bursts.'],
    source: 'ngrams', keys: allLetters, focus: [], words: 36,
    ngrams: ['th', 'he', 'in', 'er', 'an', 're', 'on', 'at', 'en', 'nd', 'ti', 'es', 'or', 'te', 'of', 'ed', 'is', 'it', 'al', 'ar', 'st', 'to', 'nt', 'ng', 'the', 'ing', 'and', 'ion', 'ent', 'for', 'ter', 'ere'],
    pass: { minAccuracy: 94, minWpm: 20 }, showKeyboard: true,
  },
  // ---- Stage 3 ----
  {
    id: '3.1', stage: 3, title: 'Upper row',
    summary: 'Every key on the row above home.',
    teach: ['Reach up without lifting your wrists. Return the finger to its home key after each press.'],
    source: 'keys', keys: add(acc, ...TOP_ROW), focus: TOP_ROW, words: 40, wordLen: [3, 7],
    pass: { minAccuracy: 94, minWpm: 20 }, showKeyboard: true,
  },
  {
    id: '3.2', stage: 3, title: 'Lower row',
    summary: 'Every key on the row below home.',
    teach: ['Curl the finger back toward your palm to reach down; keep the hand shape stable.'],
    source: 'keys', keys: add(acc, ...BOTTOM_ROW), focus: BOTTOM_ROW, words: 40, wordLen: [3, 7],
    pass: { minAccuracy: 94, minWpm: 20 }, showKeyboard: true,
  },
  {
    id: '3.3', stage: 3, title: 'All letters',
    summary: 'The full alphabet in real words.',
    teach: ['Alternate hands where you can – it is faster and easier on the fingers.'],
    source: 'keys', keys: allLetters, focus: [], words: 45, wordLen: [3, 8], preferReal: true,
    pass: { minAccuracy: 95, minWpm: 22 }, showKeyboard: true,
  },
  {
    id: '3.4', stage: 3, title: 'Capital letters',
    summary: 'Shift with the pinky on the OPPOSITE hand.',
    teach: ['For a left-hand letter use the right Shift; for a right-hand letter use the left Shift. Hold, press, release.'],
    source: 'corpus', corpus: 'capitalized', keys: allLetters, focus: [], words: 40,
    pass: { minAccuracy: 94, minWpm: 20 }, showKeyboard: true,
  },
  {
    id: '3.5', stage: 3, title: 'Numbers',
    summary: 'The number row with the correct finger for each digit.',
    teach: ['1 is left pinky, 2 ring, 3 middle, 4–5 left index, 6–7 right index, 8 middle, 9 ring, 0 pinky.'],
    source: 'digits', keys: NUMBER_ROW, focus: NUMBER_ROW, words: 30,
    pass: { minAccuracy: 93, minWpm: 14 }, showKeyboard: true,
  },
  {
    id: '3.6', stage: 3, title: 'Punctuation',
    summary: 'Commas, full stops, apostrophes, hyphens and slashes.',
    teach: ['Find each mark on the keyboard below first, and use the finger its colour shows.'],
    source: 'corpus', corpus: 'punctuated', keys: add(allLetters, ...PUNCT), focus: PUNCT, words: 40,
    pass: { minAccuracy: 94, minWpm: 20 }, showKeyboard: true,
  },
  // ---- Stage 4 ----
  {
    id: '4.1', stage: 4, title: 'Clean typing',
    summary: 'Slow down until you type almost perfectly.',
    teach: ['Speed comes from accuracy. Target 97% or better; ignore the WPM number.'],
    source: 'corpus', corpus: 'common', words: 40,
    pass: { minAccuracy: 97, minWpm: 20 },
  },
  {
    id: '4.2', stage: 4, title: 'Fewer corrections',
    summary: 'Resist the urge to backspace; learn to feel an error as it happens.',
    teach: ['Frequent backspacing hides the real problem. This lesson requires a low correction rate.'],
    source: 'corpus', corpus: 'common', words: 40,
    pass: { minAccuracy: 96, minWpm: 22, maxBackspaceRate: 0.05 },
  },
  {
    id: '4.3', stage: 4, title: 'Steady rhythm',
    summary: 'Even key intervals beat uneven bursts.',
    teach: ['Imagine a metronome. Keep the gap between keys as constant as you can – including between words.'],
    source: 'corpus', corpus: 'common', words: 45,
    pass: { minAccuracy: 95, minWpm: 25, minKeyConsistency: 55 },
  },
  // ---- Stage 5 ----
  {
    id: '5.1', stage: 5, title: 'Speed: 30 WPM', summary: 'Push pace on the 200 most common words.',
    teach: ['Look ahead to the next word while typing the current one.'],
    source: 'corpus', corpus: 'common', words: 50,
    pass: { minAccuracy: 95, minWpm: 30 },
  },
  {
    id: '5.2', stage: 5, title: 'Speed: 40 WPM', summary: 'Common words and frequent patterns.',
    teach: ['Think in whole words, not letters.'],
    source: 'corpus', corpus: 'common', words: 60,
    pass: { minAccuracy: 95, minWpm: 40 },
  },
  {
    id: '5.3', stage: 5, title: 'Longer passages', summary: 'Sustain your speed for a full minute and more.',
    teach: ['Consistency across the whole test matters more than a fast first ten seconds.'],
    source: 'corpus', corpus: 'common', words: 90, timeLimit: 60,
    pass: { minAccuracy: 95, minWpm: 40, minConsistency: 60 },
  },
  {
    id: '5.4', stage: 5, title: 'Speed: 50 WPM', summary: 'Beyond average.',
    teach: ['Relax your shoulders and hands; tension slows you down.'],
    source: 'corpus', corpus: 'common', words: 80,
    pass: { minAccuracy: 95, minWpm: 50 },
  },
  // ---- Stage 6 ----
  {
    id: '6.1', stage: 6, title: 'Paragraphs', summary: 'Full sentences with capitals and punctuation.',
    teach: ['Real text has capitals, commas and stops. Keep your rhythm through them.'],
    source: 'corpus', corpus: 'prose', words: 60,
    pass: { minAccuracy: 95, minWpm: 35 },
  },
  {
    id: '6.2', stage: 6, title: 'Emails and messages', summary: 'Everyday written communication.',
    teach: ['Greetings, sign-offs, numbers, and names.'],
    source: 'corpus', corpus: 'email', words: 60,
    pass: { minAccuracy: 95, minWpm: 35 },
  },
  {
    id: '6.3', stage: 6, title: 'Programming', summary: 'Brackets, operators and camelCase.',
    teach: ['Symbols live on the number row and punctuation keys – practise reaching them by feel.'],
    source: 'corpus', corpus: 'code', words: 70,
    pass: { minAccuracy: 94, minWpm: 25 },
  },
  {
    id: '6.4', stage: 6, title: 'Technical vocabulary', summary: 'Longer, less common words.',
    teach: ['Long words are just more chunks – keep the rhythm.'],
    source: 'corpus', corpus: 'technical', words: 50,
    pass: { minAccuracy: 94, minWpm: 30 },
  },
]

/** No prototype: the id comes from the address bar, and "constructor" is not a lesson. */
export const LESSON_BY_ID = Object.assign(Object.create(null), Object.fromEntries(LESSONS.map((l) => [l.id, l])))

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz']
const localized = new Map()

/**
 * A lesson as it reads on a given layout. Lessons are about finger positions, so the key names in the text
 * (written as {KeyE}) come from the layout, and lessons with every letter include the letters that sit
 * outside the usual three rows of ten (Z on Dvorak, for example).
 */
export function localizeLesson(lesson, layout) {
  const id = `${lesson.id}|${layout}`
  if (localized.has(id)) return localized.get(id)
  const say = (text) => text.replace(/\{(\w+)\}/g, (_, code) => codeLabel(layout, code))
  const out = { ...lesson, title: say(lesson.title), summary: say(lesson.summary), teach: lesson.teach.map(say) }
  if (lesson.keys?.length >= 26 && lesson.source !== 'digits') out.keys = add(lesson.keys, ...LETTERS.map((c) => charToKey(layout, c)?.code).filter(Boolean))
  // the punctuation lesson is about characters, not positions
  if (lesson.focus === PUNCT) {
    out.focus = [...",./'-"].map((c) => charToKey(layout, c)?.code).filter(Boolean)
    out.keys = add(out.keys, ...out.focus)
  }
  if (lesson.source === 'digits' && charToKey(layout, '1')?.shift) out.teach = [...out.teach, 'On your keyboard, digits need Shift: hold it with the pinky of the other hand.']
  localized.set(id, out)
  return out
}

export function lessonsOfStage(stageId) {
  return LESSONS.filter((l) => l.stage === stageId)
}

/** Evaluates a finished run against a lesson's targets; returns each check. */
export function evaluateRun(lesson, result) {
  const p = lesson.pass
  const checks = []
  const add = (id, label, actual, target, ok, unit = '') =>
    checks.push({ id, label, actual, target, ok, unit })
  add('accuracy', 'Accuracy', result.accuracy, p.minAccuracy, (result.accuracy ?? 0) >= p.minAccuracy, '%')
  add('wpm', 'Speed', result.wpm, p.minWpm, result.wpm >= p.minWpm, ' WPM')
  if (p.minConsistency != null) {
    add('consistency', 'Consistency', result.consistency, p.minConsistency, (result.consistency ?? 0) >= p.minConsistency, '')
  }
  if (p.minKeyConsistency != null) {
    add('keyConsistency', 'Rhythm', result.keyConsistency, p.minKeyConsistency, (result.keyConsistency ?? 0) >= p.minKeyConsistency, '')
  }
  if (p.maxBackspaceRate != null) {
    const keys = result.correctKeys + result.incorrectKeys
    const rate = keys ? result.backspaces / keys : 0
    add('backspace', 'Correction rate', Math.round(rate * 100), Math.round(p.maxBackspaceRate * 100), rate <= p.maxBackspaceRate, '%')
  }
  return { passed: checks.every((c) => c.ok), checks }
}

const UNTRIED = { attempts: 0, passed: false, bestWpm: 0, bestAccuracy: 0, lastAt: null }

/**
 * Progress from stored attempts: [{ lessonId, passed, wpm, accuracy, at }].
 * Every lesson can be taken at any time. Passing one shows that what comes before it is known already,
 * so the path goes on after the furthest lesson passed.
 */
export function computeProgress(attempts) {
  const seen = {}
  for (const a of attempts) {
    const e = (seen[a.lessonId] ??= { ...UNTRIED })
    e.attempts++
    if (a.passed) e.passed = true
    e.bestWpm = Math.max(e.bestWpm, a.wpm ?? 0)
    e.bestAccuracy = Math.max(e.bestAccuracy, a.accuracy ?? 0)
    e.lastAt = !e.lastAt || a.at > e.lastAt ? a.at : e.lastAt
  }
  const lessons = LESSONS.map((l) => ({ id: l.id, ...(seen[l.id] ?? UNTRIED) }))
  const furthest = lessons.findLastIndex((l) => l.passed)
  const next = lessons[furthest + 1] ?? lessons.findLast((l) => !l.passed)
  return {
    lessons,
    passedCount: lessons.filter((l) => l.passed).length,
    total: LESSONS.length,
    nextLessonId: next?.id ?? null,
    byLesson: Object.fromEntries(lessons.map((l) => [l.id, l])),
  }
}

/** The physical keys covered by the lessons passed so far. Lessons about whole texts use every letter. */
export function keysLearned(progress) {
  return [...new Set(LESSONS.filter((l) => progress.byLesson[l.id]?.passed).flatMap((l) => l.keys ?? allLetters))]
}
