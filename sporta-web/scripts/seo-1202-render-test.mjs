// SEO-1202 (2026-12-02, owner: "check seo"): what Google reads AFTER the page's scripts ran, on the REAL compiled storefront (the live capture served
// by scripts/lib/add-to-cart-ux-live.mjs with this checkout's add-ons), with the shop's public answers faked per flow:
//
//   npm run test:seo-1202-render     (rig-free; needs the live capture, prints SKIP without it)
//
// The live render scan of 2026-12-02 (scripts/live-seo-render-probe.mjs) found, in the Product JSON-LD the app writes into <head>:
//   - a return policy of 14 days on every product (hard-coded in the build) while the owner's window (settings.returns_policy) said 2;
//   - no stock state at all on a product with sizes in stock (JSONLD-1117 dropped every InStock because it could not know);
// and on /catalogue a second <h1> "Page not found" (the app's hidden not-found section kept its words: the soft-404 signal).
// Asserted here, each with its own flow:
//   PRODUCT  InStock while a size is in stock / OutOfStock when every size is sold out / no claim without size rows / InStock dropped and OutOfStock
//            kept while the stock list cannot be read; the owner's window as merchantReturnDays; no policy while returns are off, while the window
//            is unknown (no content route), and until the content answers (then it appears: a late answer is applied); a returning visitor's kept
//            copy is replaced by the fresh window; the brand is the plate's maker, never "SPORTA"; the price is the app's; one Product block; a
//            server-written block (data-sporta-ssr-*) is left as the server wrote it; writing again changes nothing (idempotent);
//   SHOP     the list's offers carry each product's own stock state;
//   STORE    the shell's OnlineStore loses priceRange / paymentAccepted (JSONLD-1117, unchanged);
//   CATALOGUE /catalogue has one <h1> with text, and no "not found" words anywhere in the document (Arabic and English, after a language switch);
//            leaving it for an unknown path gives the app's "Page not found" back its words (a real 404 is untouched).
// MUTATIONS: each rule cut out of a copy of sporta-features.js turns its check red (nine mutants), and the real file is green.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP no live capture of the storefront (set SPORTA_LIVE_CAPTURE)'); process.exit(0) }
const L = liveDir()
const FEAT = readFileSync(join(PUB, 'sporta-features.js'), 'utf8')
const CAP = (f) => JSON.parse(readFileSync(join(L, 'api', f), 'utf8'))
const STOCK = CAP('stock.json'), CONTENT = CAP('content.json')
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg + (detail ? '  - ' + detail : '')) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const IN = 'https://schema.org/InStock', OUT = 'https://schema.org/OutOfStock'
const watchdog = setTimeout(() => { console.log('FAIL watchdog: the suite ran over 20 minutes'); process.exit(1) }, 20 * 60 * 1000)

const srv = await serveLive({})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

