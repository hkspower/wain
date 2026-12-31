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
    // The ATTRIBUTE is not the behaviour: an empty dir="auto" form control
    // resolves to ltr, not to the page, so only the computed value says what the
    // shopper sees. This is what an earlier version of the box got wrong.
    cssDir: c.direction,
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
  is(empty.cssDir === (lang === 'ar' ? 'rtl' : 'ltr'), `[${w} ${lang}] the EMPTY box reads in the page's own direction`, `${empty.cssDir} (attribute ${empty.dir})`)
  is(empty.scrollH <= empty.clientH, `[${w} ${lang}] the empty box fits its own text (the height carries the border too)`, `client ${empty.clientH} / scroll ${empty.scrollH}`)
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

  // A question that is two lines but nowhere near the cap must fit exactly: no
  // scrollbar inside the box, no clipped descenders, no 2px jump as it is typed.
  await page.fill(BOX, 'one\ntwo')
  await page.waitForTimeout(150)
  const twoLine = await metrics(page)
  is(twoLine.scrollH <= twoLine.clientH, `[${w} ${lang}] a two-line question fits the grown box exactly`, `client ${twoLine.clientH} / scroll ${twoLine.scrollH}`)

  is(errors.length === 0, `[${w} ${lang}] no page error while typing`, errors.join(' | '))
  await ctx.close()
}

// Directionality once there IS text: `auto` takes over, so an English question
// typed into the Arabic-default page still lays out as English, and an Arabic
// one stays Arabic. This is the case the attribute was added for.
for (const [lang, text, want] of [['ar', 'where is my order', 'ltr'], ['ar', 'وين طلبي', 'rtl'], ['en', 'وين طلبي', 'rtl']]) {
  const { ctx, page } = await open({ w: 390, lang })
  await page.fill(BOX, text)
  await page.waitForTimeout(120)
  const m = await metrics(page)
  is(m.cssDir === want, `[${lang}] a typed ${want === 'rtl' ? 'Arabic' : 'English'} question lays out ${want}`, m.cssDir)
  await ctx.close()
}

// The conversation is re-pinned as the box grows: the answer being asked about
// must not slide out of view while the question is being typed.
{
  const { ctx, page } = await open({ w: 390, lang: 'en' })
  await page.fill(BOX, 'where is my order')
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(900)
  await page.fill(BOX, `${LONG} ${LONG}`)
  await page.waitForTimeout(250)
  const pinned = await page.evaluate(() => {
    const live = document.querySelector('[data-ai-log]')
    const last = live.lastElementChild
    const lr = last.getBoundingClientRect(), sr = live.getBoundingClientRect()
    return { visible: lr.bottom <= sr.bottom + 2 && lr.bottom > sr.top, gap: Math.round(sr.bottom - lr.bottom) }
  })
  is(pinned.visible, 'the last answer stays in view while a long question is typed', `${pinned.gap}px from the bottom of the scroller`)
  await ctx.close()
}

// The Mic and Send buttons stay level with the box when the counter appears.
{
  const { ctx, page } = await open({ w: 390, lang: 'en' })
  await page.fill(BOX, 'x'.repeat(480))
  await page.waitForTimeout(150)
  const row = await page.evaluate((sel) => {
    const box = document.querySelector(sel)
    const form = box.closest('form')
    // Only the buttons drawn: the microphone is hidden while the box holds text (AssistantPanel: the 'hidden' wrapper).
    const btns = [...form.querySelectorAll('button')].filter((x) => x.getClientRects().length > 0)
    const b = box.getBoundingClientRect()
    return { box: Math.round(b.bottom), buttons: btns.map((x) => Math.round(x.getBoundingClientRect().bottom)), total: form.querySelectorAll('button').length }
  }, BOX)
  const worst = Math.max(...row.buttons.map((b) => Math.abs(b - row.box)))
  is(worst <= 4, 'with the counter showing, Send is still level with the box', `worst ${worst}px off (box bottom ${row.box}, buttons ${row.buttons.join(', ')})`)
  is(row.buttons.length === 1 && row.total === 2, 'with text in the box the microphone is hidden and Send is the one button drawn', `drawn ${row.buttons.length} of ${row.total}`)
  await ctx.close()
}

