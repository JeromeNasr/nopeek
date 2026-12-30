import { Suspense, lazy, useEffect } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import CameraThumb from './components/CameraThumb.jsx'
import EyeStatus from './components/EyeStatus.jsx'
import { ErrorBoundary, Spinner } from './components/ui.jsx'
import { openPage, preload } from './lib/openPage.js'
import { TrainingProvider } from './data/TrainingContext.jsx'
import { useAuth } from './data/useAuth.js'
import './lib/prefs.js'
import { SITE } from './lib/site.js'
import Home from './pages/Test.jsx'

// Everything except the landing page is split out so first load stays small.
const pages = {
  learn: () => import('./pages/Learn.jsx'),
  practice: () => import('./pages/Practice.jsx'),
  test: () => Promise.resolve(),
  analyze: () => import('./pages/Analyze.jsx'),
  improve: () => import('./pages/Improve.jsx'),
  setup: () => import('./pages/Setup.jsx'),
  login: () => import('./pages/Login.jsx'),
  daily: () => import('./pages/Daily.jsx'),
  noPeek: () => import('./pages/NoPeek.jsx'),
  race: () => import('./pages/Race.jsx'),
}
const Learn = lazy(() => openPage(pages.learn))
const LessonPage = lazy(() => openPage(pages.learn).then((m) => ({ default: m.LessonPage })))
const FingerGuide = lazy(() => openPage(pages.learn).then((m) => ({ default: m.FingerGuide })))
const Practice = lazy(() => openPage(pages.practice))
const Analyze = lazy(() => openPage(pages.analyze))
const Improve = lazy(() => openPage(pages.improve))
const Setup = lazy(() => openPage(pages.setup))
const Login = lazy(() => openPage(pages.login))
const Daily = lazy(() => openPage(pages.daily))
const NoPeek = lazy(() => openPage(pages.noPeek))
const Race = lazy(() => openPage(pages.race))

const navLinks = [
  { to: '/', label: 'Type', key: 'test' },
  { to: '/learn', label: 'Learn', key: 'learn' },
  { to: '/practice', label: 'Practice', key: 'practice' },
  { to: '/analyze', label: 'Progress', key: 'analyze' },
  { to: '/improve', label: 'Coach', key: 'improve' },
]

const pillCls = ({ isActive }) =>
  ['btn block rounded-full px-3.5 py-1.5 text-sm max-sm:px-2.5 max-[22.4rem]:px-1 max-[22.4rem]:text-[0.8125rem] max-[22.4rem]:leading-5', isActive ? 'bg-zinc-800 text-white' : 'btn-flat text-zinc-500 hover:text-zinc-100'].join(' ')

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-serif text-[1.35rem] font-semibold leading-none tracking-tight text-white">
      <svg viewBox="0 0 32 32" className="logo-mark h-7 w-7" aria-hidden="true">
        <rect x="1" y="1" width="30" height="26" rx="8" fill="var(--accent)" />
        <rect x="1" y="21" width="30" height="8" rx="4" fill="color-mix(in oklab, var(--accent) 55%, black)" />
        <path d="M10 10h12M16 10v9" stroke="var(--on-accent)" strokeWidth="3.4" strokeLinecap="round" fill="none" />
        <rect x="8" y="24" width="6" height="2" rx="1" fill="var(--on-accent)" opacity=".5" />
        <rect x="18" y="24" width="6" height="2" rx="1" fill="var(--on-accent)" opacity=".5" />
      </svg>
      touchtype
    </span>
  )
}

function Icon({ d }) {
  return <svg viewBox="0 0 24 24" className="h-[1.15rem] w-[1.15rem]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
}

function Navbar() {
  const { user } = useAuth()
  const iconCls = ({ isActive }) => ['btn flex h-9 w-9 items-center justify-center rounded-full', isActive ? 'bg-zinc-800 text-white' : 'btn-flat text-zinc-500 hover:bg-zinc-900 hover:text-zinc-100'].join(' ')
  return (
    <header className="chrome">
      <nav aria-label="Main" className="mx-auto grid max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-y-3 px-6 py-5 max-sm:grid-cols-[1fr_auto] max-[22.4rem]:px-3">
        <NavLink to="/" aria-label="TouchType home" className="justify-self-start rounded-md"><Logo /></NavLink>
        <ul className="flex items-center gap-0.5 rounded-full bg-zinc-900 p-1 max-sm:order-3 max-sm:col-span-2 max-sm:w-full max-sm:justify-between">
          {navLinks.map(({ to, label, key }) => (
            <li key={to}><NavLink to={to} end={to === '/'} className={pillCls} onMouseEnter={() => preload(pages[key])} onFocus={() => preload(pages[key])}>{label}</NavLink></li>
          ))}
        </ul>
        <div className="flex items-center justify-self-end">
          <EyeStatus compact hideWhenOff className="mr-2" />
          <NavLink to="/setup" className={iconCls} onMouseEnter={() => preload(pages.setup)} aria-label="Settings" title="Settings">
            <Icon d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-2.5a7.7 7.7 0 0 0 0-1l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.7 7.7 0 0 0 0 1l-2 1.6 2 3.4 2.4-1c.5.4 1.1.7 1.7 1l.4 2.5h4l.4-2.5c.6-.3 1.2-.6 1.7-1l2.4 1 2-3.4-2-1.6Z" />
          </NavLink>
          {SITE.accounts && (
            <NavLink to="/login" className={iconCls} onMouseEnter={() => preload(pages.login)} aria-label={user ? 'Account' : 'Sign in'} title={user ? 'Account' : 'Sign in'}>
              <Icon d="M20 21a8 8 0 1 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
            </NavLink>
          )}
        </div>
      </nav>
    </header>
  )
}

