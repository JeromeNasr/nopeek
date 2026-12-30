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

  useImperativeHandle(ref, () => ({ update: () => surface.current?.update() }), [])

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
