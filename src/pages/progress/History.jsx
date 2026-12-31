import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card } from '../../components/ui.jsx'
import { SITE } from '../../lib/site.js'
import { fmtDate, r1 } from '../../lib/format.js'
import { LESSON_BY_ID, localizeLesson } from '../../training/lessons.js'
import { noPeekBest, personalBests, runLabel } from '../../training/records.js'
import { Panel, Table } from './parts.jsx'

const PAGE = 20
const fmtTime = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const eyes = (t) => (t?.status === 'measured' ? `${Math.round(t.discipline)}% on screen` : '–')

export default function History({ sessions, profile }) {
  const [shown, setShown] = useState(PAGE)
  const bests = useMemo(() => personalBests(sessions), [sessions])
  const npBest = useMemo(() => noPeekBest(sessions), [sessions])
  const lessons = useMemo(() => {
    const by = {}
    for (const s of sessions) if (s.lesson_id) (by[s.lesson_id] ??= []).push(s)
    return Object.entries(by).map(([id, list]) => {
      const best = list.reduce((a, b) => (b.wpm > a.wpm ? b : a))
      const title = LESSON_BY_ID[id] ? localizeLesson(LESSON_BY_ID[id], profile.layout).title : ''
      return [`${id} ${title}`, list.length, `${Math.round(list[0].wpm)} → ${Math.round(best.wpm)}`, list.some((s) => s.passed) ? <Badge key="p" tone="good">Passed</Badge> : <Badge key="n">In progress</Badge>]
    })
  }, [sessions, profile.layout])
  const runs = useMemo(() => [...sessions].reverse(), [sessions])
  return (
    <>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Panel title="Personal bests" note={`Fastest run of each kind with at least 90% accuracy.${npBest != null ? ` Longest no-peek run: ${npBest} words.` : ''}`} empty={!bests.length && 'Finish a test to set your first best.'}>
          <Table head={['Test', 'WPM', 'Accuracy', 'When']} rows={bests.map((b) => [b.label, Math.round(b.wpm), `${r1(b.accuracy)}%`, fmtDate(b.at)])} />
        </Panel>
        <Panel title="Lessons" note="Speed of your first and your best try." empty={!lessons.length && <>None yet. <Link className="underline" to="/learn">Open the lessons</Link></>}>
          <Table head={['Lesson', 'Tries', 'WPM', '']} rows={lessons} />
        </Panel>
      </div>
      <Card className="mt-4">
        <h2 className="mb-3 text-lg font-semibold text-white">All runs</h2>
        <Table head={['When', 'What', 'WPM', 'Accuracy', 'Consistency', 'Eyes', 'Length']} wide={['Consistency', 'Eyes', 'Length']}
          rows={runs.slice(0, shown).map((s) => [fmtTime(s.created_at), runLabel(s), Math.round(s.wpm), `${r1(s.accuracy)}%`, s.consistency == null ? '–' : Math.round(s.consistency), eyes(s.tracking), `${Math.round(s.duration_seconds)} s`])} />
        {runs.length > shown && <Button className="mt-4" size="sm" variant="secondary" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, runs.length - shown)} more</Button>}
      </Card>
      {!SITE.accounts && <p className="mt-4 text-sm text-zinc-500">Your history is stored in this browser only. <Link className="underline" to="/setup#privacy">Download a backup</Link> before you clear its data or change computers.</p>}
    </>
  )
}
