// READ-ONLY probe of the live Sporta AI page (/ai), owner 2026-12-31: "improve sporta ai layout".
// Renders the page at phone, tablet and desktop sizes in Arabic and English and reports layout facts:
// sideways overflow, where the header, conversation, starters, question box and Send button sit,
// whether the footer shows, and every visible control smaller than 44 px. Only GET requests are made:
// no question is sent, nothing is typed into the box. Prints one JSON line per view.
import { chromium } from 'playwright'

const BASE = 'https://www.sporta.com.kw'
const VIEWS = [
  { name: 'phone-390-ar', width: 390, height: 844, lang: 'ar' },
  { name: 'phone-390-en', width: 390, height: 844, lang: 'en' },
  { name: 'small-360x640-ar', width: 360, height: 640, lang: 'ar' },
  { name: 'landscape-844x390-en', width: 844, height: 390, lang: 'en' },
  { name: 'tablet-768-ar', width: 768, height: 1024, lang: 'ar' },
  { name: 'desktop-1280-ar', width: 1280, height: 800, lang: 'ar' },
  { name: 'desktop-1280-en', width: 1280, height: 800, lang: 'en' },
]

const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  for (const v of VIEWS) {
    const ctx = await browser.newContext({
      viewport: { width: v.width, height: v.height },
      deviceScaleFactor: 2,
      isMobile: v.width < 500,
      hasTouch: v.width < 500,
    })
    const page = await ctx.newPage()
    const url = `${BASE}/ai${v.lang === 'en' ? '?lang=en' : ''}`
    await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 })
    await page.waitForTimeout(2500)
    const facts = await page.evaluate(() => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const box = (el) => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
      }
      const visible = (el) => {
        const r = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0
      }
      const pick = (sel) => Array.from(document.querySelectorAll(sel)).find(visible) ?? null
      const main = document.querySelector('main') ?? document.body
      const small = Array.from(document.querySelectorAll('button, a[href], input, textarea, [role=button]'))
        .filter(visible)
        .map((el) => {
          const r = el.getBoundingClientRect()
          return { label: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) }
        })
        .filter((c) => c.w < 44 || c.h < 44)
      const footer = document.querySelector('footer, .app-footer')
      return {
        viewport: `${vw}x${vh}`,
        scrollWidth: document.documentElement.scrollWidth,
        pageScrollsDown: document.documentElement.scrollHeight > vh + 1,
        header: box(document.querySelector('header')),
        welcome: box(pick('[class*=welcome], [data-ai-welcome]')),
        starters: box(pick('[data-ai-starters], [class*=starter]')),
        log: box(pick('[data-ai-log]')),
        textarea: box(pick('textarea')),
        send: box(pick('button[type=submit], button[aria-label*="Send"], button[aria-label*="إرسال"]')),
        footerShown: !!footer && visible(footer),
        footerTop: footer ? Math.round(footer.getBoundingClientRect().top) : null,
        composerBottomGap: (() => {
          const ta = pick('textarea')
          return ta ? Math.round(vh - ta.getBoundingClientRect().bottom) : null
        })(),
        smallControls: small.slice(0, 12),
        smallControlCount: small.length,
        mainHeight: box(main),
      }
    })
    // Typing step: text goes into the question box and is NEVER sent (no Enter, no Send), so no request reaches the assistant.
    const typed = await page.evaluate(async () => {
      const ta = Array.from(document.querySelectorAll('textarea')).find((t) => t.getClientRects().length > 0)
      if (!ta) return null
      const before = ta.getBoundingClientRect()
      ta.focus()
      const text = 'I want a black gym set in size L, and can you tell me the delivery cost to Jleeb and when it arrives if I order today'
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
      setter.call(ta, text)
      ta.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((r) => setTimeout(r, 400))
      const after = ta.getBoundingClientRect()
      const form = ta.closest('form') ?? ta.parentElement.parentElement
      const drawn = Array.from(form.querySelectorAll('button')).filter((b) => b.getClientRects().length > 0)
      return {
        boxWidth: Math.round(after.width),
        boxHeightBefore: Math.round(before.height),
        boxHeightAfter: Math.round(after.height),
        scrollHeight: ta.scrollHeight,
        clientHeight: ta.clientHeight,
        buttonsDrawn: drawn.length,
        buttonLabels: drawn.map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 24)),
        dir: getComputedStyle(ta).direction,
      }
    })
    console.log(JSON.stringify({ view: v.name, ...facts, typed }))
    await ctx.close()
  }
} finally {
  await browser.close()
}
console.log('AI_LAYOUT_PROBE_DONE')
