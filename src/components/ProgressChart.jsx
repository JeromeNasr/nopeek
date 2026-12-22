import { useEffect, useMemo, useRef, useState } from 'react'
import { niceMax } from '../lib/chartScale.js'

const PAD = { top: 10, right: 40, bottom: 26, left: 36 }

/**
 * Small dependency-free line chart (SVG). Hover or touch shows the values of the nearest run.
 * @param {{data: Array<Record<string, any>>, lines: Array<{key:string,name:string,color:string,axis?:'left'|'right'}>, rightDomain?:number[], height?:number}} props
 */
export default function ProgressChart({ data, lines, rightDomain = [0, 100], height = 260 }) {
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

  const hasRight = lines.some((l) => l.axis === 'right')
  const geo = useMemo(() => {
    const left = lines.filter((l) => l.axis !== 'right')
    const leftMax = niceMax(Math.max(0, ...data.flatMap((d) => left.map((l) => d[l.key] ?? 0))))
    const w = width - PAD.left - (hasRight ? PAD.right : 12)
    const h = height - PAD.top - PAD.bottom
    const x = (i) => PAD.left + (data.length < 2 ? w / 2 : (i / (data.length - 1)) * w)
    const yOf = (l, v) => {
      const [lo, hi] = l.axis === 'right' ? rightDomain : [0, leftMax]
      return PAD.top + h - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * h
    }
    const paths = lines.map((l) => {
      let d = ''
      let pen = false
      data.forEach((row, i) => {
        const v = row[l.key]
        if (v == null || Number.isNaN(v)) return
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${yOf(l, v).toFixed(1)}`
        pen = true
      })
      return d
    })
    return { leftMax, w, h, x, yOf, paths }
  }, [data, lines, rightDomain, width, height, hasRight])

  const ticks = [0, 0.5, 1]
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.floor(geo.w / 70)))

  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    const i = data.length < 2 ? 0 : Math.round(((px - PAD.left) / geo.w) * (data.length - 1))
    setHover(Math.min(data.length - 1, Math.max(0, i)))
  }
  const row = hover != null ? data[hover] : null
  const last = data[data.length - 1]

  return (
    <div ref={box} className="relative w-full" style={{ height }}>
      <svg width={width} height={height} role="img" aria-label={`Line chart of ${lines.map((l) => l.name).join(' and ')} over ${data.length} runs. Latest: ${lines.map((l) => `${l.name} ${last?.[l.key] ?? 'n/a'}`).join(', ')}.`}
        onPointerMove={move} onPointerLeave={() => setHover(null)} className="touch-pan-y select-none">
        {ticks.map((t) => {
          const y = PAD.top + geo.h * (1 - t)
          return (
            <g key={t}>
              <line x1={PAD.left} x2={PAD.left + geo.w} y1={y} y2={y} stroke="var(--n-800)" strokeDasharray={t === 0 ? undefined : '3 4'} />
              <text x={PAD.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="var(--n-500)">{Math.round(geo.leftMax * t)}</text>
              {hasRight && <text x={PAD.left + geo.w + 8} y={y + 4} fontSize="11" fill="var(--n-500)">{Math.round(rightDomain[0] + (rightDomain[1] - rightDomain[0]) * t)}</text>}
            </g>
          )
        })}
        {data.map((d, i) => (i % labelEvery === 0 ? <text key={i} x={geo.x(i)} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--n-500)">{d.label}</text> : null))}
        {lines.map((l, k) => <path key={l.key} d={geo.paths[k]} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
        {data.length < 40 && lines.map((l) => data.map((d, i) => (d[l.key] == null ? null : <circle key={`${l.key}${i}`} cx={geo.x(i)} cy={geo.yOf(l, d[l.key])} r={hover === i ? 4.5 : 2.5} fill={hover === i ? l.color : 'var(--n-900)'} stroke={l.color} strokeWidth="1.5" />)))}
        {hover != null && <line x1={geo.x(hover)} x2={geo.x(hover)} y1={PAD.top} y2={PAD.top + geo.h} stroke="var(--n-600)" />}
      </svg>
      {row && (
        <div className="pointer-events-none absolute top-1 rounded-lg bg-zinc-800 px-3 py-2 text-xs text-zinc-200" style={{ left: Math.min(Math.max(geo.x(hover) + 10, 4), width - 150) }}>
          <p className="mb-1 text-zinc-400">{row.label}</p>
          {lines.map((l) => <p key={l.key} className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: l.color }} />{l.name} <strong className="ml-auto pl-3 tabular-nums">{row[l.key] ?? '–'}</strong></p>)}
        </div>
      )}
      <ul className="mt-1 flex justify-center gap-4 text-xs text-zinc-400">
        {lines.map((l) => <li key={l.key} className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: l.color }} />{l.name}</li>)}
      </ul>
    </div>
  )
}
