import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { specToParams } from '../training/practiceSpec.js'
import { Badge, Button, Card, CountUp, Notice, SectionTitle, Stat } from './ui.jsx'
import { cx } from '../lib/cx.js'
import { isTouchOnly, shareLink } from '../lib/device.js'
import { raceToParams } from '../training/race.js'
import { lostTimeAdvice } from '../eye/advice.js'
import { downloadShareCard } from '../lib/shareCard.js'
import { codeLabel } from '../training/keyboard.js'
import { TRACKING_STATUS } from '../eye/tally.js'
import { mean } from '../engine/stats.js'

/**
 * Speed per second. With `peeks` (keyboard looks, ms from the first keystroke) and the run length,
 * each look is drawn as a band, so you can see what happened to your speed while your eyes were down.
 */
export function Sparkline({ series, raw = null, height = 80, label = 'WPM per second', peeks = null, durationMs = 0 }) {
  if (!series || series.length < 2) return null
  const w = 600
  const all = [...series, ...(raw ?? [])]
  // pad the range so a steady run sits mid-chart instead of on the top edge
  const hi = Math.max(10, ...all) * 1.12
  const lo = Math.max(0, Math.min(...all) * 0.7)
  const x = (i) => (i / (series.length - 1)) * w
  const y = (v) => height - 6 - ((v - lo) / (hi - lo || 1)) * (height - 12)
  const path = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const bands = (peeks ?? []).filter((p) => durationMs > 0 && p.startMs >= 0 && p.startMs < durationMs)
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="h-24 w-full" role="img" aria-label={`${label}: from ${series[0]} to ${series[series.length - 1]}, peak ${Math.max(...series)}`} preserveAspectRatio="none">
      {bands.map((p, i) => (
        <rect key={i} x={(p.startMs / durationMs) * w} y={0} width={Math.max(5, (p.durationMs / durationMs) * w)} height={height} fill="var(--warn)" opacity="0.28">
          <title>{`Looked at the keyboard for ${(p.durationMs / 1000).toFixed(1)} s, ${(p.startMs / 1000).toFixed(0)} s into the run`}</title>
        </rect>
      ))}
      {raw && <path d={path(raw)} fill="none" stroke="var(--n-700)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
      <path className="draw-line" pathLength="1" d={path(series)} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** The words that cost the most time, with a one-click drill that repeats them. */
function SlowWords({ slow }) {
  const navigate = useNavigate()
  const drill = () => {
    navigate(`/practice?${specToParams({ kind: 'words', words: slow.words.map((w) => w.word), label: 'Your slowest words' })}`)
  }
  return (
    <div className="mt-10">
      <SectionTitle aside={`your typical word takes about ${slow.typicalPerLetter} ms per letter`}>Slowest words</SectionTitle>
      <ul className="flex flex-wrap gap-2">
        {slow.words.map((w) => (
          <li key={w.word} className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm" title={`${w.ms} ms in total${w.corrected ? ', with a correction' : ''}`}>
            <span className="font-serif text-base text-zinc-100">{w.word}</span>
            <span className="ml-2 tabular-nums text-zinc-500">{w.ratio}× slower{w.corrected ? ' · corrected' : ''}</span>
          </li>
        ))}
      </ul>
      <Button className="mt-3" size="sm" variant="secondary" onClick={drill}>Drill these words</Button>
    </div>
  )
}

/** Copies (or on phones, shares) a link to the same text with this result as the pace to beat. */
function ChallengeFriend({ race, result }) {
  const [msg, setMsg] = useState(null)
  const url = `${window.location.origin}/race?${raceToParams(race, result)}`
  const send = async () => {
    const r = await shareLink({ url, text: `I typed ${Math.round(result.wpm)} wpm. Same text, your turn:` })
    setMsg(r === 'copied' ? 'copied' : r === 'failed' ? 'failed' : null)
  }
  return (
    <>
      <Button variant="secondary" onClick={send} title="Same text, against your pace">Challenge a friend</Button>
      {msg === 'copied' && <p role="status" className="order-last w-full text-sm text-emerald-400">Link copied. Whoever opens it types the same text, racing your pace.</p>}
      {msg === 'failed' && <label className="order-last w-full text-sm text-zinc-400">Copy this link:<input readOnly value={url} onFocus={(e) => e.target.select()} className="mt-1 w-full rounded-lg bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-200" /></label>}
    </>
  )
}

export function EyeSummary({ tracking, history = [] }) {
  const t = tracking
  if (!t) return null
  const pct = (v) => `${Math.round(v * 100)}%`
  const fmtS = (ms) => `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s`
  const prior = history.filter((s) => s.tracking?.status === TRACKING_STATUS.MEASURED && s.tracking.discipline != null).slice(-5)

  if (t.status === TRACKING_STATUS.DISABLED) {
    return <Notice tone="info" title="Eye tracking was off">Keyboard-looking was not measured for this run. <Link className="underline" to="/setup#eye">Turn it on</Link> if you want coaching on looking down.</Notice>
  }
  if (t.status === TRACKING_STATUS.UNCALIBRATED) {
    return <Notice tone="warn" title="Eye tracking is not calibrated">Nothing was measured. <Link className="underline" to="/setup#eye">Calibrate</Link> (under a minute).</Notice>
  }
  if (t.status === TRACKING_STATUS.UNAVAILABLE) {
    return <Notice tone="warn" title="Eye tracking was unavailable for most of this run">Only {pct(t.coverage ?? 0)} of the run could be measured (camera or face not visible), so no visual-discipline score is given. This is not counted as good or bad discipline.{lostTimeAdvice(t, 0.05) && <span className="mt-1 block">{lostTimeAdvice(t, 0.05).text}</span>}</Notice>
  }
  const advice = lostTimeAdvice(t)
  const tip = advice && <p className="mt-3 rounded-lg bg-zinc-800 px-3 py-2 text-sm text-zinc-300"><strong className="font-medium text-zinc-100">About {Math.round(advice.share * 100)}% of the run was hard to read.</strong> {advice.text}</p>
  const rows = (
    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
      <div><dt className="text-zinc-500">Looked at keyboard</dt><dd className="tabular-nums text-zinc-200">{t.peeks}× {t.peeks ? `· avg ${fmtS(t.avgPeekMs)}` : ''}</dd></div>
      {t.longestEyesUpMs != null && <div><dt className="text-zinc-500">Longest eyes-up stretch</dt><dd className="tabular-nums text-zinc-200">{fmtS(t.longestEyesUpMs)}</dd></div>}
      <div><dt className="text-zinc-500">Brief glances</dt><dd className="tabular-nums text-zinc-200">{t.glances}</dd></div>
      <div><dt className="text-zinc-500">Looking away</dt><dd className="tabular-nums text-zinc-200">{fmtS(t.awayMs)}</dd></div>
      <div><dt className="text-zinc-500">Tracked</dt><dd className="tabular-nums text-zinc-200">{pct(t.coverage)} of run</dd></div>
    </dl>
  )
  if (t.status === TRACKING_STATUS.PARTIAL) {
    return (
      <Card>
        <h3 className="font-medium text-white">Eye tracking: partial <Badge tone="warn">not scored</Badge></h3>
        <p className="mt-1 text-sm text-zinc-400">Only {pct(t.coverage)} of this run was measured, which is too little for a reliable score. Figures below cover just that portion.</p>
        {rows}
        {tip}
      </Card>
    )
  }
  const prevAvg = prior.length ? mean(prior.map((s) => s.tracking.discipline)) : null
  const delta = prevAvg != null ? t.discipline - prevAvg : null
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium text-white">Visual discipline</h3>
          <p className="mt-0.5 text-sm text-zinc-400">Share of tracked time your eyes were not on the keyboard.</p>
        </div>
        <p className="text-3xl font-semibold tabular-nums text-white">{t.discipline}%</p>
      </div>
      {delta != null && (
        <p className={cx('mt-2 text-sm', delta >= 1 ? 'text-emerald-400' : delta <= -1 ? 'text-[color:var(--warn)]' : 'text-zinc-400')}>
          {delta >= 1 ? `Up ${delta.toFixed(0)} points` : delta <= -1 ? `Down ${Math.abs(delta).toFixed(0)} points` : 'About the same'} compared with your last {prior.length} tracked session{prior.length === 1 ? '' : 's'}.
        </p>
      )}
      {rows}
      {tip}
      {t.uncertainMs > 0 && <p className="mt-2 text-xs text-zinc-500">{fmtS(t.uncertainMs)} was uncertain and {fmtS(t.unavailableMs)} unavailable; neither is counted as screen time.</p>}
    </Card>
  )
}

export default function Results({ result, lessonCheck, mistakeCodes, peekCodes, slow = null, layout, history, saveStatus, actions, title = 'result', headline = null, previousBest = null, race = null }) {
  const r = result
  const isBest = previousBest != null && r.wpm > previousBest && (r.accuracy ?? 0) >= 90
  return (
    <div className="page-enter mx-auto max-w-4xl" aria-live="polite">
      <p className="text-xs text-zinc-500">{title}</p>
      {headline && <h2 className="mb-6 mt-1 text-3xl font-medium text-white">{headline}</h2>}
      <div className="mt-2 grid gap-x-12 gap-y-8 md:grid-cols-[auto_1fr] md:items-end">
        <div className="flex gap-10 max-sm:gap-6">
          <div>
            <p className="text-sm text-zinc-500">words per minute</p>
            <p translate="no" className="font-serif text-8xl max-sm:text-7xl font-medium leading-none tabular-nums text-emerald-400"><CountUp value={Math.round(r.wpm)} /></p>
          </div>
          <div>
            <p className="text-sm text-zinc-500">accuracy</p>
            <p translate="no" className="font-serif text-8xl max-sm:text-7xl font-medium leading-none tabular-nums text-emerald-400">{r.accuracy == null ? '–' : <><CountUp value={Math.round(r.accuracy)} />%</>}</p>
          </div>
        </div>
        <div>
          <Sparkline series={r.wpmHistory} raw={r.rawHistory} peeks={r.tracking?.status === 'measured' || r.tracking?.status === 'partial' ? r.tracking.peekTimes : null} durationMs={r.durationMs} />
          {r.tracking?.peekTimes?.length > 0 && (r.tracking.status === 'measured' || r.tracking.status === 'partial') && (
            <p className="mt-1 flex items-center gap-2 text-xs text-zinc-500"><span className="h-2.5 w-4 rounded-sm" style={{ background: 'var(--warn)', opacity: 0.45 }} />your eyes were on the keyboard ({r.tracking.peekTimes.length}×)</p>
          )}
        </div>
      </div>
      {isBest && <p className="mt-3 text-sm text-emerald-400">New best for this kind of run. Your previous best was {Math.round(previousBest)} wpm.</p>}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        {actions}
        {race && r.wpm >= 1 && <ChallengeFriend race={race} result={r} />}
        <Button variant="ghost" onClick={() => downloadShareCard({ ...r, headline }).catch(() => {})} title="Save this result as a picture">Save as image</Button>
        {saveStatus && <span className="ml-auto text-xs text-zinc-500">{saveStatus}</span>}
      </div>

      {lessonCheck && (
        <div className="mt-10">
          <SectionTitle>What this lesson asks for</SectionTitle>
          <ul className="space-y-1.5 text-sm">
            {lessonCheck.checks.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-3">
                <span className="text-zinc-300"><span className={cx('mr-2 font-mono', c.ok ? 'text-emerald-400' : 'text-[color:var(--bad)]')}>{c.ok ? '✓' : '×'}</span>{c.label}</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {c.actual == null ? '–' : typeof c.actual === 'number' ? Math.round(c.actual * 10) / 10 : c.actual}{c.unit}
                  <span className="text-zinc-500"> / {c.target}{c.unit}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3 md:grid-cols-6">
        <Stat label="raw" value={Math.round(r.rawWpm)} />
        <Stat label="consistency" value={r.consistency == null ? null : Math.round(r.consistency)} unit="%" />
        <Stat label="rollover" value={r.rollover ? Math.round((r.rollover.over / r.rollover.n) * 100) : null} unit="%" hint="keys pressed before the last one was up" />
        <Stat label="characters" value={`${r.chars.correctWord}/${r.chars.incorrect}/${r.chars.extra}/${r.chars.missed}`} hint="correct / wrong / extra / missed" />
        <Stat label="corrections" value={r.backspaces} />
        <Stat label="time" value={Math.round(r.durationMs / 100) / 10} unit="s" decimals={1} />
      </dl>

      {(mistakeCodes?.length > 0 || peekCodes?.length > 0) && (
        <div className="mt-10 grid gap-8 sm:grid-cols-2">
          {mistakeCodes?.length > 0 && (
            <div>
              <SectionTitle>Missed keys</SectionTitle>
              <p className="flex flex-wrap gap-2">{mistakeCodes.map((m) => <span key={m.code} className="rounded-md bg-zinc-900 px-2.5 py-1 font-mono text-sm text-zinc-200">{codeLabel(layout, m.code)} <span className="text-zinc-500">{m.err}/{m.n}</span></span>)}</p>
            </div>
          )}
          {peekCodes?.length > 0 && (
            <div>
              <SectionTitle aside="what you were typing when your eyes dropped">Keys you looked down for</SectionTitle>
              <p className="flex flex-wrap gap-2">{peekCodes.map((m) => <span key={m.code} className="rounded-md bg-zinc-900 px-2.5 py-1 font-mono text-sm text-zinc-200">{codeLabel(layout, m.code)} <span className="text-zinc-500">{m.n}×</span></span>)}</p>
            </div>
          )}
        </div>
      )}

      {slow?.words?.length > 0 && <SlowWords slow={slow} />}

      {!(isTouchOnly() && r.tracking?.status === TRACKING_STATUS.DISABLED) && <div className="mt-10"><EyeSummary tracking={r.tracking} history={history} /></div>}
    </div>
  )
}

export { Button }
