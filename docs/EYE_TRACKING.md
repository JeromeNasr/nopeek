# Eye tracking design (v5)

**Pipeline** (`src/eye/`): camera (`tracker.js`, 640×480, 15 pictures a second, 10 in light mode, fewer when the computer
is busy, none while the tab is hidden; `pace.js` chooses the pictures) → MediaPipe Face Landmarker in a **Web Worker**
(`worker.js`, CPU, frames transferred as `ImageBitmap`; 478 landmarks, blendshapes and the facial transformation matrix)
→ `landmarks.js` features → `classifier.js` (decision) → `tally.js` (per-session accounting). Model and WASM are served
from this origin; frames never leave the tab and are never stored.

## Signals
Seven per-frame signals, all relative to the user's own calibration:

| signal | what it measures |
|---|---|
| `pitch` | how far the nose points up or down, from the transformation matrix; it stays right when the head leans to one side |
| `gazeV` | iris height in eye-widths, in an eye-aligned (roll-invariant) frame |
| `gazeLid` | iris position between the lids |
| `lidTop` | upper-eyelid height relative to the eye corners (new in v5: the upper lid follows the eyes down) |
| `openness` | eye opening |
| `lookDown` | MediaPipe's `eyeLookDown − eyeLookUp` blendshapes |
| `blink` | blink blendshape |

The **lower** eyelid is not a signal of its own but decides what lowered lids mean. A blink, a squint or a laugh pushes
it up (by about 0.06 eye widths in the recordings below); a look down leaves it where it is.

## Decision model
1. **Projection.** Regularised LDA turns the signals into one score *t* (0 = screen, 1 = keyboard). Each distinct way of
   peeking captured during calibration (head tilt, eyes only) is its own prototype; *t* is the best match.
2. **Evidence.** Robust Student-t densities of *t* for screen and keyboard, fitted on the calibration and deliberately
   widened, give a per-frame log-likelihood ratio, clamped to ±3 and scaled by frame confidence.
3. **Filter.** A two-state continuous-time hidden Markov filter accumulates that evidence into P(keyboard)
   (switching rates 0.25/s to keyboard, 1/s back). One odd frame cannot flip the state; consistent evidence does quickly.
4. **Looks.** A look at the keyboard counts when the filter was sure (P ≥ 0.9; strict 0.85, relaxed 0.95) and the eyes
   **rested** at the height of the keyboard (*t* ≥ 0.6) for 220 ms (strict 150 ms, relaxed 450 ms). In a blink the lids
   pass that height too: they shut within about 0.13 s and then open again, often so slowly that it takes them half a
   second. So time counts only while the eyes are open and *t* is not falling. Falling means faster than from the
   keyboard to the screen in one second, plus twice the change from picture to picture that is usual for this person and
   camera (learned while they look at the screen). Times are interpolated between two pictures, because a quick look is
   only on four or five of them. Somebody who looked further down in the calibration than
   they do while typing may not reach that height: for them 500 ms of rest beyond the point where screen and keyboard are
   equally likely is enough. Back to the screen when P ≤ 0.35 for 150 ms. Begin and end are back-dated to the moment when
   the score passed that point.
5. **Eyelids.** Lids that look shut are read together with the lower lid (`readLids`): shut (a blink: no evidence),
   squint (the lids say nothing; the head may still vouch for the screen, never for the keyboard), or lowered (a deep look
   down: evidence as usual). If it stays unclear for over 600 ms it counts weakly as keyboard.
6. **Special cases.** Head dipped with the eyes still up = `uncertain`, not a peek. Head tilted over 25° to the side:
   judged by the eyes alone. Head turned / eyes sideways / looking up = `away`. No face for 600 ms = `unavailable`, but a
   look or a turn that hides the face from the camera goes on for up to 8 s. 3 good frames to re-acquire.
7. **Posture.** The screen baseline follows slow drift: the 15th percentile of the last 20 s of scores nudges an offset
   (bounded). The eyes alone have their own offset: when the head comes down from a higher position the tracker had got
   used to, it counts as a look only if the eyes are lowered too. "I moved – re-centre" resets it from 1.5 s of
   screen-looking.

## The bug behind "tracking isn't accurate"
Frame confidence used a hard gate: a face narrower than 15 % of the frame got confidence 0.3, which made every frame
`uncertain`. At a normal sitting distance with a laptop camera the face is about 10–15 % of the frame, so tracking never
left "uncertain/unavailable" while calibration (which did not apply that gate) reported "Good". Confidence factors are now
soft (small face, face at the edge, darkness, eyes disagreeing, strong roll), and only a missing face blocks.
Reproduced and verified with a real face at natural distance (below).

## Calibration (`calibration.js`, UI in `components/EyeSetup.jsx`)
Position check → six dots at the real screen edges (2 s each) → two keyboard looks (3.6 s each) driven by **tones** (falling = look
down, rising = look back up; you cannot read the screen while looking at the keys) → result → **10-second check**:
look at the screen, at the falling tone look at the keys, at the rising tone look back. The check runs on the live
tracker and reports detection delay, return delay and false alarms, with a fix for each failure.
Each step waits until it has enough usable pictures (10 per dot, 28 per look; blinks do not count), up to 2.5 times as long
on a slow computer. During a look low lids are left out as blinks only while they are few: some people's lids go from almost
shut to half open within one look.
Quality: separation d′ plus screen/keyboard misread rates from the LLR sign, using the worse of in-sample and
cross-validated (each capture held out). Good and fair are used; poor and insufficient are refused.
A failed recalibration **keeps the previous working calibration**. Calibration numbers stored by v4 are refit into v5
automatically, and v5 calibrations are fitted again when the fit improves (`PROFILE_FIT`), so updating does not force a
recalibration. "Teach" (2 s of labelled data) refits only if the result stays usable.

