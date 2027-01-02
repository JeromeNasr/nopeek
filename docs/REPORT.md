# TouchType v2 – engineering report

## 1. Audit findings (original app, commit 97c063b)
* ~1,470 lines: React + Vite + Supabase + WebGazer (loaded from `webgazer.cs.brown.edu` at runtime). **No tests, no schema/migrations in the repo**, no CLAUDE.md.
* `.env` with Supabase URL/anon key is tracked (anon keys are public by design, but `.env.example` is now provided).
* Single 835 kB JS bundle (recharts eager). Camera/eye code coupled to routes; WebGazer restarted per page.
* Typing: accuracy decremented counters on Backspace (wrong); WPM from whole-word match only; fixed 60 s; no custom text, punctuation, numbers; re-render of every character per keystroke; 50 ms `setInterval` per render.
* Eye discipline defaulted to **100 %** when no tracking existed, and was saved as if measured.

## 2. Root causes of the eye-tracking problems
1. **Wrong signal**: WebGazer regresses a *screen* coordinate. "Looking at the keyboard" is *off* the screen; the app compared `y > 60 % of window height`, which also fires for the lower screen/footer text and saturates unpredictably for off-screen gaze.
2. **No personal baseline** for "keyboard"; calibration only taught screen points, and was discarded (`webgazer.end()`) on navigation.
3. **No head-pose or temporal reasoning**: one frame over threshold for 400 ms = peek; no blink handling, hysteresis, confidence, or loss handling.
4. **Unavailable ≠ good** was violated (100 % default).
5. Third-party CDN load; privacy claim not verifiable.

## 3. Eye-tracking improvements (see `docs/EYE_TRACKING.md`)
MediaPipe Face Landmarker (iris + head pose) served locally; personal 2-class calibration with measured quality and refusal when unreliable; multi-signal classification with 4 outcomes (screen / keyboard / away / uncertain-unavailable); hysteresis, dwell, blink/loss/reacquisition handling, bounded posture drift; explicit measured-vs-unavailable accounting; camera lifecycle (stops on leave, tab hidden, device lost); GPU→CPU fallback.

## 4. Monkeytype integration & licensing
Source studied; **no code copied** (GPL-3.0 would force TouchType to be GPL-3.0; engine is not separable). Clean-room engine reproduces the behaviours/formulas. Details and what to do if you ever copy code: `NOTICE.md`. I am not a lawyer; if you want to ship Monkeytype code, adopt GPL-3.0 deliberately.

## 5. New typing & training features
Engine (`src/engine`): time (15/30/60/120) / word (10–100) / custom text; punctuation, numbers, quotes, code; per-char feedback, extra chars, word-delete, step-back only into wrong words, WPM/raw/accuracy/consistency/rhythm, per-second history, deterministic seeded text; input via hidden textarea (IME, virtual keyboards, dead keys), timestamps from `event.timeStamp`; direct-DOM smooth caret + 3-line scroll, memoised words.
Curriculum (27 lessons, 6 stages) defined on *physical keys* so it works on 6 layouts; passing requires measured accuracy/speed/consistency/rhythm/correction targets; any lesson can be taken at any time. Deterministic generators for lessons and for targeted drills (keys, bigrams, finger, accuracy, speed, rhythm, numbers, punctuation, capitals, eyes-up).

## 6. Keyboard personalisation
19 layouts (see section 26), detected where possible and selectable, ANSI/ISO, form factor (60/65/75/TKL/full/laptop), per-key finger overrides. Inference where honest: `navigator.keyboard.getLayoutMap()` (Chromium) and observed (code,key) pairs suggest the OS layout; ISO inferred only if an ISO-only key is pressed. **Not possible**: identifying keyboard model/size or which finger pressed a key – stated in the UI.

## 7. Analytics & recommendations
Dashboard answers the four questions with evidence per statement; measured vs partial/unavailable/disabled/uncalibrated/legacy separated; legacy rows' 100 % excluded. Weakness detection uses Wilson bounds, minimum samples and the user's own baselines (keys, slow keys, adjacent-key slips, finger-owned-key groups, slow/error-prone bigrams, character classes, shift, corrections, rhythm/burstiness); improvement trends; ranked recommendations; goals evaluated against real sessions.

## 8. Performance (measured here; headless Chromium, no real GPU)
| | Before | After |
|---|---|---|
| Entry JS | 835 kB (242 kB gz) | 461 kB (135 kB gz); recharts 366 kB, MediaPipe 154 kB, pages lazy |
| Third-party runtime fetch | WebGazer CDN | none (verified: 0 external requests) |
| Face inference | n/a | GPU delegate here was software-emulated: **1060 ms/frame, 0.5 fps** → auto-fallback to CPU: **15 ms/frame, ~13 fps** (no-face frames; faces cost more) |
| JS heap in setup | – | ~26–35 MB |
Per keystroke: 1–2 word components re-render; caret/scroll via DOM transform. I did **not** measure the old app's per-keystroke cost, so no speed-up claim is made for typing.

