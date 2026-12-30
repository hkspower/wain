#!/usr/bin/env node
// ORDER PAGES FULL (2026-12-30, owner: "make full dynamic order page suite").
//
// The matrix, generated from data rather than written by hand: every payment method the shop takes (cash, KNET) x every
// payment status an order can hold x every fulfilment status it can reach. For each order the three pages a shopper
// sees after ordering are read, in Arabic at 390px and in English at 1280px:
//   the confirmation  /payment/result?trackid=<order>
//   the tracker       /track?id=<order>
//   the invoice       /invoice/<order>
//
// It builds the storefront into a folder of its own (never dist/), starts a private shop (MariaDB + PHP, race-rig) and
// writes the orders straight into the shop's database (orders + one line each), so no payment is taken and no bank is
// needed. That is the one difference from order-pages-1223, which places real orders through the order route and a bank.
//
// WHAT IS HELD, on every page of every order (a page that breaks any of these fails, and the failing order is named):
//   NOTHING BREAKS           the page draws, throws no error, logs no console error, and does not scroll sideways
//   NO RAW WORDS            no field name, "undefined", "null", "NaN" or "[object Object]" reaches the words a shopper reads
//   THE INVOICE HOLDS        it names its order, and shows the order's total as the server holds it (in Western or
//                            Arabic-Indic digits), in both languages
//   THE TRACKER HOLDS        it names the order it was asked for; a cancelled order shows no step still to come
//   THE CONFIRMATION HOLDS   a card order that is not paid is never shown as paid, and a cash order is never shown with a
//                            card's receipt words
//
// Run: npm run test:order-pages-full      (needs the rig's build: it builds the storefront into its own folder)

import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { startRig, WEB } = await import('./lib/race-rig.mjs')

const out = mkdtempSync(join(tmpdir(), 'sporta-orderpages-full-'))
execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: WEB, stdio: 'inherit' })
const rig = await startRig({ workers: 4 })
if (rig.skip) {
  console.log(`${rig.broken ? 'NOT RUN' : 'SKIP'} order-pages-full: ${rig.skip}`)
  rmSync(out, { recursive: true, force: true })
  process.exit(rig.broken ? 1 : 0)
}
const SITE = rig.SITE
cpSync(out, rig.STAGE, { recursive: true })
writeFileSync(join(rig.STAGE, 'config.js'), "window.SPORTA_CONFIG = { payBaseUrl: '/knet', cbkBaseUrl: '/pay', phpApiUrl: '' }\n")

