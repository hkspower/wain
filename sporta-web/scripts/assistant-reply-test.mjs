// REPLY 1218 — how an answer arrives in سبورتا AI: thinking, then typing, then the answer.
//
// Run:  npm run test:assistant-reply       (needs the rig: bash scripts/sandbox.sh)
//       BASE=http://127.0.0.1:<port> node scripts/assistant-reply-test.mjs   (any server that serves the build)
//
// Owner, 2026-12-16: "sporta ai layout and ux ui and responce and make typing effects use .... and make thinking
// focus then reply". What the panel now promises, and what each part of this suite holds it to:
//
//   U. THE PIECES an answer is cut into (src/lib/replyUnits.js, called here directly): cut only at white space, words
//      of the other script kept together (a phone number, the size list, a link), never more than 48, and a plan of
//      delays that ends in good time however long the answer is.
//   A. THINKING. The moment a question goes out a row with one word and FOUR dots ("....") stands where the answer
//      will be, inside the view of the conversation, with a line in the logo orange around it. The dots light one
//      after another and stay lit, so all four are on before the answer takes over. The row is shown for at least
//      ~700 ms even when the shop answers in 5 ms (a state that lasts one frame is a flash) and no longer than the
//      answer takes when the shop is slow; after four seconds it says "Still thinking", and a question the shop never
//      answers is given up with a sentence and "Try again".
//   B. TYPING. The answer is in its bubble WHOLE from the first frame (the bubble never changes size, the conversation
//      never creeps, the text can be selected), its words come in one after another with "...." standing ahead of
//      them inside the bubble, never on a word that can already be read, and it is over within ~1.6 s however long
//      the answer is. Nothing is written to the answer while it comes in. A tap, a new question, a hidden tab, a
//      change of size and "reduce motion" each end it at once; a failure sentence and a two-word answer are simply
//      shown.
//   C. A SCREEN READER hears one word when the question goes out and the complete answer once, from a status line at
//      the end of the panel that is emptied afterwards. Nothing is read out while the dots move or the words appear.
//   D. FOCUS. A short answer is held by its end; an answer taller than the part of the conversation that can be seen
//      is held by its FIRST line. The page behind the conversation is never scrolled. The caret goes back to the box
//      for a mouse; for a finger it does not, and it is never dropped on the page's body.
//   E. AN ANSWER THAT FAILED can be asked again with one tap, without the question being written twice.
//   F. THE LAYOUT from 320px to 1280px in both languages: nothing scrolls sideways, every control is 44px or more,
//      the question box is wider than it was (Send is an arrow on a phone), the four starters are two to a row, on
//      its own page the conversation fills the screen under the shop's header, the colours are the logo's orange and
//      read on the dark panel, and an Arabic answer is laid out right to left whatever its first word is.
//
// MUTATION-CHECKED: each rule is cut in turn (a line rewritten in the served bundle, a style or a script injected in
// the page) and the check that guards it must go red. A suite that passes with the rule removed guards nothing.
//
// The shop's answers are STUBBED (a route on api.php?r=assistant): this suite is about what the panel does with an
// answer, not about what the shop says. It never touches www.sporta.com.kw.
import { translations } from '../src/i18n/translations.js'
import { AsyncLocalStorage } from 'node:async_hooks'
import { chromium } from 'playwright'
import { MAX_UNITS, MIN_UNITS, REVEAL_MAX, REVEAL_PER_CHAR, WORD_FADE, revealPlan, unitsOf } from '../src/lib/replyUnits.js'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const BOX = 'form textarea'

// The panel's clock (THINK_MIN in AssistantPanel.jsx, and the piece plan): an answer that comes at once is shown after
// 1.4 s of thinking, and its last word is in at most TYPED ms later.
const THINK = 1400
const TYPED = REVEAL_MAX + WORD_FADE + 60

let ok = 0
let fail = 0
// The parts below run LANES at a time, each in pages of its own (they share nothing but the browser). A part keeps its
// lines and prints them together when it is over, so the output reads the same whatever ran beside it.
const LANES = Math.max(1, Number(process.env.LANES || 3))
const book = new AsyncLocalStorage()
const print = (l) => { const b = book.getStore(); if (b) b.push(l); else console.log(l) }
const is = (cond, what, got) => {
  if (cond) { ok++; print(`ok   ${what}`) } else { fail++; print(`FAIL ${what}${got === undefined || got === '' ? '' : `  - ${got}`}`) }
  return !!cond
}
const section = (t) => print(`\n=== ${t} ${'='.repeat(Math.max(0, 58 - t.length))}`)
const parts = []
const part = (title, run) => parts.push([title, run])
// PARTS=L,K runs only the parts whose title starts with one of those letters (while working on one of them; the gate runs all).
const only = (process.env.PARTS || '').split(',').filter(Boolean)
async function runParts() {
  const next = parts.filter(([title]) => !only.length || only.some((p) => title.startsWith(p)))
  await Promise.all(Array.from({ length: Math.min(LANES, next.length) }, async () => {
    for (let one = next.shift(); one; one = next.shift()) {
      const lines = []
      await book.run(lines, async () => {
        section(one[0])
        try { await one[1]() } catch (e) { is(false, `${one[0]}: the part ran to its end`, String(e?.stack || e).split('\n').slice(0, 3).join(' | ')) }
      })
      console.log(lines.join('\n'))
    }
  }))
}

const EN = 'Delivery inside Kuwait is within 24 hours for confirmed orders. The delivery fee is 1 KWD and it is shown before you pay. You can track the order with its number, for example SP1UYQXK2LHQ06N, on the track page.'
const AR = 'التوصيل داخل الكويت خلال ٢٤ ساعة للطلبات المؤكدة، ورسوم التوصيل دينار واحد.\nرقم طلبك SP1UYQXK2LHQ06N، وللمساعدة اتصل بنا على \u2066+965 22091914\u2069 أو راسلنا.'
// the hard cases for the dots: Latin runs inside an Arabic answer (the size list, a phone number, a link)
const AR_MIXED = 'المقاسات المتوفرة لهذه القطعة هي \u200ES, M, L, XL, 2XL, 3XL وكلها متاحة الآن. للمساعدة راسلنا على واتساب \u200E+965 22091914 أو افتح الرابط https://www.sporta.com.kw/track?id=SP1UYQXK2LHQ06N لمتابعة طلبك خطوة بخطوة.'
const EN_MIXED = 'The shop is called سبورتا للملابس الرياضية and the delivery fee, 1 د.ك, is shown before you pay. Ask for the size chart of any piece and we will send it to you.'
const AR_LATIN_FIRST = 'SP26112600011 مع المندوب الآن، ويصلك اليوم قبل المساء.'
const LONG = Array.from({ length: 30 }, (_, i) => `Sentence ${i + 1} of a long answer about sizes and delivery.`).join(' ')
const ITEMS = Array.from({ length: 4 }, (_, i) => ({
  slug: `stub-piece-${i + 1}`, name: `Stub piece ${i + 1}`, name_en: `Stub piece ${i + 1}`, name_ar: `قطعة ${i + 1}`,
  price: '10.000', price_kwd: 10, sale: false, category: 'men', image: null, url: `/product/stub-piece-${i + 1}`,
  desc: 'A stub product for the layout.', fabric: null, brand: null, sizes: ['M', 'L'], has_sizes: true, in_stock: true, buyable: true,
}))
const CARDS = { reply: 'Here are four pieces:', data: { kind: 'products', items: ITEMS } }
const ORDER = { reply: 'Your order is on its way and arrives today.', data: { kind: 'order', track: 'SP1UYQXK2LHQ06N', amount: '10.000', paid: false, method: 'cod', stage: 'shipped', placed: '2026-12-22 10:00:00' } }

