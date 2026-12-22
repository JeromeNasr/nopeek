import { useMemo, useState } from 'react'
import Keyboard from './Keyboard.jsx'
import { Card, Seg } from './ui.jsx'
import { keyHeat } from '../training/heatmap.js'

/** Your own keyboard, coloured by where you make mistakes or slow down. */
export default function KeyHeatmap({ agg, profile }) {
  const [mode, setMode] = useState('errors')
  const { heat, notes, baseline } = useMemo(() => keyHeat(agg, mode), [agg, mode])
  const count = Object.keys(heat).length
  return (
    <Card className="mt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Your keyboard, as you really type it</h2>
          <p className="mt-1 max-w-xl text-sm text-zinc-400">
            {mode === 'errors' ? 'Warmer keys are the ones you mistype most.' : `Warmer keys are the ones you reach slowest${baseline ? ` (your typical key takes ${baseline} ms)` : ''}.`} Hover a key for the numbers.
          </p>
        </div>
        <Seg label="Heatmap shows" value={mode} onChange={setMode} options={[{ id: 'errors', label: 'mistakes' }, { id: 'speed', label: 'slowness' }]} />
      </div>
      <div className="mt-5">
        {count === 0
          ? <p className="text-sm text-zinc-500">Not enough key presses yet. Keys appear here once you have typed each one several times.</p>
          : <Keyboard compact profile={profile} heat={heat} heatNotes={notes} showFingers={false} />}
      </div>
      {count > 0 && (
        <p className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
          <span>fine</span>
          <span className="h-2 w-28 rounded-full" style={{ background: 'linear-gradient(90deg, color-mix(in oklab, var(--bad) 18%, var(--n-800)), color-mix(in oklab, var(--bad) 90%, var(--n-800)))' }} />
          <span>trouble</span>
          <span className="ml-3">Keys without a colour have too few presses to judge.</span>
        </p>
      )}
    </Card>
  )
}
