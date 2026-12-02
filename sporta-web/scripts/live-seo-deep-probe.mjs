#!/usr/bin/env node
// LIVE SEO DEEP PROBE (2026-12-02, owner: "check seo") - READ-ONLY. GET only, no cookie, no sign-in, no form. Hard cap of 400 requests to
// the live site, 4 at a time. Run it ON THE VPS (node:24-alpine): the sandbox cannot reach the site.
//
//   node live-seo-deep-probe.mjs
//
// What the other three probes do not check, read the way a crawler reads it (Googlebot's user agent, the HTML the server sends):
//   1. every sitemap address (both languages): status, <title>, description, canonical, hreflang trio, robots meta, og:title / og:image,
//      every JSON-LD block parsed; the LANGUAGE of the title and description against the page's own lang (an Arabic page described in
//      English is the classic bilingual-shop mistake); DUPLICATE titles and descriptions across different pages;
//   2. Product JSON-LD against the shop's own data (api.php?r=products and ?r=stock): name, price (the sale price when one runs),
//      priceCurrency KWD, availability (InStock when any size is in stock), image URL answers 200, url = canonical;
//   3. the product addresses llms.txt still names that the shop no longer lists (auto-hide): their status (404 is honest; a 200 that
//      says "not found" is a soft 404) and whether llms.txt still sends crawlers there;
//   4. pages that must stay out of search (/cart, /checkout, /account, /backends, /payment/result, /track, /invoice/x): noindex or a
//      robots.txt block;
//   5. og:image and product photos: status and type, once each.
// Output lines (the Hostinger log keeps 300): M measurement, I issue, OK held, then SEO_DEEP_DONE.
const B = process.env.BASE || 'https://www.sporta.com.kw'
const UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
let used = 0
const CAP = Number(process.env.CAP || 400)
const issues = []
const I = (s) => { issues.push(s); console.log('I  ' + s) }
const M = (s) => console.log('M  ' + s)
const OK = (s) => console.log('OK ' + s)
async function get(path, opts = {}) {
  if (++used > CAP) throw new Error('request cap reached')
  const url = path.startsWith('http') ? path : B + path
  const r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': UA, 'accept-language': opts.al || 'en' } })
  const body = opts.head ? '' : await r.text()
  return { status: r.status, headers: r.headers, body, url }
}
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]) } catch (e) { out[k] = { error: String(e.message || e) } } } })); return out }
const dec = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
const attr = (tag, name) => { const m = new RegExp('\\b' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i').exec(tag); return m ? dec(m[2] ?? m[3]) : null }
function head(html) {
  const h = (html.split(/<\/head>/i)[0] || '')
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h) || [])[1]
  const metas = [...h.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]), links = [...h.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0])
  const meta = (k, v) => { const t = metas.find((x) => (attr(x, k) || '').toLowerCase() === v); return t ? attr(t, 'content') : null }
  const lang = attr((/<html\b[^>]*>/i.exec(html) || [''])[0], 'lang')
  const canon = links.filter((l) => (attr(l, 'rel') || '').toLowerCase() === 'canonical').map((l) => attr(l, 'href'))
  const alts = links.filter((l) => (attr(l, 'rel') || '').toLowerCase() === 'alternate' && attr(l, 'hreflang')).map((l) => [attr(l, 'hreflang'), attr(l, 'href')])
  const ld = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => { try { return JSON.parse(m[1]) } catch (e) { return { __bad: String(e.message).slice(0, 60) } } })
  const h1 = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => dec(m[1].replace(/<[^>]+>/g, '')).trim())
  return { title: title == null ? null : dec(title).trim(), desc: meta('name', 'description'), robots: meta('name', 'robots'), ogTitle: meta('property', 'og:title'), ogImage: meta('property', 'og:image'), ogLocale: meta('property', 'og:locale'), lang, canon, alts, ld, h1 }
}
const arabicShare = (s) => { const t = String(s || '').replace(/[^\p{L}]/gu, ''); if (!t) return null; return (t.match(/\p{Script=Arabic}/gu) || []).length / t.length }
const flat = (x) => Array.isArray(x) ? x.flatMap(flat) : x && x['@graph'] ? flat(x['@graph']) : [x]

// ------------------------------------------------------------------------------------------------- the shop's own data
const prods = JSON.parse((await get('/api/api.php?r=products')).body)
const stock = JSON.parse((await get('/api/api.php?r=stock')).body)
const P = new Map((Array.isArray(prods) ? prods : []).map((p) => [p.slug, p]))
const inStock = new Map()
for (const v of Array.isArray(stock) ? stock : []) inStock.set(v.slug, (inStock.get(v.slug) || false) || !!(v.in_stock ?? (Number(v.stock) > 0)))
M(`api: ${P.size} listed products, ${Array.isArray(stock) ? stock.length : 0} stock rows`)