// ----------------------------------------------------------- U. the pieces
section('U. the pieces an answer is cut into (no browser)')
{
  const texts = [
    [EN, false], [AR, true], [AR_MIXED, true], [EN_MIXED, false], [AR_LATIN_FIRST, true], [LONG, false],
    ['Yes.', false], ['', false], ['  leading spaces and a\nline break', false], ['سعر القطعة ١٫٥٠٠ د.ك فقط.', true],
  ]
  is(texts.every(([t, rtl]) => unitsOf(t, rtl).join('') === t), 'the pieces joined back are the answer, character for character (10 texts)')
  is(unitsOf(EN, false).every((u) => /^\S+\s*$/.test(u)), 'in an English answer a piece is one word with the spaces after it', JSON.stringify(unitsOf(EN, false).slice(0, 4)))
  const mixed = unitsOf(AR_MIXED, true)
  is(mixed.some((u) => u.startsWith('\u200ES, M, L, XL, 2XL, 3XL')), 'the size list inside an Arabic answer is ONE piece', JSON.stringify(mixed.filter((u) => /XL/.test(u))))
  is(mixed.some((u) => /\+965 22091914/.test(u)), 'and so is the phone number', JSON.stringify(mixed.filter((u) => /965/.test(u))))
  is(mixed.some((u) => u.includes('https://www.sporta.com.kw/track?id=SP1UYQXK2LHQ06N')), 'and a link', JSON.stringify(mixed.filter((u) => /https/.test(u)).map((u) => u.length)))
  is(unitsOf('سعر القطعة ١٫٥٠٠ د.ك فقط.', true).includes('د.ك '), '"د.ك" stays whole', JSON.stringify(unitsOf('سعر القطعة ١٫٥٠٠ د.ك فقط.', true)))
  is(unitsOf(AR, true).filter((u) => /[\u0621-\u064A]/.test(u)).every((u) => u.trim().split(/\s+/).length === 1), 'two Arabic words are never joined in an Arabic answer')
  is(unitsOf(EN_MIXED, false).includes('سبورتا للملابس الرياضية '), 'Arabic words inside an English answer are one piece', JSON.stringify(unitsOf(EN_MIXED, false).filter((u) => /[\u0621-\u064A]/.test(u))))
  const long = unitsOf(LONG, false)
  is(long.length <= MAX_UNITS && long.length >= MAX_UNITS / 2, `a long answer is at most ${MAX_UNITS} pieces`, `${LONG.split(' ').length} words -> ${long.length} pieces`)
  const plans = texts.map(([t, rtl]) => revealPlan(unitsOf(t, rtl)))
  is(plans.every((p) => p.delays.every((d, i) => d >= (p.delays[i - 1] ?? 0)) && (p.delays[0] ?? 0) === 0), 'each piece starts at or after the one before it, the first at once')
  is(plans.every((p) => p.total <= REVEAL_MAX + WORD_FADE), `the last piece of any answer is in within ${REVEAL_MAX + WORD_FADE} ms`, String(Math.max(...plans.map((p) => p.total))))
  const en = revealPlan(unitsOf(EN, false))
  is(en.total > 600, 'and an ordinary answer is not a flash', `${en.total} ms for ${EN.length} characters`)
  // the same checks must notice a broken rule (they are run against deliberately wrong cuts and plans)
  const seg = [...new Intl.Segmenter('ar', { granularity: 'word' }).segment(AR_MIXED)].map((s) => s.segment)
  is(!seg.some((u) => /\+965 22091914/.test(u)), 'CONTROL a word-boundary library does cut the phone number (the piece check has something to catch)', JSON.stringify(seg.filter((u) => /965|2209/.test(u))))
  const uncapped = LONG.length * REVEAL_PER_CHAR + WORD_FADE
  is(!(uncapped <= REVEAL_MAX + WORD_FADE), 'CONTROL a plan with no upper limit would fail the time check', `${uncapped} ms`)
  is(MIN_UNITS >= 2 && unitsOf('Yes.', false).length < MIN_UNITS, 'a one-word answer has fewer pieces than are worth uncovering')
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

// `answers` are served in order, the last one again for any further question. Each: { status, body, delay, hang }.
// `patchJs` rewrites the served bundle (a mutant); `css` is injected into the page; `init` runs before the page's own
// scripts (both are mutants, or a stand-in for something a headless browser does not have).
async function open({ w = 390, h = 844, lang = 'en', mobile = true, answers = [{ body: { reply: EN } }], reduceMotion = false, forced = false, patchJs = null, css = '', init = null, scrollPage = 0 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    reducedMotion: reduceMotion ? 'reduce' : 'no-preference', forcedColors: forced ? 'active' : 'none',
  })
  const page = await ctx.newPage()
  const errors = []
  const asked = []
  let patched = 0
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
  // every call that could move the PAGE is counted (the panel must make none)
  await page.addInitScript(() => {
    window.__moves = 0
    const into = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (...a) { window.__moves++; return into.apply(this, a) }
  })
  if (init) await page.addInitScript(init)
  if (patchJs) {
    await page.route('**/assets/*.js', async (route) => {
      const res = await route.fetch()
      let text = await res.text()
      if (text.includes('data-ai-thinking')) {
        const next = patchJs(text)
        if (next !== text) patched++
        text = next
      }
      await route.fulfill({ response: res, body: text })
    })
  }
  await page.route('**/api.php?r=assistant', async (route) => {
    const a = answers[Math.min(asked.length, answers.length - 1)]
    asked.push(JSON.parse(route.request().postData() || '{}'))
    if (a.hang) return
    if (a.abort) { try { await route.abort('internetdisconnected') } catch { /* the page has gone */ } return }
    if (a.delay) await new Promise((r) => setTimeout(r, a.delay))
    try { await route.fulfill({ status: a.status ?? 200, contentType: 'application/json', body: JSON.stringify(a.body ?? {}) }) } catch { /* the page has gone */ }
  })
  await page.goto(`${BASE}/ai${lang === 'en' ? '?lang=en' : ''}`, { waitUntil: 'networkidle' })
  await page.waitForSelector(BOX, { timeout: 15000 })
  if (css) await page.addStyleTag({ content: css })
  await page.waitForTimeout(350)
  if (scrollPage) { await page.evaluate((y) => window.scrollTo(0, y), scrollPage); await page.waitForTimeout(150) }
  // The recorder: every frame it notes whether the thinking row and the uncovering are on, and while an answer is
  // being uncovered it measures the bubble, the words, the dots and the scroller. Nothing in the page is changed.
  await page.evaluate(() => {
    const A = { ev: [], frames: [], said: [], revealMut: 0, thinking: false, reveal: false, thinkRow: null, lit: 0, pageScrolls: 0, words: [] }
    window.__ai = A
    window.addEventListener('scroll', () => { A.pageScrolls++ })
    const status = document.querySelector('[data-ai-status]')
    if (status) new MutationObserver(() => { const t = status.textContent; if (t && t !== (A.said[A.said.length - 1] || [])[1]) A.said.push([performance.now(), t]); if (!t) A.said.push([performance.now(), '']) }).observe(status, { childList: true, subtree: true, characterData: true })
    const tick = () => {
      const log = document.querySelector('[data-ai-log]')
      const now = performance.now()
      const th = log?.querySelector('[data-ai-thinking]')
      const rv = log?.querySelector('[data-ai-reveal]')
      if (!!th !== A.thinking) {
        A.thinking = !!th
        A.ev.push([th ? 'think+' : 'think-', now])
        if (th) {
          const r = th.getBoundingClientRect(), s = log.getBoundingClientRect(), b = th.lastElementChild
          const dots = [...th.querySelectorAll('.ai-dot')]
          const word = th.querySelector('[data-ai-thinking-word]')
          A.thinkRow = {
            word: (word?.textContent || '').trim(),
            dots: dots.length,
            dotsText: th.querySelector('[data-ai-dots]')?.textContent,
            dotsHidden: th.querySelector('[data-ai-dots]')?.getAttribute('aria-hidden'),
            rowHidden: th.getAttribute('aria-hidden'),
            dotX: dots.map((d) => Math.round(d.getBoundingClientRect().left)),
            wordX: word ? Math.round(word.getBoundingClientRect().left) : null,
            inView: r.top >= s.top - 1 && r.bottom <= s.bottom + 1,
            ring: getComputedStyle(b).boxShadow,
            h: Math.round(b.getBoundingClientRect().height),
            last: th === th.parentElement.lastElementChild,
            dir: getComputedStyle(b).direction,
            anim: getComputedStyle(dots[0]).animationName,
          }
        }
      }
      if (th) {
        const op = [...th.querySelectorAll('.ai-dot')].map((d) => +getComputedStyle(d).opacity)
        if (op.length) A.lit = Math.max(A.lit, Math.min(...op))
        const word = th.querySelector('[data-ai-thinking-word]')?.textContent
        if (word && A.words[A.words.length - 1] !== word) A.words.push(word)
      }
      if (!!rv !== A.reveal) {
        A.reveal = !!rv
        A.ev.push([rv ? 'reveal+' : 'reveal-', now])
        if (rv) new MutationObserver((recs) => { A.revealMut += recs.length }).observe(rv.closest('[data-ai-bubble]'), { childList: true, characterData: true, attributes: true, subtree: true })
      }
      if (rv) {
        const bub = rv.closest('[data-ai-bubble]')
        const br = bub.getBoundingClientRect()
        const words = [...rv.querySelectorAll('.ai-word')]
        const tail = rv.querySelector('.ai-tail')
        const tr = tail.getBoundingClientRect()
        const seen = +getComputedStyle(tail).opacity > 0.5
        const shown = words.filter((x) => +getComputedStyle(x).opacity > 0.98)
        // is "...." drawn over a word that can already be read?
        let over = 0
        if (seen) for (const x of shown) for (const r of x.getClientRects()) {
          const across = Math.min(tr.right, r.right) - Math.max(tr.left, r.left)
          const down = Math.min(tr.bottom, r.bottom) - Math.max(tr.top, r.top)
          if (across > 1.5 && down > 1.5) over = Math.max(over, Math.round(across * down))
        }
        const s0 = words[0] ? getComputedStyle(words[0]) : null
        A.frames.push({
          t: now, h: br.height, w: br.width, st: log.scrollTop, n: words.length, on: shown.length,
          text: bub.textContent, joined: words.map((x) => x.textContent).join(''),
          dir: getComputedStyle(bub).direction, over,
          tail: seen ? [tr.left - br.left, br.right - tr.right, tr.top - br.top, br.bottom - tr.bottom, tr.left] : null,
          dots: tail.children.length, tailText: tail.textContent, tailHidden: tail.getAttribute('aria-hidden'),
          plain: s0 ? [s0.display, s0.position, s0.unicodeBidi, s0.transform, words[0].getAttribute('dir')] : null,
          glide: (document.querySelector('[data-ai-rows]').getAnimations?.() || []).length, mut: A.revealMut,
        })
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  return { ctx, page, errors, asked, patched: () => patched }
}
const ask = async (page, text = 'when will it arrive') => { await page.fill(BOX, text); await page.press(BOX, 'Enter') }
// The answer is in: the thinking row has gone and its last word can be read. Asked from here every 50 ms, not from inside the
// page: some of these pages have no animation frames or a clock that was tampered with.
// `more`: past the glide of the rows (320 ms at most), so what is measured afterwards stands still.
const answered = async (page, more = 400) => {
  await page.waitForTimeout(80)
  for (const end = Date.now() + 15000; Date.now() < end; await page.waitForTimeout(50)) {
    if (await page.evaluate(() => !document.querySelector('[data-ai-thinking]') && !document.querySelector('[data-ai-reveal]:not(.ai-settled)'))) break
  }
  await page.waitForTimeout(more)
}
const rec = (page) => page.evaluate(() => window.__ai)
const at = (A, name, k = 0) => A.ev.filter((e) => e[0] === name)[k]?.[1]
const heard = (A) => A.said.map((s) => s[1]).filter(Boolean)
// the last line of the conversation, as the shopper has it
const last = (page) => page.evaluate(() => {
  const log = document.querySelector('[data-ai-log]')
  const rows = [...log.querySelectorAll('[data-ai-row]')]
  const row = rows[rows.length - 1]
  const bub = row.querySelector('[data-ai-bubble]') || row.querySelector('[data-ai-mine]')
  const lr = row.getBoundingClientRect(), sr = log.getBoundingClientRect()
  const br = bub.getBoundingClientRect()
  return {
    from: row.getAttribute('data-ai-row'), rows: rows.length, mine: rows.filter((r) => r.getAttribute('data-ai-row') === 'me').length,
    text: bub.textContent, spans: bub.querySelectorAll('.ai-word').length, reveal: !!row.querySelector('[data-ai-reveal]'),
    retry: !!row.querySelector('[data-ai-retry]'), rowTop: Math.round(lr.top - sr.top), rowH: Math.round(lr.height), viewH: Math.round(sr.height),
    screenTop: Math.round(br.top), bubH: br.height, bubW: br.width,
    atEnd: log.scrollTop + log.clientHeight >= log.scrollHeight - 1, pageY: Math.round(window.scrollY),
    sideways: document.documentElement.scrollWidth > window.innerWidth, moves: window.__moves, pageScrolls: window.__ai?.pageScrolls,
    active: document.activeElement === document.body ? 'BODY' : document.activeElement?.matches('[data-ai-log]') ? 'LOG' : document.activeElement?.tagName,
  }
})

// ------------------------------------------------ what several parts use
const gutterOf = (w) => (w < 640 ? 16 : 20)
async function paddingProbe(page) {
  return page.evaluate(() => {
    const panel = document.querySelector('[role="region"]')
    const pr = panel.getBoundingClientRect()
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl'
    const edge = (el) => { const r = el.getBoundingClientRect(); return rtl ? pr.right - r.right : r.left - pr.left }
    const bubble = document.querySelector('[data-ai-bubble]')
    const bs = getComputedStyle(bubble)
    // from 640px the Sporta mark stands beside each answer, so the line the answers start on is the mark's
    const lead = document.querySelector('[data-ai-row="ai"] img')
    const leader = lead && lead.getBoundingClientRect().width > 0 ? lead : bubble
    const form = panel.querySelector('form')
    // LAYOUT 1222: one frame holds the question, the microphone and Send
    const frame = form.querySelector('[data-ai-box]')
    const chip = [...panel.querySelectorAll('[data-ai-log] ~ div button')].find((b) => !b.closest('form'))
    const sendEnd = rtl ? frame.getBoundingClientRect().left - pr.left : pr.right - frame.getBoundingClientRect().right
    const head = panel.querySelector('header img')
    return {
      mark: head.getBoundingClientRect().width > 0 ? edge(head) : null, bubble: edge(leader), chip: chip ? edge(chip) : null, first: edge(frame), sendEnd,
      padX: parseFloat(bs.paddingLeft), padY: parseFloat(bs.paddingTop), rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    }
  })
}
const withOrder = () => { try { sessionStorage.setItem('sporta.ai.order', JSON.stringify([{ slug: 'stub-piece-1', name_en: 'Stub piece 1', name_ar: 'قطعة 1', image: null, size: 'M', qty: 1 }])) } catch { /* private window */ } }
const BAG = () => { try { localStorage.setItem('sporta_cart', JSON.stringify([{ key: 'a__M__-', slug: 'a', name: 'A', price: 10, qty: 2, size: 'M', fit: null }])) } catch { /* private window */ } }
const BAG_AND_TRAY = () => {
  try {
    localStorage.setItem('sporta_cart', JSON.stringify([{ key: 'a__M__-', slug: 'a', name: 'A', price: 10, qty: 2, size: 'M', fit: null }]))
    sessionStorage.setItem('sporta.ai.order', JSON.stringify([{ slug: 'stub-piece-1', name_en: 'Stub piece 1', name_ar: 'قطعة 1', image: null, size: 'M', qty: 1 }]))
  } catch { /* private window */ }
}
async function shortProbe(page) {
  // the shopper scrolls the page until the question box is at the foot of the screen
  await page.evaluate(() => document.querySelector('[role="region"] form button[type="submit"]').scrollIntoView({ block: 'end' }))
  await page.waitForTimeout(900) // the page scrolls smoothly and the shop header slides away while it does
  return page.evaluate(() => {
    const panel = document.querySelector('[role="region"]'), pr = panel.getBoundingClientRect()
    const log = document.querySelector('[data-ai-log]'), lr = log.getBoundingClientRect()
    const form = panel.querySelector('form'), fr = form.getBoundingClientRect()
    const send = form.querySelector('button[type="submit"]').getBoundingClientRect()
    const greeting = document.querySelector('[data-ai-bubble]').getBoundingClientRect()
    return {
      logH: Math.round(lr.height), formClip: Math.round(fr.bottom - pr.bottom), sendClip: Math.round(send.bottom - pr.bottom),
      sendOnScreen: send.bottom <= window.innerHeight + 0.5 && send.top >= -0.5, greetCut: Math.round(lr.top - greeting.top), sideways: document.documentElement.scrollWidth > window.innerWidth,
    }
  })
}
// (the function bodies are sent to the page as text, so they cannot use anything from this file: two literal copies)
const VOICE_PLAYS = () => {
  window.__audio = 0
  window.Audio = class { constructor() { window.__audio++ } play() { return Promise.resolve() } pause() {} }
  window.__recs = []
  window.SpeechRecognition = class { constructor() { window.__recs.push(this) } start() {} stop() { this.onend && this.onend() } abort() {} }
}
const VOICE_BLOCKED = () => {
  window.__audio = 0
  window.Audio = class { constructor() { window.__audio++ } play() { return Promise.reject(new Error('blocked')) } pause() {} }
  window.__recs = []
  window.SpeechRecognition = class { constructor() { window.__recs.push(this) } start() {} stop() { this.onend && this.onend() } abort() {} }
}
const speakIt = async (page, what = 'say it aloud') => {
  await page.locator('form button[aria-pressed]').click()
  await page.evaluate((t) => window.__recs[0].onresult({ results: [[{ transcript: t }]] }), what)
}
async function mutant(name, opts, probe) {
  const o = await open(opts)
  if (opts.patchJs) {
    // let the patched bundle be the one that is running: the route is in place before the page loads
    if (!is(o.patched() >= 1, `MUTANT ${name}: the rule was found in the served bundle and cut`, 'the pattern was not found; the mutant proves nothing')) { await o.ctx.close(); return }
  }
  const red = await probe(o)
  is(red, `MUTANT ${name}: the check notices`, red ? '' : 'the suite would NOT notice this change')
  await o.ctx.close()
}
// timers between 100 ms and 1.5 s run at once: the least times of the thinking row are among them
const noHold = () => { const st = window.setTimeout; window.setTimeout = function (f, ms, ...a) { return st.call(window, f, ms >= 100 && ms <= 1500 ? 0 : ms, ...a) } }

// ------------------------------------------------------------ A. thinking
part('A. thinking: a word and four dots, in view, held for its least time', async () => {
for (const lang of ['en', 'ar']) {
  const { ctx, page, errors } = await open({ lang, answers: [{ body: { reply: lang === 'ar' ? AR : EN } }] })
  await ask(page, lang === 'ar' ? 'متى يوصل الطلب' : 'when will it arrive')
  await page.waitForTimeout(250)
  const busy = await page.evaluate((sel) => {
    const send = document.querySelector('form button[type="submit"]')
    return {
      off: send.getAttribute('aria-disabled'), attr: send.disabled, fill: getComputedStyle(send).backgroundColor,
      box: document.querySelector(sel).disabled, status: document.querySelector('[data-ai-status]').textContent.trim(),
    }
  }, BOX)
  await answered(page)
  const A = await rec(page)
  const T = A.thinkRow || {}
  const word = lang === 'ar' ? 'جارٍ التفكير' : 'Thinking'
  is(T.word === word, `[${lang}] the thinking row says its word`, JSON.stringify(T.word))
  is(T.dots === 4, `[${lang}] with four dots ("....")`, String(T.dots))
  is(T.dotsText === '' && T.dotsHidden === 'true' && T.rowHidden === 'true', `[${lang}] the dots are drawn, not typed, and are not handed to a screen reader`, JSON.stringify([T.dotsText, T.dotsHidden, T.rowHidden]))
  is(T.inView === true && T.last === true, `[${lang}] it stands where the answer will be, inside the view of the conversation`, JSON.stringify([T.inView, T.last]))
  is(!!T.ring && T.ring !== 'none', `[${lang}] with a line around it (the eye goes there)`, String(T.ring).slice(0, 60))
  is(T.h >= 44, `[${lang}] the row is as tall as a line of the conversation (44px)`, `${T.h}px`)
  is(T.dir === (lang === 'ar' ? 'rtl' : 'ltr'), `[${lang}] the row follows the page's direction`, T.dir)
  const first = T.dotX?.[0], others = (T.dotX || []).slice(1)
  is(lang === 'ar' ? others.every((x) => x < first) && first < T.wordX : others.every((x) => x > first) && first > T.wordX,
    `[${lang}] the first dot to light is the one next to the word (${lang === 'ar' ? 'right to left' : 'left to right'})`, JSON.stringify([T.wordX, T.dotX]))
  is(A.lit >= 0.9, `[${lang}] all four dots are lit together before the answer takes over`, `the dimmest dot reached ${A.lit.toFixed(2)}`)
  is(busy.off === 'true' && busy.attr === false && busy.fill !== 'rgb(255, 123, 23)' && busy.box === false, `[${lang}] while it thinks Send is off (and looks it) and the box can still be typed in`, JSON.stringify(busy))
  is(busy.status === word, `[${lang}] a screen reader is told the same word`, busy.status)
  const held = at(A, 'think-') - at(A, 'think+')
  is(held >= THINK - 80 && held <= THINK + 500, `[${lang}] an answer that came at once still shows thinking for its least time (~${THINK} ms)`, `${Math.round(held)} ms`)
  // THINKING 1222: two steps, and the second one names what the shop really looked at (here: neither products nor an order)
  const info = lang === 'ar' ? 'أراجع معلومات المتجر' : 'Checking the shop\u2019s details'
  is(A.words.length === 2 && A.words[0] === word && A.words[1] === info, `[${lang}] it thinks in two steps, and the second says what was looked at`, JSON.stringify(A.words))
  is(heard(A).filter((x) => x === info).length === 0, `[${lang}] the second step is for the eye: a screen reader is not told twice before the answer`, JSON.stringify(heard(A).map((x) => x.slice(0, 20))))
  is(errors.length === 0, `[${lang}] no page error`, errors.join(' | '))
  await ctx.close()
}
{
  const { ctx, page } = await open({ answers: [{ body: { reply: EN }, delay: 1500 }] })
  await ask(page)
  await page.waitForTimeout(3800)
  const A = await rec(page)
  const held = at(A, 'think-') - at(A, 'think+')
  is(held >= 1400 && held <= 2000, 'a slow answer is not held any longer than it took', `${Math.round(held)} ms for a 1500 ms answer`)
  is(A.words.length === 1, 'and has no second step (there is no time to read it)', JSON.stringify(A.words))
  await ctx.close()
}
for (const [kind, body, want] of [['products', CARDS, ['Looking in the shop', 'أبحث في المتجر']], ['an order', ORDER, ['Checking your order', 'أتحقق من طلبك']]]) for (const [k, lang] of ['en', 'ar'].entries()) {
  const { ctx, page, errors } = await open({ lang, answers: [{ body }] })
  await ask(page, 'one question')
  await answered(page)
  const A = await rec(page)
  is(A.words[1] === want[k] && errors.length === 0, `[${lang}] an answer that came back with ${kind} says so in its second step`, JSON.stringify([A.words, errors]))
  await ctx.close()
}
{
  // what is happening is said under the name too, where the panel has a title bar
  const { ctx, page } = await open({ mobile: false, w: 1280, h: 800, answers: [{ body: { reply: EN } }] })
  const state = () => page.evaluate(() => document.querySelector('[data-ai-state]').textContent)
  const before = await state()
  await ask(page)
  await page.waitForTimeout(300)
  const one = await state()
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(200)
  const two = await state()
  await answered(page)
  is(one === 'Thinking…' && two === 'Typing…' && (await state()) === before && before !== one, 'the title bar says "Thinking…", then "Typing…", then its own line again', JSON.stringify([before, one, two]))
  await ctx.close()
}
for (const lang of ['en', 'ar']) {
  const { ctx, page } = await open({ lang, answers: [{ body: { reply: 'Here it is at last.' }, delay: 4700 }] })
  await ask(page)
  await page.waitForTimeout(4400)
  const mid = await rec(page)
  const still = lang === 'ar' ? 'ما زال التفكير جاريًا' : 'Still thinking'
  is(mid.words.length === 2 && mid.words[1] === still, `[${lang}] after four seconds the word says it is still thinking`, JSON.stringify(mid.words))
  is(heard(mid).length === 2 && heard(mid)[1] === still, `[${lang}] and a screen reader is told so, once`, JSON.stringify(heard(mid)))
  await page.waitForTimeout(1500)
  const l = await last(page)
  is(l.text === 'Here it is at last.' && !(await page.locator('[data-ai-thinking]').count()), `[${lang}] the answer still arrives`, l.text)
  await ctx.close()
}
{
  // The shop never answers. The clock is the panel's own 25 s; here every timer of 20 s or more is run in 1.5 s.
  const quick = () => { const st = window.setTimeout; window.setTimeout = function (f, ms, ...a) { return st.call(window, f, ms >= 20000 ? 1500 : ms, ...a) } }
  const { ctx, page, asked } = await open({ init: quick, answers: [{ hang: true }, { body: { reply: 'Now it works.' } }] })
  await ask(page, 'where is my order')
  await page.waitForTimeout(900)
  const waiting = await page.locator('[data-ai-thinking]').count()
  await page.waitForTimeout(1400)
  const l = await last(page)
  is(waiting === 1 && l.from === 'ai' && l.retry && /could not reach/i.test(l.text), 'a question the shop never answers is given up: a sentence and "Try again", not dots for ever', JSON.stringify([waiting, l.text.slice(0, 40), l.retry]))
  await page.locator('[data-ai-retry]').click()
  await page.waitForTimeout(1900)
  const again = await last(page)
  is(asked.length === 2 && again.text === 'Now it works.' && again.mine === 1, 'and asking again works', JSON.stringify([asked.length, again.text]))
  await ctx.close()
}
})

// ------------------------------------------------------------- B. typing
part('B. typing: the answer is whole from the first frame, its words come in, "...." stands ahead', async () => {
for (const [lang, reply, w, mobile] of [['en', EN, 390, true], ['ar', AR, 390, true], ['en', EN, 1280, false], ['ar', AR_MIXED, 320, true], ['ar', AR_MIXED, 390, true], ['ar', AR_MIXED, 1280, false], ['en', EN_MIXED, 390, true]]) {
  const { ctx, page, errors } = await open({ lang, w, mobile, h: w === 320 ? 640 : w === 1280 ? 800 : 844, answers: [{ body: { reply } }] })
  await ask(page, lang === 'ar' ? 'متى يوصل الطلب' : 'when will it arrive')
  await answered(page)
  const A = await rec(page)
  const F = A.frames
  const tag = `[${w} ${lang}${reply === AR_MIXED || reply === EN_MIXED ? ' mixed' : ''}]`
  is(F.length >= 8, `${tag} the answer is uncovered over many frames`, `${F.length} frames`)
  if (F.length >= 8) {
    is(F[0].text === reply && F.every((f) => f.text === reply), `${tag} the bubble holds the WHOLE answer from its first frame to its last`, JSON.stringify(F[0].text.slice(0, 40)))
    is(F[0].joined === reply, `${tag} the pieces put together are the answer, character for character`, JSON.stringify(F[0].joined.slice(0, 40)))
    is(F[0].n >= MIN_UNITS && F[0].on <= 1, `${tag} at first every word is still covered`, `${F[0].on} of ${F[0].n} shown`)
    is(F.every((f, i) => i === 0 || f.on >= F[i - 1].on) && F[F.length - 1].on >= F[0].n - 2, `${tag} the words come one after another and never go back`, `${F[0].on} -> ${F[F.length - 1].on} of ${F[0].n}`)
    const mid = F[Math.floor(F.length / 2)]
    is(mid.on > 0 && mid.on < mid.n, `${tag} half way through some words can be read and some cannot yet`, `${mid.on} of ${mid.n}`)
    const hs = F.map((f) => f.h), ws = F.map((f) => f.w), st = F.map((f) => f.st)
    is(Math.max(...hs) - Math.min(...hs) < 0.6 && Math.max(...ws) - Math.min(...ws) < 0.6, `${tag} the bubble never changes size while it is uncovered`, `height ${Math.min(...hs)}..${Math.max(...hs)}`)
    const end = await last(page)
    is(Math.abs(F[0].h - end.bubH) < 0.6 && Math.abs(F[0].w - end.bubW) < 0.6, `${tag} and it has the size of the finished answer from its first frame`, `${F[0].h}x${F[0].w} then ${end.bubH}x${end.bubW}`)
    is(Math.max(...st) - Math.min(...st) < 1, `${tag} the conversation does not creep`, `scrollTop ${Math.min(...st)}..${Math.max(...st)}`)
    is(F[F.length - 1].mut === 0, `${tag} nothing is written to the answer while it comes in (no node, no text, no attribute)`, `${F[F.length - 1].mut} changes`)
    is(JSON.stringify(F[0].plain) === JSON.stringify(['inline', 'static', 'normal', 'none', null]), `${tag} a piece is a plain inline span (anything else reorders mixed Arabic and Latin)`, JSON.stringify(F[0].plain))
    const tails = F.filter((f) => f.tail)
    is(tails.length >= 5 && tails.every((f) => f.dots === 4 && f.tailText === '' && f.tailHidden === 'true'), `${tag} "....": four drawn dots stand ahead of the words`, `${tails.length} frames with dots`)
    is(tails.every((f) => f.tail[0] >= -1 && f.tail[1] >= -1 && f.tail[2] >= -1 && f.tail[3] >= -1), `${tag} and they stay inside the bubble`, JSON.stringify(tails.map((f) => f.tail.slice(0, 4).map(Math.round)).find((t) => t.some((x) => x < -1)) || 'inside'))
    is(new Set(tails.map((f) => Math.round(f.tail[4]) + ':' + Math.round(f.tail[2]))).size >= 4, `${tag} and they move along with the words`, `${new Set(tails.map((f) => Math.round(f.tail[4]) + ':' + Math.round(f.tail[2]))).size} places`)
    is(F.every((f) => f.over === 0), `${tag} and they are never drawn over a word that can already be read`, `${F.filter((f) => f.over).length} frames, worst ${Math.max(...F.map((f) => f.over))}px2`)
    is(F[0].dir === (lang === 'ar' ? 'rtl' : 'ltr'), `${tag} the answer is laid out in the page's direction`, F[0].dir)
    const took = at(A, 'reveal-') - at(A, 'reveal+')
    is(took >= 1000 && took <= TYPED + 400, `${tag} it is slow enough to see and over in good time`, `${Math.round(took)} ms`)
  }
  const done = await last(page)
  is(done.text === reply && done.spans === 0 && !done.reveal, `${tag} what is left is the plain answer, the markup it always had`, JSON.stringify([done.spans, done.reveal]))
  const said = heard(A)
  is(said.length === 2 && said[1] === reply, `${tag} a screen reader was told twice in all: thinking, then the complete answer`, JSON.stringify(said.map((x) => x.slice(0, 24))))
  const firstReveal = at(A, 'reveal+')
  is(A.said.filter((s) => s[0] > firstReveal + 30 && s[1]).length === 0, `${tag} and nothing more while the words appeared`, String(A.said.length))
  is(done.pageY === 0 && done.moves === 0 && done.pageScrolls === 0, `${tag} the page behind the conversation never moved`, JSON.stringify([done.pageY, done.moves, done.pageScrolls]))
  is(errors.length === 0, `${tag} no page error`, errors.join(' | '))
  await ctx.close()
}
{
  // the longest answer is not a long wait; the shortest and a failure are not uncovered at all
  const a = await open({ answers: [{ body: { reply: LONG } }] })
  await ask(a.page)
  await answered(a.page)
  const A = await rec(a.page)
  const took = at(A, 'reveal-') - at(A, 'reveal+')
  is(took <= TYPED + 400 && A.frames[0]?.n <= MAX_UNITS, `an answer of 270 words is on screen in full within ~${Math.round(TYPED / 100) / 10} s`, `${Math.round(took)} ms, ${A.frames[0]?.n} pieces`)
  await a.ctx.close()
  const b = await open({ answers: [{ body: { reply: 'Yes.' } }] })
  await ask(b.page)
  await answered(b.page)
  const B = await rec(b.page)
  is(B.frames.length === 0 && (await last(b.page)).text === 'Yes.', 'a one-word answer is simply shown', `${B.frames.length} frames`)
  await b.ctx.close()
  const c = await open({ answers: [{ status: 500, body: {} }] })
  await ask(c.page)
  await answered(c.page)
  const C = await rec(c.page)
  const l = await last(c.page)
  is(C.frames.length === 0 && l.retry && l.spans === 0, 'a sentence that reports a failure arrives whole, with its button', `${C.frames.length} frames`)
  is(at(C, 'think-') - at(C, 'think+') >= 640 && at(C, 'think-') - at(C, 'think+') < THINK - 200 && C.words.length === 1, 'after its thinking row (a failure in 5 ms must not flash), with no second step: nothing was looked up', JSON.stringify([Math.round(at(C, 'think-') - at(C, 'think+')), C.words]))
  await c.ctx.close()
}
{
  // THE TWIN. When the words in spans would not wrap like the plain answer (forced here: every piece is made 12px
  // wider, more than a whole line in all), the answer is shown plain from the start instead of jumping by a line at the end.
  const { ctx, page } = await open({ css: '[data-ai-reveal] .ai-word{padding-inline-end:12px}', answers: [{ body: { reply: EN } }] })
  await ask(page)
  await answered(page)
  const A = await rec(page)
  const l = await last(page)
  is(A.frames.length === 0 && l.text === EN && l.spans === 0, 'an answer whose pieces would not wrap like its plain text is simply shown (no jump at the end)', `${A.frames.length} frames`)
  await ctx.close()
}
{
  // the words are the stylesheet's to bring in: a page that gets no animation frames still gets its answer
  const { ctx, page } = await open({ answers: [{ body: { reply: EN } }] })
  await page.evaluate(() => { window.requestAnimationFrame = () => 0 })
  await ask(page)
  await answered(page)
  const got = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-ai-bubble]')].pop()
    return { text: b.textContent, covered: [...b.querySelectorAll('.ai-word')].filter((x) => +getComputedStyle(x).opacity < 0.99).length }
  })
  is(got.text === EN && got.covered === 0, 'a page that is given no animation frames still gets every word of its answer', JSON.stringify(got.covered))
  await ctx.close()
}
})

part('B3. what stands under an answer waits for its last word', async () => {
for (const [lang, w, h, mobile] of [['en', 390, 844, true], ['ar', 1280, 800, false]]) {
  // THINKING 1222: the cards have their place from the first frame (nothing moves), and are not seen, pressed or tabbed to
  // while the words come in; then they are simply there
  const { ctx, page } = await open({ lang, w, h, mobile, answers: [{ body: { reply: lang === 'ar' ? AR : EN, data: CARDS.data } }] })
  const look = () => page.evaluate(() => {
    const under = [...document.querySelectorAll('[data-ai-under]')].pop()
    const card = under.querySelector('article'), b = card.querySelector('button')
    const cs = getComputedStyle(under), r = card.getBoundingClientRect(), log = document.querySelector('[data-ai-log]')
    b.focus({ preventScroll: true })
    return { op: +cs.opacity, vis: cs.visibility, top: Math.round(r.top + log.scrollTop), h: Math.round(r.height), took: document.activeElement === b, typing: !!document.querySelector('[data-ai-reveal]') }
  })
  await ask(page, 'hoodies')
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(350)
  const mid = await look()
  is(mid.typing && mid.op === 0 && mid.vis === 'hidden' && !mid.took, `[${w} ${lang}] the cards are not to be seen or reached while the words come in`, JSON.stringify(mid))
  await answered(page, 400)
  const end = await look()
  is(!end.typing && end.op === 1 && end.vis === 'visible' && end.took, `[${w} ${lang}] and are there when the last word is in`, JSON.stringify(end))
  is(Math.abs(mid.top - end.top) <= 1 && mid.h === end.h, `[${w} ${lang}] in the place they had from the first frame`, JSON.stringify([mid.top, end.top, mid.h, end.h]))
  await ctx.close()
}
{
  const { ctx, page } = await open({ answers: [{ body: { reply: LONG, data: CARDS.data } }] })
  await ask(page, 'hoodies')
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(200)
  await page.locator('[data-ai-bubble]').last().click()
  await page.waitForTimeout(100)
  const now = await page.evaluate(() => { const cs = getComputedStyle([...document.querySelectorAll('[data-ai-under]')].pop()); return [cs.opacity, cs.visibility] })
  is(now[0] === '1' && now[1] === 'visible', 'a tap that shows the whole answer shows the cards with it', JSON.stringify(now))
  await ctx.close()
}
})

part('B2. what ends the typing at once', async () => {
{
  const { ctx, page } = await open({ answers: [{ body: { reply: LONG } }] })
  await ask(page)
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(200)
  await page.locator('[data-ai-bubble]').last().click()
  await page.waitForTimeout(120)
  const l = await last(page)
  is(!l.reveal && l.spans === 0 && l.text === LONG, 'a tap on the answer shows all of it', JSON.stringify([l.reveal, l.spans]))
  await ctx.close()
}
{
  const { ctx, page } = await open({ answers: [{ body: { reply: LONG } }, { body: { reply: 'Second answer.' }, delay: 600 }] })
  await ask(page)
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(150)
  await ask(page, 'and returns')
  await page.waitForTimeout(150)
  const mid = await page.evaluate((want) => {
    const rows = [...document.querySelectorAll('[data-ai-log] [data-ai-row="ai"]')]
    const first = rows[rows.length - 1].querySelector('[data-ai-bubble]')
    return { plain: first.querySelectorAll('.ai-word').length === 0 && first.textContent === want, thinking: !!document.querySelector('[data-ai-thinking]') }
  }, LONG)
  is(mid.plain && mid.thinking, 'a new question shows the answer before it in full and starts thinking', JSON.stringify(mid))
  await ctx.close()
}
{
  const { ctx, page } = await open({ answers: [{ body: { reply: LONG } }] })
  await ask(page)
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(150)
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) })
  await page.waitForTimeout(150)
  is(!(await last(page)).reveal, 'a tab that is hidden gets the whole answer')
  await ctx.close()
}
{
  const { ctx, page } = await open({ answers: [{ body: { reply: LONG } }] })
  await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }))
  await ask(page)
  await answered(page)
  const A = await rec(page)
  is(A.frames.length === 0 && (await last(page)).text === LONG, 'an answer that arrives in a hidden tab is not uncovered at all', `${A.frames.length} frames`)
  await ctx.close()
}
{
  const { ctx, page } = await open({ mobile: false, w: 900, h: 800, answers: [{ body: { reply: LONG } }] })
  await ask(page)
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(120)
  await page.setViewportSize({ width: 520, height: 800 })
  await page.waitForTimeout(250)
  const l = await last(page)
  is(!l.reveal && l.spans === 0 && l.text === LONG, 'a window that changes size gets the whole answer (the places measured for the dots are stale)', JSON.stringify([l.reveal, l.spans]))
  await ctx.close()
}
{
  const { ctx, page } = await open({ reduceMotion: true, answers: [{ body: { reply: EN } }] })
  await ask(page)
  await page.waitForTimeout(350)
  const still = await page.evaluate(() => {
    const d = [...document.querySelectorAll('[data-ai-thinking] .ai-dot')]
    const rows = document.querySelector('[data-ai-rows]')
    return { n: d.length, anim: d.map((x) => getComputedStyle(x).animationName), op: d.map((x) => +getComputedStyle(x).opacity), glide: (rows.getAnimations?.() || []).length }
  })
  await answered(page)
  const A = await rec(page)
  const l = await last(page)
  is(A.frames.length === 0 && l.text === EN && l.spans === 0, 'with "reduce motion" the answer is simply there', `${A.frames.length} frames`)
  is(still.n === 4 && still.anim.every((a) => a === 'none') && still.op.every((o) => o === 1), 'the four dots stand lit and do not move', JSON.stringify(still))
  is(still.glide === 0, 'and the conversation is not slid into place', String(still.glide))
  is(A.words.length === 1, 'and the thinking row does not change its word', JSON.stringify(A.words))
  const held = at(A, 'think-') - at(A, 'think+')
  is(held >= 640, 'thinking is still shown for its least time (a state, not a movement)', `${Math.round(held)} ms`)
  is(heard(A).length === 2 && heard(A)[1] === EN, 'and a screen reader is told the same two things', String(heard(A).length))
  await ctx.close()
}
})

