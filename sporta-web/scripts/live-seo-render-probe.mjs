#!/usr/bin/env node
// LIVE SEO RENDER PROBE (2026-12-02, owner: "check seo") - READ-ONLY. GET only (page loads and the public API), no cookie, no sign-in, no form,
// no click. Run it ON THE VPS in mcr.microsoft.com/playwright:v1.49.0-noble (PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i playwright@1.49.0).
//
//   node live-seo-render-probe.mjs
//
// The deep probe reads the HTML the server sends. Google RENDERS the page: the compiled storefront then removes the server's product JSON-LD
// (script[data-sporta-ssr-product]) and writes its own (script[data-route]). This probe loads each page in Chromium with Googlebot's smartphone
// user agent and reads what is left after the scripts ran: the head (title, description, robots, canonical, hreflang, og:image), every JSON-LD
// block, the <h1>, the internal links, images without alt text; and for Product JSON-LD it checks against the shop's own public data:
// price (api.php?r=products), stock (?r=stock: InStock only when a size is in stock), brand (the product's brand tag), the photo (answers 200,
// is not the generic share card), the return window (?r=content returns.window_days) and the delivery fee.
// Output: M measurement, I issue, then RENDER_DONE.
import { chromium } from 'playwright'

const B = process.env.BASE || 'https://www.sporta.com.kw'
const UA = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const M = (s) => console.log('M  ' + s)
const I = (s) => console.log('I  ' + s)
const getJson = async (p) => { const r = await fetch(B + p, { headers: { 'user-agent': UA } }); return r.json() }
const flat = (x) => Array.isArray(x) ? x.flatMap(flat) : x && x['@graph'] ? flat(x['@graph']) : x ? [x] : []

const prods = await getJson('/api/api.php?r=products')
const stock = await getJson('/api/api.php?r=stock')
const content = await getJson('/api/api.php?r=content').catch(() => ({}))
const P = new Map(prods.map((p) => [p.slug, p]))
const sizes = new Map()
for (const v of stock) { const l = sizes.get(v.slug) || []; l.push(!!v.in_stock); sizes.set(v.slug, l) }
const days = content && content.returns && content.returns.window_days
M(`api: ${P.size} products, ${stock.length} size rows, returns window ${days ?? '(unknown)'} days, brands tagged ${prods.filter((p) => p.brand_slug).length}`)

// products to render: one tagged with a brand, one with a sold-out size, one with a single size, one more
const pick = []
const add = (p) => { if (p && !pick.includes(p.slug)) pick.push(p.slug) }
add(prods.find((p) => p.brand_slug))
add(prods.find((p) => (sizes.get(p.slug) || []).includes(false) && (sizes.get(p.slug) || []).includes(true)))
add(prods.find((p) => !(sizes.get(p.slug) || []).includes(true) && (sizes.get(p.slug) || []).length))
add(prods.find((p) => (sizes.get(p.slug) || []).length === 1))
add(prods.find((p) => p.on_sale))
for (const p of prods) { if (pick.length >= 5) break; add(p) }
const pages = ['/', '/?lang=en', '/shop', '/shop?lang=en', '/catalogue', '/about', '/returns?lang=en']
for (const s of pick) pages.push('/product/' + s, '/product/' + s + '?lang=en')

