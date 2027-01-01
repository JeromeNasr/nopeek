import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Keyboard, { FingerLegend } from '../components/Keyboard.jsx'
import { WordsStatus } from '../components/Language.jsx'
import SessionRunner from '../components/SessionRunner.jsx'
import { Button, Card, Chevron, EmptyState, Notice, PageHeader, ProgressBar, Spinner } from '../components/ui.jsx'
import { cx } from '../lib/cx.js'
import { useTraining } from '../data/trainingContext.js'
import { usePracticeWords } from '../lib/usePracticeWords.js'
import { generateLessonWords } from '../training/generator.js'
import { LESSON_BY_ID, STAGES, keysLearned, lessonsOfStage, localizeLesson } from '../training/lessons.js'
import { FINGERS, FINGER_ORDER, FINGER_OF_CODE, FORM_FACTORS, HOME_CODES, LAYOUTS, codeLabel, profileFingerOfCode } from '../training/keyboard.js'

const target = (l) => `${l.pass.minWpm} WPM at ${l.pass.minAccuracy}%`

/** What to do next, next to a keyboard that fills up with the keys learned so far. */
function NextLesson({ lesson, learned, profile, first }) {
  const keys = lesson.focus ?? []
  return (
    <Card className="mb-12 grid items-center gap-x-10 gap-y-8 p-6 md:grid-cols-2">
      <div>
        <p className="text-sm text-zinc-500">{first ? 'Start here' : 'Next lesson'}</p>
        <h2 className="mt-1 text-2xl font-medium text-white">{lesson.title}</h2>
        <p className="mt-2 text-zinc-400">{lesson.summary}</p>
        <p className="mt-2 text-sm text-zinc-500">To pass: {target(lesson)} accuracy</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button to={`/learn/${lesson.id}`}>Start lesson {lesson.id}</Button>
          <Button variant="ghost" to="/learn/fingers">Finger map</Button>
        </div>
      </div>
      <div className="min-w-0">
        <div className="kb-fit" aria-hidden="true"><Keyboard compact profile={profile} highlight={[...learned, ...keys]} target={keys} /></div>
        <p className="mt-3 text-xs text-zinc-500">
          {keys.length > 0 && 'Filled keys are new in this lesson. '}
          {learned.length > 0 && 'Tinted keys are the ones you have learned. '}
          {!profile.setupComplete && <>This is {LAYOUTS[profile.layout].label}. <Link className="underline hover:text-zinc-300" to="/setup#keyboard">Not your keyboard?</Link></>}
        </p>
      </div>
    </Card>
  )
}

function LessonRow({ lesson, state, isNext }) {
  return (
    <Link to={`/learn/${lesson.id}`} className="-mx-3 flex items-baseline gap-3 rounded-lg px-3 py-2 hover:bg-zinc-900">
      <span className="w-7 shrink-0 text-sm tabular-nums text-zinc-500">{lesson.id}</span>
      <span className="min-w-0 flex-1">
        <span className="text-zinc-100">{lesson.title}</span>{isNext && <span className="ml-2 text-sm text-emerald-400">Next</span>}
        <span className="block text-sm text-zinc-500">{lesson.summary}</span>
      </span>
      <span className="shrink-0 text-right text-sm text-zinc-500">
        {state.passed ? <span className="text-emerald-400">✓ Passed</span> : target(lesson)}
        {state.attempts > 0 && <span className="block text-xs text-zinc-500">best {Math.round(state.bestWpm)} WPM</span>}
      </span>
    </Link>
  )
}

export default function Learn() {
  const { progress, loading, profile, followLayout } = useTraining()
  useEffect(() => { followLayout() }, [followLayout])
  const learned = useMemo(() => keysLearned(progress), [progress])
  if (loading) return <div className="mx-auto max-w-5xl px-6 py-10"><Spinner label="Loading your progress…" /></div>
  const next = progress.nextLessonId ? localizeLesson(LESSON_BY_ID[progress.nextLessonId], profile.layout) : null
  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader title="Learn" subtitle="From the home row to real-world typing. You move on by reaching a target for speed and accuracy, not by finishing a lesson." />

      {next
        ? <NextLesson lesson={next} learned={learned} profile={profile} first={progress.passedCount === 0} />
        : <Notice tone="good" className="mb-12" title="You have passed every lesson.">Keep going with drills made from your own mistakes on the <Link className="underline" to="/practice">Practice</Link> page.</Notice>}

      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">All lessons</h2>
        <span className="text-sm tabular-nums text-zinc-500">{progress.passedCount} of {progress.total} passed</span>
      </div>
      <ProgressBar value={progress.passedCount} max={progress.total} label="Lessons passed" />
      <p className="mt-3 text-sm text-zinc-400">Know some of this already? Take any later lesson. Once you pass it, the path goes on from there.</p>

      <div className="mt-6 divide-y divide-zinc-800 border-y border-zinc-800">
        {STAGES.map((stage) => {
          const lessons = lessonsOfStage(stage.id).map((l) => localizeLesson(l, profile.layout))
          const done = lessons.filter((l) => progress.byLesson[l.id].passed).length
          return (
            <details key={stage.id} open={stage.id === (next?.stage ?? 1)} className="group">
              <summary className="grid cursor-pointer list-none grid-cols-[1.75rem_1fr_auto_auto] items-baseline gap-x-3 py-4 [&::-webkit-details-marker]:hidden">
                <span className="font-serif text-lg text-zinc-500">{stage.id}</span>
                <h3 className="font-medium text-white">{stage.title}</h3>
                <span className={cx('text-sm tabular-nums', done === lessons.length ? 'text-emerald-400' : 'text-zinc-500')}>{done}/{lessons.length}</span>
                <Chevron className="self-center text-zinc-500 group-open:rotate-180" />
                <span className="col-start-2 text-sm text-zinc-500">{stage.blurb}</span>
              </summary>
              <ul className="pb-5 sm:pl-10">
                {lessons.map((l) => <li key={l.id}><LessonRow lesson={l} state={progress.byLesson[l.id]} isNext={l.id === next?.id} /></li>)}
              </ul>
            </details>
          )
        })}
      </div>
    </div>
  )
}

