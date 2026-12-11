// ADMIN APPLE SIGN-IN 1212 (owner, 2026-12-11: "make apple login admin"): the read-only Apple card opened from the Settings header.
//
//   npm run test:admin-apple     (rig-free: /api/admin.php?r=apple_status is answered by the test; the REAL public/sporta-admin-brands.js
//                                 is on the page, with the fixture admin's base styles and screen markup)
//
// Asserted, in a real browser (English and Arabic, 390 and 1280 px):
//   - one "Apple sign-in" button in the Settings header (Arabic name in Arabic), none on the Catalogue screen;
//   - a complete setup reads "On" with three "Yes" rows, the return address and the count of Apple customers;
//   - a partial setup (the state secret too short) reads "Off" and names the missing row; nothing set reads "Off" with three "Missing";
//   - a failed read is said as a status, not guessed; Copy puts the exact return address on the clipboard; Escape closes and returns focus;
//   - READ ONLY: the only admin request is GET r=apple_status, nothing is sent to another host, no page error, no sideways scroll;
//   - MUTATIONS: the switch read as the on/off state, a secret row always "Yes", a Copy button that copies nothing: each must fail a check.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PAGE_CSS, FIXTURE_JS } from './fixtures/admin-products.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BRANDS_JS = readFileSync(join(ROOT, 'public/sporta-admin-brands.js'), 'utf8')
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
let pass = 0
let fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)
setTimeout(() => { console.log('FAIL watchdog: the suite did not finish in 15 minutes'); process.exit(1) }, 15 * 60 * 1000).unref()

const ORIGIN = 'https://sporta.test'
const RETURN = 'https://www.sporta.com.kw/api/apple-auth.php'
const SETTINGS = '<section class="admin-page"><div class="admin-page-layout"><header class="admin-page-header"><h1 class="text-2xl font-bold text-slate-900">Settings</h1></header><div class="p-4">Settings body</div></div></section>'
const SCREENS = {
  settings: SETTINGS,
  settingsAr: SETTINGS.replace('>Settings<', '>الإعدادات<'),
  catalogue: '<section class="admin-page"><div class="admin-page-layout"><header class="admin-page-header"><h1 class="text-2xl font-bold text-slate-900">Catalogue</h1></header><div class="p-4">Catalogue body</div></div></section>'
}
const CSP = "default-src 'self'; base-uri 'self'; object-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'"
const pageHtml = (screen, ar) => `<!doctype html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}" data-theme="light" style="color-scheme:light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sporta admin</title><style>${PAGE_CSS}</style></head><body><div id="root">${SCREENS[screen]}</div><script src="/fixture.js"></script><script src="/sporta-admin-brands.js"></script></body></html>`

const COMPLETE = { enabled: true, switch_on: true, services_id_set: true, state_secret_set: true, keys_source: 'apple', return_url: RETURN, linked_customers: 3 }
const PARTIAL = { enabled: false, switch_on: true, services_id_set: true, state_secret_set: false, keys_source: 'apple', return_url: RETURN, linked_customers: 0 }
const NOTHING = { enabled: false, switch_on: false, services_id_set: false, state_secret_set: false, keys_source: 'apple', return_url: RETURN, linked_customers: 0 }