/** One page load. opts.stock: rows | 'fail'; opts.content: object | 'absent' | {delay, body}; opts.kept: a kept copy for localStorage; opts.lang. */
async function open(path, opts = {}, featuresText = FEAT) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' })
  await ctx.addInitScript(([kept, lang]) => {
    try { if (kept) localStorage.setItem('sporta_content_v1', kept); if (lang) localStorage.setItem('lang', lang) } catch (e) { /* none */ }
  }, [opts.kept ? JSON.stringify(opts.kept) : '', opts.lang || ''])
  const page = await ctx.newPage()
  const counts = { stock: 0, content: 0 }
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)))
  await page.route(/\/sporta-features\.js(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: featuresText }))
  await page.route(/\/api\/api\.php\?r=stock(&|$)/, async (r) => {
    counts.stock++
    if (opts.stock === 'fail') return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"x"}' })
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.stock || STOCK) })
  })
  await page.route(/\/api\/api\.php\?r=content(&|$)/, async (r) => {
    counts.content++
    const c = opts.content === undefined ? CONTENT : opts.content
    if (c === 'absent') return r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' })
    if (c && c.delay) await new Promise((ok) => setTimeout(ok, c.delay))
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(c && c.delay ? c.body : c) })
  })
  // nothing leaves this machine: a request to another host (a web font, a map) is refused at once, so 'load' is not held up
  await page.route((u) => !u.href.startsWith(srv.base), (r) => r.abort())
  await page.goto(srv.base + path, { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(opts.wait ?? 2500)
  return { ctx, page, counts, errors }
}
const flat = (x) => Array.isArray(x) ? x.flatMap(flat) : x && x['@graph'] ? flat(x['@graph']) : x ? [x] : []
async function ld(page) {
  return page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => {
    let j = null; try { j = JSON.parse(s.textContent) } catch (e) { j = { __bad: true } }
    return { ssr: s.hasAttribute('data-sporta-ssr-product') || s.hasAttribute('data-sporta-ssr-catalogue'), route: s.dataset.route === 'true', text: s.textContent, j }
  }))
}
async function product(page) {
  const all = await ld(page)
  const items = all.flatMap((b) => flat(b.j).filter((e) => e && e['@type'] === 'Product').map((e) => ({ e, b })))
  const p = items[0] && items[0].e, o = p && [].concat(p.offers || [])[0] || {}
  const rp = o.hasMerchantReturnPolicy
  return { n: items.length, p, o, rp, all }
}
const withReturns = (r) => ({ ...CONTENT, returns: { ...CONTENT.returns, ...r } })
const stockWithout = (slug) => STOCK.filter((v) => v.slug !== slug)

