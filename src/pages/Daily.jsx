import { useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import SessionRunner from '../components/SessionRunner.jsx'
import { Badge } from '../components/ui.jsx'
import { useToday } from '../lib/useToday.js'
import { useTraining } from '../data/trainingContext.js'
import { dailyChallenge, dailyMode, dailyStatus, dailyStreak } from '../training/daily.js'

/** Today's challenge: the same text for everyone on the same date. Clear it with 95% accuracy or better. */
export default function Daily() {
  const { sessions } = useTraining()
  const key = useToday()
  const c = useMemo(() => dailyChallenge(key), [key])
  const status = dailyStatus(sessions, key)
  const streak = dailyStreak(sessions, key)
  const makeRun = useCallback(() => ({ words: c.words }), [c]) // stable, or the run would restart on every re-render
  const date = new Date(`${key}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  return (
    <div className="mx-auto max-w-4xl px-6 pb-16 pt-6 sm:pt-10">
      <div className="chrome mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-500">Daily challenge · {date}</p>
          <h1 className="mt-1 text-3xl font-medium text-white">{c.title}</h1>
          <p className="mt-1 text-sm text-zinc-400">{c.blurb} Clear it with <strong className="font-medium text-zinc-200">{c.goal}%+ accuracy</strong>. Same text for everyone today; it changes at midnight.</p>
        </div>
        <div className="text-right text-sm">
          {status.cleared ? <Badge tone="good">cleared today · best {status.best.wpm} wpm</Badge> : status.attempts ? <Badge tone="warn">{status.attempts} attempt{status.attempts === 1 ? '' : 's'}, not cleared yet</Badge> : <Badge>not tried yet</Badge>}
          <p className="mt-1 text-xs text-zinc-500">{streak > 0 ? `${streak}-day streak` : 'no streak yet'} · <Link className="underline" to="/">back to the test</Link></p>
        </div>
      </div>
      <SessionRunner makeRun={makeRun} meta={{ mode: 'daily', modeKey: dailyMode(key), title: `daily challenge · ${c.title}` }} nextLabel="Try again" />
    </div>
  )
}
