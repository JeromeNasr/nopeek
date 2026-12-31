import { useMemo } from 'react'
import KeyHeatmap from '../../components/KeyHeatmap.jsx'
import { Button, EmptyState } from '../../components/ui.jsx'
import { mean, median } from '../../engine/stats.js'
import { r1 } from '../../lib/format.js'
import { rolloverShare } from '../../training/analysis.js'
import { FINGERS, FINGER_ORDER, codeLabel, codeToChar } from '../../training/keyboard.js'
import { specToParams } from '../../training/practiceSpec.js'
import { Panel, Table } from './parts.jsx'

const SLIPS = { key: 'wrong key', skip: 'letter left out', swap: 'two letters swapped', double: 'key pressed twice' }
/** How the mistakes happened, most common first. */
function SlipLine({ slips }) {
  const total = Object.values(slips).reduce((a, b) => a + b, 0)
  if (total < 20) return null
  const parts = Object.entries(slips).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${SLIPS[k]} ${Math.round((n / total) * 100)}%`)
  return <p className="mt-4 text-sm text-zinc-400">How your mistakes happen: <span className="text-zinc-200">{parts.join(', ')}</span></p>
}

export default function Keys({ sessions, rec, profile }) {
  const { weak: w, agg } = rec
  const { layout } = profile
  const rhythm = useMemo(() => {
    const last = sessions.slice(-15).map((s) => s.analysis)
    const rs = last.map((a) => a?.rhythm).filter((r) => r?.enough)
    if (rs.length < 2) return null
    const scores = rs.map((r) => r.keyConsistency).filter((v) => v != null)
    return {
      gap: median(rs.map((r) => r.medianMs)),
      score: scores.length ? mean(scores) : null,
      pauses: mean(rs.map((r) => r.longPauses ?? 0)),
      rollover: rolloverShare(last),
    }
  }, [sessions])

  if (!w?.enoughData) {
    return (
      <EmptyState title="A few more runs first" action={<Button to="/">Take a test</Button>}>
        Your keyboard map and your hardest keys appear after about 150 key presses. So far there are {w?.totalPresses ?? 0}.
      </EmptyState>
    )
  }

  const name = (code) => codeLabel(layout, code)
  const drillKeys = (list) => {
    const chars = list.map((k) => codeToChar(layout, k.code, false)).filter(Boolean)
    return chars.length ? `/practice?${specToParams({ kind: 'keys', chars })}` : null
  }
  const missed = w.keys.slice(0, 8)
  const slow = w.slowKeys.slice(0, 8)
  const pairs = w.bigrams.slice(0, 8)
  const fingers = FINGER_ORDER.filter((f) => w.fingerStats?.[f]?.n >= 20)
  return (
    <>
      <KeyHeatmap agg={agg} profile={profile} />
      <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="grid grid-cols-1 gap-4">
          <Panel title="Keys you miss" note="Missed clearly more often than your other keys." drill={drillKeys(missed.slice(0, 4))} empty={!missed.length && 'No key stands out.'}>
            <Table head={['Key', 'Missed', 'Presses', 'Finger']} rows={missed.map((k) => [name(k.code), `${Math.round(k.rate * 100)}%`, k.n, FINGERS[k.finger]?.label ?? '–'])} />
            <SlipLine slips={agg.slips} />
          </Panel>
          <Panel title="Hard letter pairs" note="Slower or missed more often than their letters explain." drill={pairs.length ? `/practice?${specToParams({ kind: 'bigrams', grams: pairs.slice(0, 5).map((b) => b.gram) })}` : null} empty={!pairs.length && 'No pair stands out.'}>
            <Table head={['Pair', 'Missed', 'Speed', '']} rows={pairs.map((b) => [b.gram, `${b.err} of ${b.n}`, b.slowRatio >= 1.2 ? `${b.slowRatio.toFixed(1)}× slower` : 'as usual', b.sameFinger ? 'same finger' : ''])} />
          </Panel>
          <Panel title="By finger" note="Grouped by the finger that should press each key. Browsers cannot see which finger really did." empty={!fingers.length && 'Not enough presses yet.'}>
            <Table head={['Finger', 'Missed', 'Presses', 'Time to press']} rows={fingers.map((f) => { const s = w.fingerStats[f]; return [FINGERS[f].label, `${Math.round((s.err / s.n) * 100)}%`, s.n, s.k ? `${Math.round(s.ms / s.k)} ms` : '–'] })} />
          </Panel>
        </div>
        <div className="grid grid-cols-1 gap-4">
          <Panel title="Keys you search for" note="Hit correctly, but clearly later than your other keys." drill={drillKeys(slow.slice(0, 4))} empty={!slow.length && 'No key stands out.'}>
            <Table head={['Key', 'Time to press', 'Compared with usual']} rows={slow.map((k) => [name(k.code), `${Math.round(k.meanMs)} ms`, `${k.ratio.toFixed(1)}×`])} />
          </Panel>
          <Panel title="Mix-ups" note="Pressing one key when you meant another." empty={!w.confusions.length && 'No mix-up happened three times.'}>
            <Table head={['Meant', 'Pressed', 'Times', '']} rows={w.confusions.slice(0, 6).map((c) => [name(c.expected), name(c.typed), c.n, c.adjacent ? '' : 'far apart'])} />
          </Panel>
          <Panel title="Rhythm" note="How evenly you press the keys, over your last 15 runs." empty={!rhythm && 'Needs two longer runs.'}>
            {rhythm && (
              <>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-5 text-sm">
                  <div><dt className="text-zinc-500">Between two keys</dt><dd className="text-xl tabular-nums text-white">{Math.round(rhythm.gap)} ms</dd></div>
                  {rhythm.score != null && <div><dt className="text-zinc-500">Rhythm score</dt><dd className="text-xl tabular-nums text-white">{Math.round(rhythm.score)} of 100</dd></div>}
                  <div><dt className="text-zinc-500">Long pauses per run</dt><dd className="text-xl tabular-nums text-white">{r1(rhythm.pauses)}</dd></div>
                  {rhythm.rollover != null && <div><dt className="text-zinc-500">Overlapping presses</dt><dd className="text-xl tabular-nums text-white">{Math.round(rhythm.rollover * 100)}%</dd></div>}
                </dl>
                {rhythm.rollover != null && <p className="mt-4 text-xs text-zinc-500">Overlapping means the next key goes down before the last one is up. In <a className="underline" href="https://userinterfaces.aalto.fi/136Mkeystrokes/" target="_blank" rel="noreferrer">a study of 136 million keystrokes</a> the fastest typists did it for 40–70% of their keys.</p>}
              </>
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}
