// READ-ONLY release checker for the 2026-12-18 storefront release: the privacy page's cookie and tracker wording
// (src/pages/Privacy.jsx) and the build it ships in. Run ON the VPS in the Playwright image (npm i playwright@1.49.0 in a
// fresh folder, then this file with CHECK_BASE, EXPECT_ENTRY and EXPECT_INDEX_SHA set). GET only: every other method is
// aborted, nothing signs in, no form is submitted, no order is made.
//
//   1  the served /index.html is the build of this commit: its entry bundle is EXPECT_ENTRY and its build marker is there. The
//      body's sha256 is printed, not compared: the live server renders the head of "/" per request (api/seo-page.php: title,
//      description, canonical, hreflang, JSON-LD, an SSR <h1> in #root), so it never equals the static file. The byte check of
//      the build is on the server's disk (sha256sum of /docker/sporta/site/index.html in a read-only job), not over HTTP;
//   2  /privacy in Arabic and English, at 390 and 1280 px: the new cookie and tracker wording is on the page, no page error,
//      no sideways scroll;
//   3  before anyone accepts anything, the home page loads no Meta or TikTok script (no request to connect.facebook.net or
//      analytics.tiktok.com);
//   4  a guest sets no cookie on the home page, the shop or the privacy page (the account cookie is set only by signing in);
//   5  the main pages answer 200 with no page error and no sideways scroll, in Arabic and English, at 390 and 1280 px.
//
// Prints ok / FAIL lines and ends with RELEASE_CHECK_DONE bad=<n>.
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'

const B = process.env.CHECK_BASE || 'https://www.sporta.com.kw'
const EXPECT_ENTRY = process.env.EXPECT_ENTRY || ''
const EXPECT_INDEX_SHA = process.env.EXPECT_INDEX_SHA || ''
let bad = 0
const ok = (name, cond, extra = '') => {
  if (cond) console.log('ok   ' + name + (extra ? ' ' + extra : ''))
  else { bad++; console.log('FAIL ' + name + (extra ? ' ' + extra : '')) }
}

// The wording the release must carry, copied from src/pages/Privacy.jsx (checked as plain substrings of the rendered text).
const WORDING = {
  en: [
    'The site sets cookies only in the cases below',
    'Advertising pixels from Meta (Facebook) and TikTok are loaded only if you accept them',
    'Remember these details on this device',
  ],
  ar: [
    'لا يضع الموقع كوكيز إلا في الحالات الموضحة أدناه',
    'تُحمَّل بكسلات الإعلانات من ميتا (فيسبوك) وتيك توك فقط إذا وافقت عليها',
  ],
}
const PAGES = ['/', '/shop', '/cart', '/checkout', '/about', '/contact', '/returns', '/account', '/privacy']

// 1. the served shell is this build
{
  const r = await fetch(B + '/index.html', { cache: 'no-store' })
  const html = await r.text()
  const entry = (html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/) || [''])[0]
  const sha = createHash('sha256').update(html).digest('hex')
  ok('served index.html answers 200', r.status === 200, String(r.status))
  if (EXPECT_ENTRY) ok('served entry bundle is this build', entry === EXPECT_ENTRY, entry)
  ok('served index.html carries the build marker', html.includes('<meta name="sporta-build" content="sporta-web"'))
  console.log('info served index.html body sha256 ' + sha.slice(0, 16) + ' (the build on disk: ' + EXPECT_INDEX_SHA.slice(0, 16) + ')')
}

const browser = await chromium.launch()

// One page visit: GET only, records the hosts it asks, its page errors, its status and its visible text.
async function visit(ctx, path, lang) {
  const page = await ctx.newPage()
  const errs = []
  const hosts = new Set()
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)))
  page.on('request', (req) => { try { hosts.add(new URL(req.url()).host) } catch {} })
  await page.route('**/*', (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()))
  const url = B + path + (lang === 'en' ? (path.includes('?') ? '&' : '?') + 'lang=en' : '')
  let status = 0
  try {
    const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 })
    status = resp ? resp.status() : 0
    await page.waitForTimeout(800)
  } catch (e) {
    errs.push('navigation: ' + String(e.message).slice(0, 120))
  }
  const measure = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    text: document.body ? document.body.innerText : '',
  })).catch(() => ({ sw: 0, iw: 0, text: '' }))
  await page.close()
  return { path, status, errs, hosts: [...hosts], sw: measure.sw, iw: measure.iw, text: measure.text }
}

const sizeOf = (vw) => ({ width: vw, height: vw === 390 ? 844 : 800 })
const scrollOk = (r) => r.sw <= r.iw + 1

for (const vw of [390, 1280]) {
  for (const lang of ['ar', 'en']) {
    const tag = `${lang}, ${vw}px`
    // Home, the shop and the privacy page in one fresh context: checks 2, 3 and 4.
    const ctx = await browser.newContext({ viewport: sizeOf(vw), deviceScaleFactor: 1, locale: lang === 'en' ? 'en-US' : 'ar-KW' })
    const home = await visit(ctx, '/', lang)
    ok(`home (${tag}): 200, no page error, no sideways scroll`, home.status === 200 && home.errs.length === 0 && scrollOk(home),
      home.errs.join(' | ').slice(0, 160))
    ok(`home (${tag}): loads no Meta or TikTok script before a yes`,
      !home.hosts.some((h) => h.includes('connect.facebook.net') || h.includes('analytics.tiktok.com')))
    const shop = await visit(ctx, '/shop', lang)
    ok(`shop (${tag}): 200, no page error, no sideways scroll`, shop.status === 200 && shop.errs.length === 0 && scrollOk(shop),
      shop.errs.join(' | ').slice(0, 160))
    const priv = await visit(ctx, '/privacy', lang)
    ok(`privacy (${tag}): 200, no page error, no sideways scroll`, priv.status === 200 && priv.errs.length === 0 && scrollOk(priv),
      priv.errs.join(' | ').slice(0, 160))
    for (const t of WORDING[lang]) ok(`privacy (${tag}) carries: ${t.slice(0, 48)}…`, priv.text.includes(t))
    const cookies = await ctx.cookies()
    ok(`a guest sets no cookie on home, shop and privacy (${tag})`, cookies.length === 0,
      cookies.map((c) => c.name).join(',') || 'none')
    await ctx.close()

    // The other main pages: checks 5. A fresh context each time, as a new visitor would be.
    for (const path of PAGES.filter((p) => !['/', '/shop', '/privacy'].includes(p))) {
      const c2 = await browser.newContext({ viewport: sizeOf(vw), deviceScaleFactor: 1, locale: lang === 'en' ? 'en-US' : 'ar-KW' })
      const r = await visit(c2, path, lang)
      ok(`${path} (${tag}): 200, no page error, no sideways scroll`, r.status === 200 && r.errs.length === 0 && scrollOk(r),
        r.errs.join(' | ').slice(0, 160))
      await c2.close()
    }
  }
}

await browser.close()
console.log('RELEASE_CHECK_DONE bad=' + bad)
process.exitCode = bad ? 1 : 0
