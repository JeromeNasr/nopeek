// (De)serialise a practice spec to URL search params so exercises are linkable.

import { codeToChar } from './keyboard.js'

const KINDS = ['keys', 'bigrams', 'finger', 'words', 'accuracy', 'speed', 'rhythm', 'numbers', 'punctuation', 'shift', 'visual']
const NEEDS = { keys: 'chars', bigrams: 'grams', finger: 'fingerCodes', words: 'words' }

/** The drill a link describes. A link that was cut off or edited opens the accuracy drill instead. */
export function specFromParams(params) {
  const kind = params.get('kind')
  if (!kind) return null
  const spec = {
    kind,
    chars: [...new Set(params.get('chars') ?? '')].filter((c) => c.length === 1 && c.trim()).slice(0, 40),
    grams: (params.get('grams') ?? '').split(',').filter((g) => /^\S{1,6}$/.test(g)).slice(0, 40),
    fingerCodes: (params.get('codes') ?? '').split(',').filter((c) => codeToChar('qwerty-us', c, false)),
    words: (params.get('words') ?? '').split(',').filter((w) => /^[\p{L}'-]{1,30}$/u.test(w)).slice(0, 12),
    label: params.get('label')?.slice(0, 80) ?? null,
  }
  const usable = KINDS.includes(kind) && (!NEEDS[kind] || spec[NEEDS[kind]].length > 0)
  return usable ? spec : { ...spec, kind: 'accuracy', label: null }
}

export function specToParams(spec) {
  const p = new URLSearchParams({ kind: spec.kind })
  if (spec.chars?.length) p.set('chars', spec.chars.join(''))
  if (spec.grams?.length) p.set('grams', spec.grams.join(','))
  if (spec.fingerCodes?.length) p.set('codes', spec.fingerCodes.join(','))
  if (spec.words?.length) p.set('words', spec.words.join(','))
  if (spec.label) p.set('label', spec.label)
  return p.toString()
}

/** Where a piece of advice leads: { to, label }, or null when there is nothing to open. */
export function adviceLink(action) {
  if (action?.type === 'lesson') return { to: `/learn/${action.lessonId}`, label: `Open lesson ${action.lessonId}` }
  if (action?.type === 'practice') return { to: `/practice?${specToParams(action.spec)}`, label: action.label ?? 'Start drill' }
  return action?.to ? { to: action.to, label: action.label ?? 'Open' } : null
}
