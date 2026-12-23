// The device passcode in the admin screens (src/admin/AdminApp.jsx and Settings.jsx), in a real browser against the
// sandbox router (dist + api): set it in Settings, sign out, come back, and unlock with the passcode.
//
//   npm run test:admin-passcode-ui      (needs the sandbox: `npm run sandbox`)
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8096'
const EMAIL = 'qa-admin@sporta.test'
const PASSWORD = 'correct-horse-battery-kw'
const PASSCODE = '482915'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  — ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 60 - t.length))}`)

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctx.newPage()
page.setDefaultTimeout(15000)

async function signInWithPassword() {
  await page.locator('#admin-email').fill(EMAIL)
  await page.locator('#admin-password').fill(PASSWORD)
  await page.getByRole('button', { name: /تسجيل الدخول/ }).click()
  await page.getByRole('button', { name: /الإعدادات/  }).first().waitFor()
}

// Start from a known account. A run that stops before the clean-up at the end leaves its passcode set, and then the Settings
// button reads "Change passcode", not "Set passcode" (that is what broke the next run). This is the reset admin-passcode-test.mjs
// makes (its lines 45-46), on the same account. It does NOT clear the shared rate_limit table: other jobs use it. The day
// ceiling for passcode attempts (20 claimed per account per day; this suite nets one per run) is the one thing left to watch.
const sql = (q) => execFileSync('mariadb', ['sporta', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim()
sql(`update admin_users set failed_attempts = 0, locked_until = null, passcode_hash = null, passcode_failed = 0, passcode_locked_until = null where email = '${EMAIL}'`)

head('sign in, then set the passcode in Settings')
await page.goto(`${BASE}/backends`, { waitUntil: 'networkidle' })
await page.locator('#admin-email').waitFor()
await signInWithPassword()
await page.getByRole('button', { name: /الإعدادات/  }).first().click()
await page.locator('#passcode-password').waitFor()
is(await page.locator('#passcode-heading').isVisible(), 'Settings shows the passcode section')
await page.locator('#passcode-password').fill(PASSWORD)
await page.locator('#passcode-new').fill(PASSCODE)
await page.getByRole('button', { name: 'Set passcode' }).click()
await page.getByText('Passcode saved.').waitFor()
is(true, 'the passcode is saved after the password is confirmed')

head('sign out, come back, unlock with the passcode')
await page.evaluate(() => fetch('/api/admin.php?r=logout', { method: 'POST', headers: { 'X-Sporta-Admin': '1' }, credentials: 'include' }))
await page.goto(`${BASE}/backends`, { waitUntil: 'networkidle' })
await page.locator('#admin-passcode').waitFor()
is(await page.locator('#admin-passcode').isVisible(), 'a known browser is asked for the passcode, not the password')
is(await page.locator('#admin-password').count() === 0, 'and the password box is not shown until asked for')

await page.locator('#admin-passcode').fill('000000')
await page.getByRole('button', { name: /فتح/  }).click()
// The sign-in is in Arabic (the default language; the same page has the Arabic unlock button above), so the message is the Arabic one
// (AdminApp.jsx, passcodeWrong.ar). The English text is never on this page.
await page.getByText('رمز المرور غير صحيح.').waitFor()
is(true, 'a wrong passcode says so')

await page.locator('#admin-passcode').fill(PASSCODE)
await page.getByRole('button', { name: /فتح/  }).click()
await page.getByRole('button', { name: /الإعدادات/  }).first().waitFor()
is(true, 'the right passcode opens the dashboard')

head('the password is still there')
await page.evaluate(() => fetch('/api/admin.php?r=logout', { method: 'POST', headers: { 'X-Sporta-Admin': '1' }, credentials: 'include' }))
await page.goto(`${BASE}/backends`, { waitUntil: 'networkidle' })
await page.locator('#admin-passcode').waitFor()
// Arabic, as on the sign-in page (AdminApp.jsx, usePasswordInstead.ar). The tanwin sits on the letter before the alef
// («بدلًا», the project's Arabic rule) since c6dad1371 (2026-12-22); this line still had «بدلاً» and the suite stopped
// here, six checks in, on 2026-12-23. The words are matched exactly, so a wrong spelling in the page would fail too.
await page.getByRole('button', { name: 'استخدم كلمة المرور بدلًا من ذلك', exact: true }).click()
await page.locator('#admin-password').waitFor()
is(await page.locator('#admin-password').isVisible(), 'Use my password instead shows the password sign-in')
// The address the passcode step was for is still in the box (it used to come back empty, and the owner had to type it again).
is(await page.locator('#admin-email').inputValue() === EMAIL, 'and the address is kept in its box')
await signInWithPassword()
is(true, 'the password still signs in')

head('an address this browser does not remember: the passcode is offered once it is typed')
// Leaving the address box asks the server, so the answer is waited for before the page is looked at.
const askedAboutPasscode = () => page.waitForResponse((r) => r.url().includes('r=passcode_status'))
const offer = page.getByRole('button', { name: 'الدخول برمز المرور' })
await page.evaluate(() => fetch('/api/admin.php?r=logout', { method: 'POST', headers: { 'X-Sporta-Admin': '1' }, credentials: 'include' }))
await page.evaluate(() => { try { localStorage.removeItem('sporta.admin.email') } catch { /* storage blocked */ } })
await page.goto(`${BASE}/backends`, { waitUntil: 'networkidle' })
await page.locator('#admin-email').waitFor()
is(await page.locator('#admin-passcode').count() === 0, 'with no remembered address the password form comes first')
let asked = askedAboutPasscode()
await page.locator('#admin-email').fill(EMAIL)
await page.locator('#admin-password').focus()
await asked
await offer.waitFor()
is(await offer.isVisible(), 'the typed address is offered the passcode on a browser that has signed in before')
await page.locator('#admin-email').fill(EMAIL + 'x')
await offer.waitFor({ state: 'detached' })
is(true, 'editing the address withdraws the offer')
asked = askedAboutPasscode()
await page.locator('#admin-email').fill(EMAIL)
await page.locator('#admin-password').focus()
await asked
await offer.waitFor()
await offer.click()
await page.locator('#admin-passcode').waitFor()
is(await page.locator('#admin-passcode').isVisible(), 'the offer opens the passcode step')
await page.locator('#admin-passcode').fill(PASSCODE)
await page.getByRole('button', { name: /فتح/  }).click()
await page.getByRole('button', { name: /الإعدادات/  }).first().waitFor()
is(true, 'the passcode from the offer opens the dashboard')

head('a browser without the device cookie gets no offer, not even for the right address')
await page.evaluate(() => fetch('/api/admin.php?r=logout', { method: 'POST', headers: { 'X-Sporta-Admin': '1' }, credentials: 'include' }))
await ctx.clearCookies()
await page.goto(`${BASE}/backends`, { waitUntil: 'networkidle' })
await page.locator('#admin-email').waitFor()
asked = askedAboutPasscode()
await page.locator('#admin-email').fill(EMAIL)
await page.locator('#admin-password').focus()
await asked
await page.waitForTimeout(300)
is(await offer.count() === 0, 'the right address from a new browser is not offered the passcode')
asked = askedAboutPasscode()
await page.locator('#admin-email').fill('nobody@sporta.test')
await page.locator('#admin-password').focus()
await asked
await page.waitForTimeout(300)
is(await offer.count() === 0, 'an address with no account is not offered the passcode either')
await signInWithPassword()
is(true, 'the password signs in from the new browser')

// clean up: the other suites expect no passcode
await page.getByRole('button', { name: /الإعدادات/  }).first().click()
await page.locator('#passcode-password').waitFor()
await page.locator('#passcode-password').fill(PASSWORD)
await page.getByRole('button', { name: 'Remove passcode' }).click()
await page.getByText('Passcode removed.').waitFor()

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
