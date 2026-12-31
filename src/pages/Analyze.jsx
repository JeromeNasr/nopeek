import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import PracticeCalendar from '../components/PracticeCalendar.jsx'
import ProgressChart from '../components/ProgressChart.jsx'
import { Button, Card, EmptyState, Notice, PageHeader, Spinner, ViewLinks } from '../components/ui.jsx'
import { useTraining } from '../data/trainingContext.js'
import { isTouchOnly } from '../lib/device.js'
import { fmtDate, r1 } from '../lib/format.js'
import { SITE } from '../lib/site.js'
import { count, headline, narrative, summarizeHistory } from '../training/dashboard.js'
import { adviceLink } from '../training/practiceSpec.js'
import { everydayRuns, runLabel } from '../training/records.js'
import Eyes from './progress/Eyes.jsx'
import History from './progress/History.jsx'
import Keys from './progress/Keys.jsx'

const VIEWS = [{ id: 'overview', label: 'Overview' }, { id: 'keys', label: 'Keys' }, { id: 'eyes', label: 'Eyes' }, { id: 'history', label: 'History' }]
const PANELS = [{ key: 'wpm', name: 'Speed, words per minute', height: 190 }, { key: 'accuracy', name: 'Accuracy, %', unit: '%', max: 100, height: 90 }]

function Points({ title, items, empty, recs }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-white">{title}</h2>
      {items.length === 0 ? <p className="text-sm text-zinc-500">{empty}</p> : (
        <ul className="space-y-3">
          {items.map((i) => {
            const drill = adviceLink(recs?.find((r) => r.id === i.rec)?.action)
            return (
              <li key={i.text} className="flex items-baseline justify-between gap-4 text-sm">
                <span>
                  <span className="block text-zinc-100">{i.text}</span>
                  <span className="text-zinc-500">{i.evidence}</span>
                </span>
                {drill && <Link className="shrink-0 text-emerald-400 underline underline-offset-4" to={drill.to} aria-label={`${drill.label}: ${i.text}`}>Drill</Link>}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function Overview({ sessions, profile, rec, summary }) {
  const { lead, more } = headline(summary)
  const story = useMemo(() => narrative(summary, rec, profile), [summary, rec, profile])
  const { runs, word } = useMemo(() => everydayRuns(sessions), [sessions])
  const data = useMemo(() => runs.slice(-60).map((s) => ({ day: fmtDate(s.created_at), label: runLabel(s), wpm: r1(s.wpm), accuracy: r1(s.accuracy) })), [runs])
  const next = rec.recs[0]
  const link = adviceLink(next?.action)
  const wait = 'Three runs are needed before anything can be said here.'
  return (
    <>
      <p className="max-w-3xl font-serif text-3xl leading-snug text-white">{lead}</p>
      <p className="mt-2 max-w-3xl text-zinc-400">{more}</p>

      {data.length >= 3 && (
        <Card className="mt-8">
          <ProgressChart data={data} panels={PANELS} />
          <p className="mt-2 text-xs text-zinc-500">
            Each dot is one {word}, the line is the average of up to ten.{runs.length > data.length ? ` These are your last ${data.length}.` : ''}
            {word === 'test' && runs.length < sessions.length ? ' Lessons, drills, code and daily challenges are left out: they are harder on purpose.' : ''}
          </p>
        </Card>
      )}

      {link && (
        <section aria-labelledby="next-h" className="mt-10">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 id="next-h" className="text-lg font-semibold text-white">Do this next</h2>
            {rec.recs.length > 1 && <Link className="text-sm text-zinc-400 underline hover:text-zinc-200" to="/improve">{rec.recs.length - 1} more from your coach</Link>}
          </div>
          <Card className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
            <div className="min-w-0 flex-1 basis-80">
              <p className="font-medium text-white">{next.title}</p>
              <p className="mt-1 text-sm text-zinc-400">{next.reason}</p>
            </div>
            <Button to={link.to}>{link.label}</Button>
          </Card>
        </section>
      )}

      <div className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-2">
        <Points title="Going well" items={story.good} empty={story.insufficient ? wait : 'Nothing stands out yet. Keep going.'} />
        <Points title="Needs work" items={story.bad} recs={rec.recs} empty={story.insufficient ? wait : 'No clear weakness right now.'} />
      </div>

      <div className="mt-10"><PracticeCalendar sessions={sessions} streak={summary.streak} /></div>
    </>
  )
}

/** Accounts are off in the public version; these only show when they are on. */
function AccountNotices({ t }) {
  const [state, setState] = useState(null)
  if (!SITE.accounts) return null
  const add = async () => {
    setState('working')
    const r = await t.claim()
    setState(`${r.uploaded} added${r.failed ? `, ${r.failed} failed` : ''}.`)
  }
  return (
    <div className="mb-6 space-y-3 empty:hidden">
      {t.cloudError && <Notice tone="warn" title="Could not load your cloud history">{t.cloudError}. Showing the runs saved on this device.</Notice>}
      {t.signedIn && t.pendingLocal > 0 && (
        <Notice tone="info" title={`${count(t.pendingLocal, 'run')} on this device ${t.pendingLocal === 1 ? 'is' : 'are'} not in your account`}>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" disabled={state === 'working'} onClick={add}>Add to my account</Button>
            {state && state !== 'working' && <span>{state}</span>}
          </div>
        </Notice>
      )}
      {!t.signedIn && <Notice tone="info">Your history lives only on this device. <Link className="underline" to="/login">Sign in</Link> to keep it across devices.</Notice>}
    </div>
  )
}

export default function Analyze() {
  const t = useTraining()
  const { sessions, profile, rec, loading } = t
  const [params] = useSearchParams()
  const summary = useMemo(() => summarizeHistory(sessions), [sessions])

  if (loading) return <div className="mx-auto max-w-5xl px-6 py-10"><Spinner label="Loading your progress…" /></div>
  if (sessions.length === 0) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-10">
        <PageHeader title="Progress" />
        <EmptyState title="Nothing typed yet" action={<div className="flex gap-3"><Button to="/">Take a test</Button><Button variant="secondary" to="/learn/1.1">Start lesson 1</Button></div>}>
          Your speed, your hardest keys and what to practise next appear here after your first run.
        </EmptyState>
      </div>
    )
  }

  const views = VIEWS.filter((v) => v.id !== 'eyes' || !isTouchOnly() || summary.eye.measuredSessions > 0)
  const view = views.find((v) => v.id === params.get('view'))?.id ?? 'overview'
  const View = { overview: Overview, keys: Keys, eyes: Eyes, history: History }[view]
  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader title="Progress">
        <ViewLinks label="Progress views" views={views} current={view} to={(id) => (id === 'overview' ? '/analyze' : `/analyze?view=${id}`)} />
      </PageHeader>
      <AccountNotices t={t} />
      <View sessions={sessions} profile={profile} rec={rec} summary={summary} />
    </div>
  )
}