// ------------------------------------------------------- C. screen reader
part('C. what a screen reader is given', async () => {
for (const lang of ['en', 'ar']) {
  const { ctx, page } = await open({ lang, answers: [{ body: CARDS }, { body: { reply: 'Same.' } }, { body: { reply: 'Same.' } }] })
  const shape = await page.evaluate(() => {
    const panel = document.querySelector('[role="region"]')
    const log = document.querySelector('[data-ai-log]')
    const status = document.querySelector('[data-ai-status]')
    return {
      name: panel.getAttribute('aria-label'), logRole: log.getAttribute('role'), logName: log.getAttribute('aria-label'), logTab: log.tabIndex, logOverflow: log.scrollHeight > log.clientHeight + 1,
      logLive: log.getAttribute('aria-live'), lives: [...panel.querySelectorAll('[aria-live]')].length,
      statusLast: panel.lastElementChild === status, statusRole: status.getAttribute('role'), statusLive: status.getAttribute('aria-live'), statusEmpty: status.textContent === '',
    }
  })
  is(shape.name === (lang === 'ar' ? 'سبورتا AI' : 'Sporta AI'), `[${lang}] the panel has a name a voice in that language can say`, shape.name)
  is(shape.logRole === 'group' && !!shape.logName && shape.logTab === -1 && !shape.logOverflow && shape.logLive === null, `[${lang}] the conversation is a named group, not a live region, and (with nothing to scroll yet) not a stop for the Tab key`, JSON.stringify(shape))
  is(shape.statusLast && shape.statusRole === 'status' && shape.statusLive === 'polite' && shape.statusEmpty && shape.lives === 1, `[${lang}] one polite status line, last in the panel, empty until something is said`, JSON.stringify([shape.statusLast, shape.lives]))
  await ask(page, 'hoodies')
  await answered(page)
  const A = await rec(page)
  const said = heard(A)
  is(said.length === 2 && said[1].startsWith(CARDS.reply) && /4/.test(said[1]) && said[1].length < 80, `[${lang}] an answer with cards is announced as its sentence and how many products stand under it, not as every card`, JSON.stringify(said[1]))
  const who = await page.evaluate(() => {
    const me = document.querySelector('[data-ai-row="me"]')
    const ai = [...document.querySelectorAll('[data-ai-row="ai"]')].pop()
    return {
      mine: me.querySelector('[data-ai-mine]').textContent, meWord: me.querySelector('.sr-only')?.textContent,
      aiWord: ai.querySelector('[data-ai-bubble]').previousElementSibling?.textContent, bubble: ai.querySelector('[data-ai-bubble]').textContent,
    }
  })
  is(who.mine === 'hoodies' && /\S/.test(who.meWord || '') && /\S/.test(who.aiWord || '') && who.bubble === CARDS.reply, `[${lang}] each line says who is speaking, outside the bubble (the bubble holds the message and nothing else)`, JSON.stringify(who))
  await page.waitForTimeout(4400)
  const later = await page.evaluate(() => document.querySelector('[data-ai-status]').textContent)
  is(later === '', `[${lang}] the status line is emptied a few seconds after it spoke`, JSON.stringify(later.slice(0, 30)))
  // the same answer twice is two announcements
  await ask(page, 'one')
  await answered(page)
  await ask(page, 'two')
  await answered(page)
  const B = await rec(page)
  is(heard(B).filter((x) => x === 'Same.').length === 2, `[${lang}] the same answer twice is announced twice`, JSON.stringify(heard(B).slice(-4)))
  await ctx.close()
}
})

