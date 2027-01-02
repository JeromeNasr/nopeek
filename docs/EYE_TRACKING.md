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
tracker and reports detection delay, return delay and false alarms, with a fix for each failure. If its look at the keys is not
one of those in the calibration, it is added (`missedLook.js`): the pictures of the check run through the tracker with the old
and with the extended calibration, and the extended one is kept only if the tracker then reports clearly more of the look and
still nothing while the eyes are on the screen. Shut or narrowed eyes, a tilted or turned head and a nod are never added.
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
### 51 people typing, compared with an eye tracker
**The recordings.** "The Eye of the Typer" (Papoutsaki, Gokaslan, Tompkin, He, Huang; ETRA 2018;
https://webgazer.cs.brown.edu/data/; Copyright (C) 2016-2026 Brown HCI Group, GPLv3; not part of this repository): 51 people
write four short texts on a laptop or at a desk while a webcam films them (640×480) and a Tobii Pro X3-120 measures 120 times
a second where they look. 29 call themselves touch typists, 19 wear glasses, 6 contact lenses.

**The test.** The videos run through the app's own code at 15 pictures a second. Each one is tested with a calibration made
from *other* videos of the same person: six parts at the screen and two looks at the keyboard, as many pictures as the app
collects. A look is real if the eye tracker saw the gaze more than 12 % of the screen's height below the screen for 0.1 s or
longer, or if it lost the eyes for 0.4 s or longer while the upper lids were far down. 26 people, chosen beforehand, were used
to find mistakes and choose numbers, the other 25 only to check. Seven cannot be tested: six looked at the keyboard too
rarely to make a calibration of it, for one the eye tracker recorded nothing while they typed. Shares of looks are
taken over all looks; figures a minute are averages over the people, however long each of them typed.

**The result** for the 20 people who were only checked: 153 minutes of typing, 1,638 looks. "Before" is the version published
on 31 December 2026.

![Share of looks noticed before and now, by how long they last](looks-noticed.svg)

| | before | now |
|---|---|---|
| looks of more than 1 s noticed | 98 % | 99 % |
| looks of 0.5 to 1 s | 95 % | 96 % |
| looks of 0.3 to 0.5 s | 44 % | 83 % |
| looks of 0.1 to 0.3 s, most of them no longer than a blink | 26 % | 51 % |
| looks reported that were none, a minute | 0.20 | 0.20 |
| mistakes a minute: looks of 0.3 s or longer missed, or looks reported that were none | 1.31 | 0.66 |
| share of time on the keys, off by (middle person; worst) | 1.5 points; 11 | 0.7 points; 14 |
| begin of a look, off by (middle look) | 88 ms late | 14 ms early |

Mistakes became fewer for 15 of the 20 people, more for one, and stayed the same for four (on average −0.65 a minute, 95 %
interval −1.01 to −0.35). The people used for choosing the numbers give the same picture, 0.52 instead of 1.15.
Nor does it depend on where the line for a real look is drawn: with 6 % below the screen instead of 12 % the mistakes a minute
go from 1.48 to 0.71, with 25 % from 1.03 to 0.76.

**How independent that is.** Not entirely. A first version of the rule was checked on these 20 people once: it noticed more
looks, but looks that were none went up from 0.20 to 0.45 a minute. The pictures showed why: lids that open slowly after a
blink. The rule got its present form because of that. Its numbers were then chosen with the other people only, but the table
is the second look at the same recordings. The only test with recordings that nothing had been tried on is the one with web
pages below.

**Counted twice.** A second program, written separately and in another language, starts from the eye tracker's raw data and
counts 1,645 looks and 1.46 mistakes a minute before, 0.70 now. It also shows that the gain does not come from the rule about
lids, which is mine: of the looks of 0.3 s or longer that the eye tracker measured itself, 86 % were noticed before and 94 %
now, of those between 0.3 and 0.5 s 37 % and 77 %. The clocks of webcam and eye tracker had to be lined up with the help of the
recordings, which is exact to about 20 ms; the begin of a look cannot be judged more closely than that.

**Calibrated with other looks than usual.** What if somebody bends further down over the keys while calibrating than while
typing? With calibrations from each person's deepest looks, 72 % instead of 83 % of the looks of 0.3 to 0.5 s are noticed, and
there are 0.87 instead of 0.66 mistakes a minute. That is why the app asks for the usual look first, and why the
10-second check can add one. In the same recordings the check brings the 0.87 down to 0.78: two people gain, nobody loses, and
most of these calibrations know the look of the check already (3 of 60 change). Of 64 normal calibrations it changes two, one of
them for the worse: three more looks that were none, for somebody who looked down five times in all. With the other 24 people it
helped more (0.81 to 0.64, normal 0.52).

**Reading instead of typing.** The same people also searched the web. That test was written down before the recordings were
fetched: 20 people, 76 minutes. They looked at the keyboard 19 times in all, so it can only show how often a look is reported
that is none, and there the new version is no better than the old one: 0.71 a minute instead of 0.68 (mistakes +0.03 a
minute, 95 % interval −0.29 to 0.28), more than three times as many as while typing. Two people account for 37 of the 56.

Much of that comes from the calibrations of this test. On web pages people look at the lowest quarter of the screen for about
8 % of the time, while writing for 2 % (middle person), so calibrations made from writing hardly contain it. The app's own
calibration has two of its six dots there. With calibrations spread over the height of the screen like the dots, 7 looks that
were none were reported instead of 28 in the same 55 minutes. One of the two people would get no calibration at all: all of
theirs are refused. While typing, such calibrations change little: 15 looks that were none instead of 16 in the same 113
minutes, 95 % instead of 98 % of the looks of 0.3 s or longer noticed, and the gain over the old version is the same (0.67
instead of 1.31 mistakes a minute). They are refused more often: 14 of 76 instead of 7. This second part was added after the
result was known.

**What the eye tracker cannot decide.** 108 more looks were reported while it had lost the eyes. I judged 48 of them, drawn at
random, by the pictures: 36 were looks, 8 were not, 4 I could not tell. So the real number of looks that were none is about
twice the one in the table. The comparison is not affected: of 34 such looks that only the new version reports, 27 were looks,
2 were not and 5 I could not tell; of the 4 that only the old one reports, none was.

**Where it goes wrong**
* *Looks that were none* come from a few people: 11 of the 20 had none at all, 4 had one every two minutes or more. They are
  blinks with slowly opening lids, and eyes at the very bottom edge of the screen. For the worst person, 14 points too much
  time on the keys, nearly all of it was spent looking at the lowest tenth of a laptop screen or just below it, a few
  centimetres from the top row of keys.
* *Missed looks* of 0.3 s or longer: half were too short, in a third the eyes looked shut to the webcam (most of these are one
  person), the rest went less far down than the looks in the calibration.
* On laptops 90 % of the looks of 0.3 s or longer are noticed, at a desk 97 %, probably because the keys of a laptop are so
  close to the screen. Glasses make no clear difference (95 %, contact lenses 94 %, neither 91 %). These groups are small, 4 to
  11 people.
* People who hardly ever look down are the ones missing from the test. For four of them I made calibrations from their own
  screen pictures and from the way others look down: 0.13 looks a minute that were none.

**Settings**, same 20 people:

| | 0.1–0.3 s | 0.3–0.5 s | 0.5–1 s | over 1 s | reported, were none (a minute) |
|---|---|---|---|---|---|
| strict | 72 % | 90 % | 98 % | 99 % | 0.29 (before: 0.74) |
| balanced | 51 % | 83 % | 96 % | 99 % | 0.20 |
| balanced, light mode (10 pictures a second) | 50 % | 80 % | 96 % | 99 % | 0.18 |
| relaxed | 16 % | 26 % | 88 % | 98 % | 0.14 |

On the other 24 people: with 24 pictures a second the result is the same as with 15 (0.50 and 0.52 mistakes a minute), with 8 a
little worse (0.61); at 5 a second slow blinks and quick looks can no longer be told apart (1.14). Four times the usual flicker
of the landmarks changes little (0.54). 18 of all 170 calibrations were refused as too poor; 7 of them would have worked.

**What it does not show.** The calibrations come from looks that happened while typing, not from the app's own steps. They were
made minutes before or after the test (about 6 for the middle one, 17 at most), so how long a calibration holds over hours or days is not
known. All recordings are from one laboratory in 2017 with two kinds of computer. The pictures were looked at by one person,
who also wrote the rules.

### Recordings of two people who move their heads
Three public videos (Intel, `intel-iot-devkit/sample-videos`, CC BY 4.0; not part of this
repository) show a man and a woman, filmed from the front and from the side. They look at the camera, look down, bend far
down, nod, tilt and turn the head, lift the chin, smile and frown. I labelled what they do, second by second, and ran the
calibration and the tracker over them the way the app does: 96 calibrations, at 5, 8 and 12 pictures a second.

Share of the time the tracker said "keyboard", averaged over all calibrations, with the worst single case in brackets. The
first column is version `a64431a`, with the pictures its calibration would have collected; its figures come from the 63
calibrations that worked. The second is `eefef63`, published in the evening of 31 December 2026 and called "before" in the
test with 51 people, the third the present one.

| what the person does | `a64431a` | `eefef63` | now | should be |
|---|---|---|---|---|
| reads the screen | 2.0 % (92 %) | 0 % | 0 % | 0 |
| frowns | 22.8 % (100 %) | 0 % | 0 % | 0 |
| shakes the head | 17.6 % (65 %) | 0 % | 0 % | 0 |
| tilts the head | 4.5 % (76 %) | 0 % | 0 % | 0 |
| nods, eyes on the screen | 4.3 % (20 %) | 1.0 % (11 %) | 5.9 % (25 %) | 0 |
| smiles, lifts the chin, turns away | 0 % | 0 % | 0 % | 0 |
| looks down naturally | 96.3 % (57 %) | 95.7 % (82 %) | 98.1 % (87 %) | 100 |
| looks far down | 63.3 % (0 %) | 98.7 % (94 %) | 99.6 % (94 %) | 100 |
| calibrations refused | 33 of 96 | 0 of 96 | 0 of 96 | |

Nodding got worse with the rule that finds quick looks: a strong nod holds the head down for as long as a quick look does.

All 32 calibrations at 5 pictures a second were refused before. The live state follows a look with a short delay, so it
cannot reach 100 %; the accounting is back-dated to when the look began.

The same recordings as the camera of the whole app (calibration, 10-second check, a 30-second typing test with two looks, a
frown, a tilted head and a smile), 10 to 11 pictures a second in the test browser: in all eight runs the calibration was good,
both looks were found, nothing else was called a look, and all of the time was measured. The check passed at once in seven. In
the one calibrated with two very deep looks it did not see the natural look, learned it, and passed the second time; without
that, the typing test had found only one of the two looks.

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
  them from slow blinks; evenly spaced pictures; no "brief glances" figure any more (most of them were blinks); a check that
  adds a look the calibration does not know.