// ------------------------------------------------------------------------------------------------ the checks, as functions (the mutants reuse them)
const checks = {
  async inStockDays(feat = FEAT, quiet = false) {
    const { ctx, page, counts, errors } = await open('/product/cagliari-calcio-sweatshirt-navy', {}, feat)
    const r = await product(page)
    const res = { avail: r.o.availability === IN, days: r.rp && r.rp.merchantReturnDays === 2 && r.rp.returnPolicyCategory === 'https://schema.org/MerchantReturnFiniteReturnWindow' }
    if (!quiet) {
      is(r.n === 1, 'product (Arabic): one Product block after render', String(r.n))
      is(res.avail, 'product with sizes in stock: availability InStock (from the public stock list)', String(r.o.availability))
      is(res.days, 'its return policy says the owner’s window: 2 days, finite window', JSON.stringify(r.rp))
      is(r.rp && r.rp.applicableCountry === 'KW', '... for Kuwait', r.rp && r.rp.applicableCountry)
      is(r.rp && !('returnFees' in r.rp) && !('returnMethod' in r.rp), '... and only what the server head says too (no "free", no "by mail": no setting backs them)', JSON.stringify(r.rp))
      is(!('priceValidUntil' in r.o) && !('shippingDetails' in r.o), 'no "valid for a year" date and no flat 1 KWD / 0-1 day delivery (the build\u2019s, not the owner\u2019s)', Object.keys(r.o).join(','))
      is(r.p && r.p.brand && r.p.brand.name && !/^sporta$/i.test(r.p.brand.name), 'the brand is the plate’s maker, not "SPORTA"', r.p && r.p.brand && r.p.brand.name)
      is(r.o.price === '10.000' && r.o.priceCurrency === 'KWD', 'the price is the app’s own (10.000 KWD)', `${r.o.price} ${r.o.priceCurrency}`)
      const settled = counts.stock
      await page.waitForTimeout(4000)
      is(settled >= 1 && counts.stock === settled, 'the stock list is read once the page settles and not again (no loop; the extra read is at most one a minute)', `${settled} -> ${counts.stock}`)
      is(errors.length === 0, 'no page error', errors.join(' | '))
      // idempotent: writing again (as a late answer does) changes nothing
      const before = r.all.map((b) => b.text).join('\n')
      await page.evaluate(() => { window.dispatchEvent(new Event('sporta:content')); window.dispatchEvent(new Event('sporta:content')) })
      await page.waitForTimeout(300)
      const after = (await ld(page)).map((b) => b.text).join('\n')
      is(before === after, 'writing the blocks again changes nothing (idempotent)')
    }
    await ctx.close()
    return res
  },
  async english() {
    const { ctx, page } = await open('/product/cagliari-calcio-sweatshirt-navy?lang=en', { lang: 'en' })
    const r = await product(page)
    is(r.o.availability === IN && r.rp && r.rp.merchantReturnDays === 2, 'product (English): InStock and 2 days too', `${r.o.availability} ${r.rp && r.rp.merchantReturnDays}`)
    is(r.p && r.p.brand && r.p.brand.name === 'Eyesportwear', 'English brand: Eyesportwear', r.p && r.p.brand && r.p.brand.name)
    await ctx.close()
  },
  async soldOut() {
    const { ctx, page } = await open('/product/denver-nuggets-cap-navy')
    const r = await product(page)
    is(r.o.availability === OUT, 'every size sold out: OutOfStock', String(r.o.availability))
    await ctx.close()
  },
  async noRows() {
    const { ctx, page } = await open('/product/cloudsoft-top-grey', { stock: stockWithout('cloudsoft-top-grey') })
    const r = await product(page)
    is(r.n === 1 && !('availability' in r.o), 'a product with no size rows: no stock claim', String(r.o.availability))
    await ctx.close()
  },
  async stockFails() {
    const a = await open('/product/cagliari-calcio-sweatshirt-navy', { stock: 'fail' })
    const r = await product(a.page)
    is(!('availability' in r.o), 'the stock list cannot be read: InStock is dropped (no claim the page cannot back)', String(r.o.availability))
    await a.ctx.close()
    // the build's own stock read fails too, so it writes InStock even for the sold-out cap: that claim goes as well
    const b = await open('/product/denver-nuggets-cap-navy', { stock: 'fail' })
    const s = await product(b.page)
    is(!('availability' in s.o), '... the same on a sold-out product whose state the build could not read either', String(s.o.availability))
    await b.ctx.close()
  },
  async returnsOff(feat = FEAT, quiet = false) {
    const { ctx, page } = await open('/product/cagliari-calcio-sweatshirt-navy', { content: withReturns({ allow_return: false }) }, feat)
    const r = await product(page)
    const ok = r.n === 1 && !r.rp
    if (!quiet) is(ok, 'returns switched off (exchange only): no return policy claimed', JSON.stringify(r.rp))
    await ctx.close()
    return ok
  },
  async contentAbsent() {
    const { ctx, page } = await open('/product/cagliari-calcio-sweatshirt-navy', { content: 'absent' })
    const r = await product(page)
    is(!r.rp && r.o.availability === IN, 'no content route (window unknown): no return policy, the stock state still holds', `${JSON.stringify(r.rp)} ${r.o.availability}`)
    await ctx.close()
  },
  async lateContent(feat = FEAT, quiet = false) {
    const { ctx, page } = await open('/product/cagliari-calcio-sweatshirt-navy', { content: { delay: 2500, body: withReturns({ window_days: 3 }) }, wait: 0 }, feat)
    // wait for the app's Product block itself (the content answer is held 2.5 s), so "no policy" is read on a block that exists
    let early = await product(page)
    for (let i = 0; i < 40 && early.n === 0; i++) { await page.waitForTimeout(50); early = await product(page) }
    await page.waitForTimeout(3500)
    const late = await product(page)
    const ok = early.n === 1 && !early.rp && late.rp && late.rp.merchantReturnDays === 3
    if (!quiet) {
      is(early.n === 1, 'before the window is known: the app\u2019s Product block is already there', String(early.n))
      is(!early.rp, 'before the window is known: no return policy (never the build’s 14)', JSON.stringify(early.rp))
      is(late.rp && late.rp.merchantReturnDays === 3, 'when the content answers late: the policy appears with the owner’s window (3)', JSON.stringify(late.rp))
    }
    await ctx.close()
    return ok
  },
  async keptCopy() {
    const kept = { v: 1, overrides: [], contact: {}, share: { enabled: true, text_en: '', text_ar: '' }, site_icon: null, returns: { window_days: 7, allow_return: true, allow_exchange: true, intro_en: '', intro_ar: '', points_en: [], points_ar: [] } }
    const { ctx, page } = await open('/product/cagliari-calcio-sweatshirt-navy', { kept })
    const r = await product(page)
    is(r.rp && r.rp.merchantReturnDays === 2, 'a returning visitor’s kept copy (7 days) is replaced by the fresh window (2)', JSON.stringify(r.rp))
    await ctx.close()
  },
  async ssrUntouched(feat = FEAT, quiet = false) {
    const { ctx, page } = await open('/product/cagliari-calcio-sweatshirt-navy', {}, feat)
    const text = JSON.stringify({ '@context': 'https://schema.org', '@type': 'CollectionPage', mainEntity: { '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', position: 1, item: { '@type': 'Product', name: 'x', url: 'https://www.sporta.com.kw/product/denver-nuggets-cap-navy', offers: { '@type': 'Offer', price: '1.000', priceCurrency: 'KWD', availability: IN, hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', merchantReturnDays: 14 } } } }] } })
    await page.evaluate((t) => { const s = document.createElement('script'); s.type = 'application/ld+json'; s.setAttribute('data-sporta-ssr-catalogue', 'true'); s.id = 'ssr-probe'; s.textContent = t; document.head.appendChild(s) }, text)
    await page.waitForTimeout(1500)
    const now = await page.evaluate(() => document.getElementById('ssr-probe').textContent)
    const ok = now === text
    if (!quiet) is(ok, 'a block the server wrote (data-sporta-ssr-catalogue) is left exactly as the server wrote it')
    await ctx.close()
    return ok
  },
  async aboutFaq(feat = FEAT, quiet = false) {
    const { ctx, page } = await open('/about', { wait: 3500 }, feat)
    const faq = () => page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).find((t) => t.indexOf('FAQPage') >= 0) || '')
    // what the ABOUT block does with live brand names: another block rewrites the FAQ script after this one fixed it
    const t1 = await page.evaluate(() => { const s = [...document.querySelectorAll('script[type="application/ld+json"]')].find((x) => x.textContent.indexOf('FAQPage') >= 0); if (!s) return ''; s.textContent = s.textContent.replace('FAQPage', 'FAQPage').replace(/"text":"/, '"text":"PROBE-EDIT '); return s.textContent })
    await page.evaluate(() => { window.dispatchEvent(new Event('sporta:content')) })
    await page.waitForTimeout(400)
    const t2 = await faq()
    const ok = t1 !== '' && /PROBE-EDIT/.test(t1) && t2 === t1
    if (!quiet) is(ok, '/about: a later re-fix keeps the FAQ structured data the ABOUT block wrote (it is not put back to the build\u2019s words)', t1 === t2 ? '' : 'changed')
    await ctx.close()
    return ok
  },
  async shopList() {
    const { ctx, page } = await open('/shop')
    const all = await ld(page)
    const items = all.flatMap((b) => flat(b.j)).filter((e) => e && e['@type'] === 'ItemList').flatMap((l) => (l.itemListElement || []).map((x) => x.item || x))
    const by = (slug) => items.find((p) => String(p.url || '').endsWith('/product/' + slug))
    const c = by('cagliari-calcio-sweatshirt-navy'), d = by('denver-nuggets-cap-navy')
    is(items.length > 0, '/shop: the app’s product list block is there', String(items.length))
    is(c && c.offers && c.offers.availability === IN, '/shop list: a product with sizes in stock says InStock', c && c.offers && c.offers.availability)
    is(d && d.offers && d.offers.availability === OUT, '/shop list: a sold-out product says OutOfStock (the build wrote InStock for all)', d && d.offers && d.offers.availability)
    const store = all.flatMap((b) => flat(b.j)).find((e) => e && e['@type'] === 'OnlineStore')
    is(store && !('priceRange' in store) && !('paymentAccepted' in store), 'the shell’s OnlineStore has no priceRange / paymentAccepted (JSONLD-1117)')
    await ctx.close()
  },
  // ---------------------------------------------------------------------------------------------- /catalogue
  async catalogue(feat = FEAT, quiet = false) {
    const { ctx, page, errors } = await open('/catalogue', { wait: 3500 }, feat)
    const read = () => page.evaluate(() => {
      const h1 = [...document.querySelectorAll('h1')].filter((h) => h.textContent.trim() !== '').map((h) => h.textContent.trim())
      const main = document.getElementById('main'), host = document.getElementById('sporta-catalogue')
      let outside = ''
      if (main) for (const c of main.children) if (c !== host) outside += c.textContent
      return { h1, outside: outside.trim(), nf: /غير موجودة|not found/i.test(document.body.textContent), cards: document.querySelectorAll('.scat-card').length, lang: document.documentElement.lang }
    })
    const a = await read()
    const ok = a.h1.length === 1 && !a.nf && a.outside === ''
    if (!quiet) {
      is(a.cards > 0, '/catalogue: the catalogue is drawn', String(a.cards))
      is(a.h1.length === 1, '/catalogue (Arabic): one <h1> with text', JSON.stringify(a.h1))
      is(!a.nf && a.outside === '', '... and no "Page not found" words anywhere in the document (the soft-404 signal)', a.outside.slice(0, 60))
      // a language switch: React writes the not-found section again, in English
      const btn = page.locator('.app-header .navbar-language').first()
      if (await btn.count()) {
        await btn.click()
        await page.waitForTimeout(1500)
        const b = await read()
        is(b.lang === 'en' && b.h1.length === 1 && !b.nf && b.outside === '', '/catalogue after switching to English: still one <h1>, still no not-found words', `${b.lang} ${JSON.stringify(b.h1)} ${b.outside.slice(0, 40)}`)
      } else is(false, 'the language button is on the page')
      is(errors.length === 0, '/catalogue: no page error', errors.join(' | '))
    }
    await ctx.close()
    return ok
  },
  async catalogueSwitch(feat = FEAT, quiet = false) {
    const { ctx, page } = await open('/catalogue', { wait: 3500 }, feat)
    const read = () => page.evaluate(() => ({ nf: /الصفحة غير موجودة|page not found/i.test(document.body.textContent), lang: document.documentElement.lang }))
    const btn = page.locator('.app-header .navbar-language').first()
    await btn.click()
    await page.waitForTimeout(1500)
    const b = await read()
    // React rewrites a text node in place (nodeValue only) when only its words change: nothing else on the page moves, so only an observer of the
    // section's text sees it. Done here the way React does it, with nothing else changing.
    const wrote = await page.evaluate(() => {
      const main = document.getElementById('main')
      const sec = main && [...main.children].find((c) => c.id !== 'sporta-catalogue')
      if (!sec) return false
      const w = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT), t = w.nextNode()
      if (!t) return false
      t.nodeValue = 'Page not found'
      return true
    })
    await page.waitForTimeout(400)
    const c = await read()
    const ok = !b.nf && wrote && !c.nf
    if (!quiet) {
      is(!b.nf, '(switch flow) no not-found words after the switch', JSON.stringify(b))
      is(wrote && !c.nf, 'a text the app rewrites in place inside the hidden section is emptied again', JSON.stringify(c))
    }
    await ctx.close()
    return ok
  },
  async leave(feat = FEAT, quiet = false) {
    const { ctx, page } = await open('/catalogue', { wait: 3500 }, feat)
    await page.evaluate(() => { history.pushState({}, '', '/zz-no-such-page'); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
    await page.waitForTimeout(1500)
    const r = await page.evaluate(() => ({ path: location.pathname, nf: /الصفحة غير موجودة|page not found/i.test(document.body.textContent), host: !!document.getElementById('sporta-catalogue') }))
    const ok = r.nf && !r.host
    if (!quiet) is(ok, 'leaving /catalogue for an unknown path: the app’s 404 shows its own words again (nothing of the catalogue left)', JSON.stringify(r))
    const fresh = await open('/zz-no-such-page', {}, feat)
    const f = await fresh.page.evaluate(() => /الصفحة غير موجودة|page not found/i.test(document.body.textContent))
    if (!quiet) is(f, 'a real unknown address keeps its "Page not found" words')
    await fresh.ctx.close()
    await ctx.close()
    return ok
  },
}

head('product pages (the Product block Google reads after render)')
await checks.inStockDays()
await checks.english()
await checks.soldOut()
await checks.noRows()
await checks.stockFails()
await checks.returnsOff()
await checks.contentAbsent()
await checks.lateContent()
await checks.keptCopy()
await checks.ssrUntouched()
await checks.aboutFaq()
head('the shop list and the store block')
await checks.shopList()
head('/catalogue')
await checks.catalogue()
await checks.catalogueSwitch()
await checks.leave()

head('mutations (each rule cut from a copy of sporta-features.js turns its check red)')
const START = FEAT.indexOf('JSONLD-1117 - the structured data'), CAT = FEAT.indexOf('CATALOGUE-1118 - begin')
function cut(from, to, region) {
  const i = FEAT.indexOf(from, region === 'cat' ? CAT : START)
  if (i < 0) return null
  return FEAT.slice(0, i) + to + FEAT.slice(i + from.length)
}
const MUT = [
  ['a later edit by another block is put back to the app\u2019s words', "if (original && original.has(node) && cur !== original.get(node) && cur !== (written && written.get(node))) original.set(node, cur)", '', 'j', async (f) => !(await checks.aboutFaq(f, true))],
  ['the build\u2019s "valid for a year" date stays', "if ('priceValidUntil' in o) { delete o.priceValidUntil; changed = true }", '', 'j', async (f) => { const { ctx, page } = await open('/product/cagliari-calcio-sweatshirt-navy', {}, f); const r = await product(page); await ctx.close(); return 'priceValidUntil' in r.o }],
  ['the stock list no longer decides availability', "if (stock && stock.__ok && slug) {", 'if (false) {', 'j', async (f) => !(await checks.inStockDays(f, true)).avail],
  ['the owner’s window is no longer written', 'pol.merchantReturnDays = rules.days; changed = true', 'changed = changed', 'j', async (f) => !(await checks.inStockDays(f, true)).days],
  ['the policy is kept while returns are off', 'if (!rules || !rules.on) { delete o.hasMerchantReturnPolicy; changed = true }', 'if (!rules) { delete o.hasMerchantReturnPolicy; changed = true }', 'j', async (f) => !(await checks.returnsOff(f, true))],
  ['server blocks are edited too', "if (node.hasAttribute('data-sporta-ssr-product') || node.hasAttribute('data-sporta-ssr-catalogue')) return", '', 'j', async (f) => !(await checks.ssrUntouched(f, true))],
  ['a late content answer is not applied', "window.addEventListener('sporta:content', function () { try { refixAll() } catch (e) { /* the blocks stay as they are */ } })", '', 'j', async (f) => !(await checks.lateContent(f, true))],
  ['each fix starts from the edited text, not the app’s', "var raw = original && original.has(node) ? original.get(node) : cur", "var raw = cur", 'j', async (f) => !(await checks.lateContent(f, true))],
  ['the not-found words are not emptied', "main.setAttribute('data-sporta-cat', '1')\n      quiet()", "main.setAttribute('data-sporta-cat', '1')", 'cat', async (f) => !(await checks.catalogue(f, true))],
  ['what React writes again is not emptied', 'quietMo.observe(main, { childList: true, subtree: true, characterData: true })', 'quietMo.observe(main, { childList: true })', 'cat', async (f) => !(await checks.catalogueSwitch(f, true))],
  ['leaving does not give the words back', "if (e[0].isConnected && e[0].nodeValue === '') e[0].nodeValue = e[1]", 'void e', 'cat', async (f) => !(await checks.leave(f, true))],
]
for (const [label, from, to, region, red] of MUT) {
  const m = cut(from, to, region)
  if (m === null) { is(false, `mutation "${label}": the cut text is in sporta-features.js`); continue }
  is(await red(m), `mutation "${label}": its check goes red`)
}

clearTimeout(watchdog)
await browser.close()
await srv.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