// ------------------------------------------------------------- D. focus
part('D. focus: a short answer by its end, a tall one by its first line, the page never', async () => {
{
  // five short answers in a row: the conversation is longer than its window by then, and each new answer must be
  // the thing at the bottom edge
  const { ctx, page } = await open({ answers: [{ body: { reply: 'Short answer, one line of it and then a little more so it wraps.' } }] })
  for (let k = 0; k < 5; k++) { await ask(page, `question ${k + 1}`); await answered(page) }
  const l = await last(page)
  is(l.rows >= 11 && l.atEnd && l.pageY === 0, 'a short answer sits at the bottom edge of the conversation', JSON.stringify([l.rows, l.atEnd, l.pageY]))
  is(l.rowTop >= 0 && l.rowTop + l.rowH <= l.viewH + 1, 'and all of it is in view', JSON.stringify([l.rowTop, l.rowH, l.viewH]))
  is(l.moves === 0 && l.pageScrolls === 0, 'the page was never asked to scroll', JSON.stringify([l.moves, l.pageScrolls]))
  await ctx.close()
}
{
  // the move is a glide: the place is final at once, and the rows slide to it
  const { ctx, page } = await open({ answers: [{ body: { reply: LONG } }] })
  for (let k = 0; k < 2; k++) { await ask(page, `question ${k + 1}`); await answered(page) }
  const A = await rec(page)
  const F = A.frames.filter((f) => f.t > at(A, 'reveal+', 1) - 1)
  is(F.length > 4 && F[0].glide >= 1, 'when an answer takes the thinking row\'s place the rows slide to their place', `${F[0]?.glide} running`)
  is(F.length > 4 && Math.max(...F.map((f) => f.st)) - Math.min(...F.map((f) => f.st)) < 1, 'and the place itself is final from the first frame', `scrollTop ${F[0]?.st}`)
  await ctx.close()
}
for (const [w, mobile, lang] of [[320, true, 'en'], [390, true, 'en'], [390, true, 'ar'], [1280, false, 'en']]) {
  // (a low window on a desktop: the chat is the whole of it, and in 800px four cards, two to a row, fit)
  const { ctx, page } = await open({ w, mobile, lang, h: w === 1280 ? 560 : w === 320 ? 640 : 844, answers: [{ body: CARDS }] })
  await ask(page, 'hoodies')
  await answered(page)
  const l = await last(page)
  is(l.rowH > l.viewH, `[${w} ${lang}] (the answer with four cards is taller than the conversation: ${l.rowH}px in ${l.viewH}px)`)
  is(l.rowTop >= 4 && l.rowTop <= 20, `[${w} ${lang}] a tall answer is held by its FIRST line`, `its top is ${l.rowTop}px from the top of the conversation`)
  is(l.pageY === 0 && !l.sideways && l.moves === 0, `[${w} ${lang}] the page behind it did not move`, JSON.stringify([l.pageY, l.sideways, l.moves]))
  // typing the next question must not throw the shopper to the end of the cards
  await page.fill(BOX, 'x'.repeat(200))
  await page.waitForTimeout(200)
  const typed = await last(page)
  is(Math.abs(typed.rowTop - l.rowTop) <= 2, `[${w} ${lang}] and it stays there while the next question is typed`, `${l.rowTop} -> ${typed.rowTop}`)
  await ctx.close()
}
{
  // A short phone (390x440) with the bag and the order tray, where the chat's floor is taller than the screen, so the PAGE
  // moves (by the floor's excess and no more). A tall answer's first line must be on the screen all the same. The bag and the tray are set up the way BAG_AND_TRAY does, inline because that constant
  // is defined further down this file.
  const bagAndTray = () => {
    try {
      localStorage.setItem('sporta_cart', JSON.stringify([{ key: 'a__M__-', slug: 'a', name: 'A', price: 10, qty: 2, size: 'M', fit: null }]))
      sessionStorage.setItem('sporta.ai.order', JSON.stringify([{ slug: 'stub-piece-1', name_en: 'Stub piece 1', name_ar: 'قطعة 1', image: null, size: 'M', qty: 1 }]))
    } catch { /* private window */ }
  }
  const { ctx, page } = await open({ w: 390, h: 440, init: bagAndTray, scrollPage: 90, answers: [{ body: CARDS }] })
  await ask(page, 'hoodies')
  await answered(page)
  const l = await last(page)
  is(l.screenTop >= 0 && l.screenTop <= 440 - 40, 'on a short phone a tall answer\'s first line is on the screen, also when the page had to move', `first line at ${l.screenTop}px, page at ${l.pageY}px`)
  await ctx.close()
}
{
  // where the caret goes: a finger
  const { ctx, page } = await open({ answers: [{ status: 500, body: {} }, { body: { reply: 'Fine.' } }] })
  const mounted = await last(page)
  is(mounted.active !== 'TEXTAREA' && mounted.pageY === 0, 'on a phone the box is not focused when the page opens (no keyboard over the greeting, no page scroll)', mounted.active)
  await page.locator('[data-ai-log] ~ div button').first().tap()
  await page.waitForTimeout(200)
  const chip = await last(page)
  is(chip.active === 'LOG', 'a starter question is removed by its own tap: the conversation takes the focus, not the page\'s body', chip.active)
  await answered(page)
  await page.locator('[data-ai-retry]').tap()
  await page.waitForTimeout(200)
  const retry = await last(page)
  is(retry.active === 'LOG', 'the same after "Try again"', retry.active)
  await answered(page)
  await page.fill(BOX, 'next')
  await page.locator('form button[type="submit"]').tap()
  await page.waitForTimeout(200)
  const sent = await last(page)
  is(sent.active !== 'BODY', 'a tap on Send does not drop the focus on the page\'s body (Send is aria-disabled, never disabled)', sent.active)
  const inside = await page.evaluate(() => !!document.activeElement?.closest('[data-ai-thinking], [data-ai-bubble]'))
  is(!inside, 'the focus is never put on the thinking row or on an answer')
  await ctx.close()
}
{
  // a finger with the on-screen keyboard up (a headless browser has none: the visual viewport is made 300px shorter)
  const kb = () => {
    const real = window.visualViewport
    const fake = { get height() { return window.innerHeight - 300 }, get width() { return window.innerWidth }, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1, addEventListener() {}, removeEventListener() {} }
    if (real) Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake })
  }
  const { ctx, page } = await open({ init: kb, answers: [{ body: { reply: 'Fine.' } }] })
  await page.locator(BOX).tap()
  await ask(page, 'hello')
  await page.waitForTimeout(200)
  const l = await last(page)
  is(l.active === 'LOG', 'with the keyboard up, sending puts the keyboard away and the conversation takes the focus (not the page\'s body)', l.active)
  await ctx.close()
  const plain = await open({ answers: [{ body: { reply: 'Fine.' } }] })
  await plain.page.locator(BOX).tap()
  await ask(plain.page, 'hello')
  await plain.page.waitForTimeout(200)
  is((await last(plain.page)).active === 'TEXTAREA', 'with no keyboard on the screen the box keeps the focus')
  await plain.ctx.close()
}
{
  // where the caret goes: a mouse
  const { ctx, page } = await open({ mobile: false, w: 1280, h: 800, answers: [{ body: { reply: 'Fine.' } }] })
  const mounted = await last(page)
  is(mounted.active === 'TEXTAREA' && mounted.pageY === 0, 'with a mouse the box has the caret when the page opens', mounted.active)
  await page.locator('[data-ai-log] ~ div button').first().click()
  await page.waitForTimeout(200)
  is((await last(page)).active === 'TEXTAREA', 'and gets it back after a starter question (the next question is one keystroke away)')
  await ctx.close()
}
})

// ----------------------------------------------------------- E. try again
part('E. an answer that failed can be asked again with one tap', async () => {
for (const [status, name] of [[500, 'a server error'], [429, 'the throttle']]) {
  const { ctx, page, asked } = await open({ answers: [{ status, body: { error: 'x' } }, { body: { reply: 'Now it works.' } }] })
  await ask(page, 'where is my order')
  await answered(page)
  const failed = await last(page)
  is(failed.retry && failed.from === 'ai', `after ${name} the answer offers "Try again"`, JSON.stringify(failed.retry))
  const size = await page.evaluate(() => { const r = document.querySelector('[data-ai-retry]').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })
  is(size[1] >= 44, 'the button is 44px', size.join('x'))
  await page.fill(BOX, 'half a next question')
  await page.locator('[data-ai-retry]').click()
  await answered(page)
  const again = await last(page)
  is(asked.length === 2 && asked[1].message === 'where is my order', 'it sends the same question once more', JSON.stringify(asked.map((a) => a.message)))
  is(again.mine === 1 && again.text === 'Now it works.' && !again.retry, 'the question is not written twice, the failure is gone and the answer is there', JSON.stringify([again.mine, again.text, again.retry]))
  is((await page.inputValue(BOX)) === 'half a next question', 'and what was being typed is left alone')
  await ctx.close()
}
{
  const { ctx, page } = await open({ answers: [{ status: 500, body: {} }, { body: { reply: 'Fine.' } }] })
  await ask(page, 'first')
  await answered(page)
  await ask(page, 'second')
  await answered(page)
  const n = await page.locator('[data-ai-retry]').count()
  is(n === 0, 'an old failure is not offered again once the conversation has moved on', String(n))
  await ctx.close()
}
{
  // leaving the page while a question is in the air: the question is withdrawn, nothing is written into a panel that
  // has gone
  const { ctx, page, errors } = await open({ mobile: false, w: 1280, h: 800, answers: [{ body: { reply: EN }, delay: 1500 }] })
  const gone = []
  page.on('requestfailed', (r) => { if (/r=assistant/.test(r.url())) gone.push(r.failure()?.errorText || 'failed') })
  await ask(page)
  await page.waitForTimeout(300)
  await page.locator('[role="region"] > header a').click()
  await page.waitForTimeout(1900)
  is(gone.length === 1 && errors.length === 0, 'leaving the page withdraws the question that was in the air, with no error', JSON.stringify([gone, errors]))
  await ctx.close()
}
})

