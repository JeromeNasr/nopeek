import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { TypingSurface } from '../engine/surface.js'
import { isTouchOnly } from '../lib/device.js'

/**
 * Mount point for the imperative typing renderer. React renders this once per test;
 * keystrokes call `ref.current.update()` and never re-render any component.
 */
const TypingArea = forwardRef(function TypingArea(
  { engine, focused, onFocusRequest, ghostWpm = null, ghostLabel = 'your pace', blurLabel = isTouchOnly() ? 'Tap here to type' : 'Click here or start typing to focus' },
  ref,
) {
  const viewportRef = useRef(null)
  const surface = useRef(null)
  const touch = isTouchOnly() // phones open their keyboard for a finished tap, not for the press

  useEffect(() => {
    const s = new TypingSurface(viewportRef.current, engine, { ghostWpm, ghostLabel })
    surface.current = s
    return () => {
      s.destroy()
      surface.current = null
    }
  }, [engine, ghostWpm, ghostLabel])

  useImperativeHandle(ref, () => ({
    update: () => surface.current?.update(),
    /** In a very low window (or one zoomed in) the text can start below the edge: bring all of it into view. */
    showWhole: () => {
      const el = viewportRef.current
      const { top, bottom } = el.getBoundingClientRect()
      const view = window.visualViewport // without the on-screen keyboard of a phone
      const from = view?.offsetTop ?? 0
      if (top < from || bottom > from + (view?.height ?? window.innerHeight)) el.scrollIntoView({ block: 'center' })
    },
  }), [])

  return (
    <div className="relative" onMouseDown={(e) => { e.preventDefault(); if (!touch) onFocusRequest?.() }} onClick={touch ? onFocusRequest : undefined}>
      <div ref={viewportRef} className={'typing-viewport ' + (focused ? '' : 'typing-blur')} translate="no" role="img" aria-label="Typing text. Type the words shown." />
      {!focused && (
        <button type="button" onClick={touch ? undefined : onFocusRequest} className="absolute inset-0 flex items-center justify-center text-sm font-medium text-zinc-200">
          <span className="rounded-full bg-zinc-800 px-4 py-2">{blurLabel}</span>
        </button>
      )}
    </div>
  )
})

export default TypingArea
