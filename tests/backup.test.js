import { describe, expect, it } from 'vitest'
import { createBackup, restoreBackup, validateBackup } from '../src/lib/backup.js'

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init))
  return {
    get length() { return m.size },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  }
}

describe('backup and restore', () => {
  it('round-trips touchtype data and ignores everything else', () => {
    const a = fakeStorage({ 'touchtype.sessions.v1': '[{"wpm":80}]', 'touchtype.prefs.v2': '{"theme":"paper"}', 'sb-x-auth-token': 'secret', other: 'x' })
    const b = createBackup(a)
    expect(Object.keys(b.data).sort()).toEqual(['touchtype.prefs.v2', 'touchtype.sessions.v1'])
    const target = fakeStorage({ 'touchtype.old': '1', keep: 'me' })
    expect(restoreBackup(JSON.stringify(b), target)).toEqual({ ok: true, count: 2 })
    expect(target.dump()).toEqual({ keep: 'me', 'touchtype.sessions.v1': '[{"wpm":80}]', 'touchtype.prefs.v2': '{"theme":"paper"}' })
  })

  it('rejects other files, foreign keys, damaged entries and junk, without touching storage', () => {
    const s = fakeStorage({ 'touchtype.a': '1' })
    for (const bad of ['not json', '{}', JSON.stringify({ app: 'touchtype', version: 1, data: { 'evil.key': '1' } }), JSON.stringify({ app: 'touchtype', version: 1, data: { 'touchtype.a': '{broken' } }), JSON.stringify({ app: 'touchtype', version: 1, data: {} })]) {
      expect(restoreBackup(bad, s).ok).toBe(false)
    }
    expect(s.dump()).toEqual({ 'touchtype.a': '1' })
    expect(validateBackup(null).ok).toBe(false)
  })
  it('puts everything back when the browser has no room for the backup', () => {
    const s = fakeStorage({ keep: 'me', 'touchtype.sessions.v1': '[1]', 'touchtype.prefs.v2': '{}' })
    const set = s.setItem
    s.setItem = (k, v) => { if (v.length > 50) throw new Error('QuotaExceededError'); set(k, v) }
    const big = JSON.stringify({ app: 'touchtype', version: 1, data: { 'touchtype.goals.v1': '[]', 'touchtype.sessions.v1': JSON.stringify('x'.repeat(100)) } })
    expect(restoreBackup(big, s).ok).toBe(false)
    expect(s.dump()).toEqual({ keep: 'me', 'touchtype.sessions.v1': '[1]', 'touchtype.prefs.v2': '{}' })
  })
})