// ------------------------------------------------------------- F. layout
part('F. the layout from 320px to 1280px, both languages', async () => {
for (const [w, h, lang, mobile] of [[320, 568, 'en', true], [320, 640, 'ar', true], [390, 844, 'ar', true], [390, 844, 'en', true], [768, 1024, 'ar', false], [1280, 800, 'en', false]]) {
  const { ctx, page, errors } = await open({ w, h, lang, mobile, answers: [{ body: { reply: lang === 'ar' ? AR : EN } }] })
  const tag = `[${w}x${h} ${lang}]`
  const empty = await page.evaluate((sel) => {
    const box = document.querySelector(sel).getBoundingClientRect()
    const form = document.querySelector(sel).closest('form')
    const send = form.querySelector('button[type="submit"]')
    const sr = send.getBoundingClientRect()
    const mic = form.querySelector('button[aria-pressed]')
    const mr = mic ? mic.getBoundingClientRect() : null
    const starters = [...document.querySelectorAll('[data-ai-log] ~ div button, [data-ai-log] ~ div > button')].filter((b) => !b.closest('form') && b.getBoundingClientRect().height > 0 && !b.hasAttribute('data-ai-retry'))
    const st = starters.map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)] })
    const mark = document.querySelector('[data-ai-row="ai"] img')
    const panel = document.querySelector('[role="region"]')
    return {
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      boxW: Math.round(box.width), boxBottom: Math.round(box.bottom), vh: window.innerHeight,
      send: [Math.round(sr.width), Math.round(sr.height)], sendName: send.getAttribute('aria-label'), sendWord: send.textContent.trim() !== '' && [...send.querySelectorAll('span')].some((s) => s.getBoundingClientRect().width > 0),
      sendSvg: !!send.querySelector('svg') && send.querySelector('svg').getBoundingClientRect().width > 0,
      mic: mr ? [Math.round(mr.width), Math.round(mr.height)] : null, micSvg: mic ? !!mic.querySelector('svg') : null,
      emoji: /[\u{1F399}\u{1F50A}\u25CF\u2715]/u.test(panel.textContent),
      starters: st, markShown: !!mark && mark.getBoundingClientRect().width > 0,
      panelGap: Math.round(window.innerHeight - panel.getBoundingClientRect().bottom),
      pageY: Math.round(window.scrollY),
      welcome: !!document.querySelector('[data-ai-welcome]'),
      offCentre: (() => { const g = document.querySelector('[data-ai-bubble]').getBoundingClientRect(), pr = panel.getBoundingClientRect(); return Math.round(((g.left + g.right) / 2 - (pr.left + pr.right) / 2) * 10) / 10 })(),
      full: (() => { const r = panel.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(window.innerWidth - r.right)] })(),
      chrome: [document.querySelector('.app-header'), document.querySelector('.app-footer')].filter((e) => e && e.getBoundingClientRect().height > 0).length,
      bar: [...panel.querySelectorAll(':scope > header a, :scope > header button')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), b.getAttribute('aria-label') || ''] }),
      barH: Math.round(panel.querySelector(':scope > header').getBoundingClientRect().height),
    }
  }, BOX)
  // AI FULL SCREEN 1222 (owner: "make sporta ai full screen"): the chat is the whole window at every size
  is(empty.pageY === 0 && Math.abs(empty.panelGap) <= 1 && empty.full.every((v) => Math.abs(v) <= 1), `${tag} the chat is the whole screen, edge to edge`, JSON.stringify([empty.full, empty.panelGap]))
  is(empty.chrome === 0, `${tag} with no shop header, menu or footer around it`, String(empty.chrome))
  is(empty.bar.length === 3 && empty.bar.every((b) => b[0] >= 44 && b[1] >= 44 && b[2]) && empty.barH <= 60, `${tag} one slim bar: the way back, the sound and the language, 44px each and named`, JSON.stringify([empty.barH, empty.bar]))
  is(!empty.sideways, `${tag} nothing scrolls sideways`)
  is(empty.send[0] >= 44 && empty.send[1] >= 44 && (!empty.mic || (empty.mic[0] >= 44 && empty.mic[1] >= 44)), `${tag} Send and the microphone are 44px or more`, JSON.stringify([empty.send, empty.mic]))
  is(!!empty.sendName && empty.sendSvg && !empty.sendWord, `${tag} Send is an arrow with its name for a screen reader`, JSON.stringify([empty.sendName, empty.sendSvg, empty.sendWord]))
  is(!empty.emoji && (empty.micSvg === null || empty.micSvg === true), `${tag} the controls are drawn icons, not emoji`, JSON.stringify([empty.emoji, empty.micSvg]))
  is(empty.boxW >= (w === 320 ? 168 : w === 390 ? 240 : 400), `${tag} the question box has room (168px at 320: the 16px page edge takes 8px more than the old 12px)`, `${empty.boxW}px`)
  is(empty.boxBottom <= empty.vh, `${tag} the question box is on the screen`, `${empty.boxBottom} of ${empty.vh}`)
  is(empty.starters.length === 4 && empty.starters.every((s) => s[2] >= 44), `${tag} the four starters are 44px or more`, JSON.stringify(empty.starters))
  if (w < 640) is(new Set(empty.starters.map((s) => s[0])).size === 2 && new Set(empty.starters.map((s) => s[1])).size === 1, `${tag} two to a row, each as wide as the other`, JSON.stringify(empty.starters))
  // LAYOUT 1222: before the first question the greeting is a welcome in the middle of the room (the mark leaves a short screen)
  is(empty.markShown === (h > 640), `${tag} the welcome carries the Sporta mark ${h > 640 ? '' : 'only where the screen is tall enough'}`, String(empty.markShown))
  is(empty.welcome && Math.abs(empty.offCentre) <= 1.5, `${tag} the welcome stands in the middle of the panel`, `${empty.offCentre}px off`)
  await ask(page, lang === 'ar' ? 'متى يوصل الطلب' : 'when will it arrive')
  await answered(page)
  const after = await page.evaluate(() => {
    const log = document.querySelector('[data-ai-log]').getBoundingClientRect()
    const mineEl = document.querySelector('[data-ai-mine]')
    const mine = mineEl.getBoundingClientRect()
    const ai = [...document.querySelectorAll('[data-ai-row="ai"] [data-ai-bubble]')].pop().getBoundingClientRect()
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl'
    const px = (c) => { const k = document.createElement('canvas'); k.width = k.height = 1; const g = k.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) }
    return {
      startersLeft: [...document.querySelectorAll('button')].filter((b) => /Where is my order|وين طلبي/.test(b.textContent)).length,
      mineAtEnd: rtl ? mine.left - log.left < log.right - mine.right : log.right - mine.right < mine.left - log.left,
      aiAtStart: rtl ? log.right - ai.right < ai.left - log.left : ai.left - log.left < log.right - ai.right,
      aiW: Math.round(ai.width), logW: Math.round(log.width), rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      mineFill: px(getComputedStyle(mineEl).backgroundColor).join(','),
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      mark: (() => { const m = [...document.querySelectorAll('[data-ai-row="ai"] img')].pop(); return !!m && m.getBoundingClientRect().width > 0 })(),
      welcome: !!document.querySelector('[data-ai-welcome]'),
    }
  })
  is(!after.welcome && after.mark === (w >= 640), `${tag} the welcome is an ordinary answer once a question is asked, with the mark beside it ${w >= 640 ? 'from 640px' : 'only from 640px (not on a phone)'}`, JSON.stringify([after.welcome, after.mark]))
  is(after.startersLeft === 0, `${tag} the starters go once a question is asked`)
  is(after.mineAtEnd && after.aiAtStart, `${tag} my question is on my side and the answer on the other`, JSON.stringify([after.mineAtEnd, after.aiAtStart]))
  is(after.aiW <= after.logW * 0.9 && !after.sideways, `${tag} the answer keeps a margin and still nothing scrolls sideways`, `${after.aiW} of ${after.logW}`)
  if (w >= 640) is(after.aiW <= 36 * after.rem + 1, `${tag} and a line of it is no longer than 36rem`, `${after.aiW}px of ${Math.round(36 * after.rem)}px`)
  is(after.mineFill === '255,123,23', `${tag} my own bubble is the logo's orange exactly`, after.mineFill)
  is(errors.length === 0, `${tag} no page error`, errors.join(' | '))
  await ctx.close()
}
{
  // colours through a canvas pixel (the palette is not all rgb()), on the surfaces the shop really has (dark only)
  const { ctx, page } = await open({ answers: [{ body: { reply: EN }, delay: 1200 }] })
  const idle = await page.evaluate((sel) => {
    const px = (c) => { const k = document.createElement('canvas'); k.width = k.height = 1; const g = k.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) }
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
    const box = document.querySelector(sel)
    const ph = getComputedStyle(box, '::placeholder')
    const blend = (fg, bg, a) => fg.map((v, i) => Math.round(v * a + bg[i] * (1 - a)))
    const bg = px(getComputedStyle(box).backgroundColor)
    return { placeholder: cr(blend(px(ph.color), bg, +ph.opacity || 1), bg) }
  }, BOX)
  is(idle.placeholder >= 4.5, 'the words in the empty box read 4.5:1 or better', idle.placeholder.toFixed(2))
  await ask(page)
  await page.waitForTimeout(500)
  const ratio = await page.evaluate(() => {
    const px = (c) => { const k = document.createElement('canvas'); k.width = k.height = 1; const g = k.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) }
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const b = document.querySelector('[data-ai-thinking]').lastElementChild
    const word = b.querySelector('[data-ai-thinking-word]')
    const dot = b.querySelector('.ai-dot')
    const bg = lum(px(getComputedStyle(b).backgroundColor))
    const cr = (c) => { const l = lum(px(c)); return (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05) }
    return { word: cr(getComputedStyle(word).color), dot: cr(getComputedStyle(dot).backgroundColor), dotFill: px(getComputedStyle(dot).backgroundColor).join(',') }
  })
  is(ratio.word >= 4.5, 'the thinking word reads 4.5:1 or better on its bubble', ratio.word.toFixed(2))
  is(ratio.dot >= 3 && ratio.dotFill === '255,123,23', 'the dots are the logo\'s orange and read 3:1 or better on it', `${ratio.dot.toFixed(2)} ${ratio.dotFill}`)
  await ctx.close()
}
{
  // an Arabic answer is laid out right to left whatever its first word is; my own question follows its own text
  const { ctx, page } = await open({ lang: 'ar', answers: [{ body: { reply: AR_LATIN_FIRST } }, { status: 500, body: {} }] })
  await ask(page, 'where is my order')
  await answered(page)
  const d = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-ai-bubble]')].pop()
    const node = b.firstChild
    const r = document.createRange()
    const stop = b.textContent.lastIndexOf('.')
    const x = (i) => { r.setStart(node, i); r.setEnd(node, i + 1); return r.getBoundingClientRect().left }
    // the full stop ends the sentence: in a right-to-left line it is drawn to the LEFT of the letter before it
    return { dir: getComputedStyle(b).direction, stopAfterWord: x(stop) < x(stop - 1), mine: getComputedStyle(document.querySelector('[data-ai-mine]')).direction }
  })
  is(d.dir === 'rtl' && d.stopAfterWord, 'an Arabic answer that begins with an order number is still laid out right to left (its full stop is to the left of its last word)', JSON.stringify(d))
  is(d.mine === 'ltr', 'an English question on the Arabic page keeps its own direction', d.mine)
  // the phone number in the "busy" sentence is drawn in its reading order: + then 965 then the number
  await ask(page, 'again')
  await answered(page)
  const phone = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-ai-bubble]')].pop()
    const node = b.firstChild, text = b.textContent
    const x = (i) => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); return Math.round(r.getBoundingClientRect().left) }
    const plus = text.indexOf('+')
    return { plus: x(plus), nine: x(plus + 1), two: x(text.indexOf('22091914')), text: text.slice(-30) }
  })
  is(phone.plus < phone.nine && phone.nine < phone.two, 'the phone number in the Arabic "busy" sentence is drawn in its reading order', JSON.stringify(phone))
  await ctx.close()
}
for (const [w, lang, mobile] of [[320, 'en', true], [390, 'ar', true], [1280, 'en', false]]) {
  // every control in the panel is a 44px target, with product cards on screen
  const { ctx, page } = await open({ w, lang, mobile, h: w === 1280 ? 800 : 844, answers: [{ body: CARDS }] })
  await ask(page, 'hoodies')
  await answered(page)
  const small = await page.evaluate(() => {
    const panel = document.querySelector('[role="region"]')
    const out = []
    for (const el of panel.querySelectorAll('button, a[href]')) {
      const rects = [...el.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
      if (!rects.length) continue
      const wMin = Math.min(...rects.map((r) => r.width)), hMin = Math.min(...rects.map((r) => r.height))
      if (wMin < 43.5 || hMin < 43.5) out.push(`${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 16)} ${Math.round(wMin)}x${Math.round(hMin)}`)
    }
    return out
  })
  is(small.length === 0, `[${w} ${lang}] every button and link in the panel is 44px or more in both directions (cards on screen)`, small.join(' | '))
  await ctx.close()
}
})

// ------------------------------------------------------------ G. padding
part('G. padding: one side gutter, roomy bubbles, no jump when the thinking row is replaced', async () => {
// PADDING 1218 (owner: "make padding"): the bubbles, the starter questions and the question
// box start on ONE line (16px on every phone, the page edge the header and the pages share (it was 12px below 360px), 20px from 640px; measured from the panel's own
// edge, because the panel is centred from 640px and has a 1px border there; from 640px the line the answers start
// on is the Sporta mark beside them); a bubble is 16px by 12px inside; and the thinking row is exactly as
// tall as a one-line answer, so the answer takes its place without moving what stands under it.
for (const [w, h, lang, mobile] of [[320, 640, 'en', true], [390, 844, 'ar', true], [390, 844, 'en', true], [768, 1024, 'en', false], [1280, 800, 'ar', false]]) {
  const { ctx, page } = await open({ w, h, lang, mobile, answers: [{ body: { reply: lang === 'ar' ? 'نعم، متوفر.' : 'Yes, it is.' }, delay: 200 }] })
  const tag = `[${w} ${lang}]`
  const g = await paddingProbe(page)
  const want = gutterOf(w)
  // on a wide screen what is read is one column in the middle (48rem with its gutters): the line is that column's edge
  const col = Math.max(0, (w - 48 * g.rem) / 2)
  const near = (v) => Math.abs(v - (col + want * (w >= 640 ? g.rem / 16 : 1))) <= 1.6
  is([g.chip, g.first, g.sendEnd].every((v) => v !== null && near(v)), `${tag} the starters and both ends of the question box stand ${want}px inside the column's edges`, JSON.stringify([col, g]))
  await ask(page, lang === 'ar' ? 'هل متوفر' : 'is it in stock')
  await answered(page)
  const A = await rec(page)
  const l = await last(page)
  const c = await paddingProbe(page)
  is([c.bubble, c.first, c.sendEnd].every((v) => v !== null && near(v)) && c.mark !== null && c.mark < 80, `${tag} in a conversation the answers and the question box stand on that same line; the bar's mark keeps to the side of the screen`, JSON.stringify(c))
  is(c.padX >= 15.9 && c.padY >= 11.9, `${tag} a bubble is padded 16px by 12px inside`, `${c.padX} x ${c.padY}`)
  is(l.text.length > 3 && Math.abs(A.thinkRow.h - l.bubH) < 1.5, `${tag} the thinking row is as tall as a one-line answer (no jump when the answer takes its place)`, `${A.thinkRow.h}px then ${Math.round(l.bubH * 10) / 10}px`)
  await ctx.close()
}
})

// ------------------------------------------------------- H. review findings
part('H. found by the independent review: scrolling back, the microphone, the order sheet', async () => {
{
  // H1. a shopper who scrolled up to re-read an answer is not pulled back to the end by typing or by the keyboard
  const { ctx, page } = await open({ h: 700, answers: [{ body: { reply: 'Short answer, one line of it and then a little more so it wraps over two lines.' } }] })
  for (let k = 0; k < 5; k++) { await ask(page, `question ${k + 1}`); await answered(page) }
  await page.evaluate(() => { const l = document.querySelector('[data-ai-log]'); l.scrollTop = 120 })
  await page.waitForTimeout(200)
  await page.locator(BOX).focus()
  await page.keyboard.type('a')
  await page.waitForTimeout(150)
  const typed = await page.evaluate(() => document.querySelector('[data-ai-log]').scrollTop)
  is(typed === 120, 'typing a letter does not pull a conversation that was scrolled back to the end', `scrollTop 120 -> ${typed}`)
  await page.evaluate(() => { window.dispatchEvent(new Event('resize')) })
  await page.waitForTimeout(150)
  const resized = await page.evaluate(() => document.querySelector('[data-ai-log]').scrollTop)
  is(resized === 120, 'nor does the window changing size (the keyboard opening)', `scrollTop ${resized}`)
  await page.evaluate(() => { const l = document.querySelector('[data-ai-log]'); l.scrollTop = l.scrollHeight })
  await page.waitForTimeout(200)
  await page.keyboard.type('bcdefghij klmno pqrst uvwxyz abcdefg hijklmn opqrstu vwxyz abc def ghi jkl mno pqr stu vwx yz')
  await page.waitForTimeout(200)
  const end = await page.evaluate(() => { const l = document.querySelector('[data-ai-log]'); return l.scrollHeight - l.scrollTop - l.clientHeight })
  is(end <= 2, 'but a shopper at the end stays at the end while the box grows', `${end}px from the end`)
  await ctx.close()
}
{
  // H2. a recogniser's late result does not start a second question beside the one in the air
  const rec = () => {
    window.__recs = []
    class R { constructor() { window.__recs.push(this) } start() {} stop() { this.onend && this.onend() } abort() {} }
    window.SpeechRecognition = R
  }
  const { ctx, page, asked } = await open({ init: rec, answers: [{ body: { reply: 'First answer.' }, delay: 1400 }, { body: { reply: 'Spoken answer.' } }] })
  await page.locator('form button[aria-pressed]').click()
  await page.waitForTimeout(100)
  await ask(page, 'typed question')
  await page.waitForTimeout(300)
  await page.evaluate(() => { const r = window.__recs[0]; r.onresult({ results: [[{ transcript: 'spoken question' }]] }) })
  await page.waitForTimeout(250)
  is(asked.length === 1, 'a spoken question that arrives while a typed one is with the shop is not sent beside it', JSON.stringify(asked.map((a) => a.message)))
  const kept = await page.evaluate(() => ({ box: document.querySelector('form textarea').value, status: document.querySelector('[data-ai-status]').textContent }))
  is(kept.box === 'spoken question' && /Still answering your last question/.test(kept.status), 'its words are kept in the box, and the sentence that says so is true', JSON.stringify(kept))
  await page.waitForTimeout(1500)
  is((await page.locator('[data-ai-thinking]').count()) === 0 && (await last(page)).text === 'First answer.', 'and the first answer lands normally, with nothing left thinking')
  await ask(page, 'third question')
  await answered(page)
  is(asked.length === 2 && asked[1].message === 'third question', 'after it the next question is sent as usual', JSON.stringify(asked.map((a) => a.message)))
  await ctx.close()
}
{
  // H3 + H5 (+ H4). the order sheet comes and goes: a read answer is not uncovered again, the box keeps its height, a
  // voice that has played does not play again
  const { ctx, page } = await open({ init: withOrder, answers: [{ body: { reply: LONG } }] })
  await page.evaluate(() => sessionStorage.setItem('sporta.ai.order', JSON.stringify([{ slug: 'stub-piece-1', name_en: 'Stub piece 1', name_ar: 'قطعة 1', image: null, size: 'M', qty: 1 }])))
  await page.reload({ waitUntil: 'networkidle' })
  await ask(page, 'long answer please')
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(250)
  await page.fill(BOX, 'a\nb\nc')
  await page.waitForTimeout(100)
  const boxBefore = await page.evaluate((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().height), BOX)
  await page.locator('button', { hasText: /Review order/ }).click()
  await page.waitForTimeout(2600)
  await page.locator('button', { hasText: /Back to the chat/ }).click()
  await page.waitForTimeout(80)
  const back = await page.evaluate((sel) => ({
    again: !!document.querySelector('[data-ai-reveal]'), text: [...document.querySelectorAll('[data-ai-bubble]')].pop().textContent,
    box: Math.round(document.querySelector(sel).getBoundingClientRect().height), value: document.querySelector(sel).value,
  }), BOX)
  is(!back.again && back.text === LONG, 'an answer that was on screen when the order sheet opened is shown whole when it closes, not uncovered again', JSON.stringify([back.again]))
  is(boxBefore > 70 && back.box === boxBefore && back.value === 'a\nb\nc', 'and the question box comes back as tall as it was', `${boxBefore} -> ${back.box}`)
  await ctx.close()
}
{
  // H4. an answer that reads itself aloud (a spoken question, a voice on the shop) does it once, however often the
  // order sheet is opened and closed
  const init = () => {
    window.__audio = 0
    window.Audio = class { constructor() { window.__audio++ } play() { return Promise.resolve() } pause() {} }
    window.__recs = []
    window.SpeechRecognition = class { constructor() { window.__recs.push(this) } start() {} stop() { this.onend && this.onend() } abort() {} }
    try { sessionStorage.setItem('sporta.ai.order', JSON.stringify([{ slug: 'stub-piece-1', name_en: 'Stub piece 1', name_ar: 'قطعة 1', image: null, size: 'M', qty: 1 }])) } catch { /* private window */ }
  }
  const { ctx, page } = await open({ init, answers: [{ body: { reply: 'Spoken reply here.', speak: 'sig' } }] })
  await page.locator('form button[aria-pressed]').click()
  await page.evaluate(() => window.__recs[0].onresult({ results: [[{ transcript: 'say it aloud' }]] }))
  await page.waitForTimeout(900)
  const first = await page.evaluate(() => window.__audio)
  for (let k = 0; k < 2; k++) {
    await page.locator('button', { hasText: /Review order/ }).click()
    await page.waitForTimeout(200)
    await page.locator('button', { hasText: /Back to the chat/ }).click()
    await page.waitForTimeout(300)
  }
  const after = await page.evaluate(() => window.__audio)
  is(first === 1 && after === 1, 'an answer that reads itself aloud does so once, however often the order sheet is opened and closed', `${first} player after the answer, ${after} after two round trips`)
  await ctx.close()
}
})

