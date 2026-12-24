import { describe, expect, it } from 'vitest'
import { FIELD_REST, diffField } from '../src/engine/fieldInput.js'
import { buildTestRun } from '../src/engine/textSources.js'
import { raceFromParams, raceToParams, raceVerdict } from '../src/training/race.js'

const test1 = { mode: 'time', time: 30, words: 25, source: 'words', punctuation: true, numbers: false, seed: 'k3x9:2' }

describe('race links', () => {
  it('carry the test and the score, for every kind of text', () => {
    for (const source of ['words', 'quotes', 'code']) {
      for (const mode of ['time', 'words']) {
        const t = { ...test1, mode, source }
        const { test, rival } = raceFromParams(new URLSearchParams(raceToParams(t, { wpm: 61.4, accuracy: 96.6 })))
        expect(rival).toEqual({ wpm: 61, accuracy: 97 })
        const a = buildTestRun(t, t.seed)
        const b = buildTestRun(test, test.seed)
        expect(b.words).toEqual(a.words)
        expect(b.timeLimitMs).toBe(a.timeLimitMs)
        for (let i = 0; i < 3 && a.supplier; i++) expect(b.supplier(40)).toEqual(a.supplier(40))
      }
    }
  })
  it('are refused when incomplete or made up', () => {
    const good = raceToParams(test1, { wpm: 60, accuracy: 95 })
    expect(raceFromParams(new URLSearchParams(good))).not.toBeNull()
    for (const bad of ['', 't=30', good.replace('t=30', 't=31'), good.replace('wpm=60', 'wpm=9999'), good.replace('acc=95', 'acc=x'), good.replace(/s=[^&]+/, 's=%3Cscript%3E'), `${good}&src=evil`]) {
      expect(raceFromParams(new URLSearchParams(bad)), bad).toBeNull()
    }
  })
  it('say who won', () => {
    expect(raceVerdict(70.2, 60)).toBe('You won by 10 wpm')
    expect(raceVerdict(55, 60)).toBe('They were 5 wpm faster')
    expect(raceVerdict(60.3, 60)).toBe('A tie at 60 wpm')
  })
})

describe('on-screen keyboard edits', () => {
  const at = (s) => FIELD_REST + s
  it('become backspaces and characters', () => {
    expect(diffField(at(''), at('h'))).toEqual({ deletions: 0, text: 'h' })
    expect(diffField(at('hel'), at('hello '))).toEqual({ deletions: 0, text: 'lo ' })
    expect(diffField(at('teh'), at('the '))).toEqual({ deletions: 2, text: 'he ' }) // autocorrect
    expect(diffField(at(''), '')).toEqual({ deletions: 1, text: '' }) // backspace in an empty field
    expect(diffField(at('a'), at('a'))).toEqual({ deletions: 0, text: '' })
  })
})
