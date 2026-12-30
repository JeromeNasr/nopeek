import { useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { WordsStatus } from '../components/Language.jsx'
import SessionRunner from '../components/SessionRunner.jsx'
import { Button, Card } from '../components/ui.jsx'
import { buildTestRun } from '../engine/textSources.js'
import { LANGUAGE_NAMES } from '../data/languages.js'
import { usePracticeWords } from '../lib/usePracticeWords.js'
import { testMode } from '../training/records.js'
import { raceFromParams, raceVerdict } from '../training/race.js'

const kindOf = (t) => `${t.mode === 'time' ? `${t.time} seconds` : `${t.words} words`}${t.lang !== 'en' ? ` in ${LANGUAGE_NAMES[t.lang]}` : ''}`

function RaceRun({ race }) {
  const { test, rival } = race
  const words = usePracticeWords(test)
  const { pool } = words
  const makeRun = useCallback(() => ({ ...buildTestRun(test, test.seed, pool), race: test }), [test, pool])
  const meta = useMemo(() => ({
    mode: test.mode, modeKey: testMode(test), title: `race · ${kindOf(test)}`,
    headline: (r) => raceVerdict(r.wpm, rival.wpm),
  }), [test, rival])
  const ghost = useMemo(() => ({ wpm: rival.wpm, label: 'them' }), [rival])
  return (
    <div className="mx-auto max-w-4xl px-6 pb-16 pt-6 sm:pt-10">
      <div className="chrome mb-8">
        <p className="text-xs text-zinc-500">You&apos;ve been challenged · {kindOf(test)}</p>
        <h1 className="mt-1 text-3xl font-medium text-white">Beat {rival.wpm} wpm</h1>
        <p className="mt-1 max-w-xl text-sm text-zinc-400">You get the same text they typed ({rival.accuracy}% accuracy). The faint marker shows where they would be. The race starts with your first key.</p>
      </div>
      {pool ? <SessionRunner makeRun={makeRun} meta={meta} rival={ghost} nextLabel="Race again" /> : <WordsStatus words={words} />}
    </div>
  )
}

export default function Race() {
  const [params] = useSearchParams()
  const race = useMemo(() => raceFromParams(params), [params])
  if (race) return <RaceRun key={params.toString()} race={race} />
  return (
    <div className="mx-auto max-w-4xl px-6 pb-16 pt-6 sm:pt-10">
      <h1 className="text-3xl font-medium text-white">Race a friend</h1>
      <Card className="mt-6 p-6">
        <p className="max-w-xl text-sm text-zinc-300">{params.toString() ? 'This race link is incomplete, so it may have been cut off when it was copied. Ask for it again, or start your own race:' : 'Challenge someone to the same text, against your pace:'} finish any typing test, then choose <strong className="font-medium text-zinc-100">Challenge a friend</strong> under your result and send them the link.</p>
        <Button className="mt-5" to="/">Take a test</Button>
        <p className="mt-4 text-xs text-zinc-500">The link holds only the text&apos;s recipe, your speed and your accuracy. <Link className="underline" to="/setup#privacy">Privacy</Link></p>
      </Card>
    </div>
  )
}