## 9. Tests (all pass: `npm test` → 103; `npm run lint`; `npm run build`)
Engine (28), keyboard/curriculum/generators/analysis/recommender/goals/dashboard (~45), eye geometry/calibration/classifier/tally (33). Includes simulated typists with known weaknesses and 25 simulated users × scenarios (screen, bottom-of-screen, nodding, away, up, blinks, tracking loss, darkness, drift, sensitivity). Latest simulation: 21/25 simulated setups accepted by calibration (4 refused as too weak), 0.000 false peeks/min, 98.6 % recall on 1-s peeks. **These are simulations of my own feature model; they validate logic, not real webcams.** Browser smoke test (Playwright/Chromium): real keystrokes → results → saved record, 0 console errors; fake-camera test: model/WASM load, guidance, camera release. `npm run test:db`: migration on real PostgreSQL 16.

## 10. Database changes
`supabase/migrations/20261108000000_nopeek_v2.sql`: additive nullable columns on `sessions` (client_id, mode, lesson_id, practice_kind, passed, layout, tracking_status, result, tracking, analysis), `eye_discipline` made nullable, unique `(user_id, client_id)`, index, new `user_profiles`, own-row RLS policies. Idempotent; tested: rows preserved, RLS isolation, duplicate rejection. **You must apply it** (Supabase SQL editor / CLI). Before that the app still saves locally and falls back to legacy columns (untracked sessions then stay local because legacy `eye_discipline` was NOT NULL – I could not inspect your real schema, so this is a best-guess; check it). Calibration never leaves the device.

## 11. Remaining limitations
* No real-webcam validation (none available). Thresholds are principled defaults, not tuned on people.
* Glasses glare, very low light, extreme camera angles, and faces with unusual eyelid geometry may be refused or uncertain by design.
* Looking *down at the screen's bottom edge* vs keyboard relies on calibration including screen corners; users with a camera below the screen may get poor separation.
* Main-thread inference (no worker, see EYE_TRACKING.md). Local session storage capped at 250 sessions.
* Layout/finger overrides: ISO Enter drawn simplified; no non-Latin layouts; IME composition is basic.
* Cloud sync of anonymous local sessions is opt-in ("Add to my account"). Not tested against your live Supabase project (no access).
* Browser matrix: only Chromium tested.

## 12. Needs physical webcam validation
Peek recall/false-peek rates on real people; calibration quality thresholds (d′ 3/2/1.4); dwell defaults (300/450/750 ms); head-nod vs peek disagreement rule; drift adaptation rate; behaviour with glasses/lighting/different cameras; CPU cost with a face present on low-end laptops; detection of GPU-slow fallback on real machines; Firefox/Safari.

## 13. Second pass (TouchType)
Renamed to **TouchType** (local data migrates from the old storage prefix). New design system (self-hosted Geist + JetBrains Mono, accent themes, staggered/entrance animations, count-up results, skeleton loading, reduced-motion support), sticky nav with hover prefetch, focus mode, pace ghost, key sounds + metronome (Web Audio, synthesised), smart keyboard hints, caret styles, text size, daily plan, peek-trigger analysis. Tracking v3: see `docs/EYE_TRACKING.md`.
Tests: 117. Simulation after v3 (25 simulated setups): 21 accepted, 0.026 false peeks/min, 100 % recall of 1-s peeks — still a simulation, not webcam validation. The Supabase project was paused when checked, so the schema and migration remain unverified against production.

## 14. Third pass: Monkeytype engine, smoothness, redesign, tracking v4
**Licence**: now GPL-3.0-only (Monkeytype code included, see `NOTICE.md`).
**Typing**: statistics by Monkeytype's unmodified `events/stats.ts`; input rules ported; rendering is imperative (no UI-framework work per keystroke).
**Measured (headless Chromium, 4x CPU throttle, ~280 keys at 35 ms)**

| | Before | After |
|---|---|---|
| keystroke handler, mean / p95 | 3.03 / 4.4 ms | 0.97 / 1.8 ms |
| with camera tracking: key to 2nd frame, p95 / max | 111 / 548 ms | 37 / 55 ms |
| with camera tracking: long tasks during the run | 24 | 0 |
| tracking rate (CPU) | 13 fps, main thread | 20 fps, worker |
| entry JS | 472 kB (139 gz) | 335 kB (113 gz) |

Key-to-frame latency without the camera is unchanged (about 24 ms, bound by the display refresh in this environment).
**Design**: flat, single accent, three themes (ink, midnight, paper); the home page is the typing test.
**Tests**: 127. Simulation: 21/25 setups accepted, 0.026 false peeks/min, 100 % recall of 1-s peeks; plus a two-style (head-tilt and eyes-only) user where both styles are detected. Still simulation, not webcam validation.