const TITLES = { '/learn': 'Learn', '/learn/fingers': 'Finger guide', '/practice': 'Practice', '/daily': 'Daily challenge', '/no-peek': 'No-peek run', '/race': 'Race a friend', '/analyze': 'Progress', '/improve': 'Coach', '/setup': 'Settings', '/login': 'Account' }
const HOME_TITLE = document.title

function Shell() {
  const { pathname } = useLocation()
  // browser tabs, history and screen readers tell pages apart by their title
  useEffect(() => {
    const name = TITLES[pathname] ?? (/^\/learn\/\d/.test(pathname) ? `Lesson ${pathname.slice(7)}` : null)
    document.title = name ? `${name} – TouchType` : HOME_TITLE
  }, [pathname])
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  // warm the most likely next pages once the browser is idle
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((f) => setTimeout(f, 1500))
    const id = idle(() => [pages.learn, pages.practice].forEach(preload))
    // a little later, the rest, so the whole app also works offline after one visit
    const later = setTimeout(() => idle(() => [pages.analyze, pages.improve, pages.setup, pages.daily, pages.noPeek, pages.race, ...(SITE.accounts ? [pages.login] : [])].forEach(preload)), 4000)
    return () => { (window.cancelIdleCallback ?? clearTimeout)(id); clearTimeout(later) }
  }, [])
  return (
    <div className="flex min-h-screen flex-col text-zinc-100">
      <a href="#main" className="skip-link">Skip to content</a>
      <Navbar />
      <main id="main" className="flex-1">
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<div className="mx-auto max-w-5xl px-6 py-10"><Spinner /></div>}>
            <div key={pathname} className="page-enter">
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/learn" element={<Learn />} />
                <Route path="/learn/fingers" element={<FingerGuide />} />
                <Route path="/learn/:id" element={<LessonPage />} />
                <Route path="/practice" element={<Practice />} />
                <Route path="/daily" element={<Daily />} />
                <Route path="/no-peek" element={<NoPeek />} />
                <Route path="/race" element={<Race />} />
                <Route path="/test" element={<Navigate to="/" replace />} />
                <Route path="/analyze" element={<Analyze />} />
                <Route path="/improve" element={<Improve />} />
                <Route path="/setup" element={<Setup />} />
                <Route path="/login" element={<Login />} />
                {/* routes from earlier versions */}
                <Route path="/type" element={<Navigate to="/" replace />} />
                <Route path="/dashboard" element={<Navigate to="/analyze" replace />} />
                <Route path="/calibrate" element={<Navigate to="/setup" replace />} />
                <Route path="*" element={<div className="mx-auto max-w-xl px-6 py-24 text-center"><h1 className="text-2xl font-semibold text-white">Page not found</h1><p className="mt-3 text-sm text-zinc-400">That address doesn&apos;t exist. <NavLink to="/" className="text-zinc-100 underline underline-offset-4">Go to the typing test</NavLink></p></div>} />
              </Routes>
            </div>
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="chrome mx-auto flex w-full max-w-5xl flex-wrap justify-between gap-2 px-6 py-6 text-xs text-zinc-500">
        <NavLink to="/setup#privacy" className="hover:text-zinc-400">Your camera never leaves this device · privacy</NavLink>
        <span>
          {SITE.feedbackUrl && <><a className="underline hover:text-zinc-400" href={SITE.feedbackUrl} target="_blank" rel="noreferrer">Send feedback</a> · </>}
          Typing statistics by <a className="underline hover:text-zinc-400" href="https://github.com/monkeytypegame/monkeytype" target="_blank" rel="noreferrer">Monkeytype</a> (GPL-3.0)
          {SITE.sourceUrl && <> · <a className="underline hover:text-zinc-400" href={SITE.sourceUrl} target="_blank" rel="noreferrer">source</a></>}
        </span>
      </footer>
      {['/', '/practice', '/daily', '/no-peek', '/race'].includes(pathname) || pathname.startsWith('/learn/') ? <CameraThumb /> : null}
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <TrainingProvider>
        <Shell />
      </TrainingProvider>
    </BrowserRouter>
  )
}
