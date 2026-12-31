import { useEffect, useMemo, useRef, useState } from 'react'
import { niceRange, runningAverage } from '../lib/chartScale.js'

const PAD = { left: 34, right: 42, bottom: 24 }
const HEAD = 30 // room for a panel's title
const GAP = 18
const WINDOW = 10

function layOut(data, panels, width) {
  const w = width - PAD.left - PAD.right
  const x = (i) => PAD.left + (data.length < 2 ? w / 2 : (i / (data.length - 1)) * w)
  const rows = []
  let top = 0
  for (const p of panels) {
    const values = data.map((d) => d[p.key])
    const average = runningAverage(values, WINDOW)
    const [lo, hi] = niceRange(values, { max: p.max })
    const h = p.height ?? 150
    const y0 = top + HEAD
    const y = (v) => y0 + h - ((v - lo) / (hi - lo)) * h
    const points = average.flatMap((v, i) => (v == null ? [] : [`${x(i).toFixed(1)} ${y(v).toFixed(1)}`]))
    rows.push({ ...p, values, average, lo, hi, y0, y, path: points.length ? `M${points.join('L')}` : '', end: average.findLastIndex((v) => v != null) })
    top = y0 + h + GAP
  }
  // a date only where a new day starts, and only if there is room for it
  const ticks = []
  let free = -Infinity
  data.forEach((d, i) => {
    if ((i > 0 && d.day === data[i - 1].day) || x(i) < free || x(i) > width - 30) return
    ticks.push(i)
    free = x(i) + 72
  })
  return { rows, height: top - GAP + PAD.bottom, x, ticks, w }
}

/**
 * Runs over time. Every measure has its own panel with its own scale; all share one time axis. A dot is one run, the line is the
 * average of up to ten runs. Hover or touch shows the numbers of the nearest run.
 * @param {{data: Array<{day:string, label:string} & Record<string, any>>, panels: Array<{key:string, name:string, unit?:string, height?:number, max?:number}>}} props
 */
export default function ProgressChart({ data, panels }) {
  const box = useRef(null)
  const [width, setWidth] = useState(640)
  const [hover, setHover] = useState(null)

  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { rows, height, x, ticks, w } = useMemo(() => layOut(data, panels, width), [data, panels, width])

  const move = (e) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    const i = data.length < 2 ? 0 : Math.round(((px - PAD.left) / w) * (data.length - 1))
    setHover(Math.min(data.length - 1, Math.max(0, i)))
  }
  const run = hover != null ? data[hover] : null
  const show = (v, unit) => (v == null ? '–' : `${Math.round(v * 10) / 10}${unit ?? ''}`)

  return (
    <div ref={box} className="relative w-full">
      <svg width={width} height={height} role="img" className="block touch-pan-y select-none" onPointerMove={move} onPointerLeave={() => setHover(null)}
        aria-label={rows.map((r) => `${r.name} over ${data.length} runs: now ${show(r.average[r.end], r.unit)} on average, at first ${show(r.values.find((v) => v != null), r.unit)}.`).join(' ')}>
        {rows.map((r) => (
          <g key={r.key}>
            <text x={0} y={r.y0 - 14} fontSize="13" fill="var(--n-200)">{r.name}</text>
            {[r.lo, (r.lo + r.hi) / 2, r.hi].map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={PAD.left + w} y1={r.y(v)} y2={r.y(v)} stroke="var(--n-800)" />
                <text x={PAD.left - 8} y={r.y(v) + 4} textAnchor="end" fontSize="11" fill="var(--n-500)">{v}</text>
              </g>
            ))}
            {r.values.map((v, i) => (v == null ? null : <circle key={i} cx={x(i)} cy={r.y(v)} r={hover === i ? 4.5 : 2.5} fill={hover === i ? 'var(--n-100)' : 'var(--n-500)'} />))}
            <path d={r.path} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {r.end >= 0 && <text x={x(r.end) + 8} y={r.y(r.average[r.end]) + 4} fontSize="13" fontWeight="600" fill="var(--n-100)">{r.max === 100 ? r.average[r.end].toFixed(1) : Math.round(r.average[r.end])}</text>}
          </g>
        ))}
        {ticks.map((i) => <text key={i} x={x(i)} y={height - 5} textAnchor={i === 0 ? 'start' : 'middle'} fontSize="11" fill="var(--n-500)">{data[i].day}</text>)}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={rows[0].y0} y2={height - PAD.bottom} stroke="var(--n-600)" />}
      </svg>
      {run && (
        <div className="pointer-events-none absolute top-0 rounded-lg bg-zinc-800 px-3 py-2 text-xs text-zinc-300" style={x(hover) > width / 2 ? { right: width - x(hover) + 12 } : { left: x(hover) + 12 }}>
          <p className="whitespace-nowrap">{run.day}, {run.label}</p>
          {panels.map((p) => <p key={p.key} className="flex justify-between gap-4 text-zinc-400">{p.name} <strong className="font-medium tabular-nums text-zinc-100">{show(run[p.key], p.unit)}</strong></p>)}
        </div>
      )}
    </div>
  )
}
