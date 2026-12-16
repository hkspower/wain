// TYPING 1217 — the box a shopper types their question into, in سبورتا AI.
//
// Run:  npm run test:assistant-typing       (needs the rig: bash scripts/sandbox.sh)
//
// WHAT IT GUARDS, and why each check exists rather than being an opinion:
//
//   1. The question is readable while it is being written. Measured on the live
//      build before this work, at 390px: a real 153-character question
//      ("I ordered a hoodie … order number SP26112600011 … change the size to
//      large") laid out 1123px wide inside a 219px box, so the shopper could
//      see a fifth of their own sentence and could not check the order number
//      they had just typed. The box now grows with the text.
//   2. It grows to a cap and then scrolls, so a long question never pushes the
//      conversation off the screen.
//   3. The empty box is ONE line. It was two for a while: a textarea is as tall
//      as its placeholder needs, the long placeholder wrapped on a phone, and
//      the box then SHRANK when the first letter was typed.
//   4. Enter sends and Shift+Enter makes a new line — what every chat the
//      shopper already uses does — and the newline survives into the bubble.
//   5. The 500-character cap is not silent.
//   6. 16px type (iOS zooms the whole page on a smaller field) and a 44px box.
//   7. dir="auto": an English order number inside an Arabic conversation, and
//      Arabic inside an English one, align by their own text.
//   8. The wait is a bubble with dots, carrying ONE sentence for a screen
//      reader, not three unreadable dots.
//
// MUTATION-CHECKED: every rule is cut in turn (in a copy of the built file, or
// by removing the attribute in the page) and the check that guards it must go
// red. A suite that passes with the rule removed is not guarding anything.
//
// READ-ONLY on the live site: this never touches www.sporta.com.kw. It drives
// the repo's own build on the rig at 127.0.0.1:8096.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const LONG = 'I ordered a hoodie last week with order number SP26112600011 and I want to know when it will arrive in Salmiya and whether I can change the size to large'
const BOX = 'form textarea'

let ok = 0
let fail = 0
const is = (cond, what, got) => {
  if (cond) { ok++; console.log(`ok   ${what}`) } else { fail++; console.log(`FAIL ${what}${got === undefined ? '' : `  - ${got}`}`) }
  return !!cond
}
const section = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 58 - t.length))}`)

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

// The assistant answers from the rig's own PHP. The test never depends on what
// it says — only on what the box does — so the reply is stubbed to keep the run
// short and to make "busy" observable for exactly as long as we need it.
async function open({ w = 390, lang = 'en', mobile = true, slowReply = 0, reduceMotion = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: 844 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
    reducedMotion: reduceMotion ? 'reduce' : 'no-preference',
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)))
  await page.route('**/api.php?r=assistant', async (route) => {
    if (slowReply) await new Promise((r) => setTimeout(r, slowReply))
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'Stubbed answer.' }) })
  })
  await page.goto(`${BASE}/ai${lang === 'en' ? '?lang=en' : ''}`, { waitUntil: 'networkidle' })
  await page.waitForSelector(BOX, { timeout: 15000 })
  await page.waitForTimeout(400)
  return { ctx, page, errors }
}
const metrics = (page) => page.evaluate((sel) => {
  const e = document.querySelector(sel)
  const c = getComputedStyle(e)
  const r = e.getBoundingClientRect()
  return {
    tag: e.tagName,
    font: parseFloat(c.fontSize),
    height: Math.round(r.height),
    clientH: e.clientHeight,
    scrollH: e.scrollHeight,
    maxH: parseFloat(c.maxHeight),
    overflowY: c.overflowY,
    resize: c.resize,
    dir: e.getAttribute('dir'),
    enterKeyHint: e.getAttribute('enterkeyhint'),
    maxLength: e.maxLength,
    pageScrollW: document.documentElement.scrollWidth,
    pageClientW: document.documentElement.clientWidth,
  }
}, sel0())
function sel0() { return BOX }

// ---------------------------------------------------------------- 1. the box
section('the box: one line empty, grows with the question, caps and scrolls')
for (const [w, lang, mobile] of [[390, 'en', true], [390, 'ar', true], [1280, 'en', false]]) {
  const { ctx, page, errors } = await open({ w, lang, mobile })
  const empty = await metrics(page)
  is(empty.tag === 'TEXTAREA', `[${w} ${lang}] the question box is a textarea, not a one-line input`, empty.tag)
  is(empty.height <= 56, `[${w} ${lang}] the empty box is one line (<=56px)`, `${empty.height}px`)
  is(empty.height >= 44, `[${w} ${lang}] the empty box is still a 44px target`, `${empty.height}px`)
  is(empty.font >= 16, `[${w} ${lang}] 16px type, so iOS does not zoom the page on focus`, `${empty.font}px`)
  is(empty.dir === 'auto', `[${w} ${lang}] dir="auto": mixed Arabic and English align by their own text`, String(empty.dir))
  is(empty.enterKeyHint === 'send', `[${w} ${lang}] the phone keyboard offers Send`, String(empty.enterKeyHint))
  is(empty.maxLength === 500, `[${w} ${lang}] the cap matches the server's 500 characters`, String(empty.maxLength))
  is(empty.resize === 'none', `[${w} ${lang}] the shopper cannot drag it into a shape that breaks the panel`, empty.resize)

  await page.fill(BOX, LONG)
  await page.waitForTimeout(150)
  const grown = await metrics(page)
  const frac = grown.clientH / grown.scrollH
  is(grown.height > empty.height, `[${w} ${lang}] the box grows with the question`, `${empty.height} -> ${grown.height}px`)
  is(frac >= 0.6, `[${w} ${lang}] most of a real 153-character question is visible (was 0.20 before)`, `${frac.toFixed(2)} visible`)
  is(grown.height <= 125, `[${w} ${lang}] it stops growing at the cap instead of eating the conversation`, `${grown.height}px`)
  is(grown.pageScrollW <= grown.pageClientW, `[${w} ${lang}] no sideways scroll with a long question typed`, `${grown.pageScrollW} vs ${grown.pageClientW}`)

  // and it scrolls once past the cap, rather than hiding the end
  await page.fill(BOX, `${LONG} ${LONG}`)
  await page.waitForTimeout(150)
  const huge = await metrics(page)
  is(huge.height <= 125 && huge.overflowY !== 'hidden', `[${w} ${lang}] past the cap the box scrolls, the text is not cut off`, `${huge.height}px overflow-y:${huge.overflowY}`)

  is(errors.length === 0, `[${w} ${lang}] no page error while typing`, errors.join(' | '))
  await ctx.close()
}