// One fake shop. `apple` is what the status route answers; `status` = 500 makes it fail.
function makeAdmin({ apple = COMPLETE, status = 200, js = null } = {}) {
  const st = { adminCalls: [], offHost: [], posts: [] }
  async function handle(route) {
    const req = route.request()
    const u = new URL(req.url())
    if (u.origin !== ORIGIN) { st.offHost.push(req.url()); return route.abort() }
    const send = (code, body, type = 'text/html; charset=utf-8', headers = {}) => route.fulfill({ status: code, body, headers: { 'content-type': type, ...headers } })
    if (u.pathname === '/api/admin.php') {
      const r = u.searchParams.get('r') || ''
      st.adminCalls.push(req.method() + ' ' + r)
      if (req.method() !== 'GET') { st.posts.push(req.method() + ' ' + r); return send(405, '{"error":"method"}', 'application/json') }
      if (r === 'apple_status') return status === 200 ? send(200, JSON.stringify(apple), 'application/json') : send(status, '{"error":"boom"}', 'application/json')
      return send(404, '{"error":"not_found"}', 'application/json')
    }
    if (u.pathname === '/fixture.js') return send(200, FIXTURE_JS, 'text/javascript')
    if (u.pathname === '/sporta-admin-brands.js') return send(200, js || BRANDS_JS, 'text/javascript')
    if (u.pathname === '/favicon.ico') return route.fulfill({ status: 204, body: '' })
    if (req.resourceType() === 'fetch') return send(404, 'no')
    return send(200, pageHtml(u.searchParams.get('screen') || 'settings', u.searchParams.get('ar') === '1'), 'text/html; charset=utf-8', { 'content-security-policy': CSP })
  }
  return { st, handle }
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

// The page's facts, read in the page: the button, the dialog, the rows and the status line.
const FACTS = () => {
  const btns = [...document.querySelectorAll('[data-sporta-apple-open]')]
  const dlg = document.querySelector('#sporta-apple-admin [role="dialog"]')
  const rows = dlg ? [...dlg.querySelectorAll('.saa-li')].map((li) => ({ label: li.firstElementChild ? li.firstElementChild.textContent : '', badge: li.lastElementChild ? li.lastElementChild.textContent : '' })) : []
  const copy = dlg ? [...dlg.querySelectorAll('.saa-box button')][0] : null
  const sum = dlg ? dlg.querySelector('.saa-sum') : null
  return {
    buttons: btns.length,
    buttonText: btns[0] ? btns[0].textContent : null,
    inHeader: !!btns[0] && !!btns[0].closest('.admin-page-header'),
    dialog: !!dlg,
    dialogRole: dlg ? dlg.getAttribute('role') : null,
    modal: dlg ? dlg.getAttribute('aria-modal') : null,
    title: dlg && dlg.querySelector('.saa-title') ? dlg.querySelector('.saa-title').textContent : null,
    summary: sum ? sum.textContent : null,
    rows,
    url: dlg && dlg.querySelector('.saa-url') ? dlg.querySelector('.saa-url').textContent : null,
    urlDir: dlg && dlg.querySelector('.saa-url') ? dlg.querySelector('.saa-url').getAttribute('dir') : null,
    linked: dlg ? [...dlg.querySelectorAll('.saa-note')].map((n) => n.textContent).find((t) => /^\d+ customers have signed in with Apple\.$/.test(t) || t === 'No customer has signed in with Apple yet.') || null : null,
    errorLine: dlg ? [...dlg.querySelectorAll('.saa-note')].map((n) => n.textContent).find((t) => /Could not read|تعذّر قراءة/.test(t)) || null : null,
    copyText: copy ? copy.textContent : null,
    copyStatus: dlg && dlg.querySelector('.saa-box [role="status"]') ? dlg.querySelector('.saa-box [role="status"]').textContent : null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    focusIsButton: document.activeElement ? document.activeElement.hasAttribute('data-sporta-apple-open') : false
  }
}

async function open({ screen = 'settings', ar = false, apple = COMPLETE, status = 200, js = null, w = 1280, h = 900, act = null } = {}) {
  const admin = makeAdmin({ apple, status, js })
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500, serviceWorkers: 'block' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN }).catch(() => {})
  const pg = await ctx.newPage()
  const errors = []
  pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()) })
  await pg.route('**/*', admin.handle)
  try {
    await pg.goto(`${ORIGIN}/backends?screen=${screen}${ar ? '&ar=1' : ''}`, { waitUntil: 'domcontentloaded' })
    await pg.waitForFunction(() => !!document.querySelector('[data-sporta-apple-open]') || document.querySelectorAll('.admin-page h1').length > 0, null, { timeout: 15000 }).catch(() => {})
    await pg.waitForTimeout(1500)
    if (act) await act(pg)
    const facts = await pg.evaluate(FACTS)
    // read while the page is still open: the context is closed when this returns
    const clip = await pg.evaluate(() => navigator.clipboard.readText()).catch(() => null)
    return { facts, admin: admin.st, errors, clip }
  } finally {
    await ctx.close().catch(() => {})
  }
}

