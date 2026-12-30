/** The run on screen, if any. Lets the rest of the page wait instead of pulling the text away mid-run. */
let current = null

export function setActiveRun(engine) {
  current = engine
  return () => { if (current === engine) current = null }
}

export const runInProgress = () => Boolean(current?.started && !current.finished)
export const resultOnScreen = () => Boolean(current?.finished)
