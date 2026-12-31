import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import ProgressChart from '../../components/ProgressChart.jsx'
import { Button, Card, EmptyState, Stat } from '../../components/ui.jsx'
import { fmtDate, r1 } from '../../lib/format.js'
import { count } from '../../training/dashboard.js'
import { codeLabel, codeToChar } from '../../training/keyboard.js'
import { specToParams } from '../../training/practiceSpec.js'
import { runLabel } from '../../training/records.js'
import { Panel, Table } from './parts.jsx'

const PANELS = [{ key: 'screen', name: 'Eyes on the screen, % of the tracked time', unit: '%', max: 100, height: 170 }]
const LEFT_OUT = [['partial', 'only partly in view'], ['unavailable', 'where the camera lost you'], ['uncalibrated', 'without calibration'], ['disabled', 'with eye tracking off']]

export default function Eyes({ sessions, rec, summary, profile }) {
  const e = summary.eye
  const data = useMemo(() => sessions.filter((s) => s.tracking?.status === 'measured' && s.tracking.discipline != null).slice(-60).map((s) => ({
    day: fmtDate(s.created_at), label: runLabel(s), screen: r1(s.tracking.discipline),
  })), [sessions])

  if (e.measuredSessions === 0) {
    return (
      <EmptyState title="Find out how often you look down" action={<Button to="/setup#eye">Set up eye tracking</Button>}>
        Your webcam can tell when your eyes drop to the keyboard, and which keys make them. It takes about a minute to set up, and no picture ever leaves this device.
      </EmptyState>
    )
  }
  const triggers = (rec.triggers ?? []).slice(0, 8)
  const chars = triggers.slice(0, 4).map((k) => codeToChar(profile.layout, k.code, false)).filter(Boolean)
  const left = LEFT_OUT.filter(([k]) => e.status[k] > 0).map(([k, why]) => `${e.status[k]} ${why}`)
  return (
    <>
      <p className="max-w-3xl font-serif text-3xl leading-snug text-white">Your eyes stay on the screen {r1(e.avgDiscipline)}% of the time.</p>
      <p className="mt-2 text-zinc-400">
        Average of your last {count(Math.min(10, e.measuredSessions), 'tracked run')}.
        {e.trend ? ` That is ${r1(Math.abs(e.trend))} points ${e.trend > 0 ? 'better' : 'worse'} than in your older ones.` : ''}
      </p>
      {data.length >= 3 && <Card className="mt-8"><ProgressChart data={data} panels={PANELS} /></Card>}
      <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Panel title="Keys you look down for" note="Typed at the moment your eyes dropped, more often than their share of the text explains." drill={chars.length ? `/practice?${specToParams({ kind: 'keys', chars, label: 'Keys you look for' })}` : null}
          empty={!triggers.length && 'No key stands out yet.'}>
          <Table head={['Key', 'Looks', 'Compared with its share']} rows={triggers.map((k) => [codeLabel(profile.layout, k.code), k.looks, `${k.lift.toFixed(1)}×`])} />
        </Panel>
        <Panel title="Your looks">
          <div className="grid grid-cols-3 gap-4">
            <Stat label="Per minute" value={r1(e.avgPeeksPerMin)} />
            <Stat label="Average length" value={e.avgPeekMs == null ? null : r1(e.avgPeekMs / 1000)} unit=" s" />
            <Stat label="Time measured" value={e.avgCoverage == null ? null : Math.round(e.avgCoverage * 100)} unit="%" />
          </div>
          <p className="mt-5 text-sm text-zinc-500">
            Only runs that the camera could follow count here.{left.length ? ` Left out: ${left.join(', ')}.` : ''} <Link className="underline" to="/setup#eye">Eye tracking settings</Link>
          </p>
        </Panel>
      </div>
    </>
  )
}
