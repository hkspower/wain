// SOUNDS 1222 — what سبورتا AI sounds like, and when.
//
// Run:  npm run test:assistant-sounds       (needs the rig: bash scripts/sandbox.sh; or BASE=<any server of the build>)
//
// Owner, 2026-12-22: "make sporta ai sound effects". What this suite holds the panel to:
//
//   U. THE SOUNDS themselves (src/lib/aiSounds.js, called here directly): short, quiet (a fifth of full volume at most),
//      starting and ending at nothing (a note that is cut off is heard as a click), and the taps of the typing never
//      closer together than 85 ms however fast the words come.
//   A. WHEN. Nothing is made before the shopper's own tap or key. A question sent is one rising note; the words of the
//      answer have soft taps; the finished answer has two notes, once; a failure has its own. A tap that shows the whole
//      answer, and a new question, take away the taps that have not been heard yet. "Reduce motion" has no typing and so
//      no taps. A hidden tab is silent. A question asked aloud has no effects at all: its answer is a voice.
//   B. OFF IN ONE TAP. One button, 44px, named in both languages, on the chat's bar. Off is off at once, also for the taps already on their way, and is remembered.
//      A browser that refuses storage or has no sound still answers.
//   C. THE REAL THING. In a real browser the sound is running after the first question and is let go when it is over.
//
// The shop's answers are stubbed. The recorder is a stand-in for the browser's AudioContext that writes down which sound
// was started and for when (the sounds are told apart by their length); part C uses the browser's own.
// MUTATION-CHECKED: each rule is cut in the served bundle, and its check must go red.
import { chromium } from 'playwright'
import { SOUND_NAMES, TICK_GAP, renderSound, ticksOf } from '../src/lib/aiSounds.js'
import { revealPlan, unitsOf } from '../src/lib/replyUnits.js'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const BOX = 'form textarea'
let ok = 0
let fail = 0
const is = (cond, what, got) => {
  if (cond) { ok++; console.log(`ok   ${what}`) } else { fail++; console.log(`FAIL ${what}${got === undefined || got === '' ? '' : `  - ${got}`}`) }
  return !!cond
}
const section = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 58 - t.length))}`)

const EN = 'Delivery inside Kuwait is within 24 hours for confirmed orders. The delivery fee is 1 KWD and it is shown before you pay.'
const AR = 'التوصيل داخل الكويت خلال ٢٤ ساعة للطلبات المؤكدة، ورسوم التوصيل دينار واحد تظهر لك قبل الدفع.'

section('U. the sounds themselves (no browser)')
const LEN = {}
for (const name of SOUND_NAMES) {
  const d = renderSound(name, 44100)
  LEN[name] = d.length
  let peak = 0, jump = 0
  for (let i = 0; i < d.length; i++) { peak = Math.max(peak, Math.abs(d[i])); if (i) jump = Math.max(jump, Math.abs(d[i] - d[i - 1])) }
  is(d.length > 0 && d.length <= 0.5 * 44100, `${name}: half a second at most`, `${Math.round(d.length / 44.1)} ms`)
  is(peak <= 0.2 && peak >= (name === 'tick' ? 0.03 : 0.1), `${name}: heard, and quiet (a fifth of full volume at most)`, peak.toFixed(3))
  is(Math.abs(d[0]) < 0.002 && Math.abs(d[d.length - 1]) < 0.002, `${name}: starts and ends at nothing (no click)`, `${d[0]} ${d[d.length - 1]}`)
  is(jump < 0.06, `${name}: has no jump inside it`, jump.toFixed(3))
}
is(new Set(Object.values(LEN)).size === SOUND_NAMES.length, 'the four can be told apart by their length (the recorder below does)', JSON.stringify(LEN))
{
  const plan = revealPlan(unitsOf('word '.repeat(400).trim(), false)).delays
  const at = ticksOf(plan)
  is(at.length > 10 && at.every((t, i) => i === 0 || t - at[i - 1] >= TICK_GAP) && at[0] === plan[0], `the taps start with the first word and are ${TICK_GAP} ms apart or more, however long the answer is`, `${plan.length} pieces, ${at.length} taps`)
  is(!at.includes(plan[plan.length - 1]) || at.length === 0, 'the last word has none (the two notes that end the answer follow it)')
  is(ticksOf([0]).length === 0 && ticksOf([]).length === 0, 'an answer of one piece has none')
  const all = plan.slice(0, -1)
  is(!all.every((t, i) => i === 0 || t - all[i - 1] >= TICK_GAP), 'CONTROL a tap for every piece would be a rattle (closer than that)', `${plan[1] - plan[0]} ms`)
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

const RECORDER = (len) => {
  const name = Object.fromEntries(Object.entries(len).map(([k, v]) => [v, k]))
  const S = { made: 0, started: [], stopped: 0, state: 'suspended', suspended: 0 }
  window.__s = S
  class Ctx {
    constructor() { S.made++; this.sampleRate = 44100; this.destination = {}; S.state = this.state = 'running' }
    get currentTime() { return performance.now() / 1000 }
    resume() { this.state = S.state = 'running'; return Promise.resolve() }
    suspend() { S.suspended++; this.state = S.state = 'suspended'; return Promise.resolve() }
    createBuffer(c, n) { const d = new Float32Array(n); return { length: n, getChannelData: () => d } }
    createBufferSource() {
      const one = { buffer: null, playbackRate: { value: 1 }, connect() {}, onended: null }
      one.start = (at) => {
        const rec = { name: name[one.buffer.length] || '?', at: at * 1000, now: performance.now(), rate: one.playbackRate.value, cut: null }
        S.started.push(rec)
        one.stop = () => { if (rec.cut === null) { rec.cut = performance.now(); S.stopped++ } }
      }
      return one
    }
  }
  window.AudioContext = Ctx
  window.webkitAudioContext = Ctx
}
async function open({ w = 390, h = 844, lang = 'en', mobile = true, answers = [{ body: { reply: EN } }], init = null, real = false, reduceMotion = false, patchJs = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: reduceMotion ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  const errors = []
  let asked = 0, patched = 0
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
  if (!real) await page.addInitScript(RECORDER, LEN)
  if (init) await page.addInitScript(init)
  if (patchJs) {
    await page.route('**/assets/*.js', async (route) => {
      const res = await route.fetch()
      let text = await res.text()
      if (text.includes('sporta_ai_sound')) { const next = patchJs(text); if (next !== text) patched++; text = next }
      await route.fulfill({ response: res, body: text })
    })
  }
  await page.route('**/api.php?r=assistant', async (route) => {
    const a = answers[Math.min(asked, answers.length - 1)]
    asked++
    await route.fulfill({ status: a.status ?? 200, contentType: 'application/json', body: JSON.stringify(a.body ?? {}) })
  })
  await page.goto(`${BASE}/ai${lang === 'en' ? '?lang=en' : ''}`, { waitUntil: 'networkidle' })
  await page.waitForSelector(BOX, { timeout: 15000 })
  await page.waitForTimeout(200)
  return { ctx, page, errors, patched: () => patched }
}
const ask = async (page, text = 'when will it arrive') => { await page.fill(BOX, text); await page.press(BOX, 'Enter') }
const answered = async (page, more = 300) => {
  await page.waitForTimeout(80)
  for (const end = Date.now() + 15000; Date.now() < end; await page.waitForTimeout(50)) {
    if (await page.evaluate(() => !document.querySelector('[data-ai-thinking]') && !document.querySelector('[data-ai-reveal]'))) break
  }
  await page.waitForTimeout(more)
}
const typing = (page) => page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 6000 })
const heard = (page) => page.evaluate(() => window.__s)
const names = (S, what) => S.started.filter((x) => x.name === what && (x.cut === null || x.cut > x.at))
const buttons = (page) => page.evaluate(() => [...document.querySelectorAll('[data-ai-sound]')].map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), on: b.getAttribute('aria-pressed'), name: b.getAttribute('aria-label'), bar: !!b.closest('header') } }).filter((b) => b.w > 0))
const press = (page) => page.locator('[data-ai-sound]:visible').click()

const run = []
const part = (t, f) => run.push([t, f])

part('A. when: sent, typed, finished', async () => {
  for (const [lang, w, h, mobile] of [['en', 390, 844, true], ['ar', 1280, 800, false]]) {
    const { ctx, page, errors } = await open({ lang, w, h, mobile, answers: [{ body: { reply: lang === 'ar' ? AR : EN } }] })
    const tag = `[${w} ${lang}]`
    const before = await heard(page)
    is(before.made === 0 && before.started.length === 0, `${tag} opening the page makes no sound and does not even ask for one`, JSON.stringify([before.made, before.started.length]))
    await ask(page)
    await page.waitForTimeout(250)
    const sent = await heard(page)
    is(sent.started.length === 1 && sent.started[0].name === 'sent' && sent.started[0].at - sent.started[0].now < 30, `${tag} a question sent is one note, at once`, JSON.stringify(sent.started.map((x) => x.name)))
    await typing(page)
    const t0 = await page.evaluate(() => performance.now())
    await answered(page)
    const S = await heard(page)
    const ticks = names(S, 'tick')
    is(ticks.length >= 6 && ticks.every((t) => t.at >= t0 - 120) && ticks.every((t, i) => i === 0 || t.at - ticks[i - 1].at >= TICK_GAP - 1), `${tag} the words are typed with soft taps, none closer than ${TICK_GAP} ms`, `${ticks.length} taps`)
    is(new Set(ticks.map((t) => t.rate)).size >= 2, `${tag} at more than one pitch (keys, not a machine)`, JSON.stringify([...new Set(ticks.map((t) => t.rate))]))
    const done = names(S, 'answer')
    is(done.length === 1 && done[0].at > ticks[ticks.length - 1].at, `${tag} the finished answer has its two notes, once, after the last tap`, JSON.stringify([done.length, Math.round((done[0]?.at || 0) - ticks[ticks.length - 1].at)]))
    is(names(S, 'failed').length === 0 && names(S, 'sent').length === 1 && names(S, '?').length === 0, `${tag} and nothing else was heard`, JSON.stringify(S.started.map((x) => x.name).filter((n) => n !== 'tick')))
    is(errors.length === 0, `${tag} no page error`, errors.join(' | '))
    await ctx.close()
  }
})

part('A2. what is not typed, what is cut short, what is silent', async () => {
  {
    const { ctx, page } = await open({ answers: [{ status: 500, body: {} }] })
    await ask(page); await answered(page)
    const S = await heard(page)
    is(names(S, 'failed').length === 1 && names(S, 'tick').length === 0 && names(S, 'answer').length === 0, 'an answer that could not be had has its own two notes, no taps and no "done"', JSON.stringify(S.started.map((x) => x.name)))
    await ctx.close()
  }
  {
    const { ctx, page } = await open({ answers: [{ body: { reply: 'Yes.' } }] })
    await ask(page); await answered(page)
    const S = await heard(page)
    is(names(S, 'answer').length === 1 && names(S, 'tick').length === 0, 'an answer that is simply shown has the two notes and no taps', JSON.stringify(S.started.map((x) => x.name)))
    await ctx.close()
  }
  {
    const { ctx, page } = await open({ reduceMotion: true })
    await ask(page); await answered(page)
    const S = await heard(page)
    is(names(S, 'sent').length === 1 && names(S, 'answer').length === 1 && names(S, 'tick').length === 0, 'with "reduce motion" nothing is typed, so there are no taps', JSON.stringify(S.started.map((x) => x.name)))
    await ctx.close()
  }
  {
    const { ctx, page } = await open({ answers: [{ body: { reply: EN + ' ' + EN } }] })
    await ask(page); await typing(page); await page.waitForTimeout(400)
    await page.locator('[data-ai-bubble]').last().click()
    await page.waitForTimeout(200)
    const now = await page.evaluate(() => performance.now())
    const S = await heard(page)
    is(names(S, 'tick').every((t) => t.at <= now) && S.stopped >= 3 && names(S, 'answer').length === 1, 'a tap that shows the whole answer takes away the taps still to come, and the answer is done', JSON.stringify([S.stopped, names(S, 'answer').length]))
    await ctx.close()
  }
  {
    const { ctx, page } = await open({ answers: [{ body: { reply: EN + ' ' + EN } }, { body: { reply: 'Second.' } }] })
    await ask(page); await typing(page); await page.waitForTimeout(400)
    await ask(page, 'and returns')
    await page.waitForTimeout(250)
    const now = await page.evaluate(() => performance.now())
    const S = await heard(page)
    is(names(S, 'tick').every((t) => t.at <= now) && names(S, 'sent').length === 2 && names(S, 'answer').length === 0, 'a new question stops the taps of the answer before it, which has no "done" of its own', JSON.stringify(S.started.filter((x) => x.name !== 'tick').map((x) => x.name)))
    await ctx.close()
  }
  {
    const { ctx, page } = await open()
    await ask(page)
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) })
    await answered(page)
    const S = await heard(page)
    is(S.started.length === 1 && S.started[0].name === 'sent', 'a tab that nobody is looking at is silent', JSON.stringify(S.started.map((x) => x.name)))
    await ctx.close()
    const f = await open({ answers: [{ status: 500, body: {} }] })
    await ask(f.page)
    await f.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }) })
    await answered(f.page)
    is((await heard(f.page)).started.length === 1, 'also when its answer could not be had', JSON.stringify((await heard(f.page)).started.map((x) => x.name)))
    await f.ctx.close()
  }
  {
    const voice = () => {
      window.Audio = class { play() { return Promise.resolve() } pause() {} }
      window.__recs = []
      window.SpeechRecognition = class { constructor() { window.__recs.push(this) } start() {} stop() { this.onend && this.onend() } abort() {} }
    }
    const { ctx, page } = await open({ init: voice, answers: [{ body: { reply: EN, speak: 'sig' } }] })
    await page.locator('form button[aria-pressed]').click()
    await page.evaluate(() => window.__recs[0].onresult({ results: [[{ transcript: 'say it aloud' }]] }))
    await page.waitForTimeout(1200)
    const S = await heard(page)
    is(S.started.length === 0, 'a question asked aloud has no effects: its answer is a voice', JSON.stringify(S.started.map((x) => x.name)))
    await ctx.close()
  }
})

part('B. off in one tap, and remembered', async () => {
  for (const [lang, w, h, mobile] of [['en', 390, 844, true], ['ar', 390, 844, true], ['en', 320, 640, true], ['ar', 1280, 800, false], ['en', 768, 1024, false]]) {
    const { ctx, page } = await open({ lang, w, h, mobile, answers: [{ body: { reply: lang === 'ar' ? AR : EN } }] })
    const tag = `[${w} ${lang}]`
    await ask(page); await answered(page)
    const b = await buttons(page)
    is(b.length === 1 && b[0].w >= 44 && b[0].h >= 44 && b[0].on === 'true', `${tag} one sound button, 44px, on`, JSON.stringify(b))
    is(b[0]?.bar === true, `${tag} on the bar above the conversation`, JSON.stringify(b))
    is(b[0]?.name === (lang === 'ar' ? 'المؤثرات الصوتية' : 'Sound effects'), `${tag} with its name`, b[0]?.name)
    is(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag} nothing scrolls sideways`)
    await ctx.close()
  }
  const { ctx, page } = await open({ answers: [{ body: { reply: EN } }] })
  await ask(page); await answered(page)
  const first = (await heard(page)).started.length
  await press(page)
  is((await buttons(page))[0]?.on === 'false', 'a tap turns it off, and the button says so')
  await ask(page, 'again'); await answered(page)
  const off = await heard(page)
  is(off.started.length === first, 'and nothing is heard after that', `${first} then ${off.started.length}`)
  is((await page.evaluate(() => localStorage.getItem('sporta_ai_sound'))) === 'off', 'the choice is kept in this browser')
  await page.reload({ waitUntil: 'networkidle' })
  await ask(page); await answered(page)
  const later = await heard(page)
  is(later.made === 0 && later.started.length === 0 && (await buttons(page))[0]?.on === 'false', 'also on the next visit', JSON.stringify([later.made, later.started.length]))
  await press(page)
  await page.waitForTimeout(150)
  const on = await heard(page)
  is(names(on, 'answer').length === 1 && (await page.evaluate(() => localStorage.getItem('sporta_ai_sound'))) === null, 'turning it on again plays one, so the shopper hears what it is', JSON.stringify(on.started.map((x) => x.name)))
  await ctx.close()
  {
    // off while the words are coming in
    const { ctx: c, page: p } = await open({ mobile: false, w: 1280, h: 800, answers: [{ body: { reply: EN + ' ' + EN } }] })
    await ask(p); await typing(p); await p.waitForTimeout(400)
    await press(p)
    await p.waitForTimeout(150)
    const now = await p.evaluate(() => performance.now())
    await answered(p)
    const S = await heard(p)
    is(names(S, 'tick').every((t) => t.at <= now) && names(S, 'answer').length === 0, 'off is off at once, also for the taps already on their way', JSON.stringify([S.stopped, names(S, 'answer').length]))
    await c.close()
  }
  for (const [what, init] of [
    ['a browser that refuses storage', () => { Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('no') } }) }],
    ['a browser with no sound at all', () => { window.AudioContext = undefined; window.webkitAudioContext = undefined }],
    ['a browser whose sound breaks', () => { window.AudioContext = class { constructor() { throw new Error('no device') } } }],
  ]) {
    const { ctx: c, page: p, errors } = await open({ init })
    await ask(p); await answered(p)
    is((await p.evaluate(() => [...document.querySelectorAll('[data-ai-bubble]')].pop().textContent)) === EN && errors.length === 0, `${what} still answers`, errors.join(' | '))
    await c.close()
  }
})

