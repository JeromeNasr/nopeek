import { useEffect, useSyncExternalStore } from 'react'
import { languageState, loadLanguage, poolOf, subscribeLanguages } from '../data/languages.js'
import { usePrefs } from './prefs.js'

/**
 * The words to practise with: the language from the preferences, or the given one (a race fixes its own).
 * @returns {{ lang:string, accents:boolean, pool:string[]|null, failed:boolean, retry:Function }} pool is null while loading or after a failure
 */
export function usePracticeWords(fixed = null) {
  const prefs = usePrefs()
  const lang = fixed?.lang ?? prefs.language ?? 'en'
  const accents = fixed ? fixed.accents !== false : prefs.accents
  const read = () => languageState(lang)
  const { status } = useSyncExternalStore(subscribeLanguages, read, read)
  useEffect(() => { loadLanguage(lang) }, [lang])
  return { lang, accents, pool: status === 'ready' ? poolOf(lang, accents) : null, failed: status === 'failed', retry: () => loadLanguage(lang) }
}
