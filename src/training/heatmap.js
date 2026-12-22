// Turns aggregated per-key statistics into 0..1 "heat" for the keyboard heatmap.
import { median } from '../engine/stats.js'

const clamp01 = (v) => Math.max(0, Math.min(1, v))

/**
 * @param {{keys: Record<string,{n:number,err:number,ms:number,k:number}>}} agg
 * @param {'errors'|'speed'} mode
 * @returns {{heat: Record<string,number>, notes: Record<string,string>, baseline: number|null}}
 *   heat: 0 = fine, 1 = worst; only keys with enough presses appear
 */
export function keyHeat(agg, mode = 'errors') {
  const heat = {}
  const notes = {}
  const keys = Object.entries(agg?.keys ?? {})
  if (mode === 'errors') {
    for (const [code, s] of keys) {
      if (s.n < 8) continue
      const rate = s.err / s.n
      heat[code] = clamp01(rate / 0.2) // 20 % mistakes or worse = fully hot
      notes[code] = `${Math.round(rate * 100)}% mistakes over ${s.n} presses`
    }
    return { heat, notes, baseline: null }
  }
  const means = keys.filter(([, s]) => s.k >= 5).map(([code, s]) => [code, s.ms / s.k, s.k])
  const base = means.length >= 5 ? median(means.map((m) => m[1])) : null
  if (base == null || base <= 0) return { heat, notes, baseline: null }
  for (const [code, m, k] of means) {
    const ratio = m / base
    heat[code] = clamp01((ratio - 1) / 0.8) // 1.8x slower than your typical key = fully hot
    notes[code] = `${Math.round(m)} ms per press (${ratio.toFixed(1)}× your typical key, ${k} samples)`
  }
  return { heat, notes, baseline: Math.round(base) }
}
