// Page files are downloaded when they are needed. Two things can go wrong with that: the tab was opened before
// an update and the file no longer exists, or the connection dropped.

const KEY = 'touchtype.reloadedForUpdate'
export const RELOAD_GAP_MS = 60_000

/** True for the errors browsers give when a page file cannot be downloaded. */
export const isDownloadError = (error) => /dynamically imported module|importing a module script|module script failed/i.test(String(error?.message ?? error))

/** True if the page may be reloaded now: at most once a minute, so a file that is really missing cannot cause a loop. */
export function mayReload(store, now = Date.now()) {
  try {
    if (now - Number(store.getItem(KEY) ?? 0) < RELOAD_GAP_MS) return false
    store.setItem(KEY, String(now))
    return true
  } catch {
    return false // without storage there is no way to tell a loop from a first try
  }
}

/** Loads a page someone opened. If its file is gone, reloads to get the current version. */
export async function openPage(load) {
  try {
    return await load()
  } catch (error) {
    if (!isDownloadError(error) || !navigator.onLine || !mayReload(window.sessionStorage)) throw error
    window.location.reload()
    return new Promise(() => {}) // keep the loading state until the reload happens
  }
}

/** Downloads a page file ahead of time. A failure does not matter yet, and must never disturb someone who is typing. */
export const preload = (load) => { load().catch(() => {}) }
