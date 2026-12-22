// npm run test:admin-install: the admin as a home-screen app, on the rig (BASE, default http://127.0.0.1:8096).
//
//   HEAD     /backends declares its own manifest, title and iPhone icon; leaving it (a router move to the shop) puts the
//            storefront's values back; the iPhone icon is a 180 x 180 opaque PNG (no alpha channel: iOS shows a transparent
//            corner as black)
//   CARD     Settings has the "Install on this phone" card, under the heading, and it never offers a button the browser did
//            not offer: Chromium without an install event shows the generic line
//   PROMPT   when the browser fires beforeinstallprompt (faked here after load), the card shows the one button, 44 px high;
//            pressing it calls the browser's prompt once and, on "accepted", the card says the app is installed
//   IPHONE   on an iPhone user agent (Safari never fires the event) the card gives the Share, Add to Home Screen steps and no button
//   INSTALLED an app already running from the home screen (display-mode: standalone) gets the one line, no button
//
// It signs in as the rig's QA admin through the same API call the sign-in form makes, and it writes nothing else.
// The browser cannot show a real install dialog headless, so the event is faked; the rest is measured on the real build.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const EMAIL = 'qa-admin@sporta.test'
const PASSWORD = 'correct-horse-battery-kw'
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

let pass = 0
let fail = 0
const is = (ok, name, detail = '') => {
  if (ok) { pass++; console.log(`ok   ${name}`) } else { fail++; console.log(`FAIL ${name}${detail ? `  - ${detail}` : ''}`) }
}

const FAKE_PROMPT = `
  window.__promptCalls = 0
  window.addEventListener('load', () => setTimeout(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    e.prompt = () => { window.__promptCalls += 1; return Promise.resolve() }
    e.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' })
    window.dispatchEvent(e)
  }, 300))
`
const FAKE_STANDALONE = `
  const orig = window.matchMedia.bind(window)
  window.matchMedia = (q) => (q.includes('display-mode: standalone')
    ? { matches: true, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false } }
    : orig(q))
`

// Sign in through the API, the same call the sign-in form makes; the session cookie lands in the context.
async function signIn(ctx) {
  const res = await ctx.request.post(BASE + '/api/admin.php?r=login', { headers: { 'Content-Type': 'application/json', 'X-Sporta-Admin': '1' }, data: { email: EMAIL, password: PASSWORD } })
  if (res.status() !== 200) throw new Error(`sign-in failed with HTTP ${res.status()}`)
}

