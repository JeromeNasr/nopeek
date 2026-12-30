import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import EyeStatus from './EyeStatus.jsx'
import Keyboard from './Keyboard.jsx'
import Results from './Results.jsx'
import TypingArea from './TypingArea.jsx'
import { Button, Notice, ProgressBar } from './ui.jsx'
import { mergeLayoutObservations, newId, saveSession } from '../data/repo.js'
import { useTraining } from '../data/trainingContext.js'
import { setActiveRun } from '../engine/activeRun.js'
import { FIELD_REST, diffField } from '../engine/fieldInput.js'
import { normalizeTypography } from '../engine/textSources.js'
import { RolloverMeter } from '../engine/rollover.js'
import { TypingEngine } from '../engine/typingEngine.js'
import { STATE } from '../eye/classifier.js'
import { eye } from '../eye/session.js'
import { useEyeCamera, useEyeValue } from '../eye/useEye.js'
import { cx } from '../lib/cx.js'
import { isTouchOnly } from '../lib/device.js'
import { usePrefs } from '../lib/prefs.js'
import { playCue, playKey, playTick } from '../lib/sound.js'
import { analyzeKeystrokes, attributePeeks } from '../training/analysis.js'
import { FINGERS, ISO_ONLY_CODES, codeLabel, keysForChar, profileFingerOfCode } from '../training/keyboard.js'
import { evaluateRun } from '../training/lessons.js'
import { awayMs, previousBest, runKind } from '../training/records.js'
import { slowestWords } from '../training/slowWords.js'

const MIN_RECORD_MS = 5000
const MIN_RECORD_KEYS = 10
const HESITATE_MS = 1100

/** Re-reads the engine on a timer so the HUD updates without touching the typing path. */
function useEngineClock(engine, intervalMs) {
  const [snap, setSnap] = useState(() => ({ live: engine.live(0), wi: engine.wi, started: engine.started }))
  useEffect(() => {
    const read = () => setSnap({ live: engine.live(performance.now()), wi: engine.wi, started: engine.started })
    read()
    const id = setInterval(read, intervalMs)
    return () => clearInterval(id)
  }, [engine, intervalMs])
  return snap
}

function LiveHud({ engine, timeLimitMs, totalWords, endless }) {
  const { live, wi, started } = useEngineClock(engine, 250)
  const remaining = timeLimitMs ? Math.max(0, Math.ceil((timeLimitMs - live.elapsedMs) / 1000)) : null
  const label = 'text-xs text-zinc-500'
  const value = 'font-serif text-4xl font-medium tabular-nums max-[22.4rem]:text-3xl'
  return (
    <div className="flex shrink-0 items-end gap-8 max-sm:gap-5" translate="no" aria-label="Live statistics">
      {timeLimitMs
        ? <div><p className={label}>time</p><p className={`${value} text-emerald-400`}>{started ? remaining : timeLimitMs / 1000}</p></div>
        : <div><p className={label}>words</p><p className={`${value} text-emerald-400`}>{endless ? wi : `${wi}/${totalWords}`}</p></div>}
      <div><p className={label}>wpm</p><p className={`${value} text-zinc-100`}>{started ? live.wpm : '–'}</p></div>
      <div><p className={label}>acc</p><p className={`${value} text-zinc-100`}>{live.accuracy == null ? '–' : `${Math.round(live.accuracy)}%`}</p></div>
    </div>
  )
}

function RunProgress({ engine, timeLimitMs, totalWords }) {
  const { live, wi } = useEngineClock(engine, 250)
  return <ProgressBar value={timeLimitMs ? live.elapsedMs : wi} max={timeLimitMs ?? totalWords} label="Progress" />
}

// Small subscribed leaves: only these re-render on eye-tracker updates, never the typing view.
function EyesUpStreak() {
  const on = useEyeValue((e) => e.calibrated && e.settings.enabled && e.runtime.phase === 'running')
  const [ms, setMs] = useState(null)
  useEffect(() => {
    if (!on) return undefined
    const id = setInterval(() => setMs(eye.eyesUpMs(performance.now())), 1000)
    return () => clearInterval(id)
  }, [on])
  if (!on || ms == null || ms < 8000) return <span className="h-6" />
  return <span className="h-6 text-xs tabular-nums text-zinc-500" title="Time since you last looked at the keyboard">eyes up · {Math.floor(ms / 1000)} s</span>
}