function LessonActions() {
  return <Button variant="ghost" to="/learn">All lessons</Button>
}

export function LessonPage() {
  const { id } = useParams()
  return <LessonInner key={id} id={id} />
}

function LessonInner({ id }) {
  const { profile, progress, followLayout } = useTraining()
  const lesson = LESSON_BY_ID[id] && localizeLesson(LESSON_BY_ID[id], profile.layout)
  const [started, setStarted] = useState(false)
  useEffect(() => { followLayout() }, [followLayout])

  // Seeded once per visit. (It must not depend on saved progress: saving an attempt changes progress,
  // which would regenerate the exercise and throw away the result screen.)
  const [visitSeed] = useState(() => Math.random().toString(36).slice(2))
  const words = usePracticeWords()
  const { pool } = words
  const makeRun = useCallback(
    (attempt) => {
      if (!lesson) return { words: ['x'] }
      const seed = `${visitSeed}:${attempt}`
      const words = generateLessonWords(lesson, { layout: profile.layout, seed, pool })
      if (lesson.timeLimit) {
        return { words, timeLimitMs: lesson.timeLimit * 1000, supplier: (n) => generateLessonWords(lesson, { layout: profile.layout, seed: `${seed}:${Math.random()}`, count: n, pool }) }
      }
      return { words }
    },
    [lesson, profile.layout, visitSeed, pool],
  )

  const nextId = LESSON_BY_ID[Object.keys(LESSON_BY_ID)[Object.keys(LESSON_BY_ID).indexOf(id) + 1]]?.id
  const advance = useCallback((shown) => (shown.check?.passed && nextId ? { label: `Next lesson: ${nextId}`, to: `/learn/${nextId}` } : null), [nextId])
  const meta = useMemo(() => ({
    mode: 'lesson', modeKey: `lesson-${id}`, lessonId: id, title: `Lesson ${id}`,
    headline: (r, check) => (check?.passed ? 'Lesson passed' : 'Almost. Try it once more'),
  }), [id])
  // the start button has the focus (Enter starts), without scrolling past the instructions
  const startRef = useRef(null)
  useEffect(() => {
    if (started) window.scrollTo(0, 0)
    else startRef.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [started])

  if (!lesson) {
    return <div className="mx-auto max-w-3xl px-6 py-16"><h1 className="sr-only">Lesson not found</h1><EmptyState title="Lesson not found" action={<Button to="/learn">Back to Learn</Button>} /></div>
  }
  const p = progress.byLesson[id]

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-zinc-500"><Link className="hover:text-zinc-300" to="/learn">Learn</Link> / Lesson {lesson.id}</nav>
      {!started ? (
        <>
          <PageHeader title={`${lesson.id} · ${lesson.title}`} subtitle={lesson.summary}>
            <span ref={startRef}><Button onClick={() => setStarted(true)}>Start lesson</Button></span>
          </PageHeader>
          <Card className="mb-6">
            <h2 className="text-sm font-semibold  text-zinc-500">How to do it</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-zinc-300">{lesson.teach.map((t) => <li key={t}>{t}</li>)}</ul>
          </Card>
          {lesson.showKeyboard && (
            <Card className="mb-6">
              <h2 className="mb-3 text-sm font-semibold  text-zinc-500">Keys in this lesson</h2>
              <Keyboard compact profile={profile} highlight={lesson.keys} target={lesson.focus} />
              <p className="mt-3 text-xs text-zinc-500">Filled keys are new in this lesson, tinted ones you know already, faded ones are not used. The small label is the finger: L5 is the left little finger, R2 the right index finger.</p>
            </Card>
          )}
          <Card className="mb-6">
            <h2 className="text-sm font-semibold  text-zinc-500">To pass</h2>
            <ul className="mt-2 text-sm text-zinc-300">
              <li>Accuracy at least <strong>{lesson.pass.minAccuracy}%</strong></li>
              <li>Speed at least <strong>{lesson.pass.minWpm} WPM</strong></li>
              {lesson.pass.minConsistency != null && <li>Consistency at least <strong>{lesson.pass.minConsistency}</strong></li>}
              {lesson.pass.minKeyConsistency != null && <li>Rhythm score at least <strong>{lesson.pass.minKeyConsistency}</strong></li>}
              {lesson.pass.maxBackspaceRate != null && <li>Corrections under <strong>{Math.round(lesson.pass.maxBackspaceRate * 100)}%</strong> of keystrokes</li>}
            </ul>
            {p?.attempts > 0 && <p className="mt-2 text-xs text-zinc-500">{p.attempts} previous attempt{p.attempts === 1 ? '' : 's'} · best {Math.round(p.bestWpm)} WPM at {Math.round(p.bestAccuracy)}%</p>}
          </Card>
          <Button variant="secondary" onClick={() => setStarted(true)}>Start lesson</Button>
        </>
      ) : !pool ? <WordsStatus words={words} /> : (
        <SessionRunner
          makeRun={makeRun}
          lesson={lesson}
          showKeyboard={lesson.showKeyboard}
          guideMode={lesson.showKeyboard ? (lesson.stage <= 1 ? 'always' : 'smart') : 'off'}
          meta={meta}
          Actions={LessonActions}
          advance={advance}
          nextLabel="Try again"
        />
      )}
    </div>
  )
}