// ------------------------------------------------------------------------------------------------- 1. every sitemap address
const idx = await get('/sitemap.xml')
const children = [...idx.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => dec(m[1]))
let locs = []
for (const c of children.length && /sitemapindex/.test(idx.body) ? children : ['/sitemap.xml']) { const r = await get(c.replace(B, '')); locs.push(...[...r.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => dec(m[1]))) }
locs = [...new Set(locs)]
M(`sitemaps: ${children.length} children, ${locs.length} addresses`)
const pages = await pool(locs, 4, async (u) => { const r = await get(u.replace(B, ''), { al: /lang=en/.test(u) ? 'en' : 'ar' }); return { u, status: r.status, ...head(r.body), xrobots: r.headers.get('x-robots-tag') } })
const byTitle = new Map(), byDesc = new Map()
let ldBad = 0, langBad = 0, h1None = 0
for (const p of pages) {
  if (!p || p.error) { I(`fetch failed ${p && p.u}: ${p && p.error}`); continue }
  const path = p.u.replace(B, '')
  if (p.status !== 200) I(`${path}: status ${p.status}`)
  if (p.robots && /noindex/i.test(p.robots)) I(`${path}: noindex in a sitemap address`)
  if (p.canon.length !== 1 || p.canon[0] !== p.u) I(`${path}: canonical ${JSON.stringify(p.canon)} is not the address itself`)
  const ar = !/[?&]lang=en/.test(p.u)
  if ((p.lang || '').slice(0, 2) !== (ar ? 'ar' : 'en')) I(`${path}: <html lang="${p.lang}">`)
  for (const [what, txt] of [['title', p.title], ['description', p.desc]]) {
    const s = arabicShare(txt)
    if (s == null) continue
    if (ar && s < 0.5) { langBad++; I(`${path}: Arabic page, ${what} mostly Latin: "${String(txt).slice(0, 70)}"`) }
    if (!ar && s > 0.5) { langBad++; I(`${path}: English page, ${what} mostly Arabic: "${String(txt).slice(0, 70)}"`) }
  }
  if (p.title) { const k = p.title + '|' + (ar ? 'ar' : 'en'); byTitle.set(k, [...(byTitle.get(k) || []), path]) }
  if (p.desc) { const k = p.desc + '|' + (ar ? 'ar' : 'en'); byDesc.set(k, [...(byDesc.get(k) || []), path]) }
  if (!p.h1.length) h1None++
  for (const b of p.ld) if (b && b.__bad) { ldBad++; I(`${path}: JSON-LD does not parse (${b.__bad})`) }
  const hl = new Map(p.alts)
  if (!hl.get('ar') || !hl.get('en') || !hl.get('x-default')) I(`${path}: hreflang ${JSON.stringify(p.alts)}`)
}
for (const [k, v] of byTitle) if (v.length > 1) I(`same title on ${v.length} pages: "${k.split('|')[0].slice(0, 60)}" (${v.slice(0, 4).join(', ')})`)
for (const [k, v] of byDesc) if (v.length > 1) I(`same description on ${v.length} pages: "${k.split('|')[0].slice(0, 60)}" (${v.slice(0, 4).join(', ')})`)
const tl = pages.filter((p) => p && p.title).map((p) => p.title.length), dl = pages.filter((p) => p && p.desc).map((p) => p.desc.length)
M(`titles: ${tl.length}, length ${Math.min(...tl)}-${Math.max(...tl)}, over 60: ${tl.filter((x) => x > 60).length}; descriptions ${dl.length}, ${Math.min(...dl)}-${Math.max(...dl)}, under 70: ${dl.filter((x) => x < 70).length}, over 160: ${dl.filter((x) => x > 160).length}`)
M(`served HTML without an <h1> (the app draws it later): ${h1None} of ${pages.length}`)

