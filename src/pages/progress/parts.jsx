import { Button, Card } from '../../components/ui.jsx'
import { cx } from '../../lib/cx.js'

/** `head`: column names; a column listed in `wide` is hidden on phones. */
export function Table({ head, rows, wide = [] }) {
  const cell = (j) => cx('py-2 pr-4', wide.includes(head[j]) && 'max-sm:hidden')
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-zinc-500"><tr>{head.map((h, j) => <th key={h} className={cx(cell(j), 'font-medium')}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-zinc-800/70">{rows.map((r, i) => <tr key={i} className="text-zinc-300">{r.map((c, j) => <td key={j} className={cx(cell(j), 'whitespace-nowrap tabular-nums')}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

/** One question, its answer, and the drill that helps. */
export function Panel({ title, note, drill, empty, children }) {
  return (
    <Card className="flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        {drill && <Button size="sm" variant="secondary" className="shrink-0" to={drill}>Drill these</Button>}
      </div>
      {note && <p className="mt-1 text-sm text-zinc-400">{note}</p>}
      <div className="mt-3">{empty ? <p className="text-sm text-zinc-500">{empty}</p> : children}</div>
    </Card>
  )
}