## 15. Fix pass: calibration, lesson result bug, identity
* **Calibration screens were positioned relative to the page, not the window.** The page-entry animation used a CSS transform, which makes `position: fixed` descendants relative to the (long) page. Dots sat at 8-92 % of a ~2600 px page, so the user had to scroll to see them. The wizard is now portalled to `<body>` and verified: overlay height equals the viewport height on a 2608 px page; first dot inside the viewport.
* **Calibration could not start for many users**: "too far" and "too dark" were hard errors disabling the button. Only "no face" blocks now; distance/lighting are advice and the quality check decides.
* **Worker uses the CPU model only.** The GPU path in a worker was untested on real GPUs and could fail silently, which would look like "no face detected". Worker failures now surface as an error.
* **Verified on a real face** (MediaPipe's test portrait as a looping fake webcam, two-state video): landmarks and blendshape features are sane (about 15-20 fps, 17-30 ms/frame on CPU); the wizard completes to "Tracking is ready"; the live label followed the camera with **0.40 s** onset delay (the 400 ms confirm dwell) and **0.15 s** exit delay. A static photo has no sensor noise, so its separation figure is not a real-world number, and it cannot show real eye movement.
* **Bug: finishing a lesson discarded the result screen** (saving progress changed the exercise seed, regenerating the text). Seed is now fixed per visit.
* **Identity**: Paper / Dusk / Moss themes (system light/dark on first run), serif typing text, pill navigation, one-row length selector with options folded away. Feature test (`22` checks across every page and mode) passes with zero console errors.

## 16. Fourth pass: tracking v5, guided calibration, UI clean-up
**Root cause of inaccurate tracking**: at a normal sitting distance (face 10–15 % of a 640 px frame) a hard confidence
gate marked every frame "uncertain", so the tracker never reported "keyboard" although calibration said "Good".
Reproduced with a real face at natural distance and fixed. Details and the new decision model (eyelid signal,
likelihood ratios, hidden Markov filter, percentile posture adaptation): `docs/EYE_TRACKING.md`.

**Calibration**: tones tell you when to look down and back up, rounds advance by themselves, a step indicator shows
where you are, and a 10-second self-check measures detection on the live tracker. A failed recalibration keeps the
working one; v4 calibrations are refit automatically.

**Measured (real-face fake webcam, natural distance)**: look down detected in 0.33–0.36 s, look back in 0.23–0.27 s,
0 false alarms, self-check passed. Not a real-world accuracy figure (see `docs/EYE_TRACKING.md`).

**Typing with tracking running** (headless Chromium, 4× CPU throttle, 310 keys at 35 ms, calibrated tracking switching
between screen and keyboard): handler 1.34 ms mean / 2.5 ms p95; key to second frame 25.8 ms mean / 37 ms p95 / 49 ms max;
0 long tasks. The typing view no longer re-renders on tracker updates; only two small status components subscribe.

**UI**: Settings reorganised into Eye tracking / Typing / Keyboard / Privacy with a section menu; the keyboard editor is
three controls with the map, finger overrides and key tester folded away; typing font option (serif, sans, mono);
sign-in page uses the shared design; the header eye dot only shows while tracking is on; the Type page links to eye
setup; lesson keyboards show only the main block with visible keys; Progress cards no longer stretch into empty boxes;
no sideways scrolling at 390 px on any page (checked automatically).

**Tests**: 134 unit tests; 31 browser feature checks (every page and mode, zero console errors); real-face calibration
+ self-check run; lint and build clean.

## 17. Publishing
A deployed build is **local-only by default**: the Supabase settings moved from `.env` to `.env.development`, which
production builds never read, so no account server is contacted and no data leaves the browser unless accounts are
deliberately configured on the host. Without accounts the sign-in page explains this and the account icon is hidden.
Security headers and page routing are configured for Vercel (`vercel.json`) and Netlify/Cloudflare Pages
(`public/_headers`, `public/_redirects`); a unit test keeps the two in sync.
**Verified on the production build served with those exact headers**: typing test, every page, calibration start with
camera, worker, WebAssembly and face model working; zero Content Security Policy violations (one was found and fixed:
small fonts embedded in the stylesheet), zero requests to other sites, zero console errors; 31 feature checks pass.
A tab left open during a redeploy reloads once and shows the new version (tested by rebuilding under an open tab).
Steps, optional settings (feedback and source links) and the checklist for turning accounts on: `docs/DEPLOY.md`.

## 18. Fifth pass: lighter, plus new features
**Weight** (production build, gzipped): main bundle 129 → 113 kB; the Progress page no longer downloads a 106 kB charting
library (replaced by a ~3 kB SVG chart with hover values); the serif font uses its weight-only file (132 → 58 kB).
**Weak laptops**: Settings → Performance (auto / light / full). Light mode, chosen automatically on machines with 4 or fewer
cores, 4 GB or less memory, or "reduce motion" set, turns off animations and transitions and runs the camera at 12 instead of
24 frames a second. The camera preview and status widgets no longer re-render on every camera frame.
**New**: eyes-up streak (live counter after 8 s, longest stretch on the results and in the share card); keyboard heatmap on
Progress (mistakes or slowness per key, from your own sessions); "Save as image" result card drawn on a canvas.
**Look**: keycap-style buttons with a solid lower edge that presses down, and a logo/favicon based on the F/J home-row bump.
**Tests**: 142 (heatmap scoring, longest stretch). Not verified on a real webcam; the light-mode frame rate is untested on real weak hardware.

## 19. Peek replay and eye-tracking diagnostics
**Peek replay**: the speed graph on the results screen marks each keyboard look as a band, so you can see what your speed did
while your eyes were down. **Why tracking struggled**: unreadable frames are now attributed to a cause (too dark, too far, too
close, face partly out of view, glare or covered eye, head tilted, camera stalled, no face). Live, the status says it
("Too dark to see you"); on the results, a tip appears when at least 12% of the run was lost to one cause.
**Bug fixed**: a look that began before the first keystroke and ended just after was counted as a look *during* the run (negative
start time, inflated count); it now counts only from the first keystroke.
**Checked**: the simulation (25 users) gives 0 false peeks/min and 100% recall of 1-s looks at 20, 12 and 8 fps, so light mode
(12 fps) does not cost accuracy in simulation. Real-face fake-webcam run: calibration good, one real look down drawn as one band,
dim video labelled "Too dark to see you". The simulation is saturated, so it cannot show further accuracy gains; real-world
accuracy on real webcams remains unmeasured.

## 20. Backup and offline
**Back up / restore** (Settings → Privacy & data): download all progress, settings and calibration numbers as one JSON file and restore it
on any browser. Restoring validates the file (only `touchtype.*` entries, every value must be valid JSON, size-limited) and
changes nothing if anything is wrong. This matters because history lives only in the browser.
**Offline / installable**: a small service worker (`public/sw.js`) plus a web manifest. Pages are network-first (a new version
shows as soon as you are online), build files and fonts are cache-first, and the face model/WebAssembly (~17 MB) are cached the
first time eye tracking runs. After one visit the app loads instantly and works offline; tested by going offline in a browser
and visiting every page and typing. Only the app's own files are cached.

## 21. Daily challenge, slowest words, and a results bug
**Daily challenge** (`/daily`, linked from the Type page): one text per calendar date (a different format each weekday: quote,
plain, numbers, punctuation, marathon, code), identical for everyone with that date and the same on every retry. A day is
cleared with a finished run at 95% accuracy or better; the page shows today's status and a streak of consecutive cleared days.
Everything is derived from saved sessions (mode `daily-YYYY-MM-DD`); nothing new is stored.
**Slowest words**: after a run, the words that took longest per letter (time from the previous word's commit, so hesitation
counts) with how many times slower than your typical word, and a "Drill these words" button. Nothing is shown for short or even
runs. **Bug fixed**: pressing space or enter right after finishing (very common) released onto the freshly focused "Next test"
button and restarted the run, discarding the results; clicks are now ignored for 0.8 s after finishing. Also fixed while building:
the daily page first recreated its run on every render (progress reset when saved sessions loaded).
Tests: 154. Browser-checked: sloppy run not cleared, same text on retry, clean run cleared, two slow words named at 7x, drill, streak.

## 22. No-peek run, personal bests, calendar, and four bugs
**Fixed: timed tests could freeze at 0.** A key pressed between the time limit and the next 100 ms clock tick ended the run inside the
engine without showing or saving a result. With a key every ~150 ms this hit roughly one timed test in three.
**Fixed:** typing on past the end could still press "Next test" (keys now count only after a 0.7 s pause; mouse and touch are never
blocked); "New best" vanished once the run was saved and compared unlike runs (now per kind of run, at 90%+ accuracy); the
eye-tracking comparison included the run itself. "Drill these words" no longer overwrites saved custom text (`/practice?kind=words`).
**No-peek run** (`/no-peek`): endless typing that ends at the first look at the keyboard; counts only when tracking was reliable.
**Sound nudge** (off by default): a soft tone when your eyes drop, since an on-screen reminder can't be seen while looking down.
**Progress**: 20-week practice calendar and personal bests per kind of test. **History**: up to 3000 runs (was 250); beyond the newest
200, runs keep their result but not the key-by-key detail. **Offline cache**: files from older builds are removed on update.
**Browser tests are now in the repo** (`npm run test:e2e`, under half a minute): production build with the deployed security headers;
typing, timed tests, lessons, all seven daily formats, backup, phone width, offline, no policy violations, no third-party requests.
Real-face fake webcam: no-peek run ended 0.1 s after the test video's look at 16 s; one nudge tone per look. Not tested on real webcams.

## 23. Firefox and WebKit, camera start/stop, storage and accessibility
Tested for the first time in Firefox 162 and WebKitGTK 2.52 (the engine family Safari uses; not Safari itself), with
recorded face frames in place of a webcam. Both report the same looks down at the same moments (8.8 s to 12.5 s of the clip).

**Eye tracking**
* Leaving a page while the camera was starting could leave the camera on, or leave tracking dead until a reload.
  Stopping now cancels a start in progress at every step (`tracker.js`, `session.js`).
* A tab in the background for 20 s releases the camera, and takes it back when you return.
* MediaPipe needs WebGL to receive frames, even on the CPU. Without it in workers, tracking now runs on the main thread;
  without it anywhere, the app says so and how to turn it on (before: "the model could not be loaded").
* MediaPipe tries to send usage counts and timings to Google every minute. The deployed security policy already blocked this;
  `telemetry.js` now blocks it in the code as well, and a test checks every address in the installed library version.

**Runs and data**
* Storage full: older runs give up their key-by-key detail first; if a run still can't be stored the results say so.
* Restoring a backup that doesn't fit puts everything back instead of leaving half of it.
* Runs with long stretches of no typing (over 10 s and 30% of the run) are not recorded. Lessons are exempt.
* "Best" and the "your best" pace marker count runs of 90%+ accuracy; the marker uses the same kind of run.
* Finger drills follow a customised finger map. "Reset preferences" resets the preferences. Caps Lock warning. No pasting.

**Everything else**
* WCAG AA contrast in all three themes, headings and lists fixed (axe-core: only the deliberately dimmed on-screen keys remain).
* Preview picture for shared links and the "source" link are configured automatically on Vercel.
* Known vulnerabilities in packages: 0. First page: 138 kB of JavaScript gzipped (was 142).
* `.github/workflows/ci.yml` runs lint, unit and browser tests on every push.

Not verified: Safari itself, real webcams, phones, real low-end laptops.

## 24. Phones, race links, and results you can see
* **Typing on phones** did not work with keyboards that compose words (Android): no letter registered. The hidden field is now
  compared before and after each edit (`engine/fieldInput.js`), which also handles autocorrect and backspace. Phones show
  "Tap here to type" and a note that lessons and eye tracking need a computer.
* **Race a friend**: "Challenge a friend" under a result makes a link with the text's recipe (length, kind, seed), the speed and the
  accuracy. No server, no names. `/race` rebuilds the same text and shows the rival's pace as the second marker. The score in a
  link is not proof: anyone can edit it. If the word list changes in a later version, old links give a different text.
* **Results** used to scroll down to the focused button, hiding the score on phones and short screens. The page now stays at the
  top, with the buttons directly under the score.
* **Light performance mode** hid the main line of the speed graph, because only its animation made it visible.
* The result is shown before it is written to storage (or at once if the page closes). With 3000 saved runs and a 6x slower
  processor, the longest pause when a run ends measured 216 ms (315 ms before).
* The complete calibration and quick check were run through the real screens with recorded face frames that follow the prompts:
  calibration "Good", check passed.

Not verified: real phones (Android typing was simulated in Chromium; iPhone not tested).

## 25. A first lesson on a small laptop, honest wording, rollover
Found by walking through the app as a new user at 1366x650 (a 768-pixel laptop minus the browser's own bars).
* Lessons opened scrolled down to the start button and then ran with the numbers off screen or the on-screen keyboard cut off at the
  home row. They now open at the instructions, and text and keyboard fit the window together (two lines of text, smaller keys).
* After a passed lesson the main button (and Enter) goes to the next lesson; it used to be "Next test".
* The coach and Progress called letter pairs "0.8x slower", which is faster. A pair is now called slower only from 1.2x.
* The coach no longer sends someone who averages 60+ WPM and never opened a lesson to the home-row lesson.
* Progress: plain names for runs, no holes in the layout, no empty eye-tracking tables. Practice shows the top two suggestions and
  links to the coach for the rest.
* **Rollover** (`engine/rollover.js`): the share of keys pressed before the previous one is released, on the results and Progress
  pages. Reference: Dhakal, Feit, Kristensson and Oulasvirta, "Observations on Typing from 136 Million Keystrokes", CHI 2018, where the
  fastest typists did this for 40-70% of key presses. That is a correlation; the app does not claim that training it makes you faster.
  Not available for on-screen keyboards, and older runs have none.

## 26. Other keyboards, and pages that fail to download

**Failed downloads.** The app reloaded itself whenever a page file could not be downloaded, including the background downloads a few seconds after opening. On a bad connection this wiped the run in progress (reproduced: typed letters 6 → 0, two page loads). Now only opening a page can reload, at most once a minute, so a tab left open across several updates also keeps working. If a page still cannot be downloaded, it says so and offers to load it again. Code: `src/lib/openPage.js`.

**Lessons follow the layout.** Exercises already used the right keys, but the instructions named US QWERTY keys ("A S D F"), the AZERTY number lesson produced `&é"` instead of digits, "All letters" left out letters that sit outside the usual three rows (V, W and Z on Dvorak), and the AZERTY `8` key was missing. `localizeLesson` in `src/training/lessons.js` now writes the text for each layout. All six original layouts were compared key by key with xkeyboard-config; the AZERTY `8` and one label next to it were the only differences.

**13 more layouts**, from the same database: Colemak-DH, Workman, Spanish (Spain, Latin America), Portuguese (Brazil, Portugal), Italian, Swedish/Finnish, Norwegian, Danish, Swiss German, Belgian, French (Canada).

**Detection.** Until a keyboard is saved in Settings, the layout reported by the browser is used (Chromium). In other browsers it is recognised from typed keys once 40 of them clearly match another layout. Limits: layouts that differ only in accented letters (US and Danish, for example) cannot be told apart that way, so those have to be chosen by hand outside Chromium. The practice words are English on every layout.

**Checked:** unit tests for every layout and lesson; browser tests for detection (reported and typed), AZERTY digits, failed background downloads and old tabs; Firefox and WebKit builds with real key events through a full lesson. **Not checked:** physical non-US keyboards, Safari itself.

## 27. Practice in eleven languages, translated pages, AltGr

**Languages.** Tests, races, drills, no-peek runs and lessons can use Spanish, French, German, Portuguese, Italian, Dutch, Swedish, Norwegian, Danish or Finnish words (`src/data/languages.js`, about 1,000 words each, from Monkeytype's lists). A list is 7–10 kB and is downloaded only when chosen. Visitors whose browser or keyboard points to one of these languages get a one-line offer below the test. "Accents" is on when the chosen keyboard can type every word and off otherwise; it can be switched. Race links carry the language, and each language has its own personal bests. Letters that need an accent key get a two-key hint on the on-screen keyboard. Quotes, code, passages, the daily challenge and the interface itself are English.

**Translated pages.** Browser translation replaced the words to type and, because it moves nodes that React owns, finishing a run ended in "Something went wrong" (reproduced by simulating what translation does to the page). The typing text, live numbers, score and keyboard are now marked `translate="no"`, and `src/lib/translationSafe.js` keeps the rest working. Sentences that change while a page is translated may show the older translation.

**AltGr.** Symbols such as `@ { [` were dropped when AltGr is reported as Ctrl + Alt. They are now accepted; other Ctrl and Alt combinations stay shortcuts.

**Mistake analysis.** `ñ`, `é` and similar letters counted as symbols; they now count as letters.

**Checked:** word lists against the matching keyboard layouts, all lessons in all languages, and browser tests for the offer, download, failure and retry, race links, records, AltGr and translation. **Not checked:** the word lists by native speakers, Google Translate itself, and physical keyboards.

## 28. Several tabs, tabs left open overnight, first visit on a slow connection

**Several tabs.** Each tab kept its own copy of the settings and saved all of it, so changing one setting in an older tab undid what another tab had just saved (reproduced with the theme and the typing font). New runs did not show up in other open tabs either. Tabs now listen for each other's changes (`src/data/otherTabs.js`): settings, runs, keyboard, goals, eye-tracking settings and calibration. A run being typed is not disturbed by a run saved elsewhere. Choosing another language or keyboard layout in one tab does start a new text in the others.

**Overnight.** The daily challenge page kept yesterday's text in a tab left open, while its date could change on its own. It now moves to the new day when you return to the tab, never in the middle of a run (`src/lib/useToday.js`). Today's plan and the calendar follow the same date.

**First visit.** The page stayed empty until the whole app had downloaded. `index.html` now contains the page frame, and `public/theme.js` sets the colours first. Measured in Chromium at 1.6 Mbit/s, 150 ms latency and a 4x slower processor (median of three): something visible after 508 ms instead of 1328 ms. The text can be typed at about the same time as before (1386 ms, before 1348 ms). Putting the menu text or font preloads into the frame was tried and dropped: it delayed typing by about 0.4 s.

**Caret.** If the typing font arrives after the text, the caret is placed again.

**Memory.** After 3, 23 and 43 runs in one tab the page held the same number of elements and listeners, so finished runs are released.

**Checked:** unit and browser tests for all of the above, Firefox and WebKit builds with real key events. **Not checked:** a real slow connection or an old laptop.

## 29. Long texts, narrow and zoomed windows, damaged data

**Drifting lines.** Each line of text was 1 to 2 pixels taller than the scrolling assumed. After a few dozen lines the line being typed sat in the wrong place and partly outside the window (measured: 41 to 79 pixels from the top, where it should always be 67). It now stays at 67 on a desktop window and at 50 on a phone-sized one for all 400 words tested.

**Pasted text.** Invisible characters from web pages (soft hyphens, zero-width spaces) had to be typed although no key produces them; they are removed. Accents stored apart from their letter are joined to it. Words wider than the window, such as web addresses, break into lines.

**Narrow and low windows.** Nothing is wider than the window at 320 pixels. At 200% zoom the text could start below the edge; the first key now brings all of it into view. In a narrow window the row of live numbers could wrap at the first correct letter and push the text down; it no longer wraps. The text size setting now also works on phones.

**Damaged data and links.** One damaged entry in the saved runs stopped every page from loading; such entries are skipped. Drill links with missing parts open a normal drill instead of the word "undefined", and `/learn/constructor` says that there is no such lesson.

**Accessibility.** Every page has its own title. An axe scan of 13 pages in the three themes reports one thing: the faded keys on the lesson keyboard have low contrast, which is intended because the lesson does not use them. Their finger labels are now hidden.

**Checked:** 20 kinds of damaged data on 10 pages, 19 odd links and 9 odd texts, plus unit and browser tests. **Not checked:** real phones, real screen readers.

## 30. What the coach concludes, checked with simulated typists

The mistake analysis compared each typed letter with the letter expected at that position. After one skipped or extra letter, every later letter of the word counted as a mistake on a key that was pressed correctly. It also flagged weak keys and pairs with a formula that is too easily convinced by a few mistakes.

`classifySlips` (`src/training/analysis.js`) now works out what happened: wrong key, letter left out, two letters swapped, or key pressed twice. Later letters of the same word are ignored until the mistake is corrected. A key, finger or pair is reported only if chance is an unlikely explanation (exact binomial test against the rest of the person's typing), and a pair only if it is worse than its second key alone. Speed and accuracy are unchanged; they still come from Monkeytype's code.

Measured with simulated typists whose weak spots are known (wrong keys, omissions, swaps, extra keys; corrected at once, late or never):

| | before | after |
|---|---|---|
| flagged keys that really are weak (five settings) | 88-98% | 98-100% |
| weak keys found, 12% against 4% elsewhere | 43% | 51% |
| weak keys found, other settings | 69-95% | 63-94% |
| told about a weak key without having one (3% errors everywhere) | 42 of 200 | 22 of 200 |
| reported mix-ups that really happened | 57-59% | 100% |
| letter pairs reported: right / wrong (200 typists) | 125 / 851 | 139 / 50 |
| error rate shown for ordinary keys, set to 2% | 3.0% | 1.5% |

The last row is below 2% because swaps and double presses are now counted separately. These typists are a model, not people, and the limits were chosen on the same kind of model, so expect real results to be less clean. Runs saved before this version keep their old analysis, and the coach reads the last 30 runs, so it takes about 30 new runs until only the new analysis counts.

Progress shows how mistakes happen once there are 20 of them, and the coach suggests rhythm practice when swapped letters are common.

**Records.** Code, quotes and words with punctuation or numbers now have their own personal bests. Older runs of those kinds stay among the plain ones, because their text was not saved.

**Long runs.** Handling a key took about 3 ms (median, 6x slower processor) at the start, after 300 and after 900 words.

## 31. Coach: slow keys, honest trends, plain advice

**Slow keys.** The coach looked at mistakes only, so somebody who hits every key but searches for a few of them got no advice. Keys and letter pairs that take clearly longer are now named, with a drill. The first version of that rule named far too much, because single gaps between keys vary by about 45% and people hesitate now and then. `surelySlower` (`src/training/analysis.js`) subtracts what chance alone can do, a hesitation counts as at most three usual gaps, and a key that is slow only inside one pair is not called slow.

Measured with simulated typists whose slow keys are known (40 words a run, ordinary differences between keys, 2 to 5% hesitations):

| | before | now |
|---|---|---|
| keys wrongly called slow, per typist | 0.1-0.7 | 0.05-0.2 |
| letter pairs wrongly called slow, per typist | 1.7-12 | 0-0.01 |
| slow keys found (1.7 times slower) after 3 / 8 / 20 runs, of 120 | 89 / 101 / 106 | 99 / 117 / 120 |
| slow pairs found (1.9 times slower) after 3 / 8 / 20 runs, of 120 | 32 / 80 / 108 | 9 / 42 / 93 |

The last row is the price: a pair is named only after enough presses, so real ones show up later. Naming ten wrong pairs to find one sooner was the worse deal.

**Trends.** "Improving" and "worsening" compared two error rates without asking whether the difference could be chance. For simulated typists who do not change at all (12% errors on a key), the coach reported one in 86, 58 and 35% of cases (after 6, 12 and 30 runs). It now does so in 10 to 11%. The price again: a real drop from 16 to 8% is called an improvement after 30 runs in 56% of cases, before in 82%.

**A missing value is not zero.** Very short runs have no rhythm value. The average counted that as 0 of 100 and told people with good accuracy to work on their rhythm. Such runs are now left out.

**Wording.** Advice names the keys in the title and on the button ("Drill R, B"), says what happened ("R: 14% missed over 210 presses, mostly T instead") and does not repeat the same key under a finger, a mix-up and a pair. Speed and accuracy are judged on tests if there are any, because drills are hard on purpose.

These typists are a model, not people, so expect real results to be less clean.

## 32. Eye tracking, checked on recordings of real people

Until now the camera part was checked with a photo and with simulations. This time it ran on public recordings of a man and a woman who look down, nod, tilt and turn their heads, lift the chin, smile and frown. That turned up mistakes no simulation had shown; numbers and limits are in `docs/EYE_TRACKING.md`.

* **Narrowed eyes were called a look at the keyboard**: a frown, a laugh, bright light. The lower eyelid now decides: it is pushed up by a blink or a squint, but not by a look down.
* **A deep look was missed**, because eyes that far down look shut. Same rule, other direction.
* **A head tilted to one side looked like a head bent down** when the camera was not straight ahead. The angle is now measured along the nose.
* **Leaning back for a few seconds** became the new "normal", and the usual posture then counted as half a look down. The eyes, which do not move when only the head does, now settle it.
* **Slow computers could not calibrate.** Steps lasted a fixed time, however few pictures arrived. They now last until there are enough, up to 2.5 times as long.
* **Some people's lids move during a look**, from almost shut to half open. The filter for blinks threw those pictures away and the calibration was refused. It now recognises them.
* **Time accounting.** Moments between two states were counted twice or not at all. Every moment now counts once, and the parts add up to the length of the run.

Existing calibrations stay valid and are fitted again automatically.

## 33. Progress page

It showed everything at once: more than a dozen blocks, several of them empty for most people. It now opens with your speed, whether it changes, and one thing to do next. The rest is one click away: Keys, Eyes and History, each with its own address, so links and "back" work. Blocks without data say what is needed instead of showing zeros. Speed and accuracy each have their own chart with their own scale; they used to share one chart with two scales. The app now says "run" everywhere instead of switching between "run" and "session".

## 34. Eye tracking, measured on 51 people

The last check had two people in it, and neither of them typed. This one used a public data set: 51 people who type in front of a webcam while a professional eye tracker records where they look. It is the first measurement of how often TouchType is right. Method, all numbers and limits are in `docs/EYE_TRACKING.md`.

* **Half of the quick looks were missed.** Nearly every look of more than half a second was noticed, but only 44 % of those of 0.3 to 0.5 s. Now it is 83 %, and 51 % instead of 26 % of the even quicker ones.
* **The first attempt was not good enough.** Counting shorter looks found more of them, but on people it had not been tried on before it also reported twice as many looks that were none, mostly blinks. Blinks shut quickly and open slowly; the lids can take half a second. Time now counts only while the eyes are open and rest at the height of the keyboard. That leaves 0.2 looks a minute that were none, as before, and halves the mistakes.
* **"Brief glances" are gone from the results.** The eye tracker showed that most of them were blinks.
* **The camera ran at 15 pictures a second, not 24.** Most cameras deliver a picture every 33 ms, and "at least 42 ms after the last one" takes every second of those. Measured on the recordings, 15 evenly spaced pictures find as many looks as 24, so 15 it is, and 10 in light mode.
* **The price**: in the recordings of two people who move their heads, strong nodding is now taken for a look 6 % of the time instead of 1 %. People who type do not seem to nod like that; in the 51 recordings looks that were none did not increase.
* **No better for reading.** On recordings of the same people searching the web, which nothing had been tried on, old and new version both report about 0.7 looks a minute that were none. Much of that comes from test calibrations that did not contain the lower part of the screen: with ones that do, 7 instead of 28 in the same recordings. The app's own calibration has two dots at the bottom of the screen.
* **The 10-second check learns a look it does not know.** To somebody who bends further down while calibrating than while typing it used to say "look down more clearly", the wrong direction. Now it adds the look it was shown to the calibration, if the tracker then recognises clearly more of it. That does not repair everything: with calibrations from people's deepest looks the mistakes go from 0.87 to 0.78 a minute, with normal ones there are 0.66.

The eye tracking panel tells users the numbers for typing under "How accurate is it?".

## 35. Learn, Practice, Coach: one next step

**Learn** showed 27 lesson cards at once and "Continue: lesson 1.1" to people who had not started. It now opens with the next lesson beside a small keyboard: new keys are filled, keys you have learned are tinted, so the keyboard fills up as you go. Below it the six stages are a plain list with only the current one open.

**The path goes on from the furthest lesson you passed.** Any lesson could be taken early, but after passing 3.3 the app still sent you to 1.1. Lessons you skipped stay open and can be taken at any time.

**Coach** gave six cards the same weight, each with its own bright button. The first one is now the one to start with; the others follow as a list. **Practice** has no empty area any more when there is nothing personal to show yet.

**Scores checked a second time.** `tests/scores.test.js` types 1,000 random runs with mistakes, corrections, extra letters and accents, and works out speed, raw speed and accuracy from nothing but the keys pressed, without the engine's own records. All three match to the hundredth.
