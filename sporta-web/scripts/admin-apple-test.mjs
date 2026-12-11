// ADMIN APPLE SIGN-IN 1212 (owner, 2026-12-11: "make apple login admin"; then "yes" to editable settings): the Apple card opened from the
// Settings header, read-only status and a form to save the owner's values.
//
//   npm run test:admin-apple     (rig-free: /api/admin.php is answered by the test; the REAL public/sporta-admin-brands.js is on the page,
//                                 with the fixture admin's base styles and screen markup)
//
// Asserted, in a real browser (English and Arabic, 390 and 1280 px):
//   - one "Apple sign-in" button in the Settings header (Arabic name in Arabic), none on the Catalogue screen;
//   - a complete setup reads "On" with three "Yes" rows, the return address and the count of Apple customers;
//   - a partial setup (the state secret too short) reads "Off" and names the missing row; nothing set reads "Off" with three "Missing";
//   - the form shows the saved Services ID and switch, the secret field is a password that is never filled from the server, and it
//     says whether a secret is set;
//   - a save sends ONE POST with the admin's headers and the form's values (a blank secret is sent blank: keep the current one); on
//     success the secret field is emptied and the status card is read again; a refusal (422) is said in words; a failed read is a status;
//   - Copy puts the exact return address on the clipboard; Escape closes and returns focus;
//   - READ ONLY until the person saves: the only requests are GET r=apple_status and GET r=apple_settings, and one POST r=apple_settings_save
//     after the save button; nothing goes to another host; no page error; no sideways scroll;
//   - MUTATIONS: the switch read as the on/off state, a secret row always "Yes", a Copy button that copies nothing, a blank secret sent as a
//     value, the secret field not emptied after a save: each must fail a check.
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

// The status card's answers (apple_status) and the form's answers (apple_settings). The secret never appears in either.
const COMPLETE = { enabled: true, switch_on: true, services_id_set: true, state_secret_set: true, keys_source: 'apple', return_url: RETURN, linked_customers: 3 }
const PARTIAL = { enabled: false, switch_on: true, services_id_set: true, state_secret_set: false, keys_source: 'apple', return_url: RETURN, linked_customers: 0 }
const NOTHING = { enabled: false, switch_on: false, services_id_set: false, state_secret_set: false, keys_source: 'apple', return_url: RETURN, linked_customers: 0 }
const settingsFor = (a) => ({ enabled: a.switch_on, services_id: a.services_id_set ? 'com.sporta.signin' : '', secret_set: a.state_secret_set, source: 'admin', return_url: RETURN })