// ------------------------------------------------------- I. accessibility minors
part('I. found by the accessibility review: the focus ring, selecting text, forced colours, a refused second question', async () => {
{
  // I1. the conversation is a tab stop once it can scroll, and its ring is drawn INSIDE it
  const { ctx, page } = await open({ mobile: false, w: 1280, h: 700, answers: [{ body: { reply: 'Short answer, one line of it and then a little more so it wraps over two lines of text.' } }] })
  for (let k = 0; k < 5; k++) { await ask(page, `question ${k + 1}`); await answered(page) }
  const tab = await page.evaluate(() => { const l = document.querySelector('[data-ai-log]'); return { tab: l.tabIndex, over: l.scrollHeight > l.clientHeight + 1 } })
  is(tab.over && tab.tab === 0, 'once there is something to scroll back to the conversation is a stop for the Tab key', JSON.stringify(tab))
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  let ring = null
  for (let k = 0; k < 25 && !ring; k++) {
    await page.keyboard.press('Tab')
    ring = await page.evaluate(() => {
      const l = document.querySelector('[data-ai-log]')
      if (document.activeElement !== l) return null
      const cs = getComputedStyle(l)
      const r = l.getBoundingClientRect(), p = document.querySelector('[role="region"]').getBoundingClientRect()
      return { offset: cs.outlineOffset, style: cs.outlineStyle, width: cs.outlineWidth, insideLeft: r.left - 2 >= p.left, insideRight: r.right + 2 <= p.right }
    })
  }
  is(!!ring && ring.style !== 'none' && ring.offset === '-2px', 'Tab reaches it, and its ring is drawn inside the box (offset -2px)', JSON.stringify(ring))
  await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(100)
  is((await page.evaluate(() => document.querySelector('[data-ai-log]').scrollTop)) < (await page.evaluate(() => document.querySelector('[data-ai-log]').scrollHeight - document.querySelector('[data-ai-log]').clientHeight)), 'and the arrow keys scroll it')
  await ctx.close()
}
{
  // I2. a selection made while an answer is being uncovered survives the end of the effect, and a drag across the answer
  // does not end the effect with its closing click
  const { ctx, page } = await open({ mobile: false, w: 1280, h: 800, answers: [{ body: { reply: EN } }] })
  await ask(page)
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(150)
  await page.evaluate(() => { const b = [...document.querySelectorAll('[data-ai-bubble]')].pop(); const r = document.createRange(); r.selectNodeContents(b); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
  await answered(page)
  const after = await page.evaluate(() => ({ text: getSelection().toString().trim(), rv: !!document.querySelector('[data-ai-reveal]'), settled: !!document.querySelector('.ai-settled'), covered: [...document.querySelectorAll('.ai-word')].filter((w) => +getComputedStyle(w).opacity < 0.99).length, tail: document.querySelector('.ai-tail') ? getComputedStyle(document.querySelector('.ai-tail')).display : 'none' }))
  is(after.text === EN && after.settled && after.covered === 0 && after.tail === 'none', 'a selection made while the words come in is still there when they have all come in (the words are shown, not swapped for text)', JSON.stringify(after).slice(0, 220))
  await ask(page, 'next question')
  await page.waitForTimeout(150)
  const next = await page.evaluate(() => { const rows = [...document.querySelectorAll('[data-ai-row="ai"]')]; const b = rows[rows.length - 1].querySelector('[data-ai-bubble]'); return { plain: b.querySelectorAll('.ai-word').length === 0 } })
  is(next.plain, 'and the next question puts the answer back as plain text', JSON.stringify(next))
  await ctx.close()
}
{
  const { ctx, page } = await open({ mobile: false, w: 1280, h: 800, answers: [{ body: { reply: LONG } }] })
  await ask(page)
  await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 })
  await page.waitForTimeout(250)
  const box = await page.evaluate(() => { const r = [...document.querySelectorAll('[data-ai-bubble]')].pop().getBoundingClientRect(); return { x: r.left, y: r.top + 20, w: r.width } })
  await page.mouse.move(box.x + 24, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.w - 24, box.y, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(120)
  const drag = await page.evaluate(() => ({ len: getSelection().toString().length, rv: !!document.querySelector('[data-ai-reveal]') }))
  is(drag.len > 10 && drag.rv, 'a drag across the answer selects text and does not end the effect with its closing click', JSON.stringify(drag))
  await page.evaluate(() => getSelection().removeAllRanges())
  await page.mouse.click(box.x + 40, box.y)
  await page.waitForTimeout(120)
  is(!(await last(page)).reveal, 'and once nothing is selected a tap on it shows the whole answer')
  await ctx.close()
}
for (const lang of ['en', 'ar']) {
  // I3. Windows high contrast: the dots and the ring do not vanish
  const { ctx, page } = await open({ lang, forced: true, answers: [{ body: { reply: lang === 'ar' ? AR : EN }, delay: 1200 }] })
  await ask(page)
  await page.waitForTimeout(500)
  const f = await page.evaluate(() => {
    const row = document.querySelector('[data-ai-thinking]'), b = row.lastElementChild
    const dot = row.querySelector('.ai-dot')
    return { dot: getComputedStyle(dot).backgroundColor, bubble: getComputedStyle(b).backgroundColor, ring: getComputedStyle(b).outlineStyle, ringW: parseFloat(getComputedStyle(b).outlineWidth), dotW: dot.getBoundingClientRect().width }
  })
  is(f.dot !== f.bubble && f.dotW > 0, `[${lang}] in forced-colours mode the dots are drawn in the text colour, not the bubble's`, JSON.stringify(f))
  is(f.ring === 'solid' && f.ringW >= 1, `[${lang}] and the thinking row keeps a line around it`, JSON.stringify([f.ring, f.ringW]))
  await ctx.close()
}
for (const lang of ['en', 'ar']) {
  // I4. a key press that is refused is answered in words
  const { ctx, page, asked } = await open({ lang, answers: [{ body: { reply: 'First.' }, delay: 1500 }, { body: { reply: 'Second.' } }] })
  await ask(page, 'first question')
  await page.waitForTimeout(250)
  const want = lang === 'ar' ? 'ما زلت أجيب عن سؤالك السابق' : 'Still answering your last question'
  // every time the status line gets a NEW node holding this sentence (the recorder folds equal neighbours into one)
  await page.evaluate((w) => {
    window.__refused = 0
    new MutationObserver((recs) => { for (const r of recs) for (const n of r.addedNodes) if ((n.textContent || '').startsWith(w)) window.__refused++ }).observe(document.querySelector('[data-ai-status]'), { childList: true })
  }, want)
  await page.fill(BOX, 'second question')
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(150)
  const said = await page.evaluate(() => ({ status: document.querySelector('[data-ai-status]').textContent, draft: document.querySelector('form textarea').value, rows: document.querySelectorAll('[data-ai-row="me"]').length }))
  is(said.status.startsWith(want), `[${lang}] Enter while a question is being answered says so for a screen reader`, JSON.stringify(said.status.slice(0, 50)))
  is(said.draft === 'second question' && said.rows === 1 && asked.length === 1, `[${lang}] and the new question stays in the box, unsent`, JSON.stringify([said.draft, said.rows, asked.length]))
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(100)
  const again = await page.evaluate(() => window.__refused)
  is(again === 2, `[${lang}] every refused press is answered, not only the first`, String(again))
  await page.waitForTimeout(2200)
  await page.press(BOX, 'Enter')
  await answered(page)
  is(asked.length === 2 && asked[1].message === 'second question', `[${lang}] and once the answer is in, the same Enter sends it`, JSON.stringify(asked.map((a) => a.message)))
  await ctx.close()
}
{
  const { ctx, page } = await open({ answers: [{ body: { reply: 'Fine.' } }] })
  await page.press(BOX, 'Enter')
  await page.waitForTimeout(100)
  is((await page.evaluate(() => document.querySelector('[data-ai-status]').textContent)) === '', 'Enter in an empty box says nothing (there is no question to refuse)')
  await ctx.close()
}
})

// ------------------------------------------------------- J. short screens
part('J. short and landscape screens: the conversation keeps room and the question box stays reachable', async () => {
// Found by the layout lens of the independent review: the panel is as tall as the screen under the shop's header, and
// a landscape phone, or a small phone with something in the bag, left the conversation 0-17px of text and cut the
// question box off (the panel clips; a clipped box cannot be scrolled to). The panel now has a floor of its own chrome
// plus a readable conversation, and the page scrolls to the box when the screen is that short.
for (const [w, h, init, what, minLog] of [[844, 390, BAG, 'a landscape phone with one item in the bag', 130], [740, 360, null, 'a short landscape phone', 120], [390, 500, BAG_AND_TRAY, 'a short phone with the bag and the order tray', 100], [320, 568, BAG_AND_TRAY, 'a small phone with the bag and the order tray', 100]]) {
  const { ctx, page } = await open({ w, h, init, answers: [{ body: { reply: 'Yes.' } }] })
  const r = await shortProbe(page)
  const tag = `[${w}x${h}]`
  is(r.logH >= minLog, `${tag} ${what}: the conversation keeps room to read (>= ${minLog}px)`, `${r.logH}px`)
  is(r.formClip <= 0 && r.sendClip <= 0, `${tag} and the question box and Send are not clipped by the panel`, JSON.stringify([r.formClip, r.sendClip]))
  is(r.sendOnScreen && !r.sideways, `${tag} and Send can be brought onto the screen by scrolling the page`, JSON.stringify(r))
  await ctx.close()
}
{
  // the greeting alone is read from its first line, however short the room
  const { ctx, page } = await open({ w: 375, h: 553, init: BAG })
  const r = await shortProbe(page)
  is(r.greetCut <= 0.5, '[375x553] the greeting is shown from its first line (nothing of its top is cut), with the bag button above the composer', `${r.greetCut}px cut`)
  await ctx.close()
}
{
  // the cards and the order card under an answer keep the answer's 36rem line from 640px, and so does my own bubble
  const { ctx, page } = await open({ w: 1280, h: 800, mobile: false, answers: [{ body: CARDS }] })
  await ask(page, 'hoodies')
  await answered(page)
  const w = await page.evaluate(() => ({
    rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    card: Math.round(document.querySelector('[data-ai-row="ai"] article').getBoundingClientRect().width),
    bubble: Math.round([...document.querySelectorAll('[data-ai-bubble]')].pop().getBoundingClientRect().width),
    mine: Math.round(document.querySelector('[data-ai-mine]').getBoundingClientRect().width),
  }))
  is(w.card <= 36 * w.rem + 1 && w.mine <= 36 * w.rem + 1, 'on a wide screen the product cards and my own bubble are no wider than the answer\'s 36rem line', JSON.stringify(w))
  // LAYOUT 1222: two cards to a row on a wide screen, their buttons on one line; on a phone an answer of four shows more than two
  const cardsAt = (pg) => pg.evaluate(() => [...document.querySelectorAll('[data-ai-row="ai"] article')].map((c) => { const r = c.getBoundingClientRect(), b = [...c.querySelectorAll('button')].pop()?.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), h: Math.round(r.height), foot: b ? Math.round(b.bottom) : null } }))
  const wide = await cardsAt(page)
  is(wide.length === 4 && wide[0].y === wide[1].y && wide[0].x !== wide[1].x && wide[2].y > wide[0].y && wide[0].foot === wide[1].foot, 'on a wide screen the product cards stand two to a row with their buttons on one line', JSON.stringify(wide))
  await ctx.close()
  const small = await open({ answers: [{ body: CARDS }] })
  await ask(small.page, 'hoodies'); await answered(small.page)
  const tall = await cardsAt(small.page)
  is(tall.length === 4 && tall.every((c) => c.x === tall[0].x && c.h <= 240), 'on a phone a card is 240px tall at most (it was 270 to 318)', JSON.stringify(tall.map((c) => c.h)))
  await small.ctx.close()
}
})

