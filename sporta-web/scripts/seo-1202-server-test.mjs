// SEO-1202 (2026-12-02, owner: "check seo"): what a crawler reads BEFORE any script runs, against the real PHP and the rig's MariaDB, no mocks:
//
//   npm run test:seo-1202-server     (needs `bash scripts/sandbox.sh`: MariaDB "sporta", the store config in dropin/php-store/config.php, test photos)
//
// The live scan of 2026-12-02 found the server-rendered product head (seo-page.php: what WhatsApp, Facebook and X previews, Bing and AI crawlers read)
// with the generic share card as og:image on every product, and a Product JSON-LD with no photo, no brand and no stock state; and /llms.txt naming
// 14 products the shop hides (404 pages) and "returns within 14 days" while the owner's window said 2. Asserted here:
//   PRODUCT HEAD  og:image and the JSON-LD image are the product's own photo; the brand is the tagged ACTIVE brand in the page's language (none without
//                 a tag, none when the brand is switched off); InStock while a size is in stock, OutOfStock when every size is sold out, no claim
//                 without size rows; the sale price while a sale runs and priceValidUntil = the sale's last day in KUWAIT; the owner's return window
//                 (none while returns are off; the shop's documented default 14 with no settings row); NewCondition; a hidden product is the 404
//                 with no Product block; every block parses as JSON;
//   /llms.txt     the shop's listed products exactly (the products API's list, slug for slug), a hidden product absent; the owner's window and which of
//                 return / exchange is on, "1 day" in the singular; "(on sale, was ...)" and "(sold out)"; a bracket in a name cannot break the
//                 Markdown; the origin never comes from the request; an ETag (also with mod_deflate's -gzip suffix) answers 304; the database
//                 unreadable = the shipped static file, never an error page.
// MUTATIONS: each rule cut from a copy of the PHP turns its check red. Everything the suite changes in the database is put back at the end.
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, writeFileSync, rmSync, cpSync, readFileSync, existsSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const WEB = join(dirname(fileURLToPath(import.meta.url)), '..')
const STORE = join(WEB, 'dropin', 'php-store')
const API = process.env.PHP_BASE ?? 'http://127.0.0.1:8095'
const O = 'https://www.sporta.com.kw'
let pass = 0, fail = 0
const is = (c, n, d = '') => { if (c) { pass++; console.log(`ok   ${n}${d ? `  - ${d}` : ''}`) } else { fail++; console.log(`FAIL ${n}${d ? `  - ${d}` : ''}`) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
try { await fetch(API + '/api.php?r=products') } catch (e) { console.log('SKIP the rig is not up (bash scripts/sandbox.sh)'); process.exit(0) }
if (!existsSync(join(STORE, 'config.php'))) { console.log('SKIP no rig store config (bash scripts/sandbox.sh)'); process.exit(0) }
const sql = (q) => run('mariadb', ['--default-character-set=utf8mb4', 'sporta', '-N', '-B', '-e', q]).then((r) => r.stdout.trim())
const tmp = mkdtempSync(join(tmpdir(), 'seo-1202-'))
const procs = []
let port = Number(process.env.SEO1202_PORT ?? 8420)
async function serve(root, env = {}) {
  const p = port++
  const router = join(tmp, `router-${p}.php`)
  writeFileSync(router, `<?php $u = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);\nif ($u === '/llms.txt') { require ${JSON.stringify(join(root, 'llms.php'))}; return true; }\nrequire ${JSON.stringify(join(root, 'seo-page.php'))};\n`)
  const child = spawn('php', ['-S', `127.0.0.1:${p}`, router], { stdio: 'ignore', env: { ...process.env, ...env } })
  procs.push(child)
  for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${p}/llms.txt`); break } catch (e) { await new Promise((r) => setTimeout(r, 100)) } }
  return `http://127.0.0.1:${p}`
}
const get = async (base, path, headers = {}) => { const r = await fetch(base + path, { headers }); return { status: r.status, headers: r.headers, body: await r.text() } }
function pageLd(html) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json"([^>]*)>([\s\S]*?)<\/script>/g)].map((m) => { try { return { attrs: m[1], j: JSON.parse(m[2]) } } catch (e) { return { attrs: m[1], bad: true } } })
  const prod = blocks.find((b) => /data-sporta-ssr-product/.test(b.attrs))
  const og = (/<meta property="og:image" content="([^"]*)"/.exec(html) || [])[1]
  return { blocks, p: prod && prod.j, o: prod && prod.j && prod.j.offers, og }
}