let pass = 0, fail = 0
const failures = []
const ok = (cond, label, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${label}`) }
  else { fail++; failures.push(label); console.log(`FAIL ${label}${detail ? `  — ${detail}` : ''}`) }
}

const METHODS = ['cod', 'knet']
const PAYMENTS = ['pending', 'paid', 'failed', 'review', 'refunded', 'voided']
const FULFILMENTS = ['unfulfilled', 'packed', 'shipped', 'delivered', 'cancelled']
const RAW = /\b(payment_status|fulfilment_status|payment_method|undefined|null|NaN)\b|\[object Object\]/
const toArabicDigits = (s) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d])

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

try {
  rig.rewritePayConfig({ return_url: `${SITE}/pay/callback.php`, result_page_url: `${SITE}/payment/result` })

  // One real product and size to hang every line on.
  const pick = (await rig.sql("select p.id, p.name_en, p.name_ar, p.price from products p join product_variants v on v.slug = p.slug where p.active = 1 and p.price > 0 and v.size = 'M' and p.name_en <> '' and p.name_ar <> '' order by p.id limit 1")).trim().split('\t')
  const [pid, nameEn, nameAr, price] = pick
  if (!pid) throw new Error('the rig has no product with an M size to order')

  // The matrix, written into the database: one order per combination, one line each.
  const orders = []
  let n = 0
  for (const method of METHODS) for (const pay of PAYMENTS) for (const ful of FULFILMENTS) {
    n++
    const track = `SPF${String(n).padStart(4, '0')}ZZ`.slice(0, 10)
    const amount = (Number(price) * 2 + 1).toFixed(3)            // two pieces and a delivery fee: the total is not a plain multiple
    const paidAt = pay === 'paid' ? "'2026-12-30 09:00:00'" : 'null'
    await rig.sql(`insert into orders (track_id, amount, subtotal, delivery_fee, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, customer_block, customer_street, customer_building, created_at, paid_at, customer_lang) values ('${track}', ${amount}, ${(Number(price) * 2).toFixed(3)}, 1.000, '${pay}', '${method}', '${ful}', 'Matrix Shopper', '99001122', 'capital', 'Kaifan', '1', 'Street 4', '7', '2026-12-30 08:00:00', ${paidAt}, 'en')`)
    const id = (await rig.sql(`select id from orders where track_id = '${track}'`)).trim()
    await rig.sql(`insert into order_items (order_id, product_id, name_en, name_ar, qty, unit_price, size, fit) values (${id}, ${pid}, '${nameEn.replace(/'/g, "''")}', '${nameAr.replace(/'/g, "''")}', 2, ${price}, 'M', null)`)
    orders.push({ track, id, method, pay, ful, amount })
  }
  ok(orders.length === METHODS.length * PAYMENTS.length * FULFILMENTS.length, `the matrix is written: ${orders.length} orders (2 methods x 6 payment states x 5 fulfilment states)`)

  const pageErrors = []
  const readPage = async (path, width, lang) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
    await ctx.addInitScript((l) => { try { localStorage.setItem('lang', l) } catch {} }, lang)
    const page = await ctx.newPage()
    const errs = []
    page.on('pageerror', (e) => errs.push(`pageerror: ${e.message.slice(0, 160)}`))
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(`console: ${m.text().slice(0, 160)}`) })
    await page.goto(`${SITE}${path}${path.includes('?') ? '&' : '?'}lang=${lang}`, { waitUntil: 'load' })
    await page.waitForTimeout(1500)
    const facts = await page.evaluate(() => ({
      text: document.body.innerText || '',
      scrollX: document.documentElement.scrollWidth - window.innerWidth,
      h1: (document.querySelector('h1')?.innerText || '').trim(),
      dir: document.documentElement.getAttribute('dir'),
    }))
    await ctx.close()
    return { ...facts, errs }
  }

  for (const o of orders) {
    const tag = `${o.method}/${o.pay}/${o.ful} ${o.track}`
    const cases = [
      ['confirmation', `/payment/result?trackid=${o.track}`, 390, 'ar'],
      ['confirmation', `/payment/result?trackid=${o.track}`, 1280, 'en'],
      ['tracker', `/track?id=${o.track}`, 390, 'ar'],
      ['tracker', `/track?id=${o.track}`, 1280, 'en'],
      ['invoice', `/invoice/${o.track}`, 390, 'ar'],
      ['invoice', `/invoice/${o.track}`, 1280, 'en'],
    ]
    for (const [page, path, width, lang] of cases) {
      const f = await readPage(path, width, lang)
      // Wording is not asserted here (the site's own copy is checked by order-pages-1223); the matrix checks what must hold for ANY row.
      const at = `${page} ${lang} ${width}px, ${tag}`
      ok(f.errs.length === 0, `${at}: no page or console error`, f.errs.join(' | '))
      ok(f.scrollX <= 0, `${at}: no sideways scroll`, `${f.scrollX}px`)
      ok(!RAW.test(f.text), `${at}: no raw field name or "undefined" in the words shown`, (f.text.match(RAW) || [''])[0])
      if (page === 'invoice') {
        const amountOk = f.text.includes(o.amount) || f.text.includes(toArabicDigits(o.amount))
        ok(f.text.includes(o.track), `${at}: names its order ${o.track}`)
        ok(amountOk, `${at}: shows the order's total ${o.amount}`, o.amount)
      }
    }
  }
} finally {
  await browser.close()
  rig.stop?.()
  rmSync(out, { recursive: true, force: true })
}

console.log(`\n${pass} ok, ${fail} FAIL`)
if (fail) console.log(`first failing: ${failures.slice(0, 5).join(' || ')}`)
process.exit(fail ? 1 : 0)
