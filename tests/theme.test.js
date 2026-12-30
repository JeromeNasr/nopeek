import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { THEMES } from '../src/lib/prefs.js'

const code = readFileSync(new URL('../public/theme.js', import.meta.url), 'utf8')

/** Run the script that colours the page before the app has loaded. */
function firstPaint(stored, { light = false, blocked = false } = {}) {
  const documentElement = { dataset: {} }
  runInNewContext(code, {
    document: { documentElement },
    matchMedia: () => ({ matches: light }),
    localStorage: { getItem: () => { if (blocked) throw new Error('blocked'); return stored } },
  })
  return documentElement.dataset.theme
}

describe('colours before the app has loaded', () => {
  it('knows every theme the app has', () => {
    for (const theme of Object.keys(THEMES)) expect(firstPaint(JSON.stringify({ theme }), { light: theme !== 'paper' })).toBe(theme)
  })
  it('carries over old theme names like the app does', () => {
    expect(firstPaint('{"theme":"midnight"}', { light: true })).toBe('dusk')
  })
  it('follows the system when nothing usable is stored', () => {
    for (const stored of [null, 'null', 'not json', '{}', '{"theme":"nope"}']) {
      expect(firstPaint(stored, { light: true })).toBe('paper')
      expect(firstPaint(stored)).toBe('dusk')
    }
    expect(firstPaint(null, { blocked: true, light: true })).toBe('paper')
  })
})