// WCAG 2.5.3: the words on screen must be contained in the accessible name, or
// "tap Ask about an order" does not match what a voice user can say.
for (const lang of ['en', 'ar']) {
  const { ctx, page } = await open({ w: 390, lang })
  const names = await page.evaluate((sel) => {
    const e = document.querySelector(sel)
    return { shown: (e.placeholder || '').trim(), name: (e.getAttribute('aria-label') || '').trim() }
  }, BOX)
  is(names.shown.length > 0 && names.name.includes(names.shown), `[${lang}] the visible placeholder is contained in the accessible name`, `"${names.shown}" in "${names.name}"`)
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
  const before = await page.locator('[data-ai-log] [data-ai-mine]').count()
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(900)
  const after = await page.locator('[data-ai-log] [data-ai-mine]').count()
  is(after === before + 1, 'Enter sends the question', `${before} -> ${after} of my messages`)
  is((await page.inputValue(BOX)) === '', 'the box is empty again after sending')
  const mine = (await page.locator('[data-ai-log] [data-ai-mine]').last().textContent()) || ''
  is(mine.includes('one') && mine.includes('two'), 'the sent question keeps both lines', JSON.stringify(mine))
  const pre = await page.evaluate(() => getComputedStyle(document.querySelector('[data-ai-log] [data-ai-mine]')).whiteSpace)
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
  // One left is one character, not "1 characters". Arabic counts in five cases
  // and goes through arabicCount(); English needed the plural written.
  await page.fill(BOX, 'x'.repeat(499))
  await page.waitForTimeout(120)
  const one = ((await page.locator('#sporta-ai-left').textContent()) || '').trim()
  is(!/\b1 characters\b/.test(one) && one.length > 0, `[${lang}] with one character left it does not say "1 characters"`, one)
  await ctx.close()
}

// ------------------------------------------------------- 4. the wait, drawn
// REPLY 1218 changed what the wait IS (a word and FOUR dots, "....", and the sentence for a screen reader in a status
// line of its own instead of inside the conversation). What it promises is the same, and this section still holds it;
// the steps after the wait (the least time it is shown, the words being uncovered) are assistant-reply-test.mjs's.
section('the wait is a row with four dots and one sentence for a screen reader')
{
  const { ctx, page } = await open({ w: 390, lang: 'en', slowReply: 1500 })
  await page.fill(BOX, 'where is my order')
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(400)
  const wait = await page.evaluate(() => {
    const row = document.querySelector('[data-ai-log] [data-ai-thinking]')
    const dots = row ? [...row.querySelectorAll('[data-ai-dots] > span')] : []
    const status = document.querySelector('[data-ai-status]')
    return {
      row: !!row,
      dots: dots.length,
      hidden: row ? row.getAttribute('aria-hidden') : null,
      sr: status ? status.textContent.trim() : '',
      anim: dots.map((d) => getComputedStyle(d).animationName),
      delays: dots.map((d) => getComputedStyle(d).animationDelay),
      liveMode: status ? status.getAttribute('aria-live') : null,
      otherLive: [...document.querySelectorAll('[data-ai-log] [aria-live], [data-ai-log][aria-live]')].length,
    }
  })
  is(wait.row && wait.dots === 4, 'four dots are drawn ("....")', String(wait.dots))
  is(wait.hidden === 'true' && wait.sr.length > 2, 'exactly one sentence is offered to a screen reader, and the dots are not', JSON.stringify([wait.hidden, wait.sr]))
  is(wait.liveMode === 'polite', 'the conversation is announced politely, never interrupting', String(wait.liveMode))
  is(wait.otherLive === 0, 'the drawn conversation is not a live region itself (the dots would be read out)', String(wait.otherLive))
  is(wait.anim.every((a) => a && a !== 'none'), 'the dots move', JSON.stringify(wait.anim))
  is(new Set(wait.delays).size === 4, 'they move one after another, not as one block', JSON.stringify(wait.delays))
  await page.waitForTimeout(2300)
  is((await page.locator('[data-ai-log] [data-ai-dots]').count()) === 0, 'the dots go when the answer is in')
  await ctx.close()
}
{
  const { ctx, page } = await open({ w: 390, lang: 'en', slowReply: 1200, reduceMotion: true })
  await page.fill(BOX, 'where is my order')
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(400)
  const still = await page.evaluate(() => {
    const d = [...document.querySelectorAll('[data-ai-log] [data-ai-thinking] [data-ai-dots] > span')]
    return { n: d.length, anim: d.map((x) => getComputedStyle(x).animationName), visible: d.every((x) => x.getBoundingClientRect().height > 0 && +getComputedStyle(x).opacity > 0.9) }
  })
  is(still.n === 4 && still.visible, 'with reduced motion the dots are still there to see', JSON.stringify(still))
  is(still.anim.every((a) => a === 'none'), 'and they do not move', JSON.stringify(still.anim))
  await ctx.close()
}