part('C. the browser\'s own sound', async () => {
  const init = () => { const R = window.AudioContext; window.__real = []; window.AudioContext = class extends R { constructor(...a) { super(...a); window.__real.push(this) } } }
  const { ctx, page, errors } = await open({ real: true, init })
  await ask(page)
  await page.waitForTimeout(500)
  const one = await page.evaluate(() => window.__real.map((c) => c.state))
  is(one.length === 1 && one[0] === 'running', 'after the first question the sound is running (the key press allowed it)', JSON.stringify(one))
  await answered(page, 2200)
  const two = await page.evaluate(() => window.__real.map((c) => c.state))
  is(two.length === 1 && two[0] === 'suspended', 'and is let go a moment after the last note', JSON.stringify(two))
  await ask(page, 'again')
  await page.waitForTimeout(500)
  const three = await page.evaluate(() => window.__real.map((c) => c.state))
  is(three.length === 1 && three[0] === 'running', 'the next question wakes the same one', JSON.stringify(three))
  is(errors.length === 0, 'no page error', errors.join(' | '))
  await ctx.close()
})

part('mutation checks: with each rule cut, its own check goes red', async () => {
  const mutant = async (name, opts, probe) => {
    const o = await open(opts)
    if (opts.patchJs && !is(o.patched() >= 1, `MUTANT ${name}: the rule was found in the served bundle and cut`, 'the pattern was not found; the mutant proves nothing')) { await o.ctx.close(); return }
    is(await probe(o), `MUTANT ${name}: the check notices`, 'the suite would NOT notice this change')
    await o.ctx.close()
  }
  await mutant('the choice is not read back', { patchJs: (t) => t.replace(/localStorage\.getItem\((\w+)\)!==`off`/, '!0').replace(/localStorage\.getItem\((\w+)\)!=="off"/, '!0'), init: () => { try { localStorage.setItem('sporta_ai_sound', 'off') } catch { /* private window */ } } },
    async ({ page }) => { await ask(page); await answered(page); return (await heard(page)).started.length > 0 })
  await mutant('a tap for every piece (a rattle)', { patchJs: (t) => t.replace(/>=(\w+)\)&&(\w+)\.push\(/, '>=0)&&$2.push(') },
    async ({ page }) => { await ask(page); await answered(page); const k = names(await heard(page), 'tick'); return !k.every((x, i) => i === 0 || x.at - k[i - 1].at >= TICK_GAP - 1) })
  await mutant('a hidden tab is not silent', { patchJs: (t) => t.replace(/typeof document<`u`&&document\.hidden/, '!1').replace(/typeof document<"u"&&document\.hidden/, '!1'), answers: [{ status: 500, body: {} }] },
    async ({ page }) => {
      await ask(page)
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) })
      await answered(page)
      return (await heard(page)).started.length > 1
    })
})

const only = run.slice()
await Promise.all(Array.from({ length: Number(process.env.LANES || 3) }, async () => { for (let one = only.shift(); one; one = only.shift()) { try { await one[1]() } catch (e) { is(false, `${one[0]}: ran to its end`, String(e?.stack || e).split('\n').slice(0, 3).join(' | ')) } } }))
await browser.close()
console.log(`\n${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
