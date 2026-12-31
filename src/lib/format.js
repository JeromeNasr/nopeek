export const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
/** One decimal, without a trailing zero. */
export const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10)