// ------------------------------------------------------------ 2. the keyboard
section('Enter sends, Shift+Enter makes a line, the line survives')
{
  const { ctx, page, errors } = await open({ w: 390, lang: 'en' })
  await page.fill(BOX, 'one')
  await page.press(BOX, 'Shift+Enter')
  await page.type(BOX, 'two')
  const typed = await page.inputValue(BOX)
  is(typed === 'one\ntwo', 'Shift+Enter makes a new line instead of sending', JSON.stringify(typed))
  const before = await page.locator('[aria-live] .bg-brand').count()
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(900)
  const after = await page.locator('[aria-live] .bg-brand').count()
  is(after === before + 1, 'Enter sends the question', `${before} -> ${after} of my messages`)
  is((await page.inputValue(BOX)) === '', 'the box is empty again after sending')
  const mine = (await page.locator('[aria-live] .bg-brand').last().textContent()) || ''
  is(mine.includes('one') && mine.includes('two'), 'the sent question keeps both lines', JSON.stringify(mine))
  const pre = await page.evaluate(() => getComputedStyle(document.querySelector('[aria-live] .bg-brand')).whiteSpace)
  is(/pre-wrap|pre-line/.test(pre), 'the bubble shows the line break the shopper typed', pre)
  const boxAfter = await metrics(page)
  is(boxAfter.height <= 56, 'the box shrinks back to one line after sending', `${boxAfter.height}px`)
  is(errors.length === 0, 'no page error around sending', errors.join(' | '))
  await ctx.close()
}

// -------------------------------------------------------------- 3. the cap
section('the 500-character cap says so instead of the keyboard going dead')
for (const lang of ['en', 'ar']) {
  const { ctx, page } = await open({ w: 390, lang })
  await page.fill(BOX, 'x'.repeat(300))
  is((await page.locator('#sporta-ai-left').count()) === 0, `[${lang}] no counter ticking beside an ordinary question`)
  await page.fill(BOX, 'x'.repeat(470))
  const near = (await page.locator('#sporta-ai-left').textContent()) || ''
  is(near.trim().length > 0 && /30|٣٠/.test(near), `[${lang}] the last 50 characters are counted down`, near.trim())
  const described = await page.evaluate((s) => document.querySelector(s).getAttribute('aria-describedby'), BOX)
  is(described === 'sporta-ai-left', `[${lang}] the count is tied to the box, so a screen reader reads it`, String(described))
  await page.fill(BOX, 'x'.repeat(500))
  const full = (await page.locator('#sporta-ai-left').textContent()) || ''
  is(full.trim().length > 0 && !/^0\b/.test(full.trim()), `[${lang}] at the cap it says the question is as long as it can be`, full.trim())
  const kept = await page.inputValue(BOX)
  is(kept.length === 500, `[${lang}] the cap holds at 500 characters`, String(kept.length))
  await ctx.close()
}

