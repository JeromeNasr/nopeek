// Browser test of the production build under the deployed security headers.
// Needs Playwright with Chromium: `npm i -g playwright && npx playwright install chromium`
// usage: npm run test:e2e   (sections run in parallel, about half a minute)
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { serveDist } from '../../scripts/serve-dist.mjs'

function loadPlaywright() {
  for (const base of [import.meta.url, join(execSync('npm root -g').toString().trim(), 'x.js')]) {
    try { return createRequire(base)('playwright') } catch { /* try the next place */ }
  }
  console.error('Playwright is not installed: npm i -g playwright && npx playwright install chromium')
  process.exit(2)
}
const { chromium, devices } = loadPlaywright()
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })

const results = []
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? '  ✓' : '  ✗'} ${name}${ok ? '' : ` :: ${extra}`}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const { server, url: base } = await serveDist()
const browser = await chromium.launch()
const problems = []
const external = new Set()

async function open({ width = 1280, height = 800, prefs = { theme: 'dusk', perf: 'full' }, sw = 'block', clock = null, device = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...device, serviceWorkers: sw, acceptDownloads: true })
  await ctx.addInitScript((p) => {
    if (!localStorage.getItem('touchtype.prefs.v2')) localStorage.setItem('touchtype.prefs.v2', JSON.stringify(p))
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP ${e.violatedDirective} ${e.blockedURI}`))
  }, prefs)
  const page = await ctx.newPage()
  if (clock) await page.clock.setFixedTime(clock)
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text())) problems.push(m.text().slice(0, 200)) })
  ctx.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) external.add(new URL(r.url()).origin) })
  return { ctx, page }
}
const go = async (page, path) => { await page.goto(base + path); await page.waitForSelector(path === '/' ? '.typing-word' : 'main h1, .typing-word') }
const words = (page) => page.$$eval('.typing-word', (e) => e.map((x) => x.textContent))
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('touchtype.sessions.v1') || '[]'))
const wake = async (page) => { await page.mouse.move(300, 400); await page.mouse.move(320, 420); await sleep(350) }
const nextTest = async (page) => { await sleep(900); await page.click('text=Next test'); await page.waitForSelector('text=Next test', { state: 'detached' }); await page.waitForSelector('.typing-word') }
/** Types the visible words, one by one, until the run ends. `slow` maps word index -> ms per key. */
async function typeRun(page, { ms = 45, slow = {}, wrong = () => false, trailing = true } = {}) {
  let n = 0
  for (let i = 0; i < 400; i++) {
    const w = (await words(page))[i]
    if (w == null) return
    for (const c of w) { await page.keyboard.type(wrong(n++) ? '~' : c); await sleep(slow[i] ?? ms) }
    if (await page.locator('text=words per minute').count()) { if (trailing) await page.keyboard.type(' '); return }
    await page.keyboard.type(' ')
  }
}

async function typePage() {
  const { ctx, page } = await open()
  await go(page, '/')
  await page.click('role=radio[name="25 words"]')
  await typeRun(page, { ms: 75, slow: { 5: 330, 9: 330 } }) // clearly slower than the next run, which must be a new best
  await sleep(300)
  check('the score is in view when a run ends', await page.evaluate(() => scrollY === 0 && document.activeElement.textContent === 'Next test'))
  check('results survive a space typed out of habit', await page.locator('text=words per minute').count() === 1)
  for (let i = 0; i < 12; i++) { await page.keyboard.type(' '); await sleep(120) }
  check('results survive continued typing for 1.5 s', await page.locator('text=words per minute').count() === 1)
  await sleep(900); await page.keyboard.press('Enter'); await sleep(400)
  check('Enter starts the next test once typing has paused', await page.locator('text=words per minute').count() === 0)
  check('run saved once', (await saved(page)).length === 1)

  await page.evaluate(() => { const k = 'touchtype.test.settings'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), customText: 'my own saved text' })) })
  await go(page, '/')
  await typeRun(page, { ms: 38, slow: { 4: 330, 8: 330 }, trailing: false })
  await page.waitForSelector('text=New best for this kind of run')
  await sleep(1200)
  check('best message stays after the run is saved', await page.locator('text=New best for this kind of run').count() === 1)
  check('slowest words shown', await page.locator('text=Slowest words').count() === 1)
  if (shots) { await wake(page); await page.screenshot({ path: join(shots, 'results.png'), fullPage: true }) }
  const [img] = await Promise.all([page.waitForEvent('download'), page.click('text=Save as image')])
  check('result saved as an image', /wpm\.png$/.test(img.suggestedFilename()))
  if (shots) await img.saveAs(join(shots, 'card.png'))
  await page.click('text=Drill these words'); await page.waitForSelector('.typing-word')
  const drill = await words(page)
  check('drill repeats only the slow words', page.url().includes('/practice') && new Set(drill).size <= 5 && drill.length >= 12, drill.join(' '))
  check('saved custom text is left alone', await page.evaluate(() => JSON.parse(localStorage.getItem('touchtype.test.settings')).customText) === 'my own saved text')

  await ctx.close()
}

async function timedLessonProgressBackup() {
  const { ctx, page } = await open()
  await go(page, '/')
  await page.click('role=radio[name="15s"]'); await page.waitForSelector('.typing-word')
  const t0 = Date.now()
  for (let i = 0; Date.now() - t0 < 17500; i++) { const w = (await words(page))[i] ?? 'the'; await page.keyboard.type(`${w} `, { delay: 45 }) }
  check('timed test: typing past the bell keeps the results', await page.locator('text=words per minute').count() === 1)
  check('timed test saved', (await saved(page)).some((s) => s.mode === 'time-15'))
  await go(page, '/learn')
  check('learn: starts with the first lesson, one stage open', await page.locator('main a:has-text("Start lesson 1.1")').count() === 1 && await page.locator('main details[open]').count() === 1)
  await page.focus('summary:has-text("Full keyboard")'); await page.keyboard.press('Enter')
  check('learn: later lessons can be opened with the keyboard', await page.locator('a:has-text("All letters")').isVisible())
  await page.click('main a:has-text("Start lesson 1.1")'); await page.waitForSelector('h1:has-text("1.1")')
  await page.click('text=Start lesson'); await page.waitForSelector('.typing-word')
  await typeRun(page, { ms: 70 }) // runs under 5 seconds are not recorded
  await page.waitForSelector('text=/Lesson passed|Not passed yet/')
  check('lesson finishes with a verdict', true)
  if (await page.locator('text=Lesson passed').count()) {
    await go(page, '/learn')
    check('learn: the next lesson follows', await page.locator('main a:has-text("Start lesson 1.2")').count() === 1 && /1 of 27 passed/.test(await page.locator('main').innerText()))
  }
  await go(page, '/practice?kind=accuracy')
  check('practice drill loads', (await words(page)).length >= 20)
  await go(page, '/no-peek')
  check('no-peek run explains it needs eye tracking', await page.locator('text=This one needs eye tracking').count() === 1)
  await go(page, '/analyze')
  const overview = await page.locator('main').innerText()
  check('progress: speed, what to do next, calendar', [/(You type|Your first \w+:) \d+ words per minute/, /Do this next/, /Practice calendar/].every((x) => x.test(overview)), overview.slice(0, 300))
  await page.click('nav[aria-label="Progress views"] >> text=Keys'); await page.waitForSelector('text=as you really type it')
  await page.click('nav[aria-label="Progress views"] >> text=History'); await page.waitForSelector('text=Personal bests')
  await page.goBack()
  check('progress: each view has its own address, so "back" works', page.url().endsWith('?view=keys') && await page.locator('text=as you really type it').isVisible())
  const tooWide = []
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    for (const view of ['', '?view=keys', '?view=eyes', '?view=history', '?view=nonsense']) {
      await go(page, `/analyze${view}`); await sleep(150)
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || !document.querySelector('main h1'))) tooWide.push(`${view} at ${width}`)
    }
  }
  check('progress: every view fits a phone', tooWide.length === 0, tooWide.join(', '))
  await page.setViewportSize({ width: 1280, height: 800 }); await go(page, '/analyze')
  if (shots) await page.screenshot({ path: join(shots, 'progress.png'), fullPage: true })

  await go(page, '/setup')
  const before = (await saved(page)).length
  const [bk] = await Promise.all([page.waitForEvent('download'), page.click('text=Download backup')])
  const file = await bk.path()
  await page.evaluate(() => localStorage.removeItem('touchtype.sessions.v1'))
  page.on('dialog', (d) => d.accept())
  await Promise.all([page.waitForEvent('load'), page.setInputFiles('input[type=file]', file)])
  check('backup restores every run', (await saved(page)).length === before && before >= 1, `${before}`)

  await ctx.close()
}

async function dailyChallenge() {
  const titles = new Set()
  for (let d = 0; d < 7; d++) {
    const o = await open({ clock: new Date(2027, 0, 4 + d, 12) })
    await go(o.page, '/daily')
    const w = await words(o.page)
    titles.add(await o.page.innerText('main h1'))
    const typable = w.length >= 15 && w.every((x) => /^[\x21-\x7e]+$/.test(x))
    check(`weekday ${d + 1}: ${await o.page.innerText('main h1')} (${w.length} words, all typable)`, typable, w.filter((x) => !/^[\x21-\x7e]+$/.test(x)).join(' '))
    if (d === 4) { await typeRun(o.page, { ms: 65 }); await o.page.waitForSelector('text=cleared today'); check('code day can be typed and cleared', true) }
    await o.ctx.close()
  }
}

async function phoneWidth() {
  const phone = await open({ width: 390, height: 844, prefs: { theme: 'paper', perf: 'light' } })
  for (const p of ['/', '/daily', '/no-peek', '/race', '/race?t=30&s=abc:0&wpm=61&acc=97', '/learn', '/learn/2.2', '/learn/fingers', '/practice', '/analyze', '/improve', '/setup']) {
    await go(phone.page, p); await sleep(250)
    const o = await phone.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    check(`no sideways scroll on ${p}`, o <= 0, `${o}px`)
  }
  await phone.ctx.close()
}

/** Typing the way Android keyboards do: no key names, words composed letter by letter. */
async function phoneTyping() {
  const { ctx, page } = await open({ device: devices['Pixel 7'] })
  await go(page, '/')
  check('phones are told what works there', await page.locator('text=made for a real keyboard').count() === 1)
  check('phone: the text says to tap it', await page.locator('text=Tap here to type').isVisible())
  await page.tap('text=Tap here to type')
  const cdp = await ctx.newCDPSession(page)
  const [first] = await words(page)
  const marks = () => page.$$eval('.typing-word', (e) => e.slice(0, 2).map((w) => [...w.children].map((l) => (l.classList.contains('c') ? 'c' : l.classList.contains('l') && l.className.trim() !== 'l' ? 'x' : '.')).join('')))
  const compose = async (text) => {
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 229, key: 'Unidentified' })
    await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    await sleep(30)
  }
  for (let i = 1; i <= first.length; i++) await compose(first.slice(0, i))
  check('phone: letters show while the word is still being composed', (await marks())[0] === 'c'.repeat(first.length), (await marks())[0])
  await cdp.send('Input.insertText', { text: first }); await cdp.send('Input.insertText', { text: ' ' })
  await compose('~'); await cdp.send('Input.insertText', { text: '~' })
  check('phone: a wrong letter shows as wrong', (await marks())[1][0] === 'x', (await marks())[1])
  await page.evaluate(() => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Unidentified', bubbles: true })); document.execCommand('delete') }); await sleep(50)
  check('phone: backspace removes it and nothing else', /^\.+$/.test((await marks())[1]) && (await marks())[0] === 'c'.repeat(first.length), (await marks()).join(' '))
  await ctx.close()
}

/** A race link gives a second visitor the same text, and the rival's pace. */
async function race() {
  const a = await open()
  await a.ctx.grantPermissions(['clipboard-read', 'clipboard-write'])
  await go(a.page, '/')
  await a.page.click('role=radio[name="25 words"]')
  const text = (await words(a.page)).join(' ')
  await typeRun(a.page, { ms: 60 }); await a.page.waitForSelector('text=Challenge a friend')
  await a.page.click('text=Challenge a friend'); await a.page.waitForSelector('text=Link copied')
  const link = (await a.page.evaluate(() => navigator.clipboard.readText())).match(/https?:\S+/)[0]
  const b = await open()
  await b.page.goto(link); await b.page.waitForSelector('.typing-word')
  check('a race link gives the same text', (await words(b.page)).join(' ') === text)
  await typeRun(b.page, { ms: 35 })
  await b.page.waitForSelector('text=/You won by|They were|A tie/')
  check('the speed line is visible with animations off', await b.page.evaluate(() => { document.documentElement.dataset.lite = '1'; return getComputedStyle(document.querySelector('.draw-line')).strokeDasharray === 'none' }))
  check('the race says who won', await b.page.locator('text=Race again').count() === 1)
  await b.page.goto(`${base}/race?t=30&wpm=9999`); await b.page.waitForSelector('main h1')
  check('a broken race link is explained', await b.page.locator('text=This race link is incomplete').count() === 1)
  await a.ctx.close(); await b.ctx.close()
}

/** Practising in another language: offered, downloaded when chosen, kept, and carried by race links. */
async function languages() {
  const es = new Set((await import('../../src/data/words/es.js')).default)
  const { default: fr } = await import('../../src/data/words/fr.js')
  const a = await open({ device: { locale: 'es-MX' } })
  await a.ctx.grantPermissions(['clipboard-read', 'clipboard-write'])
  const files = []
  a.page.on('request', (r) => { const m = /assets\/(es|fr|de|pt|it|nl|sv|nb|da|fi)-/.exec(r.url()); if (m) files.push(m[1]) })
  await go(a.page, '/'); await a.page.click('role=radio[name="25 words"]')
  check('no other language is downloaded unasked', files.length === 0, files.join(' '))
  await a.page.click('text=Switch to Español')
  await a.page.waitForSelector('text=Switch to Español', { state: 'detached' }); await sleep(200)
  const text = await words(a.page)
  check('the suggested language is used', text.length === 25 && files.join() === 'es', `${files} ${text.slice(0, 5)}`)
  check('without accents on a keyboard that has none', text.every((w) => /^[a-z]+$/.test(w)), text.join(' '))
  await typeRun(a.page, { ms: 60 }); await a.page.waitForSelector('text=Challenge a friend')
  await a.page.click('text=Challenge a friend'); await a.page.waitForSelector('text=Link copied')
  const link = (await a.page.evaluate(() => navigator.clipboard.readText())).match(/https?:\S+/)[0]
  check('the run is saved under its language', (await saved(a.page))[0]?.mode === 'words-25-es')
  await go(a.page, '/analyze?view=history'); check('and listed with it', await a.page.locator('text=25 words · Español').count() >= 1)
  await go(a.page, '/'); await a.page.click('text=options'); await a.page.click('role=switch[name="accents"]'); await sleep(200)
  await a.page.click('role=radio[name="60s"]'); await sleep(200)
  check('accents can be turned on', (await words(a.page)).every((w) => es.has(w)))

  const b = await open() // an English visitor opens the Spanish race
  await b.page.goto(link); await b.page.waitForSelector('.typing-word')
  check('a race link brings its language', (await words(b.page)).join(' ') === text.join(' '), link)
  await go(b.page, '/'); check('and does not change yours', await b.page.evaluate(() => !JSON.parse(localStorage.getItem('touchtype.prefs.v2')).language))

  // the file does not download: say so, then try again
  let gone = true
  await b.page.route(/\/assets\/fr-.*\.js/, (r) => (gone ? r.abort() : r.continue()))
  await b.page.click('text=options'); await b.page.selectOption('[aria-label="Practice language"]', 'fr')
  await b.page.waitForSelector('text=The French words did not download'); gone = false
  await b.page.click('text=Try again'); await b.page.waitForSelector('.typing-word')
  check('a failed download can be repeated', (await words(b.page)).every((w) => fr.includes(w)))
  await a.ctx.close(); await b.ctx.close()
}

/** Browser translation swaps every text node for its own elements, also in text that appears later. */
async function translated() {
  const { ctx, page } = await open()
  await go(page, '/'); await page.click('role=radio[name="25 words"]'); await sleep(200)
  const text = (await words(page)).join(' ')
  await page.evaluate(() => {
    const done = new WeakSet()
    const translate = (t) => {
      if (done.has(t) || !t.nodeValue.trim() || !t.parentElement || t.parentElement.closest('[translate=no], script, style, textarea')) return
      const el = document.createElement('font')
      const n = document.createTextNode(`«${t.nodeValue}»`)
      done.add(n); el.append(n); t.parentNode.replaceChild(el, t)
    }
    const all = (root) => {
      if (root.nodeType === 3) { translate(root); return }
      const w = document.createTreeWalker(root, 4); const list = []
      while (w.nextNode()) list.push(w.currentNode)
      list.forEach(translate)
    }
    all(document.body)
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(all))).observe(document.body, { childList: true, subtree: true })
  })
  check('translation leaves the typing text alone', (await words(page)).join(' ') === text)
  await typeRun(page, { ms: 60 }); await page.waitForSelector('text=«words per minute»')
  await sleep(900); await page.click('button:has-text("Next test")'); await page.waitForSelector('.typing-word')
  for (const name of ['Learn', 'Practice', 'Progress', 'Coach']) { await page.click(`nav a:has-text("${name}")`); await page.waitForSelector(`main h1:has-text("${name}")`) }
  check('a translated page keeps working', await page.locator('text=/went wrong/').count() === 0)
  await ctx.close()
}

/** Characters made with AltGr or an accent key. */
async function specialKeys() {
  const { ctx, page } = await open()
  await page.addInitScript(() => localStorage.setItem('touchtype.test.settings', JSON.stringify({ mode: 'custom', customText: 'a{b [x] me@x.de fin' })))
  await go(page, '/')
  const cdp = await ctx.newCDPSession(page)
  for (const ch of 'a{b [x] me@x.de') {
    const e = { key: ch, code: 'Digit7', text: ch, modifiers: '{[]@'.includes(ch) ? 3 : 0 } // 3 = Ctrl + Alt
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...e }); await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...e, text: undefined })
  }
  await sleep(150)
  check('symbols typed with AltGr arrive', await page.evaluate(() => [...document.querySelectorAll('.typing-word')].slice(0, 3).every((w) => [...w.children].every((l) => l.className === 'l c'))))
  await ctx.close()
}

/** A beginner's first lesson on a 768-pixel-high laptop, typed with overlapping keys. */
async function firstLesson() {
  const { ctx, page } = await open({ width: 1366, height: 650 })
  await go(page, '/learn/1.1'); await sleep(300)
  check('a lesson opens at its instructions, ready to start', await page.evaluate(() => scrollY === 0 && document.activeElement.textContent === 'Start lesson'))
  await page.keyboard.press('Enter'); await page.waitForSelector('.kb')
  const kb = await page.evaluate(() => ({ bottom: document.querySelector('.kb').getBoundingClientRect().bottom, top: scrollY }))
  check('the text and the whole keyboard fit a laptop screen', kb.bottom <= 650 && kb.top === 0, JSON.stringify(kb))
  const keys = [...(await words(page)).join(' ')]
  let down = null
  for (const k of keys) { // press the next key, then let go of the last one
    if (k === down) { await page.keyboard.up(down); down = null }
    await page.keyboard.down(k); await sleep(25)
    if (down) await page.keyboard.up(down)
    down = k; await sleep(20)
  }
  await page.keyboard.up(down).catch(() => {})
  await page.waitForSelector('text=Lesson passed'); await sleep(300)
  check('after a passed lesson the next one is the main button', await page.evaluate(() => /^Next lesson: 1.2$/.test(document.activeElement.textContent)))
  const roll = (await saved(page))[0].analysis.rollover
  check('overlapping key presses are measured as rollover', roll.over / roll.n > 0.8, JSON.stringify(roll))
  await sleep(800); await page.keyboard.press('Enter'); await page.waitForSelector('text=/1.2 ·/')
  check('Enter goes on to the next lesson', true)
  await ctx.close()
}

/** Keyboards other than US QWERTY: found by themselves, and lessons that match them. */
async function otherKeyboards() {
  const { LAYOUTS, charToKey } = await import('../../src/training/keyboard.js')
  const azerty = Object.entries(LAYOUTS['azerty-fr'].map).map(([code, [lo]]) => [code, lo])
  const heading = (page) => page.locator('main').innerText()

  // Chromium says which layout is in use
  const a = await open()
  await a.ctx.addInitScript((map) => { Object.defineProperty(Navigator.prototype, 'keyboard', { configurable: true, value: { getLayoutMap: async () => new Map(map) } }) }, azerty)
  await go(a.page, '/learn/1.1'); await sleep(400)
  check('the reported keyboard layout is used without asking', /Q S D F and J K L M/.test(await heading(a.page)), (await heading(a.page)).slice(0, 120))
  await go(a.page, '/learn/3.5'); await sleep(300); await a.page.keyboard.press('Enter'); await a.page.waitForSelector('.kb')
  const digits = await words(a.page)
  check('the number lesson has digits on AZERTY', digits.every((w) => /^\d+$/.test(w)), digits.slice(0, 5).join(' '))
  await a.ctx.close()

  // other browsers do not, but the keys pressed in a lesson show it
  const b = await open()
  await b.ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'keyboard', { configurable: true, value: undefined }) })
  await go(b.page, '/learn/1.1'); await sleep(200)
  check('without that information lessons start on US QWERTY', /A S D F and J K L ;/.test(await heading(b.page)))
  await b.page.keyboard.press('Enter'); await b.page.waitForSelector('.kb')
  const cdp = await b.ctx.newCDPSession(b.page)
  for (const ch of (await words(b.page)).join(' ')) {
    const { code } = charToKey('azerty-fr', ch)
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, code, text: ch }); await sleep(20)
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, code }); await sleep(20)
  }
  await b.page.waitForSelector('text=Lesson passed')
  await go(b.page, '/learn/1.1'); await sleep(400)
  check('the layout is recognised from typing', /Q S D F and J K L M/.test(await heading(b.page)), (await heading(b.page)).slice(0, 120))
  await b.ctx.close()
}

/** A tab opened before an update asks for a page file that is no longer on the server. */
async function oldTab() {
  const { ctx, page } = await open()
  await go(page, '/')
  await page.evaluate(() => { sessionStorage.setItem('touchtype.reloadedForUpdate', String(Date.now() - 120_000)) }) // it already lived through an earlier update
  // background downloads fail while someone is typing: nothing may happen to the run
  let gone = Infinity
  await page.route(/\/assets\/(Improve|Race)-.*\.js/, (r) => (gone-- > 0 ? r.fulfill({ status: 404, body: 'gone' }) : r.continue()))
  await page.reload(); await page.waitForSelector('.typing-word')
  const first = (await words(page))[0]
  await page.keyboard.type(first); await sleep(6500)
  check('a failed background download leaves the run alone', (await words(page))[0] === first && await page.locator('.typing-word').first().locator('.l.c').count() === first.length)
  gone = 1
  await wake(page); await page.click('nav >> text=Coach')
  await page.waitForSelector('main h1:has-text("Coach")', { timeout: 8000 })
  check('a tab left open across updates still opens every page', new URL(page.url()).pathname === '/improve')
  gone = 99
  await go(page, '/'); await page.evaluate(() => { history.pushState({}, '', '/race'); dispatchEvent(new PopStateEvent('popstate')) })
  await page.waitForSelector('text=This page did not download', { timeout: 8000 })
  check('a page that cannot be downloaded says so and offers to load it again', await page.locator('text=Load again').count() === 1)
  for (let i = problems.length - 1; i >= 0; i--) if (/\/assets\/Race-/.test(problems[i])) problems.splice(i, 1) // that error was the point
  await ctx.close()
}

/** Eye tracking start and stop, with Chromium's built-in fake camera (no face in it). */
async function camera() {
  const cam = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  const ctx = await cam.newContext({ permissions: ['camera'], serviceWorkers: 'block' })
  await ctx.addInitScript(() => {
    window.streams = []
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    // a permission prompt that takes 2.5 s to answer, longer than leaving the page takes to release the camera
    navigator.mediaDevices.getUserMedia = async (c) => { await new Promise((r) => setTimeout(r, window.promptMs ?? 0)); const s = await open(c); window.streams.push(s); return s }
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => problems.push(e.message))
  const live = () => page.evaluate(() => window.streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length)
  await go(page, '/setup')
  await page.evaluate(() => { window.promptMs = 5000 })
  await page.click('text=Turn on & calibrate')
  check('starting the camera says so', await page.locator('text=Starting camera…').count() >= 1)
  await page.click('nav >> text=Progress'); await sleep(6000)
  check('leaving while the camera starts leaves it off', await live() === 0, `${await live()} live`)
  await page.evaluate(() => { window.promptMs = 0 })
  await page.click('nav[aria-label=Main] >> [aria-label=Settings]'); await page.click('text=Turn on & calibrate')
  await page.waitForSelector('text=/step|position|Sit|face/i >> visible=true', { timeout: 20000 }); await page.waitForFunction(() => window.streams.length > 1)
  await sleep(1500)
  check('the camera can be started again afterwards', await live() === 1, `${await live()} live`)
  await cam.close()

  const old = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  const p2 = await (await old.newContext({ permissions: ['camera'], serviceWorkers: 'block' })).newPage()
  await p2.addInitScript(() => { // a computer without WebGL
    delete window.Worker
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : get.call(this, kind, ...a) }
  })
  await go(p2, '/setup'); await p2.click('text=Turn on & calibrate')
  await p2.waitForSelector('text=Eye tracking needs WebGL', { timeout: 15000 })
  check('without WebGL, eye tracking explains what to do', true)
  await old.close()
}

async function twoTabs() {
  const { ctx, page: a } = await open()
  const b = await ctx.newPage()
  await go(b, '/setup')
  await go(a, '/setup')
  await a.locator('button', { hasText: /moss/i }).first().click()
  await b.waitForFunction(() => document.documentElement.dataset.theme === 'moss')
  await b.locator('button', { hasText: /^mono/i }).first().click()
  const saved = await b.evaluate(() => JSON.parse(localStorage.getItem('touchtype.prefs.v2')))
  check('two tabs: a setting made in one survives a change in the other', saved.theme === 'moss' && saved.typeFont === 'mono', JSON.stringify(saved))
  await go(b, '/analyze'); await b.waitForSelector('text=Nothing typed yet')
  await go(a, '/'); await a.click('role=radio[name="25 words"]'); await typeRun(a)
  await a.waitForSelector('text=Saved on this device')
  await b.waitForSelector('text=Nothing typed yet', { state: 'detached' })
  check('two tabs: a run finished in one appears in the other', true)
  // the other way round, in the middle of a run: nothing may restart it
  await go(a, '/practice?kind=speed'); await a.keyboard.type((await a.locator('.typing-word').first().textContent()) + ' ')
  const before = await a.locator('.typing-words').textContent()
  await b.evaluate(() => { const k = 'touchtype.sessions.v1'; localStorage.setItem(k, localStorage.getItem(k) + ' ') })
  await sleep(300)
  check('two tabs: a run being typed is not disturbed', await a.locator('.typing-words').textContent() === before && await a.locator('.l.c').count() > 0)
  await ctx.close()
}

async function overnight() {
  const { ctx, page } = await open()
  await page.clock.install({ time: new Date(2026, 2, 10, 23, 50) })
  await go(page, '/daily')
  const look = () => page.evaluate(() => ({ date: document.querySelector('main p').textContent, title: document.querySelector('main h1').textContent, text: document.querySelector('.typing-words').textContent }))
  const back = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const evening = await look()
  await page.keyboard.type(evening.text[0])
  await page.clock.runFor(20 * 60000); await back()
  const during = await look()
  check('midnight during a run changes nothing', during.text === evening.text && /10/.test(during.date), JSON.stringify([during.date, during.title]))
  await page.keyboard.press('Escape'); await page.clock.runFor(100); await back(); await page.clock.runFor(100)
  const morning = await look()
  check('the daily challenge moves on in a tab left open overnight', /11/.test(morning.date) && morning.title !== evening.title && morning.text !== evening.text, JSON.stringify([morning.date, morning.title]))
  await ctx.close()
}

async function slowStart() {
  const { ctx, page } = await open({ prefs: { theme: 'moss', perf: 'full' } })
  let arrive
  const app = new Promise((r) => { arrive = r })
  await page.route(/assets\/index-.*\.js/, async (r) => { await app; await r.continue() })
  page.goto(base + '/').catch(() => {})
  await page.waitForSelector('header svg')
  const box = () => page.evaluate(() => ['header', 'header svg', 'header .bg-zinc-900'].flatMap((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x, r.y, r.width, r.height] }))
  await page.waitForFunction(() => document.querySelector('header svg').getBoundingClientRect().width === 28)
  const frame = await box()
  check('the page frame shows in the chosen colours before the app has arrived', await page.evaluate(() => document.documentElement.dataset.theme === 'moss' && !document.querySelector('.typing-word')))
  arrive(); await page.waitForSelector('.typing-word'); await page.evaluate(() => document.fonts.ready); await sleep(200)
  const real = await box()
  check('the real header takes the place of the frame without a jump', frame.every((v, i) => Math.abs(v - real[i]) <= 3), JSON.stringify([frame, real]))
  await ctx.close()
}

async function longAndOddTexts() {
  const words = Array.from({ length: 170 }, (_, i) => ['river', 'stone', 'light', 'under', 'paper'][i % 5])
  for (const width of [1200, 390]) {
    const { ctx, page } = await open({ width })
    await page.addInitScript((t) => localStorage.setItem('touchtype.test.settings', JSON.stringify({ mode: 'custom', customText: t })), words.join(' '))
    await go(page, '/')
    const line = async () => { await sleep(350); return page.evaluate(() => document.querySelector('.caret').getBoundingClientRect().top - document.querySelector('.typing-viewport').getBoundingClientRect().top) }
    await page.keyboard.type(words.slice(0, 40).join(' ') + ' '); const early = await line()
    await page.keyboard.type(words.slice(40, 160).join(' ') + ' '); const late = await line()
    check(`${width} px: the line being typed stays in place in a long text`, Math.abs(early - late) <= 1, `${early} ${late}`)
    await ctx.close()
  }
  const { ctx, page } = await open({ width: 640, height: 360 }) // a 1280 x 720 laptop at 200% zoom
  await page.addInitScript((t) => localStorage.setItem('touchtype.test.settings', JSON.stringify({ mode: 'custom', customText: t })), 'https://example.com/' + 'a'.repeat(300) + ' end')
  await go(page, '/')
  check('a word wider than the window is broken into lines', await page.evaluate(() => document.querySelector('.typing-word').getBoundingClientRect().width <= document.querySelector('.typing-viewport').clientWidth))
  await page.keyboard.type('h')
  check('in a low window the first key brings the whole text into view', await page.evaluate(() => { const r = document.querySelector('.typing-viewport').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }))
  await ctx.close()
  const small = await open({ width: 320, height: 640 })
  let wide = []
  for (const p of ['/', '/learn', '/learn/1.1', '/practice', '/analyze', '/improve', '/setup', '/daily', '/race']) {
    await go(small.page, p)
    if (await small.page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(p)
  }
  check('320 px: no page is wider than the window', wide.length === 0, wide.join(' '))
  check('each page has its own title', await small.page.title() === 'Race a friend – TouchType', await small.page.title())
  await small.ctx.close()
}

async function damagedData() {
  const { ctx, page } = await open()
  await page.addInitScript(() => {
    const good = { id: 'ok', created_at: new Date().toISOString(), mode: 'time-30', wpm: 51, accuracy: 97, duration_seconds: 30, tracking: { status: 'disabled' } }
    localStorage.setItem('touchtype.sessions.v1', JSON.stringify([null, 5, 'x', {}, { ...good, id: 'broken', created_at: null }, good]))
    localStorage.setItem('touchtype.keyboard.v1', '"nonsense"')
  })
  const broken = []
  for (const p of ['/', '/improve', '/learn/constructor', '/practice?kind=keys', '/analyze?view=keys', '/analyze?view=eyes', '/analyze?view=history', '/analyze']) {
    await go(page, p)
    if (await page.locator('text=went wrong').count() > 0) broken.push(p)
  }
  check('damaged saved data does not hide the runs that are fine', broken.length === 0 && /^Your first run: 51 words per minute at 97.0% accuracy/m.test(await page.locator('main').innerText()), broken.join(' '))
  await ctx.close()
}

async function safeguards() {
  const { ctx, page } = await open()
  await go(page, '/')
  await page.click('role=radio[name="25 words"]')
  await page.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.includes('sessions')) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v) } })
  await typeRun(page, { ms: 60 })
  await page.waitForSelector('text=Could not be saved')
  check('a full browser storage is reported, not hidden', true)
  await go(page, '/'); await page.locator('textarea[aria-label="Typing input"]').focus()
  const caps = (on) => page.evaluate((v) => document.querySelector('textarea[aria-label="Typing input"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true, modifierCapsLock: v })), on)
  await caps(true); await page.waitForSelector('text=Caps Lock is on'); await caps(false)
  await page.waitForSelector('text=Caps Lock is on', { state: 'detached' })
  check('Caps Lock warning appears and goes away', true)
  await go(page, '/setup'); page.on('dialog', (d) => d.accept())
  await page.evaluate(() => scrollTo(0, 1e5)); await page.click('text=Reset keyboard & preferences')
  check('resetting preferences resets the theme', await page.evaluate(() => document.documentElement.dataset.theme === 'paper' && !localStorage.getItem('touchtype.prefs.v2')))
  await go(page, '/no-such-page'); check('unknown addresses link home', await page.locator('text=Go to the typing test').count() === 1)
  await ctx.close()
}

async function offline() {
  const off = await open({ sw: 'allow' })
  await go(off.page, '/')
  await off.page.evaluate(() => navigator.serviceWorker.ready)
  await off.page.evaluate(async () => { const c = await caches.open('touchtype-app'); await c.put('/assets/old-build.js', new Response('x')) })
  await off.page.reload(); await off.page.waitForSelector('.typing-word'); await sleep(8000)
  await off.ctx.setOffline(true)
  for (const p of ['/', '/learn', '/practice', '/analyze', '/improve', '/setup', '/daily', '/no-peek', '/race']) {
    await go(off.page, p).then(() => check(`offline: ${p}`, true), (e) => check(`offline: ${p}`, false, e.message.slice(0, 80)))
  }
  await off.ctx.close()
}

try {
  await Promise.all([typePage(), timedLessonProgressBackup(), dailyChallenge(), phoneWidth(), phoneTyping(), race(), languages(), specialKeys(), translated(), firstLesson(), otherKeyboards(), oldTab(), offline(), camera(), safeguards(), twoTabs(), overnight(), slowStart(), longAndOddTexts(), damagedData()].map((p) => p.catch((e) => check('section completed', false, e.message.slice(0, 600)))))
  check('no console errors or security-policy violations', problems.length === 0, [...new Set(problems)].slice(0, 4).join(' | '))
  check('no requests to other sites', external.size === 0, [...external].join(' '))
} finally {
  await browser.close()
  server.close()
}
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
