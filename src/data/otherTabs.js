// Several tabs share one storage. Each keeps a copy in memory, so a tab must hear when another one
// writes: otherwise it shows old results and later saves its old copy over the newer one.

/**
 * Calls `cb` when another tab changed the given touchtype.* entry. Returns a function that stops listening.
 * A page brought back by the browser's back button slept through any changes, so it checks as well.
 */
export function onOtherTab(key, cb) {
  if (typeof window === 'undefined') return () => {}
  const changed = (e) => { if (e.key === null || e.key === `touchtype.${key}`) cb() } // null: everything was cleared
  const back = (e) => { if (e.persisted) cb() }
  window.addEventListener('storage', changed)
  window.addEventListener('pageshow', back)
  return () => {
    window.removeEventListener('storage', changed)
    window.removeEventListener('pageshow', back)
  }
}
