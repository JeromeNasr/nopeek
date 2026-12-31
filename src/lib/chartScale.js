// The numbers behind the charts: a tidy axis and a running average.

const SPANS = [10, 20, 30, 40, 60, 80, 100, 120, 160, 200, 300, 400, 600, 1000]

/**
 * The smallest tidy axis around the values: [low, high], with a whole number halfway.
 * It does not have to start at zero, so small gains stay visible; the labels say where it starts.
 */
export function niceRange(values, { min = 0, max = Infinity, span = 10 } = {}) {
  const real = values.filter((v) => Number.isFinite(v))
  const lo = real.length ? Math.min(...real) : min
  const hi = real.length ? Math.max(...real) : min
  let last = [min, min + span]
  for (const s of SPANS) {
    if (s < span) continue
    const step = s > 40 ? 10 : 5
    const from = Math.max(min, Math.min(max - s, Math.floor(lo / step) * step))
    last = [from, from + s]
    if (last[1] >= hi) return last
  }
  return last
}

/** Each value averaged with the ones before it, up to `n` together. Gaps stay gaps. */
export function runningAverage(values, n = 10) {
  const last = []
  return values.map((v) => {
    if (!Number.isFinite(v)) return null
    last.push(v)
    if (last.length > n) last.shift()
    return last.reduce((a, b) => a + b, 0) / last.length
  })
}
