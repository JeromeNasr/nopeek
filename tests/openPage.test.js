import { describe, expect, it } from 'vitest'
import { RELOAD_GAP_MS, isDownloadError, mayReload } from '../src/lib/openPage.js'

const store = (v = null) => ({ v, getItem() { return this.v }, setItem(_, x) { this.v = x } })

describe('page files that cannot be downloaded', () => {
  it('knows the message of each browser', () => {
    for (const m of ['Failed to fetch dynamically imported module: https://x/a.js', 'error loading dynamically imported module: https://x/a.js', 'Importing a module script failed.']) expect(isDownloadError(new TypeError(m))).toBe(true)
    expect(isDownloadError(new TypeError('x is not a function'))).toBe(false)
  })

  it('reloads once a minute at most, and never without storage', () => {
    const s = store()
    const t = 1_800_000_000_000
    expect(mayReload(s, t)).toBe(true)
    expect(mayReload(s, t + RELOAD_GAP_MS - 1)).toBe(false)
    expect(mayReload(s, t + RELOAD_GAP_MS)).toBe(true)
    expect(mayReload(store('1'), t)).toBe(true) // value written by earlier versions
    expect(mayReload({ getItem() { throw new Error('blocked') } }, t)).toBe(false)
  })
})
