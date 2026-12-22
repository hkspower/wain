#!/usr/bin/env node
// THE LIVE REGISTER PAGE (/account = public/sporta-account.html and its one script). Files are served from public/ and
// /api/customer.php is a fake, so no rig is needed and nothing is registered anywhere.
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'

const ORIGIN = 'https://sporta.test'
const html = readFileSync('public/sporta-account.html', 'utf8')
const jsName = html.match(/\/assets\/(sporta-account-[0-9a-f]{10}\.js)/)?.[1]
const js = readFileSync('public/assets/' + jsName, 'utf8')
let ok = 0, fail = 0
const is = (c, name, detail = '') => { if (c) { ok++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail) } }
const TYPES = { html: 'text/html', js: 'text/javascript', webp: 'image/webp', woff2: 'font/woff2', png: 'image/png' }

const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})

/** Opens the page. `api` answers a route name with [status, body]; `edit` breaks a rule on purpose. */
async function open({ lang = 'en', width = 390, api = {}, edit = {} } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 844 } })
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.pathname === '/api/customer.php') {
      const r = u.searchParams.get('r')
      const [status, body] = typeof api[r] === 'function' ? api[r]() : api[r] || [200, null]
      return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    }
    if (u.pathname === '/account') return route.fulfill({ contentType: 'text/html', body: (edit.html || ((s) => s))(html) })
    if (u.pathname === '/assets/' + jsName) return route.fulfill({ contentType: 'text/javascript', body: (edit.js || ((s) => s))(js) })
    const f = 'public' + u.pathname
    return existsSync(f) ? route.fulfill({ contentType: TYPES[f.split('.').pop()] || 'text/plain', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(ORIGIN + '/account?lang=' + lang, { waitUntil: 'networkidle' })
  return page
}
const register = async (page) => {
  await page.fill('#acc-name', 'Noura Test'); await page.fill('#acc-email', 'noura@example.com'); await page.fill('#acc-password', 'a long enough password')
  await page.click('#acc-root button[type=submit]')
  await page.waitForFunction(() => !document.querySelector('fieldset[disabled]') && !document.querySelector('[role=status]')?.textContent.includes('Loading'))
}
const h1 = (page) => page.textContent('h1')
const alert = async (page) => (await page.locator('[role=alert]').allTextContents()).join(' ')
const USER = { name: 'Noura Test', email: 'noura@example.com', phone: '', email_verified: false }
const NEW = () => { let calls = 0; return { me: () => [200, calls++ ? USER : null], register: [201, USER], orders: [200, { orders: [], page: 1, has_more: false }] } }
const EXISTING = { me: [200, null], register: [201, USER], orders: [401, { error: 'not_authenticated' }] }

is(createHash('sha256').update(js).digest('hex').startsWith(jsName.slice(15, 25)), 'the script is named after its content (it is cached for a year)', jsName)

let p = await open({ api: NEW() })
await register(p)
is((await h1(p)) === 'Welcome, Noura Test' && (await alert(p)) === '', 'a new account lands on its dashboard', await h1(p))
is(p.errors.length === 0, 'with no page error', p.errors.join())
await p.close()

for (const [lang, title, words] of [['en', 'Sign in', /may already have an account/], ['ar', 'تسجيل الدخول', /قد يكون لديك حساب/]]) {
  p = await open({ lang, api: EXISTING })
  await register(p)
  is((await h1(p)) === title && words.test(await alert(p)), `${lang}: an address that has an account is told to sign in`, (await h1(p)) + ' | ' + (await alert(p)))
  is((await p.inputValue('#acc-email')) === 'noura@example.com' && (await p.inputValue('#acc-password')) === '', `${lang}: the address is kept and the password is not`)
  await p.close()
}

// the account check fails after the register answered: nothing may show as signed in
{
  let k = 0
  p = await open({ api: { me: () => [k++ ? 500 : 200, k === 1 ? null : USER], register: [201, USER], orders: [200, { orders: [], page: 1, has_more: false }] } })
  await register(p)
  is((await h1(p)) === 'Sign in' && /may already have/.test(await alert(p)), 'a failed account check after registering is not shown as signed in', (await h1(p)) + ' | ' + (await alert(p)))
  await p.close()
}
for (const [lang, seconds, want] of [['en', 900, 'in 15 minutes.'], ['en', 40, 'in 1 minute.'], ['en', 3600, 'in 60 minutes.'], ['en', 7000, 'in 2 hours.'],
  ['ar', 900, 'بعد ١٥ دقيقة.'], ['ar', 100, 'بعد دقيقتين.'], ['ar', 300, 'بعد ٥ دقائق.'], ['ar', 7000, 'بعد ساعتين.'], ['en', 0, 'wait a while']]) {
  p = await open({ lang, api: { register: [429, { error: 'too_many_attempts', retry_after: seconds }] } })
  await register(p)
  is((await alert(p)).includes(want), `${lang}: a wait of ${seconds}s reads "${want}"`, await alert(p))
  await p.close()
}

/** Every control outside a sentence, smaller than 44px. */
const small = (page) => page.evaluate(() => [...document.querySelectorAll('a, button, input')].filter((e) => e.getClientRects().length && !e.closest('.terms'))
  .map((e) => [e.getBoundingClientRect(), (e.textContent || e.id).trim().slice(0, 24)]).filter(([b]) => b.height < 43.5 || b.width < 43.5)
  .map(([b, n]) => `${n} ${Math.round(b.width)}x${Math.round(b.height)}`))
const ORDER = { track_id: 'SP1TEST', amount: '9.000', payment_status: 'pending', payment_method: 'cod', fulfilment_status: 'packed', created_at: '2026-12-01 10:00:00', items: [] }
for (const lang of ['ar', 'en']) for (const width of [320, 390, 1280]) {
  p = await open({ lang, width })
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  let bad = await small(p)
  is(bad.length === 0 && (await wide()) <= 0, `${lang} ${width}: register controls are 44px and nothing scrolls sideways`, bad.join(', '))
  await p.locator('.switch button').click()
  bad = await small(p)
  is(bad.length === 0, `${lang} ${width}: sign-in controls are 44px`, bad.join(', '))
  await p.close()
  p = await open({ lang, width, api: { me: [200, USER], orders: [200, { orders: [ORDER], page: 1, has_more: false }] } })
  bad = await small(p)
  is(bad.length === 0 && (await wide()) <= 0, `${lang} ${width}: dashboard controls are 44px`, bad.join(', '))
  await p.close()
}

// each rule cut in turn must be noticed
const cut = (s, a, b) => { if (!s.includes(a)) throw new Error('mutant does not apply: ' + a); return s.replace(a, b) }
// a DIFFERENT account answers `me` after the register: never shown as ours, and a failed check never shows as signed in
const OTHER = { name: 'Other Person', email: 'other@example.com', phone: '', email_verified: false }
const LATE = (answer) => { let c = 0; return { me: () => (c++ ? answer : [200, null]), register: [201, USER], orders: [200, { orders: [], page: 1, has_more: false }] } }
const SIGNED_AS_NOURA = 'Welcome, Noura Test'
p = await open({ api: LATE([200, OTHER]) })
await register(p)
is((await h1(p)) === 'Sign in', 'a different account answering is not shown as the one that was typed', await h1(p))
await p.close()
p = await open({ api: LATE([200, OTHER]), edit: { js: (s) => cut(s, 'isUser(me) && String(me.email).toLowerCase() === String(u.email).toLowerCase() ? me : null', 'isUser(me) ? me : null') } })
await register(p)
is((await h1(p)) === SIGNED_AS_NOURA, 'MUTANT matching only "a user" shows a different account as the typed one')
await p.close()
p = await open({ api: LATE([500, { error: 'unavailable' }]), edit: { js: (s) => cut(s, 'function () { return null; }).then(function (me) {', 'function () { return u; }).then(function (me) {') } })
await register(p)
is((await h1(p)) === SIGNED_AS_NOURA, 'MUTANT that treats a failed check as signed in shows the signed-in look')
await p.close()
await browser.close()
console.log(`\n${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