export function FingerGuide() {
  const { profile } = useTraining()
  const [focus, setFocus] = useState(null)
  const name = (code) => codeLabel(profile.layout, code)
  const byFinger = useMemo(() => {
    const m = Object.fromEntries(FINGER_ORDER.map((f) => [f, []]))
    for (const code of Object.keys(FINGER_OF_CODE)) {
      const f = profileFingerOfCode(profile, code)
      if (f && m[f]) m[f].push(code)
    }
    return m
  }, [profile])

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-zinc-500"><Link className="hover:text-zinc-300" to="/learn">Learn</Link> / Finger map</nav>
      <PageHeader title="Finger map" subtitle="Each finger owns a column of keys and returns to its home key after every press. Select a finger to see its keys." />
      <Card className="mb-6">
        <FingerLegend focusFinger={focus} onFocus={setFocus} />
        <div className="mt-5"><Keyboard compact profile={profile} focusFinger={focus} /></div>
        <p className="mt-4 text-xs text-zinc-500">Keyboard: {LAYOUTS[profile.layout]?.label ?? profile.layout}, {profile.physical.toUpperCase()}, {FORM_FACTORS[profile.formFactor]?.label ?? profile.formFactor}. Change it in <Link className="underline" to="/setup#keyboard">Settings</Link>. The map follows the standard touch-typing assignment plus any per-key overrides you set.</p>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <h2 className="font-medium text-white">Hand position</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-zinc-300">
            <li>Left fingers rest on <strong>{['lp', 'lr', 'lm', 'li'].map((f) => name(HOME_CODES[f])).join(' ')}</strong>, right fingers on <strong>{['ri', 'rm', 'rr', 'rp'].map((f) => name(HOME_CODES[f])).join(' ')}</strong> (the bumps on {name('KeyF')} and {name('KeyJ')} guide your index fingers).</li>
            <li>Thumbs hover over the space bar; either thumb works.</li>
            <li>Wrists neutral and floating. Keep elbows near 90° and shoulders loose.</li>
            <li>After every reach, return the finger to its home key.</li>
            <li>Capitals: hold Shift with the pinky on the <em>opposite</em> hand.</li>
          </ul>
        </Card>
        <Card>
          <h2 className="font-medium text-white">Common placement mistakes</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-zinc-300">
            <li>Using the middle finger for keys the index should cover ({['KeyT', 'KeyY', 'KeyG', 'KeyH', 'KeyB', 'KeyN'].map(name).join(', ')}).</li>
            <li>Avoiding the pinkies, then reaching across with a stronger finger.</li>
            <li>Drifting off the home row so keys feel "in the wrong place".</li>
            <li>Typing numbers with one finger instead of moving the whole hand.</li>
          </ul>
          <p className="mt-3 rounded-md bg-zinc-800/60 p-3 text-xs text-zinc-400">A browser only learns <em>which key</em> was pressed, never <em>which finger</em> pressed it. TouchType therefore reports errors on "keys assigned to a finger", and rhythm patterns that suggest a placement problem – not a detected finger.</p>
        </Card>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold text-white">Finger drills</h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {FINGER_ORDER.filter((f) => byFinger[f].length > 1).map((f) => (
          <li key={f}>
            <Link to={`/practice?kind=finger&codes=${byFinger[f].join(',')}&label=${encodeURIComponent(FINGERS[f].label)}`} className="card card-hover block p-3">
              <p className="text-sm font-medium text-white">{FINGERS[f].label}</p>
              <p className="mt-1 text-xs text-zinc-500">{byFinger[f].length} keys</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