// The button opens the dialog: a real click, then the status read settles.
async function openDialog(pg) {
  await pg.click('[data-sporta-apple-open]')
  await pg.waitForFunction(() => {
    const d = document.querySelector('#sporta-apple-admin [role="dialog"]')
    return !!d && !/Reading|جارٍ قراءة/.test(d.textContent)
  }, null, { timeout: 15000 }).catch(() => {})
  await pg.waitForTimeout(200)
}

// ----------------------------------------------------------------------------------------------------------- the button
head('the button: in the Settings header, English and Arabic, not on other screens')
{
  const r = await open({ screen: 'settings' })
  is(r.facts.buttons === 1, 'one "Apple sign-in" button on the Settings screen', 'count ' + r.facts.buttons)
  is(r.facts.buttonText === 'Apple sign-in' && r.facts.inHeader, 'the button reads "Apple sign-in" inside the page header', r.facts.buttonText)
  is(r.errors.length === 0, 'no page error on Settings', r.errors.join(' | '))
  const ar = await open({ screen: 'settingsAr', ar: true })
  is(ar.facts.buttonText === 'تسجيل الدخول بـ Apple', 'the Arabic Settings screen names it in Arabic', ar.facts.buttonText)
  const cat = await open({ screen: 'catalogue' })
  is(cat.facts.buttons === 0, 'no button on the Catalogue screen', 'count ' + cat.facts.buttons)
}

// ----------------------------------------------------------------------------------------------------------- complete setup
head('a complete setup reads On, with the return address and the customer count')
{
  const r = await open({ apple: COMPLETE, act: openDialog })
  is(r.facts.dialog && r.facts.dialogRole === 'dialog' && r.facts.modal === 'true', 'the dialog opens as a modal dialog', JSON.stringify({ d: r.facts.dialog, role: r.facts.dialogRole }))
  is(r.facts.title === 'Sign in with Apple', 'the dialog is titled "Sign in with Apple"', r.facts.title)
  is(r.facts.summary === 'On: customers can sign in with Apple.', 'the summary says On', r.facts.summary)
  is(r.facts.rows.length === 4 && r.facts.rows.slice(0, 3).every((x) => x.badge === 'Yes'), 'three rows read Yes (switch, Services ID, state secret)', JSON.stringify(r.facts.rows))
  is(r.facts.rows[3] && r.facts.rows[3].badge === 'Apple’s published keys', 'the key source is named', JSON.stringify(r.facts.rows[3]))
  is(r.facts.url === RETURN && r.facts.urlDir === 'ltr', 'the return address is shown left to right, exactly', r.facts.url)
  is(r.facts.linked === '3 customers have signed in with Apple.', 'the count of Apple customers is shown', r.facts.linked)
  is(r.admin.posts.length === 0 && r.admin.offHost.length === 0, 'READ ONLY: no POST, nothing to another host')
  is(r.admin.adminCalls.filter((c) => c === 'GET apple_status').length >= 1 && r.admin.adminCalls.every((c) => c.startsWith('GET ')),
    'the only admin request is GET r=apple_status', JSON.stringify(r.admin.adminCalls))
  is(r.errors.length === 0, 'no page error with the dialog open', r.errors.join(' | '))
}

