// "Race a friend": a link that carries the text's recipe and a score. No server and no names involved.
import { isLanguage } from '../data/languages.js'
import { TIME_OPTIONS, WORD_OPTIONS } from '../engine/textSources.js'

const SOURCES = ['words', 'quotes', 'code']

/** @param {object} test {mode, time, words, source, punctuation, numbers, lang, accents, seed}  @param {object} result {wpm, accuracy} */
export function raceToParams(test, result) {
  const p = new URLSearchParams(test.mode === 'time' ? { t: test.time } : { w: test.words })
  if (test.source !== 'words') p.set('src', test.source)
  if (test.source === 'words' && test.punctuation) p.set('p', '1')
  if (test.source === 'words' && test.numbers) p.set('n', '1')
  if (test.source === 'words' && test.lang && test.lang !== 'en') {
    p.set('l', test.lang)
    if (test.accents === false) p.set('a', '0')
  }
  p.set('s', test.seed)
  p.set('wpm', String(Math.round(result.wpm)))
  p.set('acc', String(Math.round(result.accuracy ?? 0)))
  return p.toString()
}

/** The reverse; null for anything that is not a complete, sensible race link. */
export function raceFromParams(params) {
  const t = Number(params.get('t'))
  const w = Number(params.get('w'))
  const seed = params.get('s') ?? ''
  const wpm = Number(params.get('wpm'))
  const accuracy = Number(params.get('acc'))
  const source = params.get('src') ?? 'words'
  const lang = params.get('l') ?? 'en'
  const mode = TIME_OPTIONS.includes(t) ? 'time' : WORD_OPTIONS.includes(w) ? 'words' : null
  if (!mode || !SOURCES.includes(source) || !isLanguage(lang) || !/^[a-z0-9:]{1,40}$/.test(seed)) return null
  if (!(wpm >= 1 && wpm <= 350) || !(accuracy >= 0 && accuracy <= 100)) return null
  return {
    test: { mode, time: t || null, words: w || null, source, punctuation: params.get('p') === '1', numbers: params.get('n') === '1', lang, accents: params.get('a') !== '0', seed },
    rival: { wpm: Math.round(wpm), accuracy: Math.round(accuracy) },
  }
}

/** One line for the results page. Speed decides, since it already leaves out words with mistakes. */
export function raceVerdict(mine, rivalWpm) {
  const d = Math.round(mine) - rivalWpm
  if (d === 0) return `A tie at ${rivalWpm} wpm`
  return d > 0 ? `You won by ${d} wpm` : `They were ${-d} wpm faster`
}
