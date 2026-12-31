import { beforeAll, describe, expect, it } from 'vitest'
import { LANGUAGES, LANGUAGE_NAMES, languageState, likelyLanguage, loadLanguage, poolOf, withoutAccents } from '../src/data/languages.js'
import { english } from '../src/data/english.js'
import { buildTestRun } from '../src/engine/textSources.js'
import { commonGrams, generateLessonWords, generatePracticeWords } from '../src/training/generator.js'
import { canType, keysForChar } from '../src/training/keyboard.js'
import { LESSONS } from '../src/training/lessons.js'
import { raceFromParams, raceToParams } from '../src/training/race.js'
import { personalBests, runKind, testMode } from '../src/training/records.js'
import { analyzeKeystrokes } from '../src/training/analysis.js'

const others = Object.keys(LANGUAGES).filter((l) => l !== 'en')
const home = { es: ['spanish', 'spanish-latam'], fr: ['azerty-fr', 'belgian'], de: ['qwertz-de'], pt: ['portuguese-br', 'portuguese-pt'], it: ['italian'], sv: ['swedish'], nb: ['norwegian'], da: ['danish'], fi: ['swedish'] }

describe('practice languages', () => {
  beforeAll(() => Promise.all(others.map(loadLanguage)))

  it('every language has a clean list of words', () => {
    for (const lang of others) {
      const words = poolOf(lang)
      expect(LANGUAGE_NAMES[lang]).toBeTruthy()
      expect(words.length, lang).toBeGreaterThan(900)
      expect(new Set(words).size, lang).toBe(words.length)
      for (const w of words) expect(w, lang).toMatch(/^\p{L}+(['-]\p{L}+)*$/u)
      for (const w of words) expect(w.normalize('NFC'), lang).toBe(w)
    }
  })

  it('can be typed on the keyboards of that language, and without accents on any keyboard', () => {
    for (const [lang, layouts] of Object.entries(home)) for (const l of layouts) expect(poolOf(lang).filter((w) => !canType(l, w)), `${lang} on ${l}`).toEqual([])
    for (const lang of others) expect(poolOf(lang, false).filter((w) => !canType('qwerty-us', w)), lang).toEqual([])
    expect(withoutAccents('señal')).toBe('senal')
    expect(withoutAccents('Straße')).toBe('Strasse')
    expect(withoutAccents('blåbær')).toBe('blabaer')
  })

  it('an unknown language is not loaded and does not throw', async () => {
    await loadLanguage('xx'); await loadLanguage(null)
    expect(languageState('xx').words).toBeNull()
  })

  it('tests, drills and lessons use the language', () => {
    for (const lang of others) {
      const pool = poolOf(lang)
      const known = new Set(pool)
      const test = { mode: 'words', words: 50, source: 'words', lang }
      expect(buildTestRun(test, 's', pool).words.every((w) => known.has(w)), lang).toBe(true)
      expect(buildTestRun({ ...test, punctuation: true }, 's', pool).words.join(' ')).not.toMatch(/'s\b/)
      for (const kind of ['accuracy', 'speed', 'rhythm', 'visual']) expect(generatePracticeWords({ kind }, { pool }).every((w) => known.has(w)), `${lang} ${kind}`).toBe(true)
      for (const l of LESSONS) {
        const words = generateLessonWords(l, { pool, layout: home[lang]?.[0] })
        expect(words.length, `${lang} ${l.id}`).toBeGreaterThanOrEqual(l.words - 6)
        expect(words.every((w) => w && !/undefined/.test(w)), `${lang} ${l.id}`).toBe(true)
      }
    }
    expect(commonGrams(poolOf('es'))).toEqual(expect.arrayContaining(['de', 'es', 'que']))
  })

  it('English text is unchanged, so old race links still give the same words', () => {
    const t = { mode: 'words', words: 25, source: 'words', punctuation: true, numbers: true }
    expect(buildTestRun(t, 'abc:0').words).toEqual(buildTestRun({ ...t, lang: 'en', accents: true }, 'abc:0', english).words)
    expect(raceFromParams(new URLSearchParams('t=30&s=abc:0&wpm=61&acc=97')).test).toMatchObject({ lang: 'en', accents: true })
  })

  it('race links carry the language', () => {
    const t = { mode: 'time', time: 30, words: null, source: 'words', punctuation: false, numbers: false, lang: 'es', accents: false, seed: 'a:1' }
    expect(raceFromParams(new URLSearchParams(raceToParams(t, { wpm: 50, accuracy: 96 }))).test).toEqual(t)
    expect(raceFromParams(new URLSearchParams('t=30&s=a:1&wpm=50&acc=96&l=xx'))).toBeNull()
    expect(raceToParams({ ...t, source: 'quotes' }, { wpm: 50, accuracy: 96 })).not.toContain('l=es')
  })

  it('other languages have their own records', () => {
    expect(testMode({ mode: 'time', time: 30, source: 'words', lang: 'es' })).toBe('time-30-es')
    expect(testMode({ mode: 'time', time: 30, source: 'code', lang: 'es' })).toBe('time-30-code')
    expect(testMode({ mode: 'words', words: 25, source: 'words' })).toBe('words-25')
    const run = (mode, wpm) => ({ mode, wpm, accuracy: 97, created_at: '2026-01-01' })
    expect(runKind(run('time-30-es'))).toBe('time-30-es')
    expect(personalBests([run('time-30-es', 40), run('daily-2026-01-01', 50), run('time-30', 60), run('words-25', 55)]).map((b) => [b.label, b.wpm]))
      .toEqual([['30 seconds', 60], ['25 words', 55], ['30 seconds · Español', 40], ['Daily challenge', 50]])
  })

  it('suggests a language from the browser first, then from the keyboard', () => {
    expect(likelyLanguage('qwerty-us', ['en-US', 'es-MX'])).toBe('es')
    expect(likelyLanguage('qwerty-us', ['no'])).toBe('nb')
    expect(likelyLanguage('swedish', ['fi-FI'])).toBe('fi')
    expect(likelyLanguage('danish', ['en-GB'])).toBe('da')
    expect(likelyLanguage('qwerty-us', ['en-US', 'ja'])).toBeNull()
  })
})

describe('accented letters', () => {
  it('knows accent keys', () => {
    expect(keysForChar('spanish', 'ñ')).toEqual([{ code: 'Semicolon', shift: false }])
    expect(keysForChar('spanish', 'é').map((k) => k.code)).toEqual(['Quote', 'KeyE'])
    expect(keysForChar('azerty-fr', 'é').map((k) => k.code)).toEqual(['Digit2'])
    expect(keysForChar('azerty-fr', 'ê').map((k) => k.code)).toEqual(['BracketLeft', 'KeyE'])
    expect(keysForChar('qwerty-us', 'ê')).toEqual([])
  })

  it('are letters, not symbols, in the mistake analysis', () => {
    const log = [{ type: 'c', exp: 'ñ', ok: true, code: 'Semicolon' }, { type: 'c', exp: 'Ñ', ok: true, code: 'Semicolon' }]
    expect(Object.keys(analyzeKeystrokes(log, { layout: 'spanish' }).chars)).toEqual(['letter', 'upper'])
  })
})
