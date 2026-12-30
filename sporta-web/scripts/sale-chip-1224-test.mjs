#!/usr/bin/env node
// SALE CHIP 1224 (owner, 2026-12-30: "improve promotion ux ui", the storefront). A product on sale carries a "Sale" chip on
// the line above its name, beside any "New" chip, drawn as an orange outline so it never reads as the same thing as New.
// The line is one fixed height, so names and prices in a row stay level. A product that is not on sale has no chip.
// A sold-out card keeps its "Sold out" words and no chip.
//
// Needs a product on sale in the rig's database (the suite sets one, and restores it):
//   npm run test:sale-chip   (rig running on 8096, or BASE=...)
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'

const BASE = (process.env.BASE || 'http://127.0.0.1:8096').replace(/\/$/, '')
const SLUG = 'cagliari-calcio-backpack-navy'
let pass = 0, fail = 0
const ok = (cond, label, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${label}`) }
  else { fail++; console.log(`FAIL ${label}${detail ? `  — ${detail}` : ''}`) }
}

// Put the product on sale for the run, and restore its price afterwards (the rig is shared).
const sql = (q) => execFileSync('mariadb', ['sporta', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim()
const before = sql(`select coalesce(sale_price,'null'), coalesce(date_format(sale_starts_at,'%Y-%m-%d %H:%i:%s'),'null'), coalesce(date_format(sale_ends_at,'%Y-%m-%d %H:%i:%s'),'null') from products where slug='${SLUG}'`)
sql(`update products set sale_price=7.000, sale_starts_at=utc_timestamp()-interval 2 hour, sale_ends_at=utc_timestamp()+interval 7 day where slug='${SLUG}'`)

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
try {
  for (const [w, lang] of [[390, 'en'], [390, 'ar'], [1280, 'en']]) {
    const tag = `${w} ${lang}`
    const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, isMobile: w === 390, hasTouch: w === 390 })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/shop?lang=${lang}&q=cagliari`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    const cards = await page.evaluate((slug) => {
      const out = {}
      for (const a of document.querySelectorAll('a[href^="/product/"]')) {
        const card = a.closest('li, article, div[class*="card"]') || a.parentElement
        const slugOf = a.getAttribute('href').replace('/product/', '')
        if (out[slugOf]) continue
        const kicker = card?.querySelector('p[data-card-brand]')
        out[slugOf] = {
          sale: !!card?.querySelector('.sale-chip'),
          saleText: card?.querySelector('.sale-chip')?.textContent?.trim() || '',
          kickerH: kicker ? Math.round(kicker.getBoundingClientRect().height) : null,
          overflow: card ? card.scrollWidth > card.clientWidth + 1 : false,
        }
      }
      return out
    }, SLUG)
    const sale = cards[SLUG]
    const others = Object.entries(cards).filter(([k]) => k !== SLUG)
    ok(!!sale, `${tag}: the product on sale is on the shop page`)
    if (sale) {
      ok(sale.sale === true, `${tag}: the sale product has a Sale chip`)
      ok(sale.saleText === (lang === 'en' ? 'Sale' : 'تخفيض'), `${tag}: the chip reads "${sale.saleText}"`)
      const heights = new Set(Object.values(cards).map((c) => c.kickerH))
      ok(heights.size === 1 && sale.kickerH > 0, `${tag}: every card's kicker line is the same height (${[...heights].join(', ')} px): the sale chip does not move the row`)
      ok(!sale.overflow, `${tag}: the sale card does not run out of its box`)
    }
    ok(others.length > 0 && others.every(([, c]) => !c.sale), `${tag}: no other card has a Sale chip (${others.length} checked)`)
    if (w === 390 && lang === 'en') {
      await page.locator('.sale-chip').first().scrollIntoViewIfNeeded()
      await page.waitForTimeout(300)
      const box = await page.locator('.sale-chip').first().boundingBox()
      ok(box && box.height >= 12, `${tag}: the chip is drawn (${box && Math.round(box.height)} px tall)`)
    }
    await ctx.close()
  }
} finally {
  await browser.close()
  const [p, s, e] = before.split('\t')
  if (p === 'null') sql(`update products set sale_price=null, sale_starts_at=null, sale_ends_at=null where slug='${SLUG}'`)
  else sql(`update products set sale_price=${p}, sale_starts_at=${s === 'null' ? 'null' : `'${s}'`}, sale_ends_at=${e === 'null' ? 'null' : `'${e}'`} where slug='${SLUG}'`)
}

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