// ----------------------------------------------------------------------------------------------------------- partial and nothing
head('a partial setup reads Off and names the missing row; nothing set reads Off with three Missing')
{
  const p = await open({ apple: PARTIAL, act: openDialog })
  is(p.facts.summary === 'Off: the Apple button does not show in the shop.', 'a short state secret keeps it Off', p.facts.summary)
  is(JSON.stringify(p.facts.rows.slice(0, 3).map((x) => x.badge)) === JSON.stringify(['Yes', 'Yes', 'Missing']), 'the state secret row alone reads Missing', JSON.stringify(p.facts.rows))
  const n = await open({ apple: NOTHING, act: openDialog })
  is(JSON.stringify(n.facts.rows.slice(0, 3).map((x) => x.badge)) === JSON.stringify(['Missing', 'Missing', 'Missing']), 'nothing set: three Missing', JSON.stringify(n.facts.rows))
  is(n.facts.linked === 'No customer has signed in with Apple yet.', 'no Apple customers: said plainly', n.facts.linked)
}

// ----------------------------------------------------------------------------------------------------------- failure, copy, escape, arabic, width
head('a failed read is a status; Copy copies the address; Escape closes; Arabic; 390 px')
{
  const f = await open({ status: 500, act: openDialog })
  is(f.facts.errorLine === 'Could not read the Apple status (HTTP 500).', 'a failed read says so, with the code', f.facts.errorLine)
  is(f.facts.summary === null, 'nothing is guessed when the read fails')
  const c = await open({ apple: COMPLETE, act: async (pg) => { await openDialog(pg); await pg.click('#sporta-apple-admin .saa-box button'); await pg.waitForTimeout(300) } })
  is(c.facts.copyStatus === 'Copied', 'Copy says Copied', c.facts.copyStatus)
  is(c.clip === RETURN, 'the clipboard holds the exact return address', String(c.clip))
  const e = await open({ apple: COMPLETE, act: async (pg) => { await openDialog(pg); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200) } })
  is(!e.facts.dialog, 'Escape closes the dialog')
  is(e.facts.focusIsButton, 'focus goes back to the button that opened it')
  const a = await open({ screen: 'settingsAr', ar: true, apple: COMPLETE, act: openDialog })
  is(a.facts.summary === 'مفعّل: يمكن للزبائن تسجيل الدخول بـ Apple.', 'the Arabic dialog reads in Arabic', a.facts.summary)
  const m = await open({ apple: COMPLETE, w: 390, h: 844, act: openDialog })
  is(m.facts.overflow <= 0, 'no sideways scroll at 390 px with the dialog open', 'overflow ' + m.facts.overflow)
  is(m.errors.length === 0, 'no page error at 390 px', m.errors.join(' | '))
}

// ----------------------------------------------------------------------------------------------------------- mutations
head('MUTATIONS: each rule cut in a copy must turn a check red')
const CUT = [
  { name: 'the switch read as the on/off state', from: 'var on = d.enabled === true', to: 'var on = d.switch_on === true', scen: PARTIAL, red: (f) => f.summary !== 'Off: the Apple button does not show in the shop.' },
  { name: 'the state secret row always Yes', from: "item(t.sec, d.state_secret_set === true, t)", to: 'item(t.sec, true, t)', scen: PARTIAL, red: (f) => f.rows[2] && f.rows[2].badge !== 'Missing' },
  { name: 'Copy copies nothing', from: 'copy(d.return_url || \'\', msg, t)', to: "copy('', msg, t)", scen: COMPLETE, copy: true, red: (f, clip) => clip !== RETURN }
]
for (const c of CUT) {
  const cut = BRANDS_JS.split(c.from)
  if (cut.length !== 2) { is(false, `MUTANT ${c.name}: the cut text occurs exactly once in the file`, `found ${cut.length - 1} times`); continue }
  const js = BRANDS_JS.replace(c.from, c.to)
  const r = await open({ apple: c.scen, js, act: async (pg) => {
    await openDialog(pg)
    if (c.copy) { await pg.click('#sporta-apple-admin .saa-box button'); await pg.waitForTimeout(300) }
  } })
  is(c.red(r.facts, r.clip), `MUTANT ${c.name}: a check goes red with the rule cut`, JSON.stringify({ summary: r.facts.summary, rows: r.facts.rows.slice(0, 3).map((x) => x.badge), clip: r.clip }))
}

await browser.close()
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
