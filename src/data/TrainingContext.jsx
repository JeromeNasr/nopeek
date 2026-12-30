import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LAYOUTS, layoutFromLayoutMap, suggestLayout } from '../training/keyboard.js'
import { computeProgress } from '../training/lessons.js'
import { buildRecommendations } from '../training/recommender.js'
import { onOtherTab } from './otherTabs.js'
import { claimLocalSessions, loadSessions, pullKeyboardProfile, readKeyboardProfile, readLayoutObservations, saveKeyboardProfile } from './repo.js'
import { TrainingCtx } from './trainingContext.js'
import { useAuth } from './useAuth.js'

export function TrainingProvider({ children }) {
  const { user, loading: authLoading } = useAuth()
  const [sessions, setSessions] = useState([])
  const [meta, setMeta] = useState({ cloudError: null, pendingLocal: 0, signedIn: false })
  const [loading, setLoading] = useState(true)
  const [profile, setProfileState] = useState(readKeyboardProfile)
  const loadId = useRef(0)

  const refresh = useCallback(async () => {
    const id = ++loadId.current
    const res = await loadSessions()
    if (id !== loadId.current) return
    setSessions(res.sessions)
    setMeta({ cloudError: res.cloudError, pendingLocal: res.pendingLocal, signedIn: res.signedIn })
    setLoading(false)
  }, [])

  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    ;(async () => {
      if (user) {
        const remote = await pullKeyboardProfile()
        if (remote && !cancelled) setProfileState(remote)
      }
      if (!cancelled) await refresh()
    })()
    return () => {
      cancelled = true
    }
  }, [user, authLoading, refresh])

  useEffect(() => {
    const stop = [onOtherTab('sessions.v1', refresh), onOtherTab('keyboard.v1', () => setProfileState(readKeyboardProfile()))]
    return () => stop.forEach((f) => f())
  }, [refresh])

  const setProfile = useCallback(async (next) => {
    const res = await saveKeyboardProfile(next)
    setProfileState(res.profile)
    return res
  }, [])

  // Until someone picks a keyboard in Settings, follow the one they have: Chromium reports it (without asking
  // for anything), other browsers show it through the keys that were typed. Called when a page opens, never
  // during a run, because a new layout means new words.
  const followLayout = useCallback(async () => {
    if (readKeyboardProfile().setupComplete) return
    const reported = await Promise.resolve(navigator.keyboard?.getLayoutMap?.()).catch(() => null)
    const cur = readKeyboardProfile()
    const typed = suggestLayout(readLayoutObservations().pairs, cur.layout)
    const match = (reported && layoutFromLayoutMap(reported)) || (typed?.score >= 0.9 ? typed : null)
    if (!match || cur.setupComplete || match.id === cur.layout) return
    await setProfile({ ...cur, layout: match.id, physical: LAYOUTS[match.id].defaultPhysical })
  }, [setProfile])
  useEffect(() => { Promise.resolve().then(followLayout).catch(() => {}) }, [followLayout])

  const claim = useCallback(async () => {
    const res = await claimLocalSessions()
    await refresh()
    return res
  }, [refresh])

  const attempts = useMemo(
    () => sessions.filter((s) => s.lesson_id).map((s) => ({ lessonId: s.lesson_id, passed: !!s.passed, wpm: s.wpm, accuracy: s.accuracy, at: s.created_at })),
    [sessions],
  )
  const progress = useMemo(() => computeProgress(attempts), [attempts])
  const rec = useMemo(() => buildRecommendations({ sessions, profile, attempts }), [sessions, profile, attempts])

  const value = useMemo(
    () => ({ sessions, loading, profile, setProfile, refresh, attempts, progress, rec, user, claim, followLayout, ...meta }),
    [sessions, loading, profile, setProfile, followLayout, refresh, attempts, progress, rec, user, claim, meta],
  )
  return <TrainingCtx.Provider value={value}>{children}</TrainingCtx.Provider>
}
