// Deterministic text generation for tests: random common words with optional
// punctuation / numbers, quotes, code and custom text.

import { english } from '../data/english.js'
import { codeSnippets, quotes } from '../data/wordLists.js'
import { createRng } from './random.js'

export const TIME_OPTIONS = [15, 30, 60, 120]
export const WORD_OPTIONS = [10, 25, 50, 100]

const ENDERS = ['.', '.', '.', '?', '!']
const MID = [',', ',', ',', ';', ':']

/**
 * Generates `count` words. Same seed + options = same words.
 * punctuation: sentences with capitals, commas, full stops, quotes, brackets, hyphens.
 * possessive: some words get an English 's.
 * numbers: ~1 in 6 tokens becomes a 1-4 digit number.
 */
export function generateWords({
  count = 50,
  seed = 'default',
  pool = english.slice(0, 1000),
  punctuation = false,
  numbers = false,
  possessive = true,
} = {}) {
  const rng = createRng(seed)
  const out = []
  let startOfSentence = true
  let sinceBreak = 0
  let prev = null
  for (let i = 0; i < count; i++) {
    let w
    if (numbers && rng.chance(0.17)) {
      const digits = 1 + rng.int(4)
      w = String(rng.int(10 ** digits))
    } else {
      do {
        w = rng.pick(pool)
      } while (w === prev && pool.length > 1)
    }
    prev = w
    if (punctuation) {
      if (startOfSentence && /^\p{Ll}/u.test(w)) w = w[0].toUpperCase() + w.slice(1)
      startOfSentence = false
      sinceBreak++
      const r = rng()
      if (sinceBreak >= 4 && r < 0.14) {
        w += rng.pick(ENDERS)
        startOfSentence = true
        sinceBreak = 0
      } else if (sinceBreak >= 2 && r < 0.26) {
        w += rng.pick(MID)
      } else if (r < 0.31) {
        w = `"${w}"`
      } else if (r < 0.35) {
        w = `(${w})`
      } else if (r < 0.38 && i < count - 1) {
        w += '-' + rng.pick(pool)
      } else if (possessive && r < 0.41 && /^[a-z]+$/.test(w)) {
        w += "'s"
      }
    }
    out.push(w)
  }
  return out
}

/** Replace typographic characters that most keyboards cannot type. */
export function normalizeTypography(text) {
  return text
    .normalize('NFC') // letter + separate accent -> the one letter a keyboard types
    .replace(/[\u00AD\u200B\u200E\u200F\u2060\uFEFF]/g, '') // invisible, comes along when copying from web pages
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
}

/** Custom text -> words. Whitespace (incl. newlines) separates words. */
export function parseCustomText(text, { maxWords = 1000 } = {}) {
  const words = normalizeTypography(String(text ?? ''))
    .split(/\s+/)
    .filter(Boolean)
  return words.slice(0, maxWords)
}

export function quoteWords(seed) {
  const rng = createRng(seed)
  const words = []
  while (words.length < 40) words.push(...parseCustomText(rng.pick(quotes)))
  return words
}

export function codeWords(seed, count = 40) {
  const rng = createRng(seed)
  const words = []
  while (words.length < count) words.push(...parseCustomText(rng.pick(codeSnippets)))
  return words
}

/** Endless supplier for timed tests: returns a function that yields the next n words. */
export function makeSupplier(options, seedBase) {
  let batch = 0
  return (n) => generateWords({ ...options, count: n, seed: `${seedBase}:more:${batch++}` })
}

/**
 * One typing test from its settings. The same settings and seed always give the same text, including the words
 * added while a timed test runs, so a test can be repeated from a link.
 * @param {{mode:'time'|'words', time:number, words:number, source:'words'|'quotes'|'code', punctuation:boolean, numbers:boolean}} test
 * @param {string[]} [pool]  the words of the test's language, most common first
 */
export function buildTestRun(test, seed, pool = english) {
  const opts = { pool: pool.slice(0, 1000), punctuation: test.punctuation, numbers: test.numbers, possessive: (test.lang ?? 'en') === 'en' }
  const text = (n, sd) => {
    if (test.source === 'quotes') return quoteWords(sd).slice(0, n)
    if (test.source === 'code') return codeWords(sd, n)
    return generateWords({ ...opts, count: n, seed: sd })
  }
  if (test.mode === 'words') return { words: text(test.words, seed) }
  let batch = 0
  const supplier = test.source === 'words' ? makeSupplier(opts, seed) : (n) => text(n, `${seed}:more:${batch++}`)
  return { words: text(60, seed), timeLimitMs: test.time * 1000, supplier }
}
