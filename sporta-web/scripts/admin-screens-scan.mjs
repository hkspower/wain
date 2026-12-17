// READ-ONLY look at every /backends screen at a desktop and a phone width, on the local rig (BASE, default http://127.0.0.1:8096).
//
//   node scripts/admin-screens-scan.mjs
//   WIDTHS=390x844 ONLY=orders,stock node scripts/admin-screens-scan.mjs
//
// It signs in as the rig's QA admin (the account the other rig suites use; the rig is not the shop), opens each screen the way a person
// does (the sidebar at 768 px and up, the bottom bar and its More sheet below that) and measures it with scripts/lib/layout-measure.mjs:
// sideways scroll, controls under 44 px, text under 12 px, text cut off by its box, and page errors. It types nothing, saves nothing and
// submits nothing: the screens' own reads (GET) are the only traffic besides the sign-in. Output: one line per screen and width, then every
// issue kind grouped by element, most frequent first. It prints numbers and examples; it asserts nothing and exits 0.
import { chromium } from 'playwright'
import { measure } from './lib/layout-measure.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const WIDTHS = (process.env.WIDTHS || '390x844,1280x800').split(',').map((s) => s.split('x').map(Number))
const SCREENS = process.env.ONLY ? process.env.ONLY.split(',') : ['overview', 'orders', 'profiles', 'catalog', 'brands', 'slides', 'promos', 'discounts', 'stock', 'settings']
const BAR = new Set(['overview', 'orders', 'catalog', 'stock'])
const EMAIL = 'qa-admin@sporta.test'
const PASSWORD = 'correct-horse-battery-kw'

const KINDS = ['sideways', 'small', 'small-text', 'cut', 'error']
const issues = new Map()
const note = (kind, text, where) => {
  const key = kind + ' | ' + text
  const hit = issues.get(key) || { kind, text, count: 0, where: [] }
  hit.count++
  if (hit.where.length < 6) hit.where.push(where)
  issues.set(key, hit)
}

const browser = await chromium.launch({ args: ['--no-sandbox'] })
const rows = []
for (const [w, h] of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, reducedMotion: 'reduce', locale: 'ar-KW' })
  // the sign-in form makes this same call; the session cookie lands in this browser context
  const login = await ctx.request.post(BASE + '/api/admin.php?r=login', { headers: { 'Content-Type': 'application/json', 'X-Sporta-Admin': '1' }, data: { email: EMAIL, password: PASSWORD } })
  if (login.status() !== 200) throw new Error(`sign-in failed with HTTP ${login.status()}`)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('page: ' + e.message.split('\n')[0]))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().split('\n')[0]) })
  await page.goto(BASE + '/backends', { waitUntil: 'load', timeout: 30000 })
  await page.waitForSelector('[data-tab], [data-mtab]', { state: 'attached', timeout: 20000 })
  for (const id of SCREENS) {
    const where = `${id} ${w}px`
    errors.length = 0
    try {
      if (w >= 768) {
        await page.click(`[data-tab="${id}"]`, { timeout: 5000 })
      } else if (BAR.has(id)) {
        await page.click(`[data-mtab="${id}"]`, { timeout: 5000 })
      } else {
        // More opens the sidebar as a drawer, and its screen buttons are the sidebar's (data-tab), not the bottom bar's
        await page.click('[data-mtab="more"]', { timeout: 5000 })
        await page.waitForTimeout(350)
        await page.click(`[data-tab="${id}"]`, { timeout: 5000 })
      }
      await page.waitForTimeout(1200)
      const m = await page.evaluate(measure)
      if (m.sideways > 0) { note('sideways', `page ${m.sideways}px wider than the screen`, where); for (const p of m.past) note('sideways', p.replace(/ right \d+$/, ''), where) }
      for (const s of m.small) note('small', s, where)
      for (const s of m.smallText) note('small-text', s, where)
      for (const s of m.cut) note('cut', s, where)
      for (const e of errors) note('error', e, where)
      rows.push({ where, sideways: m.sideways, small: m.small.length, smallText: m.smallText.length, cut: m.cut.length, errors: errors.length })
    } catch (e) {
      rows.push({ where, failed: e.message.split('\n')[0] })
    }
    await page.keyboard.press('Escape').catch(() => {})
  }
  await ctx.close()
}
await browser.close()

console.log(`admin screens scan on ${BASE}: ${rows.length} screen loads (${SCREENS.length} screens x ${WIDTHS.length} widths)`)
console.log('\nSCREEN                    sideways  small  small-text  cut  errors')
for (const r of rows) {
  if (r.failed) { console.log(`${r.where.padEnd(26)} FAILED ${r.failed}`); continue }
  console.log(`${r.where.padEnd(26)} ${String(r.sideways).padStart(8)}  ${String(r.small).padStart(5)}  ${String(r.smallText).padStart(10)}  ${String(r.cut).padStart(3)}  ${String(r.errors).padStart(6)}`)
}
const grouped = [...issues.values()].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.count - a.count)
console.log(`\nISSUES BY ELEMENT (${grouped.length} distinct; count = screen loads it was seen on)`)
for (const k of KINDS) {
  const list = grouped.filter((g) => g.kind === k)
  if (!list.length) continue
  console.log(`\n## ${k}  (${list.reduce((n, g) => n + g.count, 0)})`)
  for (const g of list.slice(0, 25)) console.log(`  x${String(g.count).padEnd(3)} ${g.text}\n        e.g. ${g.where.slice(0, 3).join('; ')}`)
}