/** Optional soft tone when your eyes drop: an on-screen reminder can't be seen while you look at the keys. */
function EyeNudge() {
  const down = useEyeValue((e) => e.settings.nudge && e.live.state === STATE.KEYBOARD && e.runtime.phase === 'running')
  useEffect(() => {
    if (down && eye.eyesUpMs() != null) playCue('nudge')
  }, [down])
  return null
}

function EyesUpHint() {
  const show = useEyeValue((e) => e.settings.hints && e.live.state === STATE.KEYBOARD && e.runtime.phase === 'running')
  if (!show) return <EyesUpStreak />
  return <span role="status" className="h-6 text-xs font-medium text-[color:var(--warn)]">eyes up – trust your fingers</span>
}

function EyeErrorNotice() {
  const message = useEyeValue((e) => (e.settings.enabled && e.runtime.phase === 'error' ? e.runtime.error?.message ?? 'The camera could not be used.' : null))
  if (!message) return null
  return <Notice tone="warn" className="mt-6" title="Eye tracking is unavailable">{message} You can keep typing – this run just won&apos;t measure keyboard-looking. <button type="button" className="font-medium text-zinc-100 underline underline-offset-4" onClick={() => eye.start().catch(() => {})}>Try again</button></Notice>
}

/**
 * A browser shortcut rather than text. AltGr (some systems report it as Ctrl + Alt) and Option on a Mac print
 * characters, such as @ { [ on many European keyboards.
 */
function isShortcut(e) {
  if (e.metaKey) return true
  if (!e.ctrlKey && !e.altKey) return false
  const printsSymbol = e.key.length === 1 && /[^a-z0-9\s]/i.test(e.key)
  return !(printsSymbol && (e.altKey || e.getModifierState?.('AltGraph')))
}

/** Runs `fn` once the screen has been updated, or at once if the page is being closed. */
function afterPaint(fn) {
  let done = false
  const run = () => {
    if (done) return
    done = true
    removeEventListener('pagehide', run)
    fn()
  }
  addEventListener('pagehide', run)
  setTimeout(run, 80)
}

/**
 * On-screen keyboard with the next key highlighted. Updated imperatively (class toggles on
 * existing key elements) so showing a hint costs no React render.
 */
const KeyGuide = forwardRef(function KeyGuide({ profile, highlight, mode }, ref) {
  const box = useRef(null)
  const text = useRef(null)
  const lit = useRef([])

  useImperativeHandle(ref, () => {
    const clear = () => {
      for (const el of lit.current) el.classList.remove('target')
      lit.current = []
    }
    return {
      rest() {
        clear()
        box.current?.classList.add('resting')
        if (text.current) text.current.textContent = 'Hints appear when you pause – trust your fingers.'
      },
      show(engine) {
        clear()
        const root = box.current
        if (!root || engine.finished) return
        root.classList.remove('resting')
        const atEnd = engine.currentTyped.length >= engine.currentWord.length
        const ch = atEnd ? ' ' : engine.currentWord[engine.currentTyped.length]
        const keys = keysForChar(profile.layout, ch)
        const key = keys[0]
        if (!key) {
          if (text.current) text.current.textContent = ''
          return
        }
        const finger = profileFingerOfCode(profile, key.code)
        const codes = keys.map((k) => k.code)
        if (key.shift) codes.push(finger?.[0] === 'l' ? 'ShiftRight' : 'ShiftLeft')
        for (const c of codes) {
          const el = root.querySelector(`[data-code="${c}"]`)
          if (el) {
            el.classList.add('target')
            lit.current.push(el)
          }
        }
        if (text.current) {
          text.current.textContent = atEnd
            ? 'Space – with your thumb'
            : `Next: ${finger ? FINGERS[finger].label.toLowerCase() : ''}${key.shift ? ' + opposite Shift' : ''}${keys[1] ? ` for the accent, then ${codeLabel(profile.layout, keys[1].code)}` : ''}`
        }
      },
    }
  }, [profile])

  return (
    <div ref={box} className={`kb-guide mt-8 ${mode === 'smart' ? 'resting' : ''}`}>
      <p ref={text} className="mb-3 h-5 text-sm text-zinc-500" />
      <Keyboard compact profile={profile} highlight={highlight} />
    </div>
  )
})