// ------------------------------------------------------- K. voice, refusals
part('K. the voice path, the throttle and offline sentences, the announcement key', async () => {
{
  // K1. a voiced answer is read by its own voice, not also by the screen reader (two voices at once)
  const { ctx, page } = await open({ init: VOICE_PLAYS, answers: [{ body: { reply: 'Spoken reply here.', speak: 'sig' } }] })
  await speakIt(page)
  await page.waitForTimeout(1200)
  const A = await rec(page)
  is(heard(A).length === 1 && !heard(A).some((x) => x.includes('Spoken reply here')), 'an answer that its own voice reads is not also handed to the screen reader', JSON.stringify(heard(A)))
  const th = at(A, 'think-') - at(A, 'think+')
  is(th >= 150 && th <= 700, 'a spoken question\'s thinking row is shown for its short least time (250 ms), not skipped', `${Math.round(th)} ms`)
  is(A.frames.length === 0 && (await last(page)).text === 'Spoken reply here.', 'and a spoken answer is not typed while it is read aloud', `${A.frames.length} frames`)
  await ctx.close()
}
{
  // K2. the voice cannot start (the browser refused): the answer goes to the screen reader after all
  const { ctx, page } = await open({ init: VOICE_BLOCKED, answers: [{ body: { reply: 'Spoken reply here.', speak: 'sig' } }] })
  await speakIt(page)
  await page.waitForTimeout(1200)
  is(heard(await rec(page)).some((x) => x.includes('Spoken reply here')), 'when the voice is refused by the browser the answer is announced instead of being lost', JSON.stringify(heard(await rec(page))))
  await ctx.close()
}
{
  // K3. a typed question is announced and uncovered as usual after a spoken one (the hands-free state does not stick)
  const { ctx, page } = await open({ init: VOICE_PLAYS, answers: [{ body: { reply: 'Spoken reply here.', speak: 'sig' } }, { body: { reply: EN } }] })
  await speakIt(page)
  await page.waitForTimeout(1300)
  await ask(page, 'now a typed one')
  await answered(page)
  const A = await rec(page)
  is(A.frames.length >= 8 && heard(A).includes(EN), 'a typed question after a spoken one is held, uncovered and announced like any other', `${A.frames.length} frames`)
  await ctx.close()
}
for (const [what, opts, want] of [
  ['the throttle (429)', { answers: [{ status: 429, body: { error: 'too_many_attempts', retry_after: 12 } }] }, 'That was a lot of questions at once'],
  ['a server error (500)', { answers: [{ status: 500, body: {} }] }, 'The assistant is busy at the moment'],
  ['a reply with no text', { answers: [{ body: {} }] }, 'I could not reach the shop just now'],
]) {
  const { ctx, page } = await open(opts)
  await ask(page)
  await answered(page)
  const l = await last(page)
  is(l.text.startsWith(want) && l.retry, `${what} gets its own sentence, with "Try again"`, JSON.stringify(l.text.slice(0, 50)))
  await ctx.close()
}
{
  const { ctx, page } = await open({ answers: [{ abort: true }], init: () => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }) } })
  await ask(page)
  await answered(page)
  const l = await last(page)
  is(l.text.startsWith('You seem to be offline') && l.retry, 'a device with no connection is told so ("check your connection"), with "Try again"', JSON.stringify(l.text.slice(0, 50)))
  await ctx.close()
}
{
  // K4. the same sentence twice in a row is two announcements (two refused taps on the microphone)
  const denied = () => {
    window.__recs = []
    window.SpeechRecognition = class { constructor() { window.__recs.push(this) } start() { setTimeout(() => this.onerror && this.onerror({ error: 'not-allowed' }), 20) } stop() {} abort() {} }
  }
  const { ctx, page } = await open({ init: denied })
  await page.evaluate(() => { window.__nodes = 0; new MutationObserver((recs) => { for (const r of recs) window.__nodes += r.addedNodes.length }).observe(document.querySelector('[data-ai-status]'), { childList: true }) })
  await page.locator('form button[aria-pressed]').click()
  await page.waitForTimeout(250)
  await page.locator('form button[aria-pressed]').click()
  await page.waitForTimeout(250)
  const n = await page.evaluate(() => ({ nodes: window.__nodes, text: document.querySelector('[data-ai-status]').textContent }))
  is(n.nodes === 2 && /microphone/i.test(n.text), 'the same sentence said twice in a row (a refused microphone, twice) is announced twice', JSON.stringify(n))
  await ctx.close()
}
{
  // K5. with product cards on screen the panel's one live region is the status line
  const { ctx, page } = await open({ answers: [{ body: CARDS }] })
  await ask(page, 'hoodies')
  await answered(page)
  const lives = await page.evaluate(() => ({ outside: document.querySelectorAll('[role="region"] [aria-live]:not([data-ai-status])').length, inCards: document.querySelectorAll('[data-ai-log] article [aria-live]').length, log: document.querySelector('[data-ai-log]').getAttribute('aria-live'), rows: document.querySelectorAll('[data-ai-rows] [aria-live]:not(article [aria-live])').length }))
  is(lives.log === null && lives.rows === 0 && lives.outside === 0, 'with four cards on screen the status line is the only live thing in the panel', JSON.stringify(lives))
  await ctx.close()
}
})

// ------------------------------------------------------- N. the release review (2026-12-23)
// The live server sends no language with its answers, and refuses an order in its own tokens.
const SHOPPER = "try{localStorage.setItem('sporta.delivery',JSON.stringify({name:'Test Shopper',phone:'99887766',governorate:'hawalli',area:'Salmiya',block:'4',street:'12',building:'5',floor:'',flat:'',note:''}));localStorage.setItem('sporta.remember','1')}catch{}"
const afterSwitch = async (page) => {
  await ask(page); await answered(page)
  await page.locator('[data-ai-page] header button', { hasText: 'EN' }).click()
  await page.waitForTimeout(500)
  return page.evaluate(() => ({ lang: document.documentElement.lang, sw: document.querySelectorAll('[data-ai-switch]').length }))
}
const greetAfter = async (page) => {
  await page.locator('[data-ai-page] header button', { hasText: 'EN' }).click()
  await page.waitForTimeout(400)
  return page.evaluate(() => document.querySelector('[data-ai-welcome] [data-ai-bubble]')?.textContent.trim() ?? '')
}
const voteFocus = async (page) => {
  await page.route('**/api.php?r=assistant_feedback', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }))
  await ask(page); await answered(page)
  await page.locator('[data-ai-rate] button').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300)
  return page.evaluate(() => ({ gone: document.querySelectorAll('[data-ai-rate] button').length === 0, active: document.activeElement === document.body ? 'BODY' : document.activeElement.hasAttribute('data-ai-log') ? 'the conversation' : document.activeElement.tagName }))
}
// Two of a size with one left: said with the number, and gone once the quantity is changed.
const shortOrder = async (page, before) => {
  await page.route('**/api.php?*r=checkout_config*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ methods: ['cod'], default_method: 'cod', delivery_fee: 1 }) }))
  await page.route('**/api.php?*r=discount*', (r) => { const n = JSON.parse(r.request().postData()).items.reduce((a, i) => a + i.qty, 0) * 10; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ subtotal: n, discount: 0, delivery: 1, total: n + 1, total_fils: (n + 1) * 1000, applied: [], delivery_free: false, delivery_available: true }) }) })
  await page.route('**/api.php?*r=order', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'out_of_stock_stub-piece-1_M_1' }) }))
  await ask(page, 'hoodies'); await answered(page)
  const card = page.locator('[data-ai-log] article').first()
  await card.locator('button', { hasText: /^M$/ }).click()
  await card.locator('button').last().click(); await card.locator('button').last().click()
  await page.locator('button', { hasText: /Review order/ }).click(); await page.waitForTimeout(900)
  const go = page.locator('button', { hasText: /Place order/ })
  const align = await page.evaluate(() => { const p = [...document.querySelectorAll('section p')].find((e) => /Nothing is ordered until/.test(e.textContent)); return p ? getComputedStyle(p).textAlign : 'not found' })
  if (before) await before()
  await go.click(); await page.waitForTimeout(700)
  const said = () => page.evaluate(() => [...document.querySelectorAll('section [role="alert"]')].map((e) => e.textContent.trim()).join(' | '))
  const first = await said()
  await page.locator('button[aria-label$="−"]').first().click(); await page.waitForTimeout(700)
  return { align, first, after: await said() }
}
part('N. the release review: the live server\'s answers, the welcome, a vote, a piece that ran short', async () => {
  {
    const { ctx, page } = await open({ lang: 'ar', answers: [{ body: { reply: AR } }] })
    const r = await afterSwitch(page)
    is(r.lang === 'en' && r.sw === 0, 'after the shopper switches the shop to English, an older Arabic answer does not offer to switch it back', JSON.stringify(r))
    await ctx.close()
  }
  {
    const { ctx, page } = await open({ lang: 'ar' })
    const g = await greetAfter(page)
    is(g === translations.en.assistant.greeting, 'the welcome follows the page\'s language', g)
    is(!/heat|material/i.test(translations.en.assistant.greeting) && !/للحر|خامات/.test(translations.ar.assistant.greeting), 'and offers nothing today\'s live answers refuse (pieces for the heat, materials)')
    await ctx.close()
  }
  {
    const { ctx, page } = await open()
    const v = await voteFocus(page)
    is(v.gone && v.active === 'the conversation', 'a vote pressed on the keyboard leaves the focus in the conversation', JSON.stringify(v))
    await ctx.close()
  }
  {
    const { ctx, page, errors } = await open({ init: SHOPPER, answers: [{ body: CARDS }] })
    const r = await shortOrder(page)
    is(/Only 1 left of Stub piece 1 \(M\)/.test(r.first), 'two of a size with one left: the order sheet says how many are left (it said "sold out")', r.first)
    is(r.after === '', 'and the sentence goes when the quantity is changed', r.after)
    is(['start', 'left'].includes(r.align), 'the sentence over Place order starts where the step\'s other lines start', r.align)
    is(errors.length === 0, 'no page error', errors.join(' | '))
    await ctx.close()
  }
})

// ------------------------------------------------------------ mutations
const EN_CARDS = { ...CARDS, lang: 'en', next: ['Show me more', 'Anything cheaper?', 'When will it arrive?', 'Something for the gym', 'one too many'], about: { i: 'hoodies', n: 4, p: 4, t: '', l: 'i', m: 0, g: 2, v: 'en', w: '' } }
const foreign = (page) => page.evaluate(() => {
  const row = [...document.querySelectorAll('[data-ai-row="ai"]')].pop()
  const bub = row.querySelector('[data-ai-bubble]'), card = row.querySelector('article'), next = row.querySelector('[data-ai-next]'), sw = row.querySelector('[data-ai-switch]')
  const cs = (el) => el && getComputedStyle(el).direction
  return { page: document.documentElement.dir, bubble: cs(bub), bubbleLang: bub.lang, card: cs(card), button: card && [...card.querySelectorAll('button')].pop()?.textContent.trim(), price: card?.textContent.match(/KWD\s[\d.]+|[\d.]+\sد\.ك/)?.[0],
           next: cs(next), chips: next ? [...next.querySelectorAll('button')].map((b) => b.textContent) : [], chipLang: next?.querySelector('button')?.lang, sw: sw?.textContent.trim(), swH: sw?.getBoundingClientRect().height ?? 0,
           box: cs(document.querySelector('form textarea')), said: document.querySelector('[data-ai-status] span')?.lang, sideways: document.documentElement.scrollWidth > window.innerWidth }
})
part('L. an answer in the language it was asked in, on a page in the other one', async () => {
  for (const w of [390, 1280]) {
    const { ctx, page, asked } = await open({ lang: 'ar', w, mobile: w === 390, h: 844, answers: [{ body: EN_CARDS }, { body: { reply: EN, lang: 'en', about: { t: 'delivery', l: 't', g: 2, v: 'en' } } }, { body: { reply: AR, lang: 'ar' } }] })
    await ask(page, 'show me hoodies')
    await page.waitForTimeout(80)
    await answered(page, 200)
    const a = await foreign(page)
    is(a.page === 'rtl' && a.bubble === 'ltr' && a.bubbleLang === 'en' && a.box === 'rtl', `[${w}] an English answer on the Arabic page reads left to right, and the page stays as it was`, JSON.stringify(a))
    is(a.card === 'ltr' && a.button === 'Choose a size' && /^KWD/.test(a.price ?? ''), `[${w}] its cards are in English too: the button says what the answer says`, JSON.stringify([a.card, a.button, a.price]))
    is(a.next === 'ltr' && a.chips.length === 4 && a.chipLang === 'en', `[${w}] and so is what it offers next, four at most`, JSON.stringify(a.chips))
    is(a.said === 'en', `[${w}] a screen reader is told its language`, String(a.said))
    is(a.sw === 'Show the whole shop in English' && a.swH >= 43.5 && !a.sideways, `[${w}] the whole shop is offered in English, once`, JSON.stringify([a.sw, a.swH, a.sideways]))
    await ask(page, 'how much is delivery'); await answered(page, 100)
    is((await foreign(page)).sw === undefined, `[${w}] …not again under the next answer`)
    is(JSON.stringify(asked[0].about) === '{"g":1}' && asked[0].lang === 'ar' && asked[1].about?.v === 'en' && asked[1].about?.i === 'hoodies', `[${w}] the first question says a welcome is on the screen, the next one carries the note`, JSON.stringify(asked.map((x) => x.about)))
    await ask(page, 'متى يوصل'); await answered(page, 100)
    const c = await foreign(page)
    is(c.bubble === 'rtl' && c.bubbleLang === 'ar' && c.sw === undefined, `[${w}] an Arabic question is answered right to left again`, JSON.stringify([c.bubble, c.sw]))
    await ctx.close()
  }
  {
    const { ctx, page } = await open({ lang: 'ar', answers: [{ body: { reply: EN, lang: 'en' } }] })
    await ask(page); await answered(page)
    await page.click('[data-ai-switch]')
    await page.waitForTimeout(400)
    const r = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, rows: document.querySelectorAll('[data-ai-row]').length, sw: !!document.querySelector('[data-ai-switch]'), active: document.activeElement === document.body ? 'BODY' : 'in the panel' }))
    is(r.lang === 'en' && r.dir === 'ltr' && r.rows === 3 && !r.sw, 'a tap on it turns the shop to English and keeps the conversation', JSON.stringify(r))
    is(r.active !== 'BODY', 'and the focus is not dropped on the page', r.active)
    await ctx.close()
  }
  {
    // an answer from a server that does not say its language is in the page's
    const { ctx, page } = await open({ lang: 'ar', answers: [{ body: { reply: AR } }] })
    await ask(page); await answered(page)
    const r = await foreign(page)
    is(r.bubble === 'rtl' && r.sw === undefined, 'an answer that does not say its language is in the page\'s', JSON.stringify([r.bubble, r.sw]))
    await ctx.close()
  }
  await mutant('an English answer is laid out in the direction of the Arabic page', { lang: 'ar', css: '[data-ai-bubble]{direction:rtl !important}', answers: [{ body: { reply: EN, lang: 'en' } }] },
    async ({ page }) => { await ask(page); await answered(page); return (await foreign(page)).bubble !== 'ltr' })
  await mutant('the first question does not say that a welcome is on the screen', { patchJs: (t) => t.replace(/useRef\)?\(\{g:1\}\)/, (m) => m.replace('{g:1}', 'null')), answers: [{ body: { reply: 'Hi. How can I help?' } }] },
    async ({ page, asked }) => { await ask(page, 'hi'); await answered(page); return JSON.stringify(asked[0].about) !== '{"g":1}' })
})
part('M. an answer that ends with a person has the way there', async () => {
  const say = 'I am sorry about this. WhatsApp us on +965 22091914 and someone on our team will help you.'
  const person = (page) => page.evaluate(() => { const a = [...document.querySelectorAll('[data-ai-row="ai"]')].pop().querySelector('[data-ai-person]'); const r = a?.getBoundingClientRect(); return a && { href: a.href, text: a.textContent.trim(), h: r.height, rel: a.rel, target: a.target, svg: !!a.querySelector('svg') } })
  for (const lang of ['en', 'ar']) {
    const { ctx, page } = await open({ lang, answers: [{ body: { intent: 'contact', reply: say, lang } }, { body: { intent: 'delivery', reply: `Ask us on WhatsApp +965 22091914 before ordering. ${EN}`, lang } }, { body: { intent: 'contact', reply: 'Write to us by e-mail.', lang } }, { body: { intent: 'cancel', reply: 'راسلنا على واتساب \u200E+965 6555 1234 ومعك رقم الطلب.', lang } }] })
    await ask(page, 'my order & a refund?'); await answered(page, 100)
    const a = await person(page)
    is(a && a.href === 'https://wa.me/96522091914?text=my%20order%20%26%20a%20refund%3F' && a.target === '_blank' && /noopener/.test(a.rel), `[${lang}] a complaint is answered with a WhatsApp button, and the question is already written`, JSON.stringify(a))
    is(a && a.h >= 43.5 && a.svg && a.text === (lang === 'ar' ? 'راسلنا على واتساب' : 'Ask us on WhatsApp'), `[${lang}] it can be tapped, and says where it goes`, JSON.stringify(a))
    await ask(page, 'how long is delivery'); await answered(page, 100)
    is(!(await person(page)), `[${lang}] an answer that only names the number has none`)
    await ask(page, 'complaint'); await answered(page, 100)
    is(!(await person(page)), `[${lang}] and no button without a number`)
    await ask(page, 'cancel it'); await answered(page, 100)
    is((await person(page))?.href === 'https://wa.me/96565551234?text=cancel%20it', `[${lang}] the number is the one in the answer`, JSON.stringify(await person(page)))
    await ctx.close()
  }
  await mutant('the button is on every answer that names the number', { patchJs: (t) => t.replace(/\[`contact`,`cancel`\]\.includes\(\w+\.intent\)|\["contact","cancel"\]\.includes\(\w+\.intent\)/, 'true'), answers: [{ body: { intent: 'delivery', reply: `${EN} +965 22091914` } }] },
    async ({ page }) => { await ask(page); await answered(page); return !!(await person(page)) })
})
part('mutation checks: with each rule cut, its own check goes red', async () => {
await mutant('thinking is not held (its least time is 0)', { init: noHold },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); return !(at(A, 'think-') - at(A, 'think+') >= THINK - 80) })
await mutant('a question the shop never answers is never given up',
  { init: () => { const st = window.setTimeout; window.setTimeout = function (f, ms, ...a) { return ms >= 20000 ? 0 : st.call(window, f, ms, ...a) } }, answers: [{ hang: true }] },
  async ({ page }) => { await ask(page); await page.waitForTimeout(2300); const l = await last(page); return !(l.from === 'ai' && l.retry) })