// ------------------------------------------------------------------------------------------------ the rig's rows, saved to be put back
const A = 'cagliari-calcio-sweatshirt-navy', B = 'denver-nuggets-cap-navy', C = 'cagliari-calcio-backpack', D = 'energy-t-shirt-red-white', H = 'flash-shorts-red'
const saved = JSON.parse(await sql(`select json_arrayagg(json_object('slug', slug, 'brand_slug', brand_slug, 'sale_price', sale_price, 'sale_starts_at', sale_starts_at, 'sale_ends_at', sale_ends_at, 'active', active, 'name_en', name_en)) from products where slug in ('${A}','${B}','${C}','${D}','${H}')`))
const savedReturns = await sql("select value from settings where name = 'returns_policy'")
const savedBrand = await sql("select active from brands where slug = 'eyesportwear'")
const q = (v) => v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`
async function restore() {
  const lines = saved.map((r) => `update products set brand_slug = ${q(r.brand_slug)}, sale_price = ${q(r.sale_price)}, sale_starts_at = ${q(r.sale_starts_at)}, sale_ends_at = ${q(r.sale_ends_at)}, active = ${q(r.active)}, name_en = ${q(r.name_en)} where slug = '${r.slug}';`)
  await sql(lines.join('\n') + `\ndelete from product_variants where sku like 'SEO1202-%';\nupdate brands set active = ${q(savedBrand || 1)} where slug = 'eyesportwear';\n`
    + (savedReturns ? `update settings set value = ${q(savedReturns)} where name = 'returns_policy';` : "delete from settings where name = 'returns_policy';"))
}
async function setReturns(obj) {
  if (obj === null) return sql("delete from settings where name = 'returns_policy'")
  return sql(`insert into settings (name, value) values ('returns_policy', ${q(JSON.stringify(obj))}) on duplicate key update value = values(value)`)
}

let base
try {
  // the vehicles: A tagged Eyesportwear with one size in stock and one sold out; B one size, sold out; C no size rows; D on a sale ending 2099-01-01 21:30
  // UTC (00:30 on the 2nd in Kuwait); H hidden later
  await sql(`update products set brand_slug = 'eyesportwear' where slug = '${A}';
    update products set brand_slug = null where slug in ('${B}','${C}','${D}');
    insert into product_variants (sku, slug, size, stock) values ('SEO1202-A-M', '${A}', 'M', 4), ('SEO1202-A-L', '${A}', 'L', 0), ('SEO1202-B-1', '${B}', 'ONE', 0);
    update products set sale_price = 3.500, sale_starts_at = '2020-01-01 00:00:00', sale_ends_at = '2099-01-01 21:30:00' where slug = '${D}';`)
  await setReturns({ window_days: 2, allow_return: true, allow_exchange: true })
  base = await serve(STORE)

  head('the product head a crawler reads before any script runs')
  const a = pageLd((await get(base, `/product/${A}`)).body)
  is(a.blocks.every((b) => !b.bad) && a.p, 'product A: the Product block is there and every block parses as JSON')
  is(a.og === `${O}/images/products/${A}.jpg`, 'og:image is the product\u2019s own photo (it was the generic share card)', a.og)
  is(a.p && a.p.image === `${O}/images/products/${A}.jpg`, 'the JSON-LD image is that photo', JSON.stringify(a.p && a.p.image))
  is(a.p && a.p.brand && a.p.brand.name && a.p.brand.name !== 'Eyesportwear' && /[\u0600-\u06FF]/.test(a.p.brand.name), 'the brand is the tagged brand, in Arabic on the Arabic page', a.p && a.p.brand && a.p.brand.name)
  is(a.o && a.o.availability === 'https://schema.org/InStock', 'a size in stock: InStock', a.o && a.o.availability)
  is(a.o && a.o.itemCondition === 'https://schema.org/NewCondition' && a.o.priceCurrency === 'KWD' && a.o.price === '10.000', 'new condition, 10.000 KWD', a.o && `${a.o.itemCondition} ${a.o.price}`)
  const rp = a.o && a.o.hasMerchantReturnPolicy
  is(rp && rp.merchantReturnDays === 2 && rp.applicableCountry === 'KW' && rp.returnPolicyCategory === 'https://schema.org/MerchantReturnFiniteReturnWindow', 'the owner\u2019s return window: 2 days, Kuwait, finite', JSON.stringify(rp))
  is(a.o && !('priceValidUntil' in a.o), 'no sale, no priceValidUntil')
  const ae = pageLd((await get(base, `/product/${A}?lang=en`)).body)
  is(ae.p && ae.p.brand && ae.p.brand.name === 'Eyesportwear' && ae.o.url === `${O}/product/${A}?lang=en`, 'English: the English brand name, the English canonical as the offer url', `${ae.p && ae.p.brand && ae.p.brand.name} ${ae.o && ae.o.url}`)
  const b = pageLd((await get(base, `/product/${B}`)).body)
  is(b.o && b.o.availability === 'https://schema.org/OutOfStock', 'every size sold out: OutOfStock', b.o && b.o.availability)
  is(b.p && !b.p.brand, 'no brand tag: no brand (the shop is the seller, not the maker)')
  const c = pageLd((await get(base, `/product/${C}`)).body)
  is(c.o && !('availability' in c.o), 'no size rows: no stock claim', c.o && c.o.availability)
  const d = pageLd((await get(base, `/product/${D}`)).body)
  is(d.o && d.o.price === '3.500', 'a running sale: the sale price', d.o && d.o.price)
  is(d.o && d.o.priceValidUntil === '2099-01-02', 'priceValidUntil = the sale\u2019s last day in Kuwait (21:30 UTC is past midnight there)', d.o && d.o.priceValidUntil)
  await sql("update brands set active = 0 where slug = 'eyesportwear'")
  const a2 = pageLd((await get(base, `/product/${A}`)).body)
  is(a2.p && !a2.p.brand, 'the brand switched off: no brand claimed')
  await sql("update brands set active = 1 where slug = 'eyesportwear'")
  await setReturns({ window_days: 2, allow_return: false, allow_exchange: true })
  const a3 = pageLd((await get(base, `/product/${A}`)).body)
  is(a3.o && !a3.o.hasMerchantReturnPolicy, 'returns switched off (exchange only): no return policy')
  await setReturns(null)
  const a4 = pageLd((await get(base, `/product/${A}`)).body)
  is(a4.o && a4.o.hasMerchantReturnPolicy && a4.o.hasMerchantReturnPolicy.merchantReturnDays === 14, 'no settings row: the shop\u2019s documented default, 14 days', JSON.stringify(a4.o && a4.o.hasMerchantReturnPolicy))
  await setReturns({ window_days: 2, allow_return: true, allow_exchange: true })
  await sql(`update products set active = 0 where slug = '${H}'`)
  const h = await get(base, `/product/${H}`)
  is(h.status === 404 && !/data-sporta-ssr-product/.test(h.body), 'a hidden product: the 404, with no Product block', String(h.status))

  head('/llms.txt from the live shop')
  const listed = (await (await fetch(API + '/api.php?r=products')).json()).map((p) => p.slug).sort()
  const l = await get(base, '/llms.txt')
  const named = [...new Set([...l.body.matchAll(/\]\(https:\/\/www\.sporta\.com\.kw\/product\/([^)]+)\)/g)].map((m) => decodeURIComponent(m[1])))].sort()
  is(l.status === 200 && /^text\/plain; charset=utf-8$/i.test(l.headers.get('content-type') || ''), '200, text/plain; charset=utf-8', `${l.status} ${l.headers.get('content-type')}`)
  is(JSON.stringify(named) === JSON.stringify(listed), 'the products named are exactly the shop\u2019s listed products (the products API), slug for slug', `${named.length} named, ${listed.length} listed`)
  is(!named.includes(H) && new RegExp(`Product catalog \\(${listed.length} products`).test(l.body), 'the hidden product is not named, and the count says so')
  is(/- Returns & exchange: requests within 2 days of delivery/.test(l.body) && !/14 days/.test(l.body), 'the owner\u2019s window (2 days), and no "14 days" anywhere')
  is(new RegExp(`\\(${O.replace(/\./g, '\\.')}/product/${D}\\).*KWD 3\\.500 \\(on sale, was KWD 5\\.000\\)`).test(l.body), 'a sale: the sale price, "on sale, was" the list price')
  is(new RegExp(`/product/${B}\\).*\\(sold out\\)`).test(l.body) && !new RegExp(`/product/${C}\\).*\\(sold out\\)`).test(l.body), 'sold out only where every size is sold out (not without size rows)')
  const etag = l.headers.get('etag')
  const n1 = await get(base, '/llms.txt', { 'If-None-Match': etag }), n2 = await get(base, '/llms.txt', { 'If-None-Match': etag.replace(/"$/, '-gzip"') })
  is(etag && n1.status === 304 && n2.status === 304, 'an ETag; a repeat answers 304, also with mod_deflate\u2019s -gzip suffix', `${n1.status} ${n2.status}`)
  const evil = await get(base, '/llms.txt', { Host: 'evil.example', 'X-Forwarded-Host': 'evil.example' })
  is(!/evil\.example/.test(evil.body) && /https:\/\/www\.sporta\.com\.kw\/shop/.test(evil.body), 'the origin never comes from the request')
  await setReturns({ window_days: 1, allow_return: false, allow_exchange: true })
  is(/- Exchange \(no returns\): requests within 1 day of delivery/.test((await get(base, '/llms.txt')).body), 'exchange only, one day: "Exchange (no returns): requests within 1 day"')
  await setReturns({ window_days: 2, allow_return: true, allow_exchange: true })
  await sql(`update products set name_en = 'Probe ] [Name\\nNext' where slug = '${A}'`)
  const br = await get(base, '/llms.txt')
  const line = br.body.split('\n').find((x) => x.includes(`/product/${A})`)) || ''
  is(/^- \[Probe \) \(Name Next\]\(https:\/\/www\.sporta\.com\.kw\/product\//.test(line), 'a bracket or a line break in a name cannot break the Markdown link', line.slice(0, 70))
  await sql(`update products set name_en = ${q(saved.find((r) => r.slug === A).name_en)} where slug = '${A}'`)
  const down = await serve(STORE, { SPORTA_API_CONFIG_FILE: join(tmp, 'no-such-config.php') })
  const dl = await get(down, '/llms.txt')
  const shipped = existsSync(join(WEB, 'dist', 'llms.txt')) ? readFileSync(join(WEB, 'dist', 'llms.txt'), 'utf8') : null
  is(dl.status === 200 && shipped !== null && dl.body === shipped, 'database unreadable: the shipped static llms.txt, unchanged (never an error page)', `${dl.status}`)

  head('mutations (each rule cut from a copy of the PHP turns its check red)')
  const MUT = [
    ['no stock claim at all', 'seo-page.php', "if (!empty($product['stock_known'])) {", 'if (false) {', async (u) => pageLd((await get(u, `/product/${B}`)).body).o.availability !== 'https://schema.org/OutOfStock'],
    ['the build\u2019s 14 days instead of the owner\u2019s window', 'seo-page.php', "'merchantReturnDays' => $rules['window_days']", "'merchantReturnDays' => 14", async (u) => pageLd((await get(u, `/product/${A}`)).body).o.hasMerchantReturnPolicy.merchantReturnDays !== 2],
    ['a policy while returns are off', 'seo-page.php', "($rules['allow_return'] ?? false) === true", 'true', async (u) => { await setReturns({ window_days: 2, allow_return: false, allow_exchange: true }); const x = !!pageLd((await get(u, `/product/${A}`)).body).o.hasMerchantReturnPolicy; await setReturns({ window_days: 2, allow_return: true, allow_exchange: true }); return x }],
    ['no brand', 'seo-page.php', "if ($brand !== '') $schema['brand']", "if (false) $schema['brand']", async (u) => !pageLd((await get(u, `/product/${A}`)).body).p.brand],
    ['the sale\u2019s last day read in UTC', 'seo-page.php', '$ts - 1 + 3 * 3600', '$ts - 1', async (u) => pageLd((await get(u, `/product/${D}`)).body).o.priceValidUntil !== '2099-01-02'],
    ['the generic card as og:image', 'seo-page.php', "if (empty($override['image'])) $image = sporta_seo_image($product['image'] ?? '');", '', async (u) => pageLd((await get(u, `/product/${A}`)).body).og !== `${O}/images/products/${A}.jpg`],
    ['the static "14 days" in llms.txt', 'llms.php', '$returns = sporta_llms_returns_line($rules);', "$returns = '- Returns & exchange: within 14 days, subject to the published policy and product exclusions';", async (u) => !/requests within 2 days/.test((await get(u, '/llms.txt')).body)],
    ['llms.txt without its ETag', 'llms.php', 'sporta_seo_send_validated(sporta_llms_document($products, $rules));', 'echo sporta_llms_document($products, $rules);', async (u) => !(await get(u, '/llms.txt')).headers.get('etag')],
    ['the name not cleaned', 'llms.php', "$s = strtr($s, ['[' => '(', ']' => ')']);", '', async (u) => { await sql(`update products set name_en = 'Probe ] [Name' where slug = '${A}'`); const t = (await get(u, '/llms.txt')).body; await sql(`update products set name_en = ${q(saved.find((r) => r.slug === A).name_en)} where slug = '${A}'`); return /\[Probe \] \[Name\]/.test(t) }],
  ]
  for (const [label, file, from, to, red] of MUT) {
    const root = join(tmp, 'mut-' + MUT.findIndex((m) => m[0] === label))
    cpSync(STORE, join(root, 'api'), { recursive: true })
    cpSync(join(WEB, 'dropin', 'images'), join(root, 'images'), { recursive: true })
    copyFileSync(join(WEB, 'dist', 'index.html'), join(root, 'index.html'))
    const fp = join(root, 'api', file), src = readFileSync(fp, 'utf8')
    is(src.includes(from), `mutation "${label}": the cut text is in ${file}`)
    writeFileSync(fp, src.replace(from, to))
    const u = await serve(join(root, 'api'))
    is(await red(u), `mutation "${label}": its check goes red`)
  }
} finally {
  await restore().catch((e) => { console.log('FAIL putting the rig\u2019s rows back: ' + e.message); fail++ })
  for (const p of procs) { try { p.kill() } catch (e) { /* gone */ } }
  rmSync(tmp, { recursive: true, force: true })
}
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
