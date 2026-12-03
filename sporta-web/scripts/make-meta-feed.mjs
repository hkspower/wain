#!/usr/bin/env node
// META PRODUCT FEED (owner, 2026-12-03: "meta business", answer "yes"): writes public/feeds/meta-products.xml, a read-only product
// feed for a Meta (Facebook / Instagram) catalogue, built from the shop's PUBLIC API only (api.php?r=products and api.php?r=stock).
// Nothing secret is read or written: no cost, SKU, quantity or customer data.
//
//   node scripts/make-meta-feed.mjs                       (reads https://www.sporta.com.kw, writes public/feeds/meta-products.xml)
//   node scripts/make-meta-feed.mjs --base http://127.0.0.1:8555     (a local store, for a check)
//
// What each product carries: id (the slug), title and description (English), link (the product page, English address for English),
// image_link (the product's first photo, from the API or the slug file name), price and sale_price in KWD with three decimals,
// availability (in stock when any size is in stock, or the product has no sizes), condition new, brand (or "Sporta"), and the
// Google/Meta product category as the shop's category. A product the shop does not list is not in the API, so it is not in the feed.
//
// The feed is a static file: regenerate it after a price, stock or name change, and deploy it with the storefront. It is not
// linked from any page, so it is served only when someone asks for the address.
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../public/feeds/meta-products.xml')
const SITE = 'https://www.sporta.com.kw'

function args(argv) {
  const out = { base: SITE }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') out.base = argv[++i].replace(/\/+$/, '')
    else throw new Error(`unknown argument ${argv[i]}`)
  }
  return out
}

// XML text and attribute escaping. Control characters are dropped: XML 1.0 does not allow them.
export function xml(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// KWD money in the form the catalogue wants: "4.000 KWD" (three decimals, the shop's own unit).
export function kwd(value) {
  const n = Number(value)
  return `${(Math.round(n * 1000) / 1000).toFixed(3)} KWD`
}

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`GET ${url} answered ${res.status}`)
  return res.json()
}

// A product is in stock when any of its size rows is in stock, or when it has no size rows at all.
export function availability(slug, stockRows) {
  const rows = stockRows.filter((r) => r.slug === slug)
  if (rows.length === 0) return 'in stock'
  return rows.some((r) => r.in_stock) ? 'in stock' : 'out of stock'
}

// The product photo: the API's first image when it has one, else the slug's file under /images/products/.
export function imageOf(p, base) {
  let src = null
  if (Array.isArray(p.images) && p.images.length) src = p.images[0]
  else if (p.image) src = p.image
  if (!src) src = `/images/products/${p.slug}.jpg`
  return /^https?:\/\//.test(src) ? src : `${SITE}${src.startsWith('/') ? '' : '/'}${src}`
}

export function itemXml(p, stockRows, base) {
  const link = `${SITE}/product/${p.slug}`
  const price = Number(p.list_price ?? p.price)
  const sale = p.on_sale && Number(p.price) < price ? Number(p.price) : null
  const brand = (p.brand_name_en || '').trim() || 'Sporta'
  const lines = [
    `    <item>`,
    `      <g:id>${xml(p.slug)}</g:id>`,
    `      <title>${xml(p.name_en)}</title>`,
    `      <description>${xml(p.desc_en || p.name_en)}</description>`,
    `      <link>${xml(link)}</link>`,
    `      <g:link>${xml(link)}</g:link>`,
    `      <g:image_link>${xml(imageOf(p, base))}</g:image_link>`,
    `      <g:availability>${availability(p.slug, stockRows)}</g:availability>`,
    `      <g:condition>new</g:condition>`,
    `      <g:price>${xml(kwd(price))}</g:price>`,
  ]
  if (sale !== null) lines.push(`      <g:sale_price>${xml(kwd(sale))}</g:sale_price>`)
  lines.push(`      <g:brand>${xml(brand)}</g:brand>`)
  if (p.category) lines.push(`      <g:product_type>${xml(p.category)}</g:product_type>`)
  lines.push(`    </item>`)
  return lines.join('\n')
}

export function feedXml(products, stockRows, base) {
  const items = products.map((p) => itemXml(p, stockRows, base)).join('\n')
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    '  <channel>',
    '    <title>Sporta products</title>',
    `    <link>${xml(SITE)}</link>`,
    '    <description>Sporta product catalogue (Kuwait), English</description>',
    items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n')
}

async function main() {
  const a = args(process.argv.slice(2))
  const products = await getJson(`${a.base}/api/api.php?r=products`)
  if (!Array.isArray(products)) throw new Error('products is not a list')
  const stock = await getJson(`${a.base}/api/api.php?r=stock`)
  const stockRows = Array.isArray(stock) ? stock : []
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, feedXml(products, stockRows, a.base), 'utf8')
  console.log(`META_FEED_OK ${products.length} products -> ${join('public', 'feeds', 'meta-products.xml')}`)
}

if (process.argv[1] && process.argv[1].endsWith('make-meta-feed.mjs')) {
  main().catch((e) => { console.log('META_FEED_FAIL ' + (e && e.message ? e.message : e)); process.exitCode = 1 })
}