// One fake shop. `apple` is the status answer; `status` = 500 makes the status read fail; `saveReply` is what a save answers
// ({ error: token } for a refusal, or { view } for success).
function makeAdmin({ apple = COMPLETE, status = 200, js = null, saveReply = null } = {}) {
  const st = { adminCalls: [], offHost: [], posts: [], saves: [] }
  const settings = settingsFor(apple)
  async function handle(route) {
    const req = route.request()
    const u = new URL(req.url())
    if (u.origin !== ORIGIN) { st.offHost.push(req.url()); return route.abort() }
    const send = (code, body, type = 'text/html; charset=utf-8', headers = {}) => route.fulfill({ status: code, body, headers: { 'content-type': type, ...headers } })
    if (u.pathname === '/api/admin.php') {
      const r = u.searchParams.get('r') || ''
      st.adminCalls.push(req.method() + ' ' + r)
      if (req.method() === 'POST' && r === 'apple_settings_save') {
        const h = req.headers()
        let body = null
        try { body = JSON.parse(req.postData() || 'null') } catch (e) { body = 'unparsed' }
        st.saves.push({ body, contentType: h['content-type'] || '', adminHeader: h['x-sporta-admin'] || '' })
        if (saveReply && saveReply.error) return send(422, JSON.stringify({ error: saveReply.error }), 'application/json')
        const view = saveReply && saveReply.view ? saveReply.view : { ...settings, enabled: body && body.enabled === true, services_id: body && body.services_id ? body.services_id : '', secret_set: true }
        return send(200, JSON.stringify(view), 'application/json')
      }
      if (req.method() !== 'GET') { st.posts.push(req.method() + ' ' + r); return send(405, '{"error":"method"}', 'application/json') }
      if (r === 'apple_status') return status === 200 ? send(200, JSON.stringify(apple), 'application/json') : send(status, '{"error":"boom"}', 'application/json')
      if (r === 'apple_settings') return send(200, JSON.stringify(settings), 'application/json')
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

// The page's facts, read in the page: the button, the dialog, the rows, the status line and the form.
const FACTS = () => {
  const btns = [...document.querySelectorAll('[data-sporta-apple-open]')]
  const dlg = document.querySelector('#sporta-apple-admin [role="dialog"]')
  const rows = dlg ? [...dlg.querySelectorAll('.saa-li')].map((li) => ({ label: li.firstElementChild ? li.firstElementChild.textContent : '', badge: li.lastElementChild ? li.lastElementChild.textContent : '' })) : []
  const copy = dlg ? [...dlg.querySelectorAll('.saa-box button')][0] : null
  const sum = dlg ? dlg.querySelector('.saa-sum') : null
  const form = dlg ? dlg.querySelector('form.saa-form') : null
  const q = (sel) => (form ? form.querySelector(sel) : null)
  const sw = q('input[type="checkbox"]'), svc = q('input[type="text"]'), sec = q('input[type="password"]')
  const hint = q('#sporta-apple-admin-sec-hint')
  const save = q('button[type="submit"]')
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
    focusIsButton: document.activeElement ? document.activeElement.hasAttribute('data-sporta-apple-open') : false,
    form: !!form,
    swChecked: sw ? sw.checked : null,
    svcValue: svc ? svc.value : null,
    secType: sec ? sec.type : null,
    secValue: sec ? sec.value : null,
    secHint: hint ? hint.textContent : null,
    saveText: save ? save.textContent : null,
    formMsg: q('[role="status"]') ? q('[role="status"]').textContent : null,
    formErr: q('[role="alert"]') ? q('[role="alert"]').textContent : null
  }
}

async function open({ screen = 'settings', ar = false, apple = COMPLETE, status = 200, js = null, saveReply = null, w = 1280, h = 900, act = null } = {}) {
  const admin = makeAdmin({ apple, status, js, saveReply })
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

// The button opens the dialog: a real click, then the status and the settings read settle (the form is built after them).
async function openDialog(pg) {
  await pg.click('[data-sporta-apple-open]')
  await pg.waitForFunction(() => {
    const d = document.querySelector('#sporta-apple-admin [role="dialog"]')
    return !!d && !/Reading|جارٍ قراءة/.test(d.textContent) && !!d.querySelector('form.saa-form')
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
  is(r.admin.posts.length === 0 && r.admin.saves.length === 0 && r.admin.offHost.length === 0, 'READ ONLY until a save: no POST, nothing to another host')
  is(r.admin.adminCalls.every((c) => c.startsWith('GET ')) && r.admin.adminCalls.includes('GET apple_status') && r.admin.adminCalls.includes('GET apple_settings'),
    'the reads are GET r=apple_status and GET r=apple_settings', JSON.stringify(r.admin.adminCalls))
  is(r.errors.length === 0, 'no page error with the dialog open', r.errors.join(' | '))
}

// ----------------------------------------------------------------------------------------------------------- the form
head('the form: the saved values, the password field, and what it says about the secret')
{
  const c = await open({ apple: COMPLETE, act: openDialog })
  is(c.facts.form && c.facts.swChecked === true && c.facts.svcValue === 'com.sporta.signin', 'the form shows the saved switch and Services ID', JSON.stringify({ sw: c.facts.swChecked, svc: c.facts.svcValue }))
  is(c.facts.secType === 'password' && c.facts.secValue === '', 'the secret field is an empty password box: the server never fills it in', JSON.stringify({ t: c.facts.secType, v: c.facts.secValue }))
  is(c.facts.secHint === 'A secret is set. At least 32 characters, no spaces. Leave it blank to keep the current one.', 'the hint says a secret is set', c.facts.secHint)
  is(c.facts.saveText === 'Save', 'the save button reads "Save"', c.facts.saveText)
  const n = await open({ apple: NOTHING, act: openDialog })
  is(n.facts.swChecked === false && n.facts.svcValue === '', 'nothing saved: the switch is off and the Services ID is empty')
  is(n.facts.secHint === 'No secret yet. At least 32 characters, no spaces. Leave it blank to keep the current one.', 'the hint says no secret is set yet', n.facts.secHint)
}

// ----------------------------------------------------------------------------------------------------------- save
head('a save sends one POST with the admin headers; the secret field empties; the card is read again')
{
  const SECRET = 'n'.repeat(40)
  const s = await open({ apple: NOTHING, act: async (pg) => {
    await openDialog(pg)
    await pg.fill('#sporta-apple-admin-svc', 'com.new.id')
    await pg.check('#sporta-apple-admin-sw')
    await pg.fill('#sporta-apple-admin-sec', SECRET)
    await pg.click('#sporta-apple-admin form.saa-form button[type="submit"]')
    await pg.waitForFunction(() => /Saved/.test((document.querySelector('#sporta-apple-admin form.saa-form [role="status"]') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {})
    await pg.waitForTimeout(300)
  } })
  is(s.admin.saves.length === 1, 'one save is one POST', 'saves ' + s.admin.saves.length)
  const sv = s.admin.saves[0] || {}
  is(JSON.stringify(sv.body) === JSON.stringify({ enabled: true, services_id: 'com.new.id', state_secret: SECRET }), 'the POST carries the form values exactly', JSON.stringify(sv.body))
  is(sv.contentType === 'application/json' && sv.adminHeader === '1', 'the POST carries the JSON type and the admin header', JSON.stringify(sv))
  is(s.facts.secValue === '', 'the secret field is emptied after a save')
  is(s.facts.formMsg === 'Saved. The shop uses these values now.', 'the form says it was saved', s.facts.formMsg)
  is(s.admin.adminCalls.filter((c) => c === 'GET apple_status').length >= 2, 'the status card is read again after a save', JSON.stringify(s.admin.adminCalls))
  is(s.errors.length === 0, 'no page error during a save', s.errors.join(' | '))
  const blank = await open({ apple: COMPLETE, act: async (pg) => {
    await openDialog(pg)
    await pg.click('#sporta-apple-admin form.saa-form button[type="submit"]')
    await pg.waitForTimeout(600)
  } })
  is(blank.admin.saves.length === 1 && blank.admin.saves[0].body.state_secret === '', 'a blank secret is sent blank: the current one is kept', JSON.stringify(blank.admin.saves))
}

// ----------------------------------------------------------------------------------------------------------- refusals and failures
head('a refusal is said in words; a failed read is a status; Copy; Escape; Arabic; 390 px')
{
  const inc = await open({ apple: NOTHING, saveReply: { error: 'incomplete' }, act: async (pg) => {
    await openDialog(pg)
    await pg.check('#sporta-apple-admin-sw')
    await pg.click('#sporta-apple-admin form.saa-form button[type="submit"]')
    await pg.waitForTimeout(600)
  } })
  is(inc.facts.formErr === 'To switch it on, a Services ID and a state secret of 32 characters or more must be set.', 'an incomplete setup is refused in words', inc.facts.formErr)
  const svcBad = await open({ apple: NOTHING, saveReply: { error: 'bad_services_id' }, act: async (pg) => {
    await openDialog(pg)
    await pg.fill('#sporta-apple-admin-svc', 'bad id')
    await pg.click('#sporta-apple-admin form.saa-form button[type="submit"]')
    await pg.waitForTimeout(600)
  } })
  is(svcBad.facts.formErr && svcBad.facts.formErr.startsWith('The Services ID looks wrong'), 'a bad Services ID is refused in words', svcBad.facts.formErr)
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
  is(a.facts.saveText === 'حفظ', 'the Arabic save button reads in Arabic', a.facts.saveText)
  const m = await open({ apple: COMPLETE, w: 390, h: 844, act: openDialog })
  is(m.facts.overflow <= 0, 'no sideways scroll at 390 px with the form open', 'overflow ' + m.facts.overflow)
  is(m.errors.length === 0, 'no page error at 390 px', m.errors.join(' | '))
}

// ----------------------------------------------------------------------------------------------------------- partial
head('a partial setup reads Off and names the missing row; nothing set reads Off with three Missing')
{
  const p = await open({ apple: PARTIAL, act: openDialog })
  is(p.facts.summary === 'Off: the Apple button does not show in the shop.', 'a short state secret keeps it Off', p.facts.summary)
  is(JSON.stringify(p.facts.rows.slice(0, 3).map((x) => x.badge)) === JSON.stringify(['Yes', 'Yes', 'Missing']), 'the state secret row alone reads Missing', JSON.stringify(p.facts.rows))
  const n = await open({ apple: NOTHING, act: openDialog })
  is(JSON.stringify(n.facts.rows.slice(0, 3).map((x) => x.badge)) === JSON.stringify(['Missing', 'Missing', 'Missing']), 'nothing set: three Missing', JSON.stringify(n.facts.rows))
  is(n.facts.linked === 'No customer has signed in with Apple yet.', 'no Apple customers: said plainly', n.facts.linked)
}

// ----------------------------------------------------------------------------------------------------------- mutations
head('MUTATIONS: each rule cut in a copy must turn a check red')
const CUT = [
  { name: 'the switch read as the on/off state', from: 'var on = d.enabled === true', to: 'var on = d.switch_on === true', apple: PARTIAL, red: (f) => f.summary !== 'Off: the Apple button does not show in the shop.' },
  { name: 'the state secret row always Yes', from: 'item(t.sec, d.state_secret_set === true, t)', to: 'item(t.sec, true, t)', apple: PARTIAL, red: (f) => f.rows[2] && f.rows[2].badge !== 'Missing' },
  { name: 'Copy copies nothing', from: "copy(d.return_url || '', msg, t)", to: "copy('', msg, t)", apple: COMPLETE, copy: true, red: (f, clip) => clip !== RETURN },
  { name: 'a blank secret sent as a value', from: 'post({ enabled: sw.checked, services_id: svc.value, state_secret: sec.value })', to: "post({ enabled: sw.checked, services_id: svc.value, state_secret: sec.value || 'x' })", apple: COMPLETE, blankSave: true, red: (f, saves) => !saves || !saves[0] || saves[0].body.state_secret !== '' },
  { name: 'the secret field not emptied after a save', from: "          sec.value = ''\n          svc.value = res.body.services_id || ''", to: "          svc.value = res.body.services_id || ''", apple: NOTHING, saveNew: true, red: (f) => f.secValue !== '' }
]
for (const c of CUT) {
  const cut = BRANDS_JS.split(c.from)
  if (cut.length !== 2) { is(false, `MUTANT ${c.name}: the cut text occurs exactly once in the file`, `found ${cut.length - 1} times`); continue }
  const js = BRANDS_JS.replace(c.from, c.to)
  const r = await open({ apple: c.apple, js, act: async (pg) => {
    await openDialog(pg)
    if (c.copy) { await pg.click('#sporta-apple-admin .saa-box button'); await pg.waitForTimeout(300) }
    if (c.blankSave) { await pg.click('#sporta-apple-admin form.saa-form button[type="submit"]'); await pg.waitForTimeout(600) }
    if (c.saveNew) {
      await pg.fill('#sporta-apple-admin-svc', 'com.new.id')
      await pg.fill('#sporta-apple-admin-sec', 'n'.repeat(40))
      await pg.click('#sporta-apple-admin form.saa-form button[type="submit"]')
      await pg.waitForFunction(() => /Saved/.test((document.querySelector('#sporta-apple-admin form.saa-form [role="status"]') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {})
      await pg.waitForTimeout(300)
    }
  } })
  is(c.red(r.facts, r.clip, r.admin.saves), `MUTANT ${c.name}: a check goes red with the rule cut`, JSON.stringify({ summary: r.facts.summary, rows: r.facts.rows.slice(0, 3).map((x) => x.badge), clip: r.clip, secValue: r.facts.secValue }))
}

await browser.close()
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
