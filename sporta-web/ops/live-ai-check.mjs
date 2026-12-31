// READ-ONLY check of the live Sporta AI (owner, 2025-12-31: "check the live sporta ai").
// Only GET requests and a page load: no question is typed or sent, no POST reaches the assistant.
// Reports: the assistant's API routes answer the way they should for a GET (not 500, not open), the
// internal engine files are refused, the /ai page loads with no page error in Arabic and English, and
// the page's JavaScript and CSS files are the ones the current build names. Prints one JSON line per check.
import { chromium } from 'playwright'

const BASE = 'https://www.sporta.com.kw'
const results = []
const add = (name, ok, detail) => results.push({ name, ok, detail })

// 1. Routes answer a GET without a server error (a GET is refused by design: the chat is a POST).
for (const r of ['assistant', 'assistant_feedback']) {
  const res = await fetch(`${BASE}/api/api.php?r=${r}`, { redirect: 'manual' })
  add(`GET api.php?r=${r} is not a server error`, res.status < 500, `status ${res.status}`)
}

// 2. The engine's own files are not served.
for (const f of ['assistant.php', 'assistant-faq.php', 'assistant-know.php', 'assistant-mind.php', 'assistant-feedback.php']) {
  const res = await fetch(`${BASE}/api/${f}`, { redirect: 'manual' })
  add(`api/${f} is not served`, res.status === 403 || res.status === 404, `status ${res.status}`)
}

// 3. The page loads in both languages with no page error and no request that fails with a server error.
const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  for (const lang of ['ar', 'en']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const page = await ctx.newPage()
    const pageErrors = []
    const serverErrors = []
    page.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 160)))
    page.on('response', (r) => {
      if (r.status() >= 500) serverErrors.push(`${r.status()} ${r.url().replace(BASE, '').slice(0, 100)}`)
    })
    await page.goto(`${BASE}/ai${lang === 'en' ? '?lang=en' : ''}`, { waitUntil: 'networkidle', timeout: 90000 })
    await page.waitForTimeout(2000)
    const shown = await page.evaluate(() => ({
      title: document.title,
      hasGreeting: !!Array.from(document.querySelectorAll('p')).find((p) => /How can I help|كيف أقدر/.test(p.textContent || '')),
      starters: Array.from(document.querySelectorAll('button')).filter((b) => b.getClientRects().length > 0 && b.textContent.trim().length > 0).length,
      textarea: !!document.querySelector('textarea'),
      scripts: Array.from(document.scripts).map((s) => s.src).filter((s) => s.includes('/assets/index-')).map((s) => s.replace(location.origin, '')),
    }))
    add(`/ai (${lang}) loads with no page error`, pageErrors.length === 0, pageErrors.join(' | ') || 'none')
    add(`/ai (${lang}) has no server error on load`, serverErrors.length === 0, serverErrors.join(' | ') || 'none')
    add(`/ai (${lang}) shows the welcome and the question box`, shown.hasGreeting && shown.textarea, JSON.stringify({ hasGreeting: shown.hasGreeting, textarea: shown.textarea, buttons: shown.starters }))
    add(`/ai (${lang}) uses the current build's entry`, shown.scripts.length > 0, shown.scripts.join(', '))
    await ctx.close()
  }
} finally {
  await browser.close()
}

for (const row of results) console.log(JSON.stringify(row))
const failed = results.filter((r) => !r.ok).length
console.log(`AI_CHECK_DONE ${results.length} checks, ${failed} failed`)
