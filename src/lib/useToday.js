import { useSyncExternalStore } from 'react'
import { resultOnScreen, runInProgress } from '../engine/activeRun.js'
import { dayKey } from '../training/daily.js'

// Today's date as YYYY-MM-DD, also in a tab that stays open overnight. The date never changes in the middle
// of a run, and midnight alone does not clear a result someone is reading; coming back to the tab does.
let key = dayKey()
const listeners = new Set()
let timer = null

function check(returned) {
  const now = dayKey()
  if (now === key || runInProgress() || (!returned && resultOnScreen())) return
  key = now
  for (const l of listeners) l()
}
const onReturn = () => { if (!document.hidden) check(true) }

function subscribe(cb) {
  listeners.add(cb)
  if (listeners.size === 1) {
    timer = setInterval(() => check(false), 30000)
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
  }
  check(false)
  return () => {
    listeners.delete(cb)
    if (listeners.size) return
    clearInterval(timer)
    window.removeEventListener('focus', onReturn)
    document.removeEventListener('visibilitychange', onReturn)
  }
}

export const useToday = () => useSyncExternalStore(subscribe, () => key, () => key)