## Accounting
Time is bucketed screen / keyboard / away / uncertain / unavailable, every moment exactly once, and the buckets add up to the
length of the run. A run is scored only when at least 70 % was measured. Disabled, uncalibrated, unavailable and partial runs
carry **no** "eyes on the screen" figure and never count as good.

## Evidence (what was measured, and what was not)
**Recordings of real people.** Three public videos (Intel, `intel-iot-devkit/sample-videos`, CC BY 4.0; not part of this
repository) show a man and a woman, filmed from the front and from the side. They look at the camera, look down, bend far
down, nod, tilt and turn the head, lift the chin, smile and frown. I labelled what they do, second by second, and ran the
calibration and the tracker over them the way the app does: 96 calibrations, at 5, 8 and 12 pictures a second.

Share of the time the tracker said "keyboard", averaged over all calibrations, with the worst single case in brackets.
"Before" is the version published until 31 December 2026, with the pictures its calibration would have collected; its
figures come from the 63 calibrations that worked.

| what the person does | before | now | should be |
|---|---|---|---|
| reads the screen | 2.0 % (92 %) | 0 % | 0 |
| frowns | 22.8 % (100 %) | 0 % | 0 |
| shakes the head | 17.6 % (65 %) | 0 % | 0 |
| tilts the head | 4.5 % (76 %) | 0 % | 0 |
| nods, eyes on the screen | 4.3 % (20 %) | 1.0 % (11 %) | 0 |
| smiles, lifts the chin, turns away | 0 % | 0 % | 0 |
| looks down naturally | 96.3 % (57 %) | 95.7 % (82 %) | 100 |
| looks far down | 63.3 % (0 %) | 98.7 % (94 %) | 100 |
| calibrations refused | 33 of 96 | 0 of 96 | |

All 32 calibrations at 5 pictures a second were refused before. The live state follows a look with a short delay, so it
cannot reach 100 %; the accounting is back-dated to when the look began.

The same recordings as the camera of the whole app (calibration, 10-second check, a 30-second typing test with two looks, a
frown, a tilted head and a smile), about 8 pictures a second in the test browser: in eight runs out of eight the calibration
was good, the check passed, both looks were found, nothing else was called a look, and all of the time was measured.

This is **not an accuracy figure**. Two people are not a sample, they do not type, the labels are mine, and the rules were
tuned while looking at these recordings. It shows that known mistakes are gone, not how often others happen.

* **Simulation** (`tests/eye.test.js`, `tests/eyeSession.test.js`): what head and eyes do follows medians from those
  recordings, with several times their noise. Simulations of my own model validate logic, not webcams.
* **Camera resolution**: 1280×720 vs 640×480 with simulated sensor noise gave the same landmark jitter at the same cost,
  so 640×480 is kept (and existing calibrations stay valid).
* **Not validated**: the app's own calibration steps with many people, glasses that mirror the screen, very low light, cameras
  below the screen, phones and tablets, Firefox and Safari with a real camera. The 10-second check exists so each user can
  validate their own setup.

### Medians in the recordings
Change against the screen look, in eye widths unless noted. The simulator uses these.

| | head pitch | iris height | upper lid | eye opening | lower lid |
|---|---|---|---|---|---|
| natural look down | +14 to +26° | +0.05 to +0.10 | +0.13 to +0.25 | −0.14 to −0.27 | −0.02 to +0.01 |
| deep look down | +32 to +36° | | +0.22 to +0.30 | | 0 to +0.06 |
| blink | | | about +0.20 | −0.25 to −0.27 | −0.06 to −0.07 |
| frown, squint | | | | −0.24 | −0.06 |
| chin up, eyes on the screen | −9 to −19° | −0.03 to +0.02 | −0.04 to +0.03 | −0.05 to +0.03 | −0.03 to −0.01 |

## History
* v3: blendshape signal, regularised LDA, cross-validated quality, One-Euro smoothing, re-centre, peek→key attribution.
* v4: Web Worker, one prototype per peeking style, corrected nodding rule, personal thresholds, teach, diagnostics.
* v5: eyelid signal, likelihood-ratio evidence + HMM filter, soft confidence (the bug above), duration-based blink
  handling, percentile posture adaptation, tone-guided calibration, 10-second self-check, safe recalibration.
  Later within v5, after testing on recordings: lower eyelid, head angle that ignores side tilt, faces hidden by a deep look
  or a turn, eyes-only check for posture changes, exact time accounting, calibration that waits for enough pictures.
  After testing with 51 people typing: looks timed by how long the eyes rest at the height of the keyboard, which tells
  them from slow blinks; evenly spaced pictures; no "brief glances" figure any more (most of them were blinks).
