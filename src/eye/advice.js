// Turns "why tracking lost time" into one concrete suggestion. Only speaks when it matters.

const TEXT = {
  dark: 'The room was too dark for the camera to see your eyes. Put a lamp or a window in front of you, not behind you.',
  far: 'Your face was small in the camera picture. Sit a little closer, or tilt the screen so the camera sees you straight on.',
  close: 'You were very close to the camera. Sit back a little so your whole face is in view.',
  edge: 'Part of your face was outside the camera picture. Re-centre the screen or the camera.',
  glare: 'The camera saw your two eyes differently, which usually means glasses glare or something covering one eye. Tilting the screen a little often removes reflections.',
  tilted: 'Your head was tilted a lot, which makes the eyes hard to read. Try to keep your head level.',
  shut: 'Your eyes looked closed or narrowed for part of the run. A lamp or window shining straight into your eyes can make you squint.',
  'no-face': 'The camera could not see your face for part of the run. Check that the camera is not covered and that you stay in view.',
  stalled: 'The camera stopped delivering pictures for a while (the tab may have been in the background, or the computer was busy). Closing other heavy tabs or choosing light mode in Settings can help.',
}

/**
 * @param {{totalMs?:number, lostCauses?:Record<string,number>}} tracking  session tracking summary
 * @param {number} minShare  smallest share of the run worth mentioning
 * @returns {{cause:string, text:string, share:number}|null}
 */
export function lostTimeAdvice(tracking, minShare = 0.12) {
  const total = tracking?.totalMs
  const causes = tracking?.lostCauses
  if (!total || !causes) return null
  let best = null
  for (const [cause, ms] of Object.entries(causes)) {
    if (!TEXT[cause]) continue
    if (!best || ms > best.ms) best = { cause, ms }
  }
  if (!best || best.ms / total < minShare) return null
  return { cause: best.cause, text: TEXT[best.cause], share: best.ms / total }
}
