// Read-only check of the live register page (/account). Every request that is not a GET is blocked, so nothing is
// registered, signed in or sent. Run on the VPS in the Playwright image; REF is the commit the files are compared with.
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'https://www.sporta.com.kw'
const RAW = 'https://raw.githubusercontent.com/hkspower/wain/' + process.env.REF + '/sporta-web/public/'
let bad = 0
const is = (c, name, detail = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, detail) }
const sha = async (u) => createHash('sha256').update(Buffer.from(await (await fetch(u)).arrayBuffer())).digest('hex').slice(0, 16)

for (const f of ['sporta-account.html', 'assets/sporta-account-6a2a53b169.js']) {
  const live = await sha(BASE + '/' + f)
  is(live === (await sha(RAW + f)), 'live ' + f + ' equals the repository', live)
}

const browser = await chromium.launch()
for (const [lang, width] of [['ar', 390], ['en', 390], ['ar', 1280]]) {
  const page = await browser.newPage({ viewport: { width, height: 844 } })
  await page.route('**/*', (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()))
  const errors = []
  const posts = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (q) => q.method() !== 'GET' && posts.push(q.url()))
  const res = await page.goto(BASE + '/account?lang=' + lang, { waitUntil: 'networkidle', timeout: 60000 })
  const at = '/account ' + lang + ' ' + width
  const seen = () => page.evaluate(() => ({
    h1: document.querySelector('h1')?.textContent || '',
    fields: [...document.querySelectorAll('#acc-root input')].map((i) => i.id),
    alerts: [...document.querySelectorAll('[role=alert]')].map((e) => e.textContent),
    wide: document.documentElement.scrollWidth - window.innerWidth,
    focus: document.activeElement?.id || '',
    logo: document.querySelector('header img')?.naturalWidth || 0,
  }))
  const first = await seen()
  is(res.status() === 200 && first.h1 !== '', at + ' renders', first.h1)
  is(first.fields.join() === 'acc-name,acc-email,acc-password', at + ' has the three fields', first.fields.join())
  is(first.alerts.length === 0, at + ' shows no error on arrival', first.alerts.join())
  is(first.wide <= 0, at + ' no sideways scroll', String(first.wide))
  is(first.logo > 0, at + ' shows the logo')
  await page.click('#acc-root button[type=submit]')
  const empty = await seen()
  is(empty.focus === 'acc-name' && posts.length === 0, at + ' an empty form is stopped in the page', empty.focus)
  is(errors.length === 0, at + ' no page error', errors.join(' | '))
  await page.close()
}
await browser.close()
console.log('LIVE_ACCOUNT_END failures=' + bad)
