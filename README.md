# TouchType

A touch-typing trainer: structured lessons, personalised drills built from your own mistakes and rhythm,
a typing test whose statistics are computed by Monkeytype's own code, and optional **on-device** eye tracking that measures how often you look at the keyboard.
Practice words in 11 languages, 19 keyboard layouts.

## Does the eye tracking work?

It runs in the browser with an ordinary webcam. To find out how often it is right, it was compared with a professional eye
tracker, on public recordings of people typing ("The Eye of the Typer", Brown University). 44 of the 51 people could be
tested. 24 of them were used to improve it, the other 20 only to check the result:

![Share of looks at the keyboard that are noticed, by how long they last](docs/looks-noticed.svg)

Method, limits and where it goes wrong: [`docs/EYE_TRACKING.md`](docs/EYE_TRACKING.md).

## Run

```bash
npm install          # also copies the MediaPipe WASM into public/ (scripts/prepare-assets.mjs)
# optional: accounts/cloud sync use Supabase credentials in .env.development (see .env.example)
npm run dev
npm test             # unit and simulation tests
npm run test:e2e     # browser test of the production build (needs Playwright + Chromium)
npm run test:db      # applies the migration to a throwaway PostgreSQL and checks it (needs postgres binaries)
npm run lint && npm run build
```

## Publishing
See `docs/DEPLOY.md`: a public build is local-only (no accounts, no analytics) with strict security headers.
Vercel, Netlify and Cloudflare Pages are configured (`vercel.json`, `public/_headers`, `public/_redirects`).

## Database
Apply `supabase/migrations/20261108000000_nopeek_v2.sql` (additive, idempotent, non-destructive). The app works before
it is applied (falls back to legacy columns) but new analytics need it. See `docs/REPORT.md`.

## Docs
* `docs/REPORT.md` – audit, root causes, architecture, measurements, limitations, what needs physical-webcam validation
* `docs/EYE_TRACKING.md` – pipeline, decision model, calibration, how accurate it is
* `docs/DEPLOY.md` – publishing safely, optional settings, turning accounts on
* `NOTICE.md` – licence (GPL-3.0) and third-party notices, including the Monkeytype code in `src/vendor/monkeytype/`

## Licence
GPL-3.0-only. TouchType includes code from [Monkeytype](https://github.com/monkeytypegame/monkeytype) (GPL-3.0); see `NOTICE.md`.