// ------------------------------------------------------------------------------------------------- 2. Product JSON-LD vs the shop's data
const imgs = new Set()
let checked = 0
for (const p of pages) {
  if (!p || p.error || !/\/product\//.test(p.u)) continue
  const slug = decodeURIComponent(p.u.replace(B, '').split('?')[0].split('/').pop())
  const prod = P.get(slug), items = p.ld.flatMap(flat).filter(Boolean)
  const pr = items.find((x) => x['@type'] === 'Product')
  if (!pr) { I(`${slug}: no Product JSON-LD`); continue }
  checked++
  const offers = flat(pr.offers || []).filter(Boolean), o = offers[0] || {}
  const ar = !/lang=en/.test(p.u)
  if (prod) {
    const name = ar ? prod.name_ar : prod.name_en
    if (name && pr.name !== name) I(`${slug}${ar ? '' : '?en'}: JSON-LD name "${pr.name}" vs the shop "${name}"`)
    const now = Date.now(), sp = prod.sale_price != null && prod.sale_price !== '' ? Number(prod.sale_price) : null
    const saleOn = sp != null && (!prod.sale_starts_at || Date.parse(prod.sale_starts_at.replace(' ', 'T') + 'Z') <= now) && (!prod.sale_ends_at || Date.parse(prod.sale_ends_at.replace(' ', 'T') + 'Z') >= now)
    const want = saleOn ? sp : Number(prod.price)
    const got = Number(o.price ?? (o.priceSpecification && o.priceSpecification.price))
    if (!(Math.abs(got - want) < 0.0005)) I(`${slug}: JSON-LD price ${o.price} vs the shop ${want.toFixed(3)}${saleOn ? ' (sale)' : ''}`)
    if (o.priceCurrency !== 'KWD') I(`${slug}: priceCurrency ${o.priceCurrency}`)
    const avail = String(o.availability || '')
    const has = inStock.get(slug)
    if (has === true && !/InStock/.test(avail)) I(`${slug}: availability ${avail || '(none)'} while a size is in stock`)
    if (has === false && /InStock/.test(avail)) I(`${slug}: availability InStock while every size is sold out`)
  } else I(`${slug}: in the sitemap but not in the products API`)
  if (o.url && o.url !== p.u && o.url !== p.canon[0]) I(`${slug}: offer url ${o.url} is not the page`)
  for (const im of flat(pr.image || [])) if (typeof im === 'string') imgs.add(im)
  if (p.ogImage) imgs.add(p.ogImage)
  if (!pr.brand) M(`${slug}: Product has no brand (no brand tag on the product)`)
  if (!pr.description || String(pr.description).length < 50) M(`${slug}${ar ? '' : '?en'}: Product description ${pr.description ? String(pr.description).length + ' characters' : 'missing'}`)
}
M(`Product JSON-LD checked on ${checked} product pages`)
for (const p of pages) if (p && p.ogImage) imgs.add(p.ogImage)
const imgRes = await pool([...imgs].slice(0, 120), 4, async (u) => { const r = await get(u, { head: false }); return { u, s: r.status, t: r.headers.get('content-type') } })
const badImg = imgRes.filter((x) => x && (x.s !== 200 || !/^image\//.test(x.t || '')))
M(`images named in JSON-LD / og:image: ${imgs.size}, checked ${imgRes.length}, broken ${badImg.length}`)
for (const b of badImg.slice(0, 15)) I(`image ${b.u.replace(B, '')}: ${b.s} ${b.t}`)

// ------------------------------------------------------------------------------------------------- 3. hidden products still named
const llms = await get('/llms.txt')
const named = [...new Set([...llms.body.matchAll(/\/product\/([A-Za-z0-9_-]+)/g)].map((m) => m[1]))]
const gone = named.filter((s) => !P.has(s))
M(`llms.txt names ${named.length} products, ${gone.length} of them not listed by the shop`)
const goneRes = await pool(gone, 4, async (s) => { const r = await get('/product/' + s); const h = head(r.body); return { s, status: r.status, title: h.title, robots: h.robots } })
for (const g of goneRes) if (g) {
  if (g.status === 200) I(`/product/${g.s}: hidden product answers 200 (title "${String(g.title).slice(0, 50)}", robots ${g.robots}): a soft 404`)
  else M(`/product/${g.s}: ${g.status}`)
}
if (gone.length) I(`llms.txt still sends AI crawlers to ${gone.length} product pages the shop no longer lists`)

// ------------------------------------------------------------------------------------------------- 4. private pages
const robots = (await get('/robots.txt')).body
for (const path of ['/cart', '/checkout', '/account', '/backends', '/payment/result', '/track', '/invoice/SP0000000000', '/wishlist']) {
  const r = await get(path), h = head(r.body)
  const blocked = robots.split('\n').some((l) => /^disallow:\s*(\S+)/i.test(l.trim()) && path.startsWith(l.trim().replace(/^disallow:\s*/i, '')))
  const noindex = /noindex/i.test(h.robots || '') || /noindex/i.test(r.headers.get('x-robots-tag') || '')
  M(`${path}: ${r.status} robots-meta "${h.robots}" x-robots "${r.headers.get('x-robots-tag')}" robots.txt-blocked ${blocked} canonical ${JSON.stringify(h.canon)} title "${String(h.title).slice(0, 40)}"`)
  if (!noindex && !blocked && r.status === 200) I(`${path}: indexable (no noindex, not blocked)`)
}
// a made-up product and a made-up page
for (const path of ['/product/no-such-product-zz', '/no-such-page-zz']) { const r = await get(path); const h = head(r.body); M(`${path}: ${r.status} robots "${h.robots}" title "${String(h.title).slice(0, 50)}"`); if (r.status === 200 && !/noindex/i.test(h.robots || '')) I(`${path}: unknown address answers 200 without noindex (soft 404)`) }

console.log(`\nSUMMARY ${pages.length} pages, ${issues.length} issues, ${used} requests`)
console.log('SEO_DEEP_DONE')