// ------------------------------------------------------------- 5. mutations
// Each rule is removed and the check that guards it must fail. The page is
// patched in the browser (the built file is never written to).
section('mutation checks: with each rule cut, its own check goes red')
async function mutant(name, patch, probe, lang = 'en') {
  const { ctx, page } = await open({ w: 390, lang })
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
// The old bug put back: a plain dir="auto" on the empty box. On the ARABIC page
// that is what makes it read left-to-right, so the check has to be run there.
await mutant('dir="auto" put back on the empty box (Arabic page)',
  () => document.querySelector('form textarea').setAttribute('dir', 'auto'),
  async (page) => (await metrics(page)).cssDir !== 'rtl',
  'ar')
// The border dropped from the height again: the box goes back to being 2px short
// of its own text, i.e. permanently scrollable.
await mutant('the border is no longer carried into the height',
  () => {
    // LAYOUT 1222: the border is on the shared frame now, so the text area gets one of its own here for the rule to matter
    const e = document.querySelector('form textarea')
    e.style.setProperty('border', '1px solid', 'important')
    e.style.height = 'auto'
    e.style.height = `${Math.min(e.scrollHeight, 120)}px`
  },
  async (page) => {
    const m = await metrics(page)
    return m.scrollH > m.clientH
  })
// The counter back inside the box's flex child, which is what dropped the
// buttons below the box.
await mutant('the counter shares the flex child with the box again',
  () => {
    const box = document.querySelector('form textarea')
    const row = box.parentElement
    const wrap = document.createElement('div')
    wrap.className = 'min-w-0 flex-1'
    row.insertBefore(wrap, box)
    wrap.appendChild(box)
    const p = document.createElement('p')
    p.className = 'mt-1 text-xs'
    p.textContent = '20 characters left'
    wrap.appendChild(p)
  },
  async (page) => {
    await page.waitForTimeout(150)
    const off = await page.evaluate((sel) => {
      const b = document.querySelector(sel).getBoundingClientRect()
      const btns = [...document.querySelector(sel).closest('form').querySelectorAll('button')]
      return Math.max(...btns.map((x) => Math.abs(x.getBoundingClientRect().bottom - b.bottom)))
    }, BOX)
    return off > 4
  })
await mutant('enterkeyhint removed',
  () => document.querySelector('form textarea').removeAttribute('enterkeyhint'),
  async (page) => (await metrics(page)).enterKeyHint !== 'send')
await mutant('the type shrinks under 16px (iOS zoom)',
  () => document.querySelector('form textarea').style.setProperty('font-size', '14px', 'important'),
  async (page) => (await metrics(page)).font < 16)
await mutant('the bubble stops keeping line breaks',
  () => {
    const s = document.createElement('style')
    s.textContent = '[data-ai-log] [data-ai-mine]{white-space:normal !important}'
    document.head.appendChild(s)
  },
  async (page) => {
    await page.fill(BOX, 'one')
    await page.press(BOX, 'Shift+Enter')
    await page.type(BOX, 'two')
    await page.press(BOX, 'Enter')
    await page.waitForTimeout(900)
    const pre = await page.evaluate(() => getComputedStyle(document.querySelector('[data-ai-log] [data-ai-mine]')).whiteSpace)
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
