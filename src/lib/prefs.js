// User preferences for the typing experience (device-local, external store).
import { useSyncExternalStore } from 'react'
import { readJSON, removeKey, writeJSON } from '../data/localStore.js'
import { onOtherTab } from '../data/otherTabs.js'

export const THEMES = { paper: 'Paper', dusk: 'Dusk', moss: 'Moss' }
const LEGACY_THEMES = { ink: 'dusk', midnight: 'dusk' }

export const DEFAULT_PREFS = {
  theme: 'dusk',
  sound: 'off', // off | soft | mechanical
  caret: 'line', // line | block | underline
  ghost: 'off', // off | average | best
  guide: 'smart', // smart (only when you hesitate) | always
  focusMode: true,
  fontScale: 1,
  typeFont: 'serif', // serif | sans | mono
  perf: 'auto', // auto (light on weak devices) | light | full
  language: null, // practice words; null = English, and nobody chose it yet
  accents: true, // false: practise without accented letters
}

// first visit: follow the system's light/dark setting
const systemTheme = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches ? 'paper' : 'dusk'

function load() {
  const p = { ...DEFAULT_PREFS, theme: systemTheme, ...(readJSON('prefs.v2') ?? {}) }
  p.theme = LEGACY_THEMES[p.theme] ?? p.theme
  if (!THEMES[p.theme]) p.theme = systemTheme
  return p
}
let prefs = load()
const listeners = new Set()

/** Older or low-memory machines, or people who asked their system for less motion. */
export function looksWeak() {
  if (typeof navigator === 'undefined') return false
  const cores = navigator.hardwareConcurrency
  const mem = navigator.deviceMemory
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  return reduced || (cores != null && cores <= 4) || (mem != null && mem <= 4)
}

/** True when light mode is in effect (chosen, or automatic on a weak device). */
export function isLite() {
  return prefs.perf === 'light' || (prefs.perf !== 'full' && looksWeak())
}

function apply() {
  if (typeof document === 'undefined') return
  const r = document.documentElement
  r.style.setProperty('--type-scale', String(prefs.fontScale))
  r.dataset.caret = prefs.caret
  r.dataset.theme = prefs.theme
  r.dataset.typefont = prefs.typeFont
  r.dataset.lite = isLite() ? '1' : ''
}
apply()

export function getPrefs() {
  return prefs
}

export function setPrefs(patch) {
  prefs = { ...prefs, ...patch }
  writeJSON('prefs.v2', prefs)
  apply()
  for (const l of listeners) l()
}

/** Back to the defaults (and to following the system's light or dark setting). */
export function resetPrefs() {
  removeKey('prefs.v2')
  prefs = { ...DEFAULT_PREFS, theme: systemTheme }
  apply()
  for (const l of listeners) l()
}

onOtherTab('prefs.v2', () => {
  prefs = load()
  apply()
  for (const l of listeners) l()
})

const subscribe = (cb) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function usePrefs() {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs)
}
