import { useMemo } from 'react'
import { Card } from './ui.jsx'
import { useToday } from '../lib/useToday.js'
import { practiceCalendar } from '../training/records.js'

const CELL = 13
const GAP = 3
const level = (m) => (m <= 0 ? 0 : m < 2 ? 1 : m < 5 ? 2 : m < 12 ? 3 : 4)
const FILL = ['var(--n-800)', ...[30, 52, 76, 100].map((p) => `color-mix(in oklab, var(--accent) ${p}%, var(--n-800))`)]

/** One square per day for the last 20 weeks; stronger colour means more minutes typed. */
export default function PracticeCalendar({ sessions, streak = 0 }) {
  const today = useToday()
  const weeks = useMemo(() => practiceCalendar(sessions, { now: new Date(`${today}T12:00`) }), [sessions, today])
  const days = weeks.flat().filter((d) => d.runs > 0)
  const minutes = Math.round(days.reduce((a, d) => a + d.minutes, 0))
  const nice = (key) => new Date(`${key}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  return (
    <Card className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
      <div className="basis-72">
        <h2 className="text-lg font-semibold text-white">Practice calendar</h2>
        <p className="mt-1 text-sm text-zinc-400">
          {streak > 1 ? `${streak} days in a row. ` : ''}In the last 20 weeks you practised on {days.length} day{days.length === 1 ? '' : 's'}, for about {minutes} minute{minutes === 1 ? '' : 's'}.
        </p>
      </div>
      <svg viewBox={`0 0 ${weeks.length * (CELL + GAP) - GAP} ${7 * (CELL + GAP) - GAP}`} className="w-full max-w-md" role="img" aria-label={`Practised on ${days.length} days in the last 20 weeks`}>
        {weeks.map((week, x) => week.map((d, y) => (d.future ? null : (
          <rect key={d.key} x={x * (CELL + GAP)} y={y * (CELL + GAP)} width={CELL} height={CELL} rx="3" fill={FILL[level(d.minutes || (d.runs ? 0.1 : 0))]}>
            <title>{`${nice(d.key)}: ${d.runs ? `${d.runs} run${d.runs === 1 ? '' : 's'}, ${d.minutes} min` : 'no practice'}`}</title>
          </rect>
        ))))}
      </svg>
    </Card>
  )
}