await mutant('the word never says "still thinking"',
  { init: () => { const st = window.setTimeout; window.setTimeout = function (f, ms, ...a) { return ms === 4000 ? 0 : st.call(window, f, ms, ...a) } }, answers: [{ body: { reply: 'Late.' }, delay: 4700 }] },
  async ({ page }) => { await ask(page); await page.waitForTimeout(4400); const A = await rec(page); return !(A.words.length === 2) })
await mutant('the status line is never emptied',
  { init: () => { const st = window.setTimeout; window.setTimeout = function (f, ms, ...a) { return ms === 4000 ? 0 : st.call(window, f, ms, ...a) } }, answers: [{ body: { reply: 'Fine.' } }] },
  async ({ page }) => { await ask(page); await answered(page); await page.waitForTimeout(4400); return (await page.evaluate(() => document.querySelector('[data-ai-status]').textContent)) !== '' })
await mutant('a tall answer is held by its end like a short one',
  { patchJs: (t) => t.replace(/\.offsetHeight>(\w+)-24/, '.offsetHeight>$1+1e9'), answers: [{ body: CARDS }] },
  async ({ page }) => { await ask(page, 'hoodies'); await answered(page); const l = await last(page); return !(l.rowTop >= 4 && l.rowTop <= 20) })
await mutant('the twin is not compared (an answer that wraps differently in spans jumps at the end)',
  { patchJs: (t) => t.replace(/Math\.abs\(\w+\.offsetHeight-\w+\.offsetHeight\)<1&&Math\.abs\(\w+\.offsetWidth-\w+\.offsetWidth\)<1/, '!0'), css: '[data-ai-reveal] .ai-word{padding-inline-end:12px}' },
  async ({ page }) => {
    await ask(page); await answered(page)
    const A = await rec(page)
    const end = await last(page)
    return A.frames.length > 0 && !(Math.abs(A.frames[0].h - end.bubH) < 0.6 && Math.abs(A.frames[0].w - end.bubW) < 0.6)
  })
await mutant('the words are not covered at the start (no typing at all)',
  { css: '.ai-word{opacity:1 !important;animation:none !important}' },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); return !(A.frames.length && A.frames[0].on <= 1) })
await mutant('the cards do not wait for the words',
  { css: '.ai-after{animation:none !important}', answers: [{ body: { reply: EN, data: CARDS.data } }] },
  async ({ page }) => {
    await ask(page, 'hoodies'); await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 }); await page.waitForTimeout(300)
    return (await page.evaluate(() => getComputedStyle([...document.querySelectorAll('[data-ai-under]')].pop()).visibility)) !== 'hidden'
  })
await mutant('the second step is a fixed word whatever came back',
  { patchJs: (t) => t.replace(/(\w+)===`products`\|\|\1===`order`\?\1:`info`/, '`info`').replace(/(\w+)==="products"\|\|\1==="order"\?\1:"info"/, '"info"'), answers: [{ body: CARDS }] },
  async ({ page }) => { await ask(page, 'hoodies'); await answered(page); return (await rec(page)).words[1] !== 'Looking in the shop' })
await mutant('the pieces are inline-block (mixed Arabic and Latin text is reordered)',
  { css: '.ai-word{display:inline-block}', lang: 'ar', answers: [{ body: { reply: AR_MIXED } }] },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); return !(A.frames.length && JSON.stringify(A.frames[0].plain) === JSON.stringify(['inline', 'static', 'normal', 'none', null])) })
await mutant('the dots leave the bubble',
  { css: '.ai-tail{left:600px !important}' },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); const tails = A.frames.filter((f) => f.tail); return !tails.every((f) => f.tail[0] >= -1 && f.tail[1] >= -1) })
await mutant('"...." is parked on the first word instead of ahead of the words',
  { css: '.ai-tail{transform:translate(4px,0) !important;opacity:1 !important}' },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); return !A.frames.every((f) => f.over === 0) })
})

part('mutation checks, second half', async () => {
await mutant('the dots are three again',
  { css: '[data-ai-dots] > span:last-child{display:none !important}' },
  async ({ page }) => {
    await ask(page); await page.waitForTimeout(250)
    const n = await page.evaluate(() => [...document.querySelectorAll('[data-ai-thinking] .ai-dot')].filter((d) => d.getBoundingClientRect().width > 0).length)
    return n !== 4
  })
await mutant('the fourth dot lights too late to be seen (never all four together)',
  { css: '.ai-dot:nth-child(4){animation-delay:900ms !important}' },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); return !(A.lit >= 0.9) })
await mutant('the dots are drawn left to right in Arabic too',
  { css: '.ai-dots{direction:ltr}', lang: 'ar', answers: [{ body: { reply: AR } }] },
  async ({ page }) => { await ask(page); await answered(page); const T = (await rec(page)).thinkRow; return !(T.dotX.slice(1).every((x) => x < T.dotX[0])) })
await mutant('the thinking row has no line around it',
  { css: '.ai-think{box-shadow:none !important}' },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); return !(A.thinkRow && A.thinkRow.ring !== 'none') })
await mutant('the thinking row is not drawn',
  { css: '[data-ai-thinking]{display:none !important}' },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); return !(A.thinkRow && A.thinkRow.inView && A.thinkRow.h >= 44) })
await mutant('the answer\'s bubble takes its direction from its first word',
  { init: () => { new MutationObserver(() => { document.querySelectorAll('[data-ai-bubble]:not([dir="auto"])').forEach((b) => b.setAttribute('dir', 'auto')) }).observe(document, { subtree: true, childList: true }) }, lang: 'ar', answers: [{ body: { reply: AR_LATIN_FIRST } }] },
  async ({ page }) => { await ask(page); await answered(page); return (await page.evaluate(() => getComputedStyle([...document.querySelectorAll('[data-ai-bubble]')].pop()).direction)) !== 'rtl' })
await mutant('my own bubble is the older, darker orange',
  { css: '[data-ai-mine]{background-color:#E0561C !important}' },
  async ({ page }) => {
    await ask(page); await answered(page)
    return (await page.evaluate(() => getComputedStyle(document.querySelector('[data-ai-mine]')).backgroundColor)) !== 'rgb(255, 123, 23)'
  })
await mutant('the height of the page version is the old guess again (100dvh - 10.5rem)',
  { css: '[role="region"][aria-label]{height:calc(100dvh - 10.5rem) !important}' },
  async ({ page }) => {
    await page.waitForTimeout(150)
    const gap = await page.evaluate(() => Math.round(window.innerHeight - document.querySelector('[role="region"]').getBoundingClientRect().bottom))
    return Math.abs(gap) > 1
  })
await mutant('the floor of the page version is tall again (the box falls under the fold of a small phone)',
  { css: '[role="region"][aria-label]{min-height:40rem !important}', w: 320, h: 568 },
  // the panel itself runs past the bottom of the screen (the box inside it stands a gutter above that edge, so the
  // box alone would still look "on the screen" by a few pixels)
  async ({ page }) => (await page.evaluate(() => document.querySelector('[role="region"]').getBoundingClientRect().bottom > window.innerHeight + 1)))
await mutant('Send is as wide as a word on a phone again',
  { css: 'form button[type="submit"]{width:6rem !important}', w: 320, h: 640 },
  async ({ page }) => (await page.evaluate((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().width), BOX)) < 168)
await mutant('the name link of a card is a sliver again',
  { css: '[data-ai-row] article a{min-width:0 !important;min-height:0 !important}', answers: [{ body: CARDS }] },
  async ({ page }) => {
    await ask(page, 'hoodies'); await answered(page)
    return (await page.evaluate(() => [...document.querySelectorAll('[data-ai-row] article a')].some((a) => { const r = a.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5 })))
  })

await mutant('the conversation is wider than the question box again (its bubbles no longer start on the box\'s line)',
  { css: '[data-ai-rows]{max-width:none !important}', w: 1280, h: 800, mobile: false },
  async ({ page }) => { await ask(page); await answered(page); const g = await paddingProbe(page); return !(Math.abs(g.first - g.bubble) <= 1.6) })
await mutant('the footer is back under the chat',
  { css: 'body:has([data-ai-page]) .app-footer{display:block !important}' },
  async ({ page }) => page.evaluate(() => document.querySelector('.app-footer').getBoundingClientRect().height > 0))
await mutant('the bubbles are padded 14px by 10px again',
  { css: '[data-ai-bubble]{padding:10px 14px !important}' },
  async ({ page }) => { await ask(page); await answered(page); const g = await paddingProbe(page); return !(g.padX >= 15.9 && g.padY >= 11.9) })
await mutant('the thinking row is shorter than a one-line answer',
  { css: '[data-ai-thinking] > div:last-child{padding-block:0 !important}', answers: [{ body: { reply: 'Yes, it is.' }, delay: 200 }] },
  async ({ page }) => { await ask(page); await answered(page); const A = await rec(page); const l = await last(page); return !(Math.abs(A.thinkRow.h - l.bubH) < 1.5) })

await mutant('the conversation\'s ring is drawn outside again',
  { css: '[data-ai-log]:focus-visible{outline-offset:2px !important}', mobile: false, w: 1280, h: 700, answers: [{ body: { reply: 'Short answer, one line of it and then a little more so it wraps over two lines of text.' } }] },
  async ({ page }) => {
    for (let k = 0; k < 5; k++) { await ask(page, `q${k}`); await answered(page) }
    await page.locator('body').click({ position: { x: 5, y: 5 } })
    for (let k = 0; k < 25; k++) {
      await page.keyboard.press('Tab')
      const off = await page.evaluate(() => (document.activeElement === document.querySelector('[data-ai-log]') ? getComputedStyle(document.activeElement).outlineOffset : null))
      if (off !== null) return off !== '-2px'
    }
    return true
  })
await mutant('the page cannot tell a selection from a tap (a selected answer is swapped for text)',
  { init: () => { Object.defineProperty(Selection.prototype, 'isCollapsed', { get: () => true }) }, mobile: false, w: 1280, h: 800 },
  async ({ page }) => {
    await ask(page); await page.waitForFunction(() => document.querySelector('[data-ai-reveal]'), null, { timeout: 5000 }); await page.waitForTimeout(150)
    await page.evaluate(() => { const b = [...document.querySelectorAll('[data-ai-bubble]')].pop(); const r = document.createRange(); r.selectNodeContents(b); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
    await answered(page)
    return (await page.evaluate(() => getSelection().toString().trim())) !== EN
  })
await mutant('forced colours: the dots are the bubble\'s own colour again',
  { forced: true, css: '@media (forced-colors: active){.ai-dot{background:Canvas !important;forced-color-adjust:auto !important}}', answers: [{ body: { reply: EN }, delay: 1200 }] },
  async ({ page }) => {
    await ask(page); await page.waitForTimeout(500)
    return !(await page.evaluate(() => { const row = document.querySelector('[data-ai-thinking]'); return getComputedStyle(row.querySelector('.ai-dot')).backgroundColor !== getComputedStyle(row.lastElementChild).backgroundColor }))
  })
await mutant('forced colours: the ring is gone again',
  { forced: true, css: '@media (forced-colors: active){.ai-think{outline:none !important}}', answers: [{ body: { reply: EN }, delay: 1200 }] },
  async ({ page }) => { await ask(page); await page.waitForTimeout(500); return (await page.evaluate(() => getComputedStyle(document.querySelector('[data-ai-thinking]').lastElementChild).outlineStyle)) !== 'solid' })

await mutant('the panel has only its old 16rem floor (a short screen clips the question box again)',
  { css: '[role="region"][aria-label]{min-height:16rem !important}', w: 390, h: 420, init: BAG_AND_TRAY },
  async ({ page }) => { const r = await shortProbe(page); return !(r.logH >= 130 && r.formClip <= 0 && r.sendClip <= 0) })
await mutant('a voice that the browser refused is not handed to the screen reader',
  { init: VOICE_BLOCKED, patchJs: (t) => t.replace(/(\w+)&&!(\w+)\.current&&\(\2\.current=!0,(\w+)\?\.\(\)\)/, '0'), answers: [{ body: { reply: 'Spoken reply here.', speak: 'sig' } }] },
  async ({ page }) => { await speakIt(page); await page.waitForTimeout(1200); return !heard(await rec(page)).some((x) => x.includes('Spoken reply here')) })
await mutant('an answer that its own voice reads is announced as well (two voices at once)',
  { init: VOICE_PLAYS, patchJs: (t) => t.replace(/(\w+)\.auto&&\1\.speak\|\|(\w+)\((\w+)\((\w+)\),\4\.lang\)/, '$2($3($4),$4.lang)'), answers: [{ body: { reply: 'Spoken reply here.', speak: 'sig' } }] },
  async ({ page }) => { await speakIt(page); await page.waitForTimeout(1200); return heard(await rec(page)).some((x) => x.includes('Spoken reply here')) })
await mutant('the throttle gets the generic failure sentence',
  { patchJs: (t) => t.replace(/(\w+)\.status===429\?(?:\w+=)?\{text:(\w+)\.tooFast,retry:(\w+)\}:/, ''), answers: [{ status: 429, body: { error: 'x' } }] },
  async ({ page }) => { await ask(page); await answered(page); return !(await last(page)).text.startsWith('That was a lot of questions at once') })
await mutant('an announcement is one node whatever it says (the same sentence twice is heard once)',
  { patchJs: (t) => t.replace(/children:(\w+)\.text\},\1\.n\)/, 'children:$1.text})'),
    init: () => { window.__recs = []; window.SpeechRecognition = class { constructor() { window.__recs.push(this) } start() { setTimeout(() => this.onerror && this.onerror({ error: 'not-allowed' }), 20) } stop() {} abort() {} } } },
  async ({ page }) => {
    await page.evaluate(() => { window.__nodes = 0; new MutationObserver((recs) => { for (const r of recs) window.__nodes += r.addedNodes.length }).observe(document.querySelector('[data-ai-status]'), { childList: true }) })
    await page.locator('form button[aria-pressed]').click(); await page.waitForTimeout(250)
    await page.locator('form button[aria-pressed]').click(); await page.waitForTimeout(250)
    return (await page.evaluate(() => window.__nodes)) !== 2
  })
})

part('NN. mutation checks of the release review', async () => {
  await mutant('any answer in the other language offers the switch, whenever it was asked', { lang: 'ar', patchJs: (t) => t.replace(/&&(\w+)\.lang!==\1\.asked/, ''), answers: [{ body: { reply: AR } }] },
    async ({ page }) => (await afterSwitch(page)).sw > 0)
  await mutant('the welcome keeps the words it opened with', { lang: 'ar', patchJs: (t) => t.replace(/children:(\w+)\.greeting/, 'children:(window.__g??=$1.greeting)') },
    async ({ page }) => (await greetAfter(page)) !== translations.en.assistant.greeting)
  await mutant('a vote drops the focus', { patchJs: (t) => t.replace(/\w+\.current\?\.focus\(\{preventScroll:!0\}\),fetch\(/, 'fetch(') },
    async ({ page }) => (await voteFocus(page)).active === 'BODY')
  await mutant('a piece that ran short is "sold out"', { init: SHOPPER, patchJs: (t) => t.replace(/(\w+)>0&&(\w+)\?(\w+)\.onlyLeft/, '$1>99&&$2?$3.onlyLeft'), answers: [{ body: CARDS }] },
    async ({ page }) => !/Only 1 left/.test((await shortOrder(page)).first))
  await mutant('the sentence carries the class a live style file centres', { init: SHOPPER, patchJs: (t) => t.replace('leading-[1.625]', 'leading-relaxed'), css: 'main p.leading-relaxed{text-align:center!important}', answers: [{ body: CARDS }] },
    async ({ page }) => !['start', 'left'].includes((await shortOrder(page)).align))
})
await runParts()
await browser.close()
console.log(`\n${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
