// The figures on the results page, worked out a second time in the plainest way: only from the keys that were
// pressed and by the published definitions, without using any of the engine's own records.
//   speed     characters in correctly typed words, spaces included, divided by 5, per minute
//   raw       the same with every character on the page
//   accuracy  right key presses out of all key presses, corrected ones included
import { describe, expect, it } from 'vitest'
import { TypingEngine } from '../src/engine/typingEngine.js'

const WORDS = ['the', 'quick', 'brown', 'a', 'I', 'it’s', 'naïve', 'straße', 'don\'t', 'e.g.', 'co-op', 'over']
const BACK = '⌫'

function random(seed) {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
}

/** What stands on the page after all these keys, word by word, and how many presses were right. */
function retype(keys, words, timed) {
  const goal = (i) => words[i] + (timed || i < words.length - 1 ? ' ' : '')
  const page = ['']
  let right = 0
  let presses = 0
  for (const key of keys) {
    const i = page.length - 1
    if (key === BACK) {
      if (page[i] !== '') page[i] = page[i].slice(0, -1)
      else if (i > 0 && page[i - 1] !== goal(i - 1)) { // a word that is right stays
        page.pop()
        page[i - 1] = page[i - 1].slice(0, -1)
      }
      continue
    }
    if (key === ' ' && page[i] === '') continue
    if (key !== ' ' && page[i].length >= goal(i).length + 20) continue
    presses++
    if (key === goal(i)[page[i].length]) right++
    page[i] += key
    if (key === ' ') page.push('')
  }
  let inCorrectWords = 0
  let all = 0
  page.forEach((typed, i) => {
    const text = !timed && i === words.length - 1 ? typed.trimEnd() : typed // the space that ends the test is not part of the text
    const unfinished = timed && i === page.length - 1 && goal(i).startsWith(typed)
    all += text.length
    if (typed === goal(i) || unfinished) inCorrectWords += text.length
  })
  return { inCorrectWords, all, right, presses }
}

/** Somebody typing with mistakes, some noticed and some not. Returns the keys and the finished engine. */
function type(rnd, timed) {
  const words = Array.from({ length: timed ? 60 : 3 + Math.floor(rnd() * 12) }, () => WORDS[Math.floor(rnd() * WORDS.length)])
  const limit = timed ? 1000 * (4 + Math.floor(rnd() * 9)) : null
  const engine = new TypingEngine({ words, mode: timed ? 'time' : 'words', timeLimitMs: limit })
  const carelessness = rnd() * 0.25
  const keys = []
  let t = 1000
  let end = t
  while (!engine.finished && keys.length < 900) {
    const typed = engine.currentTyped
    const goal = engine.target(engine.wi)
    const chance = rnd()
    let key = goal[typed.length] ?? ' '
    if (chance < carelessness) key = [...'abcxyzé '][Math.floor(rnd() * 8)]
    else if ((!goal.startsWith(typed) && chance < 0.6) || chance > 0.985) key = BACK
    if (keys.length) t += 20 + 10 * Math.floor(rnd() * 23)
    if (key === BACK ? engine.backspace({ t }) : engine.insertChar(key, { t })) {
      keys.push(key)
      end = t
    } else if (!keys.length) continue
  }
  return { engine, words, keys, ms: timed ? limit : end - 1000 }
}

describe('the scores', () => {
  for (const timed of [true, false]) {
    it(`match a second, independent calculation (${timed ? 'timed tests' : 'tests with a number of words'})`, () => {
      const rnd = random(timed ? 5 : 6)
      let compared = 0
      for (let n = 0; n < 500; n++) {
        const { engine, words, keys, ms } = type(rnd, timed)
        if (!engine.finished || !(ms > 0)) continue
        const own = retype(keys, words, timed)
        const app = engine.summary()
        const perMinute = (chars) => chars / 5 / (ms / 60000)
        const where = `run ${n}: ${keys.join('')}`
        expect(Math.abs(app.wpm - perMinute(own.inCorrectWords)), `speed, ${where}`).toBeLessThan(0.006)
        expect(Math.abs(app.rawWpm - perMinute(own.all)), `raw, ${where}`).toBeLessThan(0.006)
        expect(Math.abs(app.accuracy - (100 * own.right) / own.presses), `accuracy, ${where}`).toBeLessThan(0.006)
        compared++
      }
      expect(compared).toBeGreaterThan(450)
    })
  }
})
