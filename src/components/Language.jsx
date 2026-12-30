import { useState } from 'react'
import { Button, Notice, Spinner, Toggle } from './ui.jsx'
import { LANGUAGES, LANGUAGE_NAMES, languageState, likelyLanguage, loadLanguage } from '../data/languages.js'
import { useTraining } from '../data/trainingContext.js'
import { setPrefs, usePrefs } from '../lib/prefs.js'
import { canType } from '../training/keyboard.js'

/** Switches the practice language, with accents if this keyboard has them. */
async function choose(lang, layout) {
  await loadLanguage(lang)
  const words = languageState(lang).words ?? []
  setPrefs({ language: lang, accents: words.slice(0, 600).every((w) => canType(layout, w)) })
}

export function LanguagePicker() {
  const prefs = usePrefs()
  const { profile } = useTraining()
  const lang = prefs.language ?? 'en'
  return (
    <span className="inline-flex items-center rounded-full bg-zinc-900 p-0.5">
      <select aria-label="Practice language" value={lang} onChange={(e) => choose(e.target.value, profile.layout)}
        className="rounded-full bg-transparent px-3 py-1 text-sm text-zinc-300 [&>option]:bg-zinc-900 [&>option]:text-zinc-100 outline-none hover:text-zinc-100 focus-visible:ring-2 focus-visible:ring-emerald-500">
        {Object.entries(LANGUAGES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      {lang !== 'en' && <Toggle label="accents" checked={prefs.accents} onChange={(v) => setPrefs({ accents: v })} hint="Turn off if your keyboard has no accented letters" />}
    </span>
  )
}

/** One line for people who probably also write another language. Gone once a language was chosen. */
export function LanguageHint() {
  const prefs = usePrefs()
  const { profile } = useTraining()
  const [lang] = useState(() => likelyLanguage(profile.layout, typeof navigator === 'undefined' ? [] : navigator.languages ?? []))
  const guess = lang ?? likelyLanguage(profile.layout)
  if (prefs.language || !guess) return null
  return (
    <p className="mb-5 text-sm text-zinc-500">
      Practise with {LANGUAGE_NAMES[guess]} words?{' '}
      <button type="button" className="text-zinc-200 underline decoration-zinc-600 underline-offset-4 hover:decoration-emerald-400" onClick={() => choose(guess, profile.layout)}>Switch to {LANGUAGES[guess]}</button>
      {' · '}
      <button type="button" className="underline underline-offset-4 hover:text-zinc-300" onClick={() => setPrefs({ language: 'en' })}>Stay with English</button>
    </p>
  )
}

/** Shown in place of a run while its words are being downloaded. */
export function WordsStatus({ words }) {
  if (!words.failed) return <Spinner label={`Loading ${LANGUAGE_NAMES[words.lang]} words…`} />
  return (
    <Notice tone="warn" title={`The ${LANGUAGE_NAMES[words.lang]} words did not download`}>
      <div className="flex flex-wrap items-center gap-2"><span>Check your internet connection.</span><Button size="sm" variant="secondary" onClick={words.retry}>Try again</Button></div>
    </Notice>
  )
}