/**
 * Runs one typing exercise end to end: engine, input, eye tracking, results and persistence.
 *
 * @param {object} props
 * @param {(attempt:number)=>{words:string[], timeLimitMs?:number, supplier?:Function}} props.makeRun  builds a run; called again on restart
 * @param {boolean} [props.endOnPeek]  end the run at the first look at the keyboard (needs calibrated tracking)
 * @param {{wpm:number, label:string}} [props.rival]  someone else's pace to show as the second caret
 * @param {(shown:object)=>({label:string,to:string}|null)} [props.advance]  a better next step than repeating the run (e.g. the next lesson)
 * @param {string} [props.nextLabel]  the button that starts the next run
 * @param {object} props.meta  { mode, modeKey?, lessonId?, practiceKind?, title? }
 */
export default function SessionRunner({ makeRun, meta, lesson = null, showKeyboard = false, guideMode = null, metronome = false, Actions = null, actionsProps = null, endOnPeek = false, rival = null, nextLabel = 'Next test', advance = null }) {
  const { profile, sessions, refresh } = useTraining()
  const prefs = usePrefs()
  useEyeCamera(true)
  const [attempt, setAttempt] = useState(0)
  const [focused, setFocused] = useState(() => !isTouchOnly())
  const [outcome, setOutcome] = useState(null) // { engine, result, check, mistakes, peekCodes, saveStatus }
  const [metroOn, setMetroOn] = useState(false)
  const [caps, setCaps] = useState(false)
  const inputRef = useRef(null)
  const surfaceRef = useRef(null)
  const guideRef = useRef(null)
  const hesitateTimer = useRef(null)
  const obs = useRef({ pairs: {}, iso: false })
  const [rollover] = useState(() => new RolloverMeter())
  const composing = useRef(false)
  const deadKey = useRef(false)
  const field = useRef(FIELD_REST) // what the hidden text field held after the last edit we handled
  const handled = useRef(false)
  const eyeEngine = useRef(null)
  const finalized = useRef(null)
  const lastKeyAt = useRef(0)
  const keyBlocked = useRef(false)

  const run = useMemo(() => makeRun(attempt), [makeRun, attempt])
  const engine = useMemo(
    () => new TypingEngine({ words: run.words, mode: meta.mode, timeLimitMs: run.timeLimitMs ?? null, fixedLength: !run.timeLimitMs && !run.endless, supplier: run.supplier ?? null }),
    [run, meta.mode],
  )
  useEffect(() => setActiveRun(engine), [engine])
  const totalWords = engine.words.length
  const shown = outcome && outcome.engine === engine ? outcome : null
  const nextRef = useRef(null)
  const shownId = shown?.runId
  useEffect(() => {
    if (!shownId) return
    // Enter starts the next run, but the page stays at the top, where the score is
    nextRef.current?.querySelector('a, button')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [shownId])

  const avgWpm = useMemo(() => {
    const r = sessions.slice(-10).map((s) => s.wpm).filter((v) => v > 0)
    return r.length >= 3 ? r.reduce((a, b) => a + b, 0) / r.length : null
  }, [sessions])
  const bestWpm = useMemo(() => previousBest(sessions, runKind({ mode: meta.modeKey ?? meta.mode, lesson_id: meta.lessonId })), [sessions, meta])
  const ghostWpm = rival ? rival.wpm : meta.mode === 'lesson' || prefs.ghost === 'off' ? null : prefs.ghost === 'best' ? bestWpm : avgWpm
  const guide = guideMode ?? (showKeyboard ? prefs.guide : 'off')

  const clearFocusMode = () => { delete document.documentElement.dataset.typing }

  useEffect(() => {
    // phones only open their keyboard for a tap, so there the text waits with "Tap here to type"
    if (!isTouchOnly()) inputRef.current?.focus({ preventScroll: true })
    rollover.reset()
    if (guide === 'always') guideRef.current?.show(engine)
  }, [engine, guide, rollover])

  const restart = useCallback(() => {
    clearFocusMode()
    clearTimeout(hesitateTimer.current)
    setAttempt((a) => a + 1)
    eye.endSession()
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
  }, [])

  const ensureEye = useCallback((t) => {
    if (eyeEngine.current !== engine) {
      eyeEngine.current = engine
      eye.startSession(t)
      surfaceRef.current?.showWhole()
    }
  }, [engine])

  /** Called from event handlers right after the engine finishes. */
  const finalize = useCallback(() => {
    if (finalized.current === engine) return
    finalized.current = engine
    lastKeyAt.current = performance.now()
    keyBlocked.current = true
    clearFocusMode()
    clearTimeout(hesitateTimer.current)
    const tracking = eye.endSession(performance.now())
    eyeEngine.current = null
    const summary = engine.summary()
    const analysis = analyzeKeystrokes(engine.log, profile)
    if (tracking.status === 'measured' || tracking.status === 'partial') analysis.peek = attributePeeks(engine.log, tracking.peekTimes, profile)
    const roll = rollover.result()
    if (roll) analysis.rollover = roll
    const keystrokes = summary.correctKeys + summary.incorrectKeys
    const check = lesson ? evaluateRun(lesson, summary) : null
    const mistakes = Object.entries(analysis.keys)
      .filter(([, s]) => s.err > 0)
      .map(([code, s]) => ({ code, err: s.err, n: s.n }))
      .sort((a, b) => b.err - a.err)
      .slice(0, 5)
    const peekCodes = Object.entries(analysis.peek?.keys ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([code, n]) => ({ code, n }))
    const tooShort = summary.durationMs < MIN_RECORD_MS || keystrokes < MIN_RECORD_KEYS
    const away = lesson ? 0 : awayMs(engine.log, summary.durationMs)
    const leftIt = !tooShort && away > 10000 && away > summary.durationMs * 0.3
    const runId = newId()
    const mode = meta.modeKey ?? meta.mode
    const words = summary.wordsCompleted
    if (endOnPeek) tracking.noPeekWords = words
    setOutcome({
      runId,
      previousBest: previousBest(sessions, runKind({ mode, lesson_id: meta.lessonId })),
      engine, result: { ...summary, tracking, rollover: roll }, check, mistakes, peekCodes, slow: slowestWords(engine.log, engine.words.slice(0, engine.wi + 1)),
      saveStatus: tooShort ? 'Too short to record – runs need at least 5 seconds to count toward your stats.'
        : leftIt ? `Not recorded: nothing was typed for ${Math.round(away / 1000)} seconds of this run, so it would skew your stats.`
        : 'Saving…',
    })

    mergeLayoutObservations(obs.current.pairs, obs.current.iso)
    obs.current = { pairs: {}, iso: false }
    if (tooShort || leftIt) return

    const record = {
      id: runId,
      created_at: new Date().toISOString(),
      mode,
      lesson_id: meta.lessonId ?? null,
      practice_kind: meta.practiceKind ?? null,
      passed: check ? check.passed : null,
      layout: profile.layout,
      wpm: summary.wpm,
      raw_wpm: summary.rawWpm,
      accuracy: summary.accuracy,
      consistency: summary.consistency,
      key_consistency: summary.keyConsistency,
      keyConsistency: summary.keyConsistency,
      duration_seconds: summary.durationMs / 1000,
      keystrokes,
      backspaces: summary.backspaces,
      corrections: summary.corrections,
      wpm_history: summary.wpmHistory,
      analysis,
      tracking,
    }
    // Show the result first: with a long history, writing it takes a moment on a slow computer.
    afterPaint(() => saveSession(record).then((res) => {
      const saveStatus =
        res.cloud === 'saved' ? 'Saved to your account.'
          : !res.stored ? 'Could not be saved: this browser\'s storage is full or blocked.'
          : res.cloud === 'signed-out' ? 'Saved on this device.'
          : res.cloud === 'error' ? 'Saved on this device; syncing to your account failed.'
          : 'Saved on this device.'
      setOutcome((o) => (o && o.engine === engine ? { ...o, saveStatus } : o))
      refresh()
    }))
  }, [engine, lesson, meta, profile, refresh, sessions, endOnPeek, rollover])

  /** After every engine mutation. No React state is touched unless the test just ended. */
  const settle = useCallback((changed) => {
    // a key pressed just after time ran out changes nothing but does end the run, so check that first
    if (!changed && !engine.finished) return
    surfaceRef.current?.update()
    if (engine.finished) {
      finalize()
      return
    }
    if (prefs.focusMode && engine.started) document.documentElement.dataset.typing = '1'
    if (guide === 'always') guideRef.current?.show(engine)
    else if (guide === 'smart') {
      guideRef.current?.rest()
      clearTimeout(hesitateTimer.current)
      hesitateTimer.current = setTimeout(() => guideRef.current?.show(engine), HESITATE_MS)
    }
  }, [engine, finalize, prefs.focusMode, guide])

  // timer for timed tests
  useEffect(() => {
    if (!run.timeLimitMs) return undefined
    const id = setInterval(() => {
      if (!engine.started) return
      engine.tick(performance.now())
      if (engine.finished) finalize() // runs once per engine, however the run ended
    }, 100)
    return () => clearInterval(id)
  }, [engine, run.timeLimitMs, finalize])

  // No-peek runs: the first look at the keyboard after your eyes have been up ends the run.
  useEffect(() => {
    if (!endOnPeek) return undefined
    let armed = eye.getSnapshot().live.state === STATE.SCREEN
    return eye.subscribe(() => {
      const st = eye.getSnapshot().live.state
      if (st === STATE.SCREEN) armed = true
      else if (st === STATE.KEYBOARD && armed && engine.started && !engine.finished) {
        engine.finishNow(performance.now())
        surfaceRef.current?.update()
        finalize()
      } else if (st === STATE.KEYBOARD) armed = false
    })
  }, [endOnPeek, engine, finalize])

  // ---- input -----------------------------------------------------------------
  const onKeyDown = useCallback((e) => {
    handled.current = false
    if (e.key !== 'CapsLock') setCaps(Boolean(e.getModifierState?.('CapsLock'))) // same value: no re-render
    if (engine.finished) return
    if (e.key === 'Dead') deadKey.current = true
    if (e.isComposing || composing.current || e.key === 'Process' || e.key === 'Dead' || e.key === 'Unidentified') return
    if (e.key === 'Escape') {
      e.preventDefault()
      restart()
      return
    }
    if (e.key === 'Tab') return // keep Tab for focus navigation; Tab then Enter lands on Restart
    const t = e.timeStamp || performance.now()
    if (e.key === 'Backspace') {
      e.preventDefault()
      handled.current = true
      settle(engine.backspace({ t, word: e.ctrlKey || e.altKey }))
      return
    }
    if (isShortcut(e)) return // keep browser shortcuts working
    if (e.key.length !== 1) return
    e.preventDefault()
    handled.current = true
    if (!engine.started) ensureEye(t)
    rollover.down(e.code, t)
    if (e.key !== ' ' && e.code && !e.altKey && !e.getModifierState?.('AltGraph')) {
      const k = `${e.code}|${e.key}`
      obs.current.pairs[k] = (obs.current.pairs[k] ?? 0) + 1
    }
    if (ISO_ONLY_CODES.has(e.code)) obs.current.iso = true
    let changed = false
    for (const ch of normalizeTypography(e.key)) if (engine.insertChar(ch, { t, code: e.code })) changed = true
    if (changed && prefs.sound !== 'off') playKey(prefs.sound, engine.log[engine.log.length - 1]?.ok !== false)
    settle(changed)
  }, [engine, restart, settle, ensureEye, prefs.sound, rollover])

  // Virtual keyboards / IME: keydown reports no usable key, so take text from input events.
  const insertText = useCallback((text) => {
    if (!text || engine.finished) return
    const t = performance.now()
    if (!engine.started) ensureEye(t)
    let changed = false
    for (const ch of normalizeTypography(text).replace(/[\r\n]/g, '')) if (engine.insertChar(ch, { t, code: null })) changed = true
    settle(changed)
  }, [engine, settle, ensureEye])

  /** Empty the field again (never while the keyboard is still composing a word in it). */
  const restField = useCallback((ta) => {
    ta.value = FIELD_REST
    field.current = FIELD_REST
    ta.setSelectionRange(1, 1)
  }, [])

  /** Apply whatever the on-screen keyboard did to the field since last time. */
  const readField = useCallback((ta) => {
    const { deletions, text } = diffField(field.current, ta.value)
    field.current = ta.value
    for (let i = 0; i < deletions; i++) settle(engine.backspace({ t: performance.now() }))
    insertText(text)
  }, [engine, insertText, settle])

  const onInput = useCallback((e) => {
    const ta = e.currentTarget
    if (handled.current) {
      if (!composing.current) restField(ta)
      return
    }
    // On a touch keyboard every letter is part of a "composition" and must show at once. On a real keyboard a
    // composition is an accent being built (´ then e): only the finished letter counts.
    if (composing.current && (deadKey.current || !isTouchOnly())) return
    readField(ta)
    if (!composing.current) restField(ta)
  }, [readField, restField])

  const onCompositionEnd = useCallback((e) => {
    composing.current = false
    deadKey.current = false
    readField(e.currentTarget)
    restField(e.currentTarget)
  }, [readField, restField])

  // typing anywhere focuses the input; mouse movement leaves focus mode
  useEffect(() => {
    const onWindowKey = (e) => {
      if (document.activeElement === inputRef.current) return
      const el = document.activeElement
      if (e.key === 'Escape' && (!el || el === document.body)) {
        restart()
        return
      }
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (isShortcut(e) || e.key.length !== 1) return
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onWindowKey)
    window.addEventListener('mousemove', clearFocusMode, { passive: true })
    return () => {
      window.removeEventListener('keydown', onWindowKey)
      window.removeEventListener('mousemove', clearFocusMode)
      clearFocusMode()
      clearTimeout(hesitateTimer.current)
    }
  }, [engine, restart])

  // optional metronome for rhythm drills: one tick per key at ~90% of your usual pace
  const metroMs = Math.round(60000 / (Math.max(15, (avgWpm ?? 30) * 0.9) * 5))
  useEffect(() => {
    if (!metronome || !metroOn) return undefined
    let n = 0
    const id = setInterval(() => playTick(n++ % 4 === 0), metroMs)
    return () => clearInterval(id)
  }, [metronome, metroOn, metroMs, engine])

  if (shown) {
    // People keep typing for a moment after a run ends (always, when the clock ends it). Those keys land on the
    // focused button, and a space would press it and throw the results away. So a key press only counts once
    // typing has paused for 0.7 s. Mouse and touch are never blocked.
    const onKeyDownCapture = (e) => {
      const now = performance.now()
      keyBlocked.current = now - lastKeyAt.current < 700
      lastKeyAt.current = now
      if (keyBlocked.current && (e.key === ' ' || e.key === 'Enter')) e.preventDefault()
    }
    const onClickCapture = (e) => {
      const fromKeyboard = e.detail === 0
      if (fromKeyboard && keyBlocked.current && performance.now() - lastKeyAt.current < 700) {
        e.stopPropagation()
        e.preventDefault()
      }
    }
    const onward = advance?.(shown) ?? null
    return (
      <div onKeyDownCapture={onKeyDownCapture} onClickCapture={onClickCapture}>
      <Results
        title={meta.title ?? 'Results'}
        headline={meta.headline?.(shown.result, shown.check) ?? null}
        previousBest={shown.previousBest}
        result={shown.result}
        lessonCheck={shown.check}
        mistakeCodes={shown.mistakes}
        peekCodes={shown.peekCodes}
        slow={shown.slow}
        layout={profile.layout}
        history={sessions.filter((s) => s.id !== shown.runId)}
        race={run.race ?? null}
        saveStatus={shown.saveStatus}
        actions={
          <>
            <span ref={nextRef}>{onward ? <Button to={onward.to}>{onward.label}</Button> : <Button onClick={restart}>{nextLabel}</Button>}</span>
            {onward && <Button variant="secondary" onClick={restart}>{nextLabel}</Button>}
            {Actions && <Actions {...actionsProps} result={shown.result} check={shown.check} />}
          </>
        }
      />
      </div>
    )
  }

  return (
    <div className={cx('mx-auto w-full max-w-4xl', guide !== 'off' && 'with-kb')}>
      {/* never wraps: a new line here would push the text down while someone types */}
      <div className="mb-4 flex items-end justify-between gap-4">
        <LiveHud engine={engine} timeLimitMs={run.timeLimitMs} totalWords={totalWords} endless={run.endless} />
        <div className="flex min-w-0 flex-col items-end gap-1 text-right">
          <div className="chrome max-sm:pointer-coarse:hidden"><EyeStatus actionable /></div>
          {/* outside the focus-mode chrome: the reminder must stay visible while typing */}
          <EyesUpHint />
          <EyeNudge />
        </div>
      </div>
      <RunProgress engine={engine} timeLimitMs={run.timeLimitMs} totalWords={run.endless ? run.goalWords ?? 50 : totalWords} />

      <div className="relative mt-8">
        <textarea
          ref={inputRef}
          aria-label="Typing input"
          defaultValue={FIELD_REST}
          className="absolute left-0 top-0 h-px w-px text-base opacity-0"
          autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => { rollover.up(e.code); if (e.key === 'CapsLock') setCaps(e.getModifierState('CapsLock')) }}
          onPaste={(e) => e.preventDefault()}
          onDrop={(e) => e.preventDefault()}
          onInput={onInput}
          onCompositionStart={() => { composing.current = true }}
          enterKeyHint="done"
          onCompositionEnd={onCompositionEnd}
          onFocus={(e) => { setFocused(true); if (!composing.current) restField(e.currentTarget) }}
          onBlur={() => { rollover.releaseAll(); setFocused(false) }}
        />
        {caps && <p role="status" className="absolute -top-7 left-0 text-xs font-medium text-[color:var(--warn)]">Caps Lock is on</p>}
        <TypingArea ref={surfaceRef} engine={engine} focused={focused} onFocusRequest={() => {
          const el = inputRef.current
          // a field that already has focus does not bring a closed on-screen keyboard back
          if (isTouchOnly() && document.activeElement === el) el.blur()
          el?.focus()
        }} ghostWpm={ghostWpm} ghostLabel={rival ? rival.label : prefs.ghost === 'best' ? 'your best' : 'your average'} />
      </div>

      {guide !== 'off' && <KeyGuide ref={guideRef} profile={profile} highlight={lesson?.keys ?? null} mode={guide} />}

      <div className="chrome mt-8 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
        <span className="max-sm:pointer-coarse:hidden"><kbd>esc</kbd> restarts · <kbd>ctrl</kbd> <kbd>⌫</kbd> deletes a word</span>
        <span className="flex items-center gap-1">
          {metronome && <Button variant={metroOn ? 'secondary' : 'ghost'} size="sm" aria-pressed={metroOn} onClick={() => setMetroOn((v) => !v)}>{metroOn ? `metronome on · ${metroMs} ms` : 'metronome'}</Button>}
          <Button variant="ghost" size="sm" onClick={restart}>Restart</Button>
        </span>
      </div>

      <EyeErrorNotice />
    </div>
  )
}
