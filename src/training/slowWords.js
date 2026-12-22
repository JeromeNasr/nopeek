// Finds the words that cost you the most time in a run, from the keystroke log.
import { median } from '../engine/stats.js'

/**
 * Time per word runs from the moment the previous word was committed (space) to this word's own
 * commit, so hesitation before the first letter counts, which is what a real stumble feels like.
 * The first word is skipped (nothing precedes it).
 *
 * @param {Array<{t:number,type:'c'|'s'|'b',ok?:boolean}>} log  engine keystroke log, in order
 * @param {string[]} words  the run's target words
 * @param {{n?:number,minLen?:number}} opts
 * @returns {{words: Array<{word:string,ms:number,perLetter:number,ratio:number,mistakes:number,corrected:boolean}>, typicalPerLetter:number|null}}
 */
export function slowestWords(log, words, { n = 5, minLen = 3 } = {}) {
  const rows = []
  let cur = 0
  let startT = null
  let mistakes = 0
  let corrected = false
  let lastT = null
  const close = (endT) => {
    if (cur > 0 && startT != null && words[cur]) {
      const ms = endT - startT
      if (ms > 0) rows.push({ word: words[cur], ms, perLetter: ms / (words[cur].length + 1), mistakes, corrected })
    }
  }
  for (const e of log) {
    if (e.type === 's') {
      close(e.t)
      cur++
      startT = e.t
      mistakes = 0
      corrected = false
    } else if (e.type === 'b') {
      corrected = true
    } else if (e.type === 'c') {
      if (cur === 0 && startT == null) startT = e.t
      if (e.ok === false) mistakes++
    }
    lastT = e.t
  }
  // a fixed-length run ends on the last letter, without a final space
  if (cur > 0 && words[cur] && lastT != null && startT != null && lastT > startT && log[log.length - 1].type === 'c') close(lastT)

  if (rows.length < 8) return { words: [], typicalPerLetter: null }
  const typical = median(rows.map((r) => r.perLetter)) // every word sets the baseline; only real words can be named
  const usable = rows.filter((r) => r.word.length >= minLen && /^[\p{L}'-]+$/u.test(r.word))
  const seen = new Set()
  const top = usable
    .slice()
    .sort((a, b) => b.perLetter - a.perLetter)
    .filter((r) => (seen.has(r.word) ? false : (seen.add(r.word), true)))
    .slice(0, n)
    .map((r) => ({ ...r, ms: Math.round(r.ms), perLetter: Math.round(r.perLetter), ratio: Math.round((r.perLetter / typical) * 10) / 10 }))
    .filter((r) => r.ratio >= 1.4)
  return { words: top, typicalPerLetter: Math.round(typical) }
}
