import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { WordsStatus } from '../components/Language.jsx'
import SessionRunner from '../components/SessionRunner.jsx'
import { Button, Card } from '../components/ui.jsx'
import { useTraining } from '../data/trainingContext.js'
import { makeSupplier } from '../engine/textSources.js'
import { useEyeValue } from '../eye/useEye.js'
import { usePracticeWords } from '../lib/usePracticeWords.js'
import { noPeekBest } from '../training/records.js'

const plural = (n) => `${n} word${n === 1 ? '' : 's'}`

/** Endless typing that ends the moment you look at the keyboard. */
export default function NoPeek() {
  const { sessions } = useTraining()
  const ready = useEyeValue((e) => e.calibrated && e.settings.enabled)
  const calibrated = useEyeValue((e) => e.calibrated)
  const best = noPeekBest(sessions)
  const [seed] = useState(() => Math.random().toString(36).slice(2))
  const [goalWords] = useState(best) // fixed for the visit, so saving a run does not restart it
  const words = usePracticeWords()
  const { pool } = words
  const makeRun = useCallback((attempt) => {
    const supplier = makeSupplier({ pool: pool.slice(0, 600) }, `${seed}:${attempt}`)
    return { words: supplier(60), supplier, endless: true, goalWords: Math.max(goalWords ?? 0, 25) }
  }, [seed, goalWords, pool])
  const meta = useMemo(() => ({
    mode: 'no-peek', title: 'no-peek run',
    headline: (r) => {
      const n = r.tracking?.noPeekWords ?? 0
      if (r.tracking?.status !== 'measured') return `${plural(n)}, but the camera lost you too often to count it`
      return `${plural(n)} without looking down`
    },
  }), [])

  return (
    <div className="mx-auto max-w-4xl px-6 pb-16 pt-6 sm:pt-10">
      <div className="chrome mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-medium text-white">No-peek run</h1>
          <p className="mt-1 max-w-xl text-sm text-zinc-400">Keep typing. The run ends the moment you look at your keyboard. Mistakes are fine; peeking isn&apos;t.</p>
        </div>
        <p className="text-right text-xs text-zinc-500">
          {best != null ? <>your best: <strong className="font-medium text-zinc-200">{plural(best)}</strong></> : 'no run yet'} · <Link className="underline" to="/practice">all practice</Link>
        </p>
      </div>
      {ready
        ? pool ? <SessionRunner makeRun={makeRun} meta={meta} endOnPeek nextLabel="Go again" /> : <WordsStatus words={words} />
        : (
          <Card className="p-6">
            <h2 className="text-lg font-medium text-white">This one needs eye tracking</h2>
            <p className="mt-1 max-w-xl text-sm text-zinc-400">{calibrated ? 'Eye tracking is calibrated but switched off.' : 'Set it up once (about 40 seconds).'} The camera picture is processed on this device and never uploaded.</p>
            <Button className="mt-5" to="/setup#eye">{calibrated ? 'Turn it on in Settings' : 'Set up eye tracking'}</Button>
          </Card>
        )}
    </div>
  )
}