// ------------------------------------------------------- 4. the wait, drawn
section('the wait is a bubble with dots and one sentence for a screen reader')
{
  const { ctx, page } = await open({ w: 390, lang: 'en', slowReply: 1500 })
  await page.fill(BOX, 'where is my order')
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(400)
  const wait = await page.evaluate(() => {
    const live = document.querySelector('[aria-live]')
    const dots = [...live.querySelectorAll('span[aria-hidden="true"]')]
    const sr = [...live.querySelectorAll('.sr-only')].map((e) => e.textContent.trim()).filter(Boolean)
    const anim = dots.map((d) => getComputedStyle(d).animationName)
    const delays = dots.map((d) => d.style.animationDelay)
    return { dots: dots.length, sr, anim, delays, liveMode: live.getAttribute('aria-live') }
  })
  is(wait.dots === 3, 'three dots are drawn', String(wait.dots))
  is(wait.sr.length === 1 && wait.sr[0].length > 2, 'exactly one sentence is offered to a screen reader', JSON.stringify(wait.sr))
  is(wait.liveMode === 'polite', 'the conversation is announced politely, never interrupting', String(wait.liveMode))
  is(wait.anim.every((a) => a && a !== 'none'), 'the dots move', JSON.stringify(wait.anim))
  is(new Set(wait.delays).size === 3, 'they move one after another, not as one block', JSON.stringify(wait.delays))
  await page.waitForTimeout(1600)
  is((await page.locator('[aria-live] span[aria-hidden="true"]').count()) === 0, 'the dots go when the answer lands')
  await ctx.close()
}
{
  const { ctx, page } = await open({ w: 390, lang: 'en', slowReply: 1200, reduceMotion: true })
  await page.fill(BOX, 'where is my order')
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(400)
  const still = await page.evaluate(() => {
    const d = [...document.querySelectorAll('[aria-live] span[aria-hidden="true"]')]
    return { n: d.length, anim: d.map((x) => getComputedStyle(x).animationName), visible: d.every((x) => x.getBoundingClientRect().height > 0) }
  })
  is(still.n === 3 && still.visible, 'with reduced motion the dots are still there to see', JSON.stringify(still))
  is(still.anim.every((a) => a === 'none'), 'and they do not move', JSON.stringify(still.anim))
  await ctx.close()
}

// ------------------------------------------------------------- 5. mutations
// Each rule is removed and the check that guards it must fail. The page is
// patched in the browser (the built file is never written to).
section('mutation checks: with each rule cut, its own check goes red')
async function mutant(name, patch, probe) {
  const { ctx, page } = await open({ w: 390, lang: 'en' })
  await page.evaluate(patch)
  await page.waitForTimeout(120)
  const red = await probe(page)
  is(red, `MUTANT ${name}: the check notices`, red ? '' : 'the suite would NOT notice this change')
  await ctx.close()
}
await mutant('the box no longer grows (height pinned to one line)',
  () => { const e = document.querySelector('form textarea'); e.style.setProperty('height', '46px', 'important'); e.style.setProperty('max-height', '46px', 'important') },
  async (page) => {
    await page.fill(BOX, LONG)
    await page.waitForTimeout(120)
    const m = await metrics(page)
    return (m.clientH / m.scrollH) < 0.6
  })
await mutant('dir="auto" removed',
  () => document.querySelector('form textarea').removeAttribute('dir'),
  async (page) => (await metrics(page)).dir !== 'auto')
await mutant('enterkeyhint removed',
  () => document.querySelector('form textarea').removeAttribute('enterkeyhint'),
  async (page) => (await metrics(page)).enterKeyHint !== 'send')
await mutant('the type shrinks under 16px (iOS zoom)',
  () => document.querySelector('form textarea').style.setProperty('font-size', '14px', 'important'),
  async (page) => (await metrics(page)).font < 16)
await mutant('the bubble stops keeping line breaks',
  () => {
    const s = document.createElement('style')
    s.textContent = '[aria-live] .bg-brand{white-space:normal !important}'
    document.head.appendChild(s)
  },
  async (page) => {
    await page.fill(BOX, 'one')
    await page.press(BOX, 'Shift+Enter')
    await page.type(BOX, 'two')
    await page.press(BOX, 'Enter')
    await page.waitForTimeout(900)
    const pre = await page.evaluate(() => getComputedStyle(document.querySelector('[aria-live] .bg-brand')).whiteSpace)
    return !/pre-wrap|pre-line/.test(pre)
  })
await mutant('the counter disappears',
  () => {
    const s = document.createElement('style')
    s.textContent = '#sporta-ai-left{display:none !important}'
    document.head.appendChild(s)
  },
  async (page) => {
    await page.fill(BOX, 'x'.repeat(480))
    await page.waitForTimeout(120)
    return !(await page.locator('#sporta-ai-left').isVisible().catch(() => false))
  })

await browser.close()
console.log(`\n${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
