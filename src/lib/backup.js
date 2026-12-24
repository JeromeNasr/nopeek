// Back up and restore everything TouchType keeps in this browser (sessions, settings, calibration numbers).
// The file is plain JSON: no images, no account data.

const PREFIX = 'touchtype.'
const MAX_BYTES = 8 * 1024 * 1024

/** Build the backup object from a storage-like object (defaults to localStorage). */
export function createBackup(storage = localStorage, now = new Date()) {
  const data = {}
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i)
    if (k?.startsWith(PREFIX)) data[k] = storage.getItem(k)
  }
  return { app: 'touchtype', version: 1, exportedAt: now.toISOString(), data }
}

/** Check a parsed backup. Returns { ok, error?, keys? }. Only touchtype.* string values are accepted. */
export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object' || obj.app !== 'touchtype' || obj.version !== 1 || typeof obj.data !== 'object' || obj.data === null) {
    return { ok: false, error: 'This is not a TouchType backup file.' }
  }
  const keys = Object.keys(obj.data)
  if (keys.length === 0) return { ok: false, error: 'The backup is empty.' }
  let bytes = 0
  for (const k of keys) {
    const v = obj.data[k]
    if (!k.startsWith(PREFIX) || typeof v !== 'string') return { ok: false, error: 'The backup contains unexpected entries and was not restored.' }
    bytes += k.length + v.length
    try {
      JSON.parse(v)
    } catch {
      return { ok: false, error: 'The backup is damaged (an entry is not valid) and was not restored.' }
    }
  }
  if (bytes > MAX_BYTES) return { ok: false, error: 'The backup is too large.' }
  return { ok: true, keys }
}

/** Parse text and restore it into storage. Existing touchtype.* entries are replaced. */
export function restoreBackup(text, storage = localStorage) {
  let obj
  try {
    obj = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' }
  }
  const v = validateBackup(obj)
  if (!v.ok) return v
  const clear = () => {
    for (let i = storage.length - 1; i >= 0; i--) {
      const k = storage.key(i)
      if (k?.startsWith(PREFIX)) storage.removeItem(k)
    }
  }
  const before = createBackup(storage).data
  try {
    clear()
    for (const k of v.keys) storage.setItem(k, obj.data[k])
  } catch {
    // no room for the backup: put everything back exactly as it was
    clear()
    for (const [k, value] of Object.entries(before)) storage.setItem(k, value)
    return { ok: false, error: 'There is not enough storage in this browser for that backup. Nothing was changed.' }
  }
  return { ok: true, count: v.keys.length }
}

export function downloadBackup() {
  const blob = new Blob([JSON.stringify(createBackup())], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `touchtype-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
