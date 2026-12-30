// Practice languages. English comes with the app; the others are downloaded when they are chosen.
import { english } from './english.js'

export const LANGUAGES = {
  en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', pt: 'Português', it: 'Italiano',
  nl: 'Nederlands', sv: 'Svenska', nb: 'Norsk', da: 'Dansk', fi: 'Suomi',
}
/** Names for use inside an English sentence. */
export const LANGUAGE_NAMES = {
  en: 'English', es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian',
  nl: 'Dutch', sv: 'Swedish', nb: 'Norwegian', da: 'Danish', fi: 'Finnish',
}
export const isLanguage = (id) => Object.hasOwn(LANGUAGES, id ?? '')

const files = {
  es: () => import('./words/es.js'), fr: () => import('./words/fr.js'), de: () => import('./words/de.js'),
  pt: () => import('./words/pt.js'), it: () => import('./words/it.js'), nl: () => import('./words/nl.js'),
  sv: () => import('./words/sv.js'), nb: () => import('./words/nb.js'), da: () => import('./words/da.js'),
  fi: () => import('./words/fi.js'),
}

const loaded = new Map([['en', { status: 'ready', words: english }]])
const listeners = new Set()
const LOADING = { status: 'loading', words: null }
const put = (lang, entry) => {
  loaded.set(lang, entry)
  for (const l of listeners) l()
}

/** Downloads a language (once). Never throws: the outcome is in `languageState`. */
export async function loadLanguage(lang) {
  const now = loaded.get(lang)
  if (!files[lang] || now?.status === 'ready' || now?.status === 'loading') return
  put(lang, LOADING)
  try {
    put(lang, { status: 'ready', words: (await files[lang]()).default })
  } catch {
    put(lang, { status: 'failed', words: null })
  }
}

/** @returns {{status:'ready'|'loading'|'failed', words:string[]|null}} */
export const languageState = (lang) => loaded.get(lang) ?? LOADING
export const subscribeLanguages = (cb) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

const PLAIN = { ß: 'ss', ø: 'o', æ: 'ae', Ø: 'O', Æ: 'Ae' }
/** "niño" -> "nino", for people whose keyboard has no accented letters. */
export const withoutAccents = (word) => word.replace(/[ßøæØÆ]/g, (c) => PLAIN[c]).normalize('NFD').replace(/\p{M}/gu, '')

const plainPools = new Map()
/** The words of a loaded language, most common first. */
export function poolOf(lang, accents = true) {
  const { words } = languageState(lang)
  if (!words || accents) return words
  if (!plainPools.has(lang)) plainPools.set(lang, [...new Set(words.map(withoutAccents))])
  return plainPools.get(lang)
}

const LAYOUT_LANGUAGE = {
  spanish: 'es', 'spanish-latam': 'es', 'portuguese-br': 'pt', 'portuguese-pt': 'pt', italian: 'it', swedish: 'sv',
  norwegian: 'nb', danish: 'da', 'azerty-fr': 'fr', belgian: 'fr', 'canadian-french': 'fr', 'qwertz-de': 'de', 'swiss-german': 'de',
}
/** The language someone probably writes in besides English, from their browser languages, then their keyboard. */
export function likelyLanguage(layout, browserLanguages = []) {
  for (const tag of browserLanguages) {
    const id = String(tag).toLowerCase().split('-')[0].replace(/^(no|nn)$/, 'nb')
    if (id !== 'en' && isLanguage(id)) return id
  }
  return LAYOUT_LANGUAGE[layout] ?? null
}