// The Settings card is the section with the install heading; its text is read in whichever language the admin shows.
const cardText = (page) => page.evaluate(() => document.querySelector('#install-heading')?.closest('section')?.textContent?.replace(/\s+/g, ' ').trim() ?? null)
const installButton = (page) => page.evaluate(() => {
  const b = [...document.querySelectorAll('section button')].find((x) => /Install Sporta Admin|تثبيت Sporta Admin/.test(x.textContent || ''))
  return b ? { text: b.textContent.trim(), height: b.getBoundingClientRect().height } : null
})
// A desktop shows the sidebar; a phone shows the bottom bar, and Settings sits under its More sheet.
const openSettings = async (page) => {
  const phone = (page.viewportSize()?.width ?? 1280) < 768
  await page.goto(BASE + '/backends', { waitUntil: 'load', timeout: 30000 })
  await page.waitForSelector('[data-tab], [data-mtab]', { state: 'attached', timeout: 20000 })
  if (phone) {
    await page.click('[data-mtab="more"]', { timeout: 5000 })
    await page.waitForTimeout(350)
    await page.click('[data-tab="settings"]', { timeout: 5000 })
  } else {
    await page.click('[data-tab="settings"]', { timeout: 5000 })
  }
  await page.waitForSelector('#install-heading', { timeout: 15000 })
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
try {
  // ---------------------------------------------------------------- HEAD
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' })
    await signIn(ctx)
    const page = await ctx.newPage()
    await page.goto(BASE + '/backends', { waitUntil: 'load', timeout: 30000 })
    await page.waitForSelector('[data-tab], [data-mtab]', { state: 'attached', timeout: 20000 })
    const admin = await page.evaluate(() => ({
      manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null,
      title: document.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content') ?? null,
      icon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') ?? null,
    }))
    is(admin.manifest === '/backends.webmanifest', 'on /backends the page declares the admin manifest', String(admin.manifest))
    is(admin.title === 'Sporta Admin', 'on /backends the home-screen title is Sporta Admin', String(admin.title))
    is(admin.icon === '/backends-apple-touch-icon.png', 'on /backends the iPhone icon is the admin icon', String(admin.icon))

    const png = await page.request.get(BASE + '/backends-apple-touch-icon.png')
    const bytes = await png.body()
    const width = bytes.readUInt32BE(16)
    const height = bytes.readUInt32BE(20)
    const colourType = bytes[25]
    is(png.status() === 200 && /^image\/png/.test(png.headers()['content-type'] || ''), 'the iPhone icon is served as a PNG')
    is(width === 180 && height === 180, 'the iPhone icon is 180 x 180', `${width} x ${height}`)
    is(colourType === 2, 'the iPhone icon has no alpha channel (RGB): a transparent corner would show black on iOS', `colour type ${colourType}`)

    // leaving the admin by the router puts the storefront values back
    await page.evaluate(() => { history.pushState({}, '', '/shop'); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
    await page.waitForFunction(() => location.pathname === '/shop')
    // the shop's chunk loads before the admin unmounts, so wait for the restore itself (a fixed wait would read the admin's values)
    await page.waitForFunction(() => document.querySelector('link[rel="manifest"]')?.getAttribute('href') === '/site.webmanifest', null, { timeout: 15000 }).catch(() => {})
    const shop = await page.evaluate(() => ({
      manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null,
      title: document.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content') ?? null,
      icon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') ?? null,
    }))
    is(shop.manifest === '/site.webmanifest', 'leaving the admin puts the storefront manifest back', String(shop.manifest))
    is(shop.title === 'Sporta', 'leaving the admin puts the storefront title back', String(shop.title))
    is(shop.icon === '/apple-touch-icon.png', 'leaving the admin puts the storefront iPhone icon back', String(shop.icon))
    await ctx.close()
  }

  // ---------------------------------------------------------------- CARD, no install event (Chromium)
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })
    await signIn(ctx)
    const page = await ctx.newPage()
    await openSettings(page)
    const text = await cardText(page)
    is(text !== null && /Install on this phone|ثبّت التطبيق على هاتفك/.test(text), 'Settings has the "Install on this phone" card', String(text).slice(0, 80))
    is(text !== null && /Add to Home screen|Install app|إضافة إلى الشاشة الرئيسية|تثبيت التطبيق/.test(text), 'without an install event the card gives the browser-menu line, not a button')
    is((await installButton(page)) === null, 'no install button without an install event')
    await ctx.close()
  }

  // ---------------------------------------------------------------- PROMPT, the event is fired
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' })
    await ctx.addInitScript(FAKE_PROMPT)
    await signIn(ctx)
    const page = await ctx.newPage()
    await openSettings(page)
    await page.waitForFunction(() => [...document.querySelectorAll('section button')].some((b) => /Install Sporta Admin|تثبيت Sporta Admin/.test(b.textContent || '')), null, { timeout: 8000 }).catch(() => {})
    const button = await installButton(page)
    is(button !== null, 'when the browser offers the install, the card shows one install button')
    is(button !== null && button.height >= 43.5, 'the install button is at least 44 px high', button ? `${Math.round(button.height)}px` : 'none')
    if (button) {
      await page.click('section button:has-text("Install Sporta Admin"), section button:has-text("تثبيت Sporta Admin")')
      await page.waitForFunction(() => document.querySelector('#install-heading')?.closest('section')?.textContent?.includes('installed') || document.querySelector('#install-heading')?.closest('section')?.textContent?.includes('مثبّت'), null, { timeout: 8000 }).catch(() => {})
      const calls = await page.evaluate(() => window.__promptCalls)
      is(calls === 1, 'pressing the button calls the browser prompt exactly once', String(calls))
      const after = await cardText(page)
      is(after !== null && /is installed|مثبّت/.test(after), 'after "accepted" the card says the app is installed', String(after).slice(0, 120))
      is((await installButton(page)) === null, 'the install button is gone once installed')
    }
    await ctx.close()
  }

  // ---------------------------------------------------------------- IPHONE, Safari never fires the event
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, locale: 'en-US' })
    await signIn(ctx)
    const page = await ctx.newPage()
    await openSettings(page)
    const text = await cardText(page)
    is(text !== null && /Add to Home Screen|إضافة إلى الشاشة الرئيسية/.test(text) && /Share|المشاركة/.test(text), 'on an iPhone the card gives the Share, Add to Home Screen steps', String(text).slice(0, 120))
    is((await installButton(page)) === null, 'on an iPhone there is no install button (Safari never offers one)')
    await ctx.close()
  }

  // ---------------------------------------------------------------- INSTALLED, running from the home screen
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' })
    await ctx.addInitScript(FAKE_STANDALONE)
    await ctx.addInitScript(FAKE_PROMPT)
    await signIn(ctx)
    const page = await ctx.newPage()
    await openSettings(page)
    const text = await cardText(page)
    is(text !== null && /The app is installed|التطبيق مثبّت/.test(text), 'an app already running from the home screen gets the one "installed" line', String(text).slice(0, 120))
    is((await installButton(page)) === null, 'an installed app shows no install button, even when the browser offers one')
    await ctx.close()
  }

  // the file the suite reads is the one the build ships
  const shipped = readFileSync(new URL('../public/backends-apple-touch-icon.png', import.meta.url))
  is(shipped.readUInt32BE(16) === 180 && shipped[25] === 2, 'public/backends-apple-touch-icon.png is the 180 x 180 RGB file the build copies')
} finally {
  await browser.close()
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