const browser = await chromium.launch()
const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC' })
const imgSeen = new Map()
async function imgStatus(u) {
  if (imgSeen.has(u)) return imgSeen.get(u)
  let s = 'err'
  try { const r = await fetch(u, { headers: { 'user-agent': UA } }); s = r.status + ' ' + (r.headers.get('content-type') || '') + ' ' + (r.headers.get('content-length') || '?') + 'B'; await r.arrayBuffer() } catch (e) { s = 'err ' + e.message }
  imgSeen.set(u, s); return s
}
for (const path of pages) {
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 80)))
  let status = 0
  try {
    const r = await page.goto(B + path, { waitUntil: 'networkidle', timeout: 60000 })
    status = r ? r.status() : 0
    await page.waitForTimeout(2500)
  } catch (e) { I(`${path}: load failed ${e.message.slice(0, 80)}`); await page.close(); continue }
  const d = await page.evaluate(() => {
    const q = (s) => document.head.querySelector(s)
    const meta = (k, v) => { const m = q(`meta[${k}="${v}"]`); return m ? m.getAttribute('content') : null }
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => {
      let j = null; try { j = JSON.parse(s.textContent) } catch (e) { j = { __bad: true } }
      return { where: s.closest('head') ? 'head' : 'body', ds: Object.keys(s.dataset).join('+') || '-', j }
    })
    const host = location.host
    const links = [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => { try { return new URL(h).host === host } catch (e) { return false } })
    const imgs = [...document.querySelectorAll('main img, img')].filter((i) => i.getBoundingClientRect().width > 40)
    return {
      title: document.title, desc: meta('name', 'description'), robots: meta('name', 'robots'),
      canon: [...document.head.querySelectorAll('link[rel="canonical"]')].map((l) => l.href),
      alts: [...document.head.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => l.getAttribute('hreflang') + '=' + l.href),
      og: meta('property', 'og:image'), lang: document.documentElement.lang, dir: document.documentElement.dir,
      h1: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim().slice(0, 60)),
      links: links.length, paths: new Set(links.map((h) => new URL(h).pathname)).size,
      noAlt: imgs.filter((i) => !i.hasAttribute('alt')).length, emptyAlt: imgs.filter((i) => i.getAttribute('alt') === '').length, imgs: imgs.length,
      ld,
    }
  })
  const types = d.ld.map((x) => flat(x.j).map((e) => e && e['@type']).join('+') + '@' + x.ds).join(' ')
  M(`${path} ${status} lang=${d.lang}/${d.dir} title="${d.title.slice(0, 70)}" desc=${(d.desc || '').length}c robots="${(d.robots || '').slice(0, 20)}" canon=${d.canon.length === 1 ? d.canon[0].replace(B, '') : JSON.stringify(d.canon)} hl=${d.alts.length} h1=${d.h1.length}${d.h1[0] ? ' "' + d.h1[0] + '"' : ''} links=${d.links}/${d.paths} imgs=${d.imgs} noAlt=${d.noAlt} emptyAlt=${d.emptyAlt} ld=[${types}] og=${(d.og || '').replace(B, '')} errors=${errors.length}`)
  if (d.canon.length !== 1) I(`${path}: ${d.canon.length} canonical links after render`)
  if (d.h1.length !== 1) I(`${path}: ${d.h1.length} <h1> after render`)
  const products = d.ld.flatMap((x) => flat(x.j).filter((e) => e && e['@type'] === 'Product').map((e) => ({ e, ds: x.ds })))
  if (/\/product\//.test(path)) {
    const slug = path.split('?')[0].split('/').pop(), p = P.get(slug), en = /lang=en/.test(path)
    if (products.length !== 1) I(`${path}: ${products.length} Product blocks after render (${products.map((x) => x.ds).join(',')})`)
    for (const { e, ds } of products) {
      const o = [].concat(e.offers || [])[0] || {}
      const img = [].concat(e.image || [])
      const sl = sizes.get(slug) || []
      const want = sl.length ? (sl.includes(true) ? 'InStock' : 'OutOfStock') : '(unknown)'
      const brandWant = p ? (en ? p.brand_name_en : p.brand_name_ar) || p.brand_name_en || null : null
      const rp = o.hasMerchantReturnPolicy || e.hasMerchantReturnPolicy || {}
      const ship = o.shippingDetails || {}
      M(`  Product@${ds} name="${String(e.name).slice(0, 40)}" brand="${e.brand && e.brand.name}" (tag: ${brandWant || 'none'}) price=${o.price} (api ${p && p.price}) avail=${String(o.availability || '').replace('https://schema.org/', '')} (sizes ${sl.map((x) => x ? 1 : 0).join('')}) validUntil=${o.priceValidUntil || '-'} returnDays=${rp.merchantReturnDays ?? '-'} fees=${String(rp.returnFees || '-').replace('https://schema.org/', '')} shipRate=${ship.shippingRate ? ship.shippingRate.value : '-'} images=${img.length} sku=${e.sku || '-'}`)
      for (const u of img.slice(0, 3)) {
        const st = await imgStatus(String(u))
        M(`    image ${String(u).replace(B, '')} -> ${st}`)
        if (!/^200 image\/(jpe?g|png|webp|gif|avif)/.test(st)) I(`${path}: Product image ${String(u).replace(B, '')} is ${st}`)
        if (/og-image|placeholder|unavailable/.test(String(u))) I(`${path}: Product image is the generic card ${String(u).replace(B, '')}`)
      }
      if (!img.length) I(`${path}: Product has no image`)
      if (p && Math.abs(Number(o.price) - Number(p.price)) > 0.0005) I(`${path}: price ${o.price} vs the shop ${p.price}`)
      if (want !== '(unknown)' && !String(o.availability || '').endsWith(want)) I(`${path}: availability ${o.availability} while the shop says ${want}`)
      if (want === '(unknown)' && o.availability) I(`${path}: availability ${o.availability} claimed while the shop has no size rows`)
      const bn = e.brand && e.brand.name
      if (brandWant && bn !== brandWant && bn !== (p && p.brand_name_en)) I(`${path}: brand "${bn}" while the product is tagged ${brandWant}`)
      if (!brandWant && bn && !/^sporta$/i.test(bn)) M(`    brand "${bn}" claimed with no brand tag`)
      if (!brandWant && bn && /^sporta$/i.test(bn)) I(`${path}: brand "SPORTA" claimed for a product with no brand tag (the shop sells other makers' goods)`)
      if (days && rp.merchantReturnDays != null && rp.merchantReturnDays !== days) I(`${path}: merchantReturnDays ${rp.merchantReturnDays} while the shop's return window is ${days} days`)
    }
  }
  await page.close()
}
await browser.close()
console.log('RENDER_DONE')
