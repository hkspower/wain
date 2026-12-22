// Read-only check of the 2026-12-22 release (feedback, slang, material, gallery, footer). GET only: no vote, no
// question sent, no sign-in, no order. Run on the VPS in the Playwright image; BASE defaults to the live shop.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'https://www.sporta.com.kw'
let bad = 0
const is = (c, name, detail = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, detail) }
const get = (p) => fetch(BASE + p, { redirect: 'manual' })

for (const [path, want] of [
  ['/api/assistant-feedback.php', [403]],
  ['/api/admin.php?r=assistant_feedback', [401]],
  ['/api/api.php?r=assistant_feedback', [404, 405]],
  ['/api/suppliers.php', [401]],
]) {
  const r = await get(path)
  is(want.includes(r.status), `GET ${path}`, String(r.status))
}
const list = await (await get('/api/api.php?r=products')).json()
const products = Array.isArray(list) ? list : list.products || []
is(products.length > 0, 'the products API answers', String(products.length))
const slug = products[0]?.slug

const browser = await chromium.launch()
for (const [lang, width] of [['ar', 390], ['en', 390], ['ar', 1280]]) {
  const page = await browser.newPage({ viewport: { width, height: 844 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const q = lang === 'en' ? '?lang=en' : ''
  for (const path of ['/ai', '/product/' + slug, '/privacy']) {
    await page.goto(BASE + path + q, { waitUntil: 'networkidle', timeout: 60000 })
    const seen = await page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent.trim() || '',
      text: document.body.innerText,
      wide: document.documentElement.scrollWidth - window.innerWidth,
      photo: Math.max(0, ...[...document.querySelectorAll('main img')].map((i) => i.naturalWidth)),
      footer: !!document.querySelector('footer bdi'),
      box: !!document.querySelector('textarea'),
    }))
    const at = `${path} ${lang} ${width}`
    is(seen.h1 !== '' || seen.box, at + ' renders', seen.h1.slice(0, 40))
    is(seen.wide <= 0, at + ' no sideways scroll', String(seen.wide))
    if (path === '/ai') is(seen.box, at + ' has the question box')
    if (path.startsWith('/product/')) {
      is(seen.photo > 0, at + ' shows a photo', String(seen.photo))
      is(seen.footer, at + ' has the new footer line')
    }
    if (path === '/privacy') is(lang === 'en' ? /not helpful/i.test(seen.text) : seen.text.includes('غير مفيد'), at + ' says what a vote keeps')
  }
  is(errors.length === 0, `no page error (${lang} ${width})`, errors.join(' | ').slice(0, 200))
  await page.close()
}
await browser.close()
console.log(`LIVE_CHECK_END failures=${bad}`)
