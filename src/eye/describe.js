import { STATE } from './classifier.js'

/** Describe the live tracking state honestly, in one short phrase. */
const UNCERTAIN_TEXT = {
  dark: ['Too dark to see you', 'The room is too dark for the camera. Put a light in front of you.'],
  far: ['Move a little closer', 'Your face is small in the camera picture.'],
  close: ['Sit back a little', 'You are very close to the camera.'],
  edge: ['Face partly out of view', 'Part of your face is outside the camera picture.'],
  glare: ['Eyes hard to read', 'Glasses glare or something covering one eye.'],
  tilted: ['Head tilted', 'Keep your head level so the eyes can be read.'],
  shut: ['Eyes closed?', 'Your eyes look closed or narrowed, so the tracker cannot see where they point.'],
}

export function describeEye(eye) {
  const { settings, calibrated, runtime, live } = eye
  if (!settings.enabled) return { tone: 'off', text: 'Eye tracking off', detail: 'Tracking is switched off, so keyboard-looking is not measured.' }
  if (!calibrated) return { tone: 'off', text: 'Not calibrated', detail: 'Calibrate eye tracking in Settings to measure keyboard-looking.' }
  if (runtime.phase === 'error') return { tone: 'warn', text: 'Camera unavailable', detail: runtime.error?.message ?? 'The camera could not be used.' }
  if (runtime.phase !== 'running') return { tone: 'off', text: runtime.phase === 'starting' ? 'Starting camera…' : 'Camera idle', detail: '' }
  switch (live.state) {
    case STATE.SCREEN: return { tone: 'good', text: 'Eyes on screen', detail: '' }
    case STATE.KEYBOARD: return { tone: 'bad', text: 'Looking at keyboard', detail: '' }
    case STATE.AWAY: return { tone: 'info', text: 'Looking away', detail: '' }
    case STATE.UNCERTAIN: {
      const c = UNCERTAIN_TEXT[live.cause]
      if (c) return { tone: 'warn', text: c[0], detail: c[1] }
      return { tone: 'warn', text: 'Uncertain', detail: 'The tracker cannot tell where you are looking (lighting, angle, or head position).' }
    }
    default: {
      const c = live.cause && UNCERTAIN_TEXT[live.cause]
      if (c) return { tone: 'warn', text: c[0], detail: c[1] }
      return { tone: 'warn', text: 'No face detected', detail: 'Make sure your face is visible to the camera.' }
    }
  }
}
