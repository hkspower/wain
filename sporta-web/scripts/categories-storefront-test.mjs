// CATEGORIES-1202, the storefront part (owner, 2026-12-02: "make catogories setup at backends"; contract CATEGORIES-1202.md):
// the shop's category chips on the REAL compiled storefront (the live capture served by scripts/lib/add-to-cart-ux-live.mjs with this checkout's
// add-ons), with the shop's public answers ?r=content and ?r=products faked per flow:
//
//   npm run test:categories-storefront     (rig-free; needs the live capture, prints SKIP without it)
//
// Asserted:
//   OWNER    the build's chips take the owner's names (both languages), the owner's order, a hidden built-in is not shown; the heading and the
//            title of /shop?category=<built-in> are the owner's name; /shop with no category keeps the app's heading.
//   CUSTOM   a custom category with listed products gets a chip; choosing it puts ?category=<slug> in the address without a reload, shows only
//            its products (the ones the build draws last are drawn too), the right count, its name as heading and title, the All chip not
//            pressed and its own chip pressed; Back, Forward, the All chip and a built-in chip give everything back; a direct load of its
//            address shows it; a custom category with no listed product, or a hidden one, gets no chip (its address = the build's "all").
//   AS BUILT no kept copy and no content route, or an answer without categories: the page exactly as the build draws it (and no extra request);
//            a kept copy with categories followed by an answer without them gives the build's words back.
//   LANGUAGE switching the language on a chosen custom category: chips, count, heading follow.
//   SHIFT    a returning visitor (kept copy) sees the chips in the first frame: the layout shift is the build's own.
// MUTATIONS: each rule cut out of a copy of sporta-features.js turns its check red; the real file is green.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP no live capture of the storefront (set SPORTA_LIVE_CAPTURE)'); process.exit(0) }
const L = liveDir()
const FEAT = readFileSync(join(PUB, 'sporta-features.js'), 'utf8')
const CAP = (f) => JSON.parse(readFileSync(join(L, 'api', f), 'utf8'))
const CONTENT = CAP('content.json'), PRODUCTS = CAP('products.json')
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg + (detail ? '  - ' + detail : '')) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const watchdog = setTimeout(() => { console.log('FAIL watchdog: the suite ran over 25 minutes'); process.exit(1) }, 25 * 60 * 1000)

// ------------------------------------------------------------------------------------------------ the data
// Three products the build draws LAST (after its first 24) become the custom category "Socks Pack" (folds to socks-pack), two more a hidden one.
const SOCKS = ['sculpt-top-grey', 'sculpt-top-navy', 'sculpt-top-taupe-brown']
const SECRET = ['sculpt-leggings-taupe-brown', 'sculpt-top-black']
const PRODS = PRODUCTS.map((p) => SOCKS.includes(p.slug) ? { ...p, category: 'Socks Pack' } : SECRET.includes(p.slug) ? { ...p, category: 'secret' } : p)
const WOMEN = PRODS.filter((p) => p.category === 'women').map((p) => p.slug)
const CATS = [
  { slug: 'men', name_en: 'Gentlemen', name_ar: 'رجالي', hidden: false },
  { slug: 'socks-pack', name_en: 'Socks', name_ar: 'جوارب', hidden: false },
  { slug: 'women', name_en: 'Ladies', name_ar: 'سيدات', hidden: false },
  { slug: 'outerwear', name_en: 'Hoodies & Jackets', name_ar: 'هوديز وجواكيت', hidden: true },
  { slug: 'accessories', name_en: 'Gear', name_ar: 'عدة', hidden: false },
  { slug: 'empty-cat', name_en: 'Empty', name_ar: 'فارغ', hidden: false },
  { slug: 'secret', name_en: 'Secret', name_ar: 'سري', hidden: true },
]
const WITH = { ...CONTENT, categories: CATS }
// The build's own chip words, as the 2026-12-02 capture draws them (the fourth is the outerwear id, and its name is now "Hoodies & Jackets" too: the category is named that everywhere).
const BUILD_AR = ['الكل', 'نساء', 'رجال', 'هوديز وجواكيت', 'إكسسوارات'], BUILD_EN = ['All', 'Women', 'Men', 'Hoodies & Jackets', 'Accessories']
const OWNER_AR = ['الكل', 'رجالي', 'جوارب', 'سيدات', 'عدة'], OWNER_EN = ['All', 'Gentlemen', 'Socks', 'Ladies', 'Gear']
const AR = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d])

const srv = await serveLive({})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

/** One page load. opts.content: object | 'absent'; opts.products: list; opts.kept: kept copy; opts.listed: remembered slug counts; opts.lang. */
async function open(path, opts = {}, featuresText = FEAT) {
  const ctx = await browser.newContext({ viewport: { width: opts.width || 390, height: 844 }, locale: 'en-US' })
  await ctx.addInitScript(([kept, listed, lang]) => {
    try {
      if (kept) localStorage.setItem('sporta_content_v1', kept)
      if (listed) localStorage.setItem('sporta_cat_listed_v1', listed)
      if (lang) localStorage.setItem('lang', lang)
    } catch (e) { /* none */ }
    window.__cls = 0
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) } catch (e) { /* none */ }
    // every painted frame: the chip row's height and the chips a shopper sees, recorded each time it changes (from the row's first frame)
    window.__rowStates = []
    const tick = () => {
      const row = document.querySelector('.catalog-page .catalog-filters')
      if (row) {
        const vis = [...row.children].filter((b) => b.getClientRects().length > 0).map((b) => b.textContent.trim()).sort().join('|')
        const s = Math.round(row.getBoundingClientRect().height) + ':' + vis
        if (window.__rowStates[window.__rowStates.length - 1] !== s) window.__rowStates.push(s)
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, [opts.kept ? JSON.stringify(opts.kept) : '', opts.listed ? JSON.stringify(opts.listed) : '', opts.lang || ''])
  const page = await ctx.newPage()
  const counts = { products: 0, content: 0 }
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)))
  await page.route(/\/sporta-features\.js(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: featuresText }))
  await page.route(/\/api\/api\.php\?r=products(&|$)/, async (r) => { counts.products++; if (opts.productsDelay) await new Promise((ok) => setTimeout(ok, opts.productsDelay)); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.products || PRODS) }) })
  await page.route(/\/api\/api\.php\?r=content(&|$)/, async (r) => {
    counts.content++
    if (opts.contentDelay) await new Promise((ok) => setTimeout(ok, opts.contentDelay))
    const c = opts.content === undefined ? WITH : opts.content
    if (c === 'absent') return r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' })
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(c) })
  })
  await page.route((u) => !u.href.startsWith(srv.base), (r) => r.abort())
  await page.goto(srv.base + path, { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(opts.wait ?? 2500)
  return { ctx, page, counts, errors }
}

/** What a shopper sees of the shop right now. */
const read = (page) => page.evaluate(() => {
  const row = document.querySelector('.catalog-page .catalog-filters')
  const rtl = document.documentElement.dir === 'rtl'
  const btns = row ? [...row.querySelectorAll(':scope > button')] : []
  const vis = btns.filter((b) => b.getClientRects().length > 0).map((b) => ({ b, r: b.getBoundingClientRect() }))
  vis.sort((x, y) => Math.abs(x.r.top - y.r.top) > 4 ? x.r.top - y.r.top : (rtl ? y.r.right - x.r.right : x.r.left - y.r.left))
  const grid = document.querySelector('.catalog-page .product-grid')
  const cards = grid ? [...grid.children].filter((c) => c.getClientRects().length > 0) : []
  const slug = (c) => { const a = c.querySelector('a[href*="/product/"]'); const m = a && /\/product\/([^/?#]+)/.exec(a.getAttribute('href')); return m ? m[1] : '' }
  const all = btns.find((b) => !b.hasAttribute('data-sporta-cat'))
  return {
    order: vis.map((v) => v.b.textContent.trim()),
    texts: btns.map((b) => b.textContent.trim()),
    html: row ? row.outerHTML : '',
    ours: btns.filter((b) => b.hasAttribute('data-sporta-cat')).map((b) => ({ slug: b.getAttribute('data-sporta-cat'), text: b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), active: b.classList.contains('is-active'), cls: b.className, type: b.type, h: b.getBoundingClientRect().height })),
    builtinH: btns[1] ? btns[1].getBoundingClientRect().height : 0,
    allPressed: all ? all.getAttribute('aria-pressed') : null, allActive: all ? all.classList.contains('is-active') : null, allCls: all ? all.className : '',
    pressedBuiltins: btns.filter((b) => !b.hasAttribute('data-sporta-cat') && b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()),
    cards: cards.map(slug), drawn: grid ? grid.children.length : 0,
    marked: document.querySelectorAll('[data-sporta-cat-out]').length,
    count: (document.querySelector('.catalog-page .catalog-result-count > span:first-child') || {}).textContent || '',
    h1: (document.querySelector('h1') || {}).textContent || '', title: document.title,
    url: location.pathname + location.search, lang: document.documentElement.lang, mark: window.__mark === 1,
    rootAttr: document.documentElement.getAttribute('data-sporta-shop-cat'),
    styleRules: (document.querySelector('style[data-sporta-categories]') || {}).textContent || '',
    cls: window.__cls, rowStates: window.__rowStates || [],
  }
})
const chip = (page, text) => page.locator('.catalog-page .catalog-filters > button', { hasText: text }).first()
const settle = (page, ms = 900) => page.waitForTimeout(ms)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// ------------------------------------------------------------------------------------------------ the checks (the mutants reuse them)
const checks = {
  /** The build's own page: no content route / no kept copy / an answer without categories. Returns the html of the chips row. */
  async asBuilt(feat = FEAT, quiet = false) {
    const out = {}
    for (const [label, opts] of [['no content route, no kept copy', { content: 'absent' }], ['an answer without categories', { content: CONTENT }]]) {
      const { ctx, page, counts, errors } = await open('/shop', opts, feat)
      const r = await read(page)
      out[label] = r
      if (!quiet) {
        is(same(r.order, BUILD_AR) && same(r.texts, BUILD_AR), `${label}: the build's five chips, its words, its order`, r.order.join(' | '))
        is(r.ours.length === 0 && r.marked === 0 && !r.rootAttr, `${label}: no chip, no mark, no marker of this block`)
        is(!/nth-child/.test(r.styleRules), `${label}: no order / hidden rule`, r.styleRules.slice(0, 80))
        is(r.allPressed === 'true' && r.allActive && r.count === AR(32) && r.drawn === 12, `${label}: All pressed, the count 32, twelve cards drawn (the build's first page)`, `${r.allPressed} ${r.count} ${r.drawn}`)
        is(counts.products === 1, `${label}: the product list is asked once (the app's own request only)`, String(counts.products))
        is(errors.length === 0, `${label}: no page error`, errors.join(' | '))
      }
      await ctx.close()
    }
    return out
  },
  /** The owner's names, order and hidden chips (Arabic, then English). */
  async owner(feat = FEAT, quiet = false) {
    const a = await open('/shop', {}, feat)
    const r = await read(a.page)
    const res = { order: same(r.order, OWNER_AR), hidden: !r.order.includes('هوديز وجواكيت') && r.texts.includes('هوديز وجواكيت'), names: r.texts.includes('رجالي') && r.texts.includes('سيدات') && r.texts.includes('عدة'),
      noEmpty: !r.ours.some((o) => o.slug === 'empty-cat' || o.slug === 'secret'), custom: r.ours.length === 1 && r.ours[0].slug === 'socks-pack' }
    if (!quiet) {
      is(res.names, 'the build’s chips carry the owner’s Arabic names', r.texts.join(' | '))
      is(res.order, 'the chips stand in the owner’s order, All first', r.order.join(' | '))
      is(res.hidden, 'a hidden built-in (outerwear) is not shown (its button is still in the page)', r.order.join(' | '))
      is(res.custom, 'a custom category with listed products gets ONE chip of its own', JSON.stringify(r.ours.map((o) => o.slug)))
      const o = r.ours[0] || {}
      is(o.type === 'button' && o.pressed === 'false' && /\bcatalog-filter\b/.test(o.cls) && /\bmin-h-11\b/.test(o.cls) && /\btext-slate-600\b/.test(o.cls), '... a <button> with the build’s classes, not pressed', o.cls)
      is(Math.abs((o.h || 0) - r.builtinH) < 0.5 && o.h >= 44, '... as tall as the build’s chips (44 px)', `${o.h} vs ${r.builtinH}`)
      is(res.noEmpty, 'a custom category with no listed product, and a hidden one, get no chip', JSON.stringify(r.ours.map((x) => x.slug)))
      is(r.allPressed === 'true' && r.h1 === 'تسوق الملابس الرياضية في الكويت', '/shop with no category: All pressed, the app’s heading', r.h1)
      is(a.counts.products === 2, 'the product list is asked once more by this block (one request per page load)', String(a.counts.products))
      await settle(a.page, 3000)
      is(a.counts.products === 2, '... and not again (no loop)', String(a.counts.products))
      is(a.errors.length === 0, 'no page error', a.errors.join(' | '))
    }
    await a.ctx.close()
    const b = await open('/shop?lang=en', { lang: 'en' }, feat)
    const e = await read(b.page)
    res.en = same(e.order, OWNER_EN)
    if (!quiet) is(res.en, 'English: the owner’s English names, same order', e.order.join(' | '))
    await b.ctx.close()
    return res
  },
  /** Choosing the custom category, and every way back. */
  async custom(feat = FEAT, quiet = false) {
    const { ctx, page, errors } = await open('/shop', {}, feat)
    await page.evaluate(() => { window.__mark = 1 })
    await chip(page, 'جوارب').click()
    await settle(page, 1500)
    const r = await read(page)
    const res = {
      url: r.url === '/shop?category=socks-pack' && r.mark,
      cards: same([...r.cards].sort(), [...SOCKS].sort()),
      count: r.count === AR(3),
      heading: r.h1 === 'جوارب' && r.title === 'جوارب — سبورتا',
      all: r.allPressed === 'false' && r.allActive === false,
      ownPressed: r.ours[0] && r.ours[0].pressed === 'true' && r.ours[0].active,
    }
    if (!quiet) {
      is(res.url, 'choosing it puts ?category=socks-pack in the address, with no reload', r.url)
      is(res.cards, 'only its three products are shown (the build draws them last: every card was drawn)', r.cards.join(','))
      is(res.count, 'the count says ٣', r.count)
      is(res.heading, 'its name is the heading and the title', `${r.h1} / ${r.title}`)
      is(res.all, 'the All chip is not pressed', `${r.allPressed} ${r.allCls}`)
      is(res.ownPressed && r.pressedBuiltins.length === 0, 'its own chip is pressed, no built-in chip is', JSON.stringify(r.ours) + r.pressedBuiltins)
    }
    // Back: everything back
    await page.goBack(); await settle(page)
    const b = await read(page)
    res.backAll = b.allPressed === 'true' && b.allActive
    res.backHeading = b.h1 === 'تسوق الملابس الرياضية في الكويت' && !/جوارب/.test(b.title)
    res.backCards = b.marked === 0 && b.cards.length === b.drawn && b.count === AR(32) && !b.rootAttr
    if (!quiet) {
      is(b.url === '/shop' && b.mark, 'Back: the address is /shop again, same page', b.url)
      is(res.backCards, 'Back: every card is shown again, the count is ٣٢', `${b.cards.length}/${b.drawn} ${b.count}`)
      is(res.backAll, 'Back: the All chip is pressed again', `${b.allPressed} ${b.allCls}`)
      is(res.backHeading, 'Back: the app’s heading and title', `${b.h1} / ${b.title}`)
    }
    // Forward: chosen again
    await page.goForward(); await settle(page)
    const f = await read(page)
    res.forward = f.url === '/shop?category=socks-pack' && same([...f.cards].sort(), [...SOCKS].sort()) && f.count === AR(3)
    if (!quiet) is(res.forward, 'Forward: the custom category is chosen again', `${f.url} ${f.cards.length} ${f.count}`)
    // The All chip
    await chip(page, 'الكل').click(); await settle(page)
    const a = await read(page)
    res.allChip = a.url === '/shop' && a.marked === 0 && a.count === AR(32) && a.allPressed === 'true' && a.allActive && a.ours[0].pressed === 'false'
    if (!quiet) is(res.allChip, 'the All chip: everything back, All pressed, the custom chip not', `${a.url} ${a.marked} ${a.count} ${a.allPressed} ${a.ours[0] && a.ours[0].pressed}`)
    // custom, then a built-in chip
    await chip(page, 'جوارب').click(); await settle(page)
    await chip(page, 'سيدات').click(); await settle(page)
    const w = await read(page)
    res.builtin = w.url === '/shop?category=women' && w.marked === 0 && w.cards.length === Math.min(12, WOMEN.length) && w.cards.every((s) => WOMEN.includes(s)) && w.count === AR(WOMEN.length) && w.pressedBuiltins.join() === 'سيدات' && w.allPressed === 'false' && w.ours[0].pressed === 'false' && w.h1 === 'سيدات'
    if (!quiet) is(res.builtin, 'from the custom category to a built-in chip: its products only (the build’s filter), its chip pressed, the owner’s name as heading', `${w.url} ${w.count} ${w.pressedBuiltins} ${w.allPressed} ${w.h1}`)
    // back from the built-in to the custom one
    await page.goBack(); await settle(page)
    const k = await read(page)
    res.backToCustom = k.url === '/shop?category=socks-pack' && same([...k.cards].sort(), [...SOCKS].sort()) && k.allPressed === 'false' && k.h1 === 'جوارب'
    if (!quiet) is(res.backToCustom, 'Back from the built-in: the custom category again', `${k.url} ${k.cards.length} ${k.allPressed} ${k.h1}`)
    if (!quiet) is(errors.length === 0, 'no page error in the whole flow', errors.join(' | '))
    await ctx.close()
    return res
  },
  async direct(feat = FEAT, quiet = false) {
    const { ctx, page } = await open('/shop?category=socks-pack', {}, feat)
    const r = await read(page)
    const ok = same([...r.cards].sort(), [...SOCKS].sort()) && r.count === AR(3) && r.h1 === 'جوارب' && r.allPressed === 'false'
    if (!quiet) is(ok, 'a direct load of /shop?category=socks-pack shows the category', `${r.cards.length} ${r.count} ${r.h1} ${r.allPressed}`)
    await ctx.close()
    return ok
  },
  async noChipAddress(feat = FEAT, quiet = false) {
    const res = {}
    for (const slug of ['empty-cat', 'secret']) {
      const { ctx, page } = await open('/shop?category=' + slug, {}, feat)
      const r = await read(page)
      res[slug] = r.marked === 0 && r.count === AR(32) && r.allPressed === 'true' && r.h1 === 'تسوق الملابس الرياضية في الكويت' && !r.rootAttr
      if (!quiet) is(res[slug], `/shop?category=${slug} (no chip): the build's "all", the app's heading`, `${r.marked} ${r.count} ${r.allPressed} ${r.h1}`)
      await ctx.close()
    }
    return res
  },
  async builtinHeading(feat = FEAT, quiet = false) {
    const a = await open('/shop?category=men', {}, feat)
    const r = await read(a.page)
    const ok = r.h1 === 'رجالي' && r.title === 'رجالي — سبورتا' && r.pressedBuiltins.join() === 'رجالي'
    if (!quiet) is(ok, '/shop?category=men: the owner’s name as heading and title, its chip pressed', `${r.h1} / ${r.title} / ${r.pressedBuiltins}`)
    await a.ctx.close()
    const b = await open('/shop?category=outerwear', {}, feat)
    const h = await read(b.page)
    if (!quiet) is(h.cards.length === 11 && h.h1 === 'هوديز وجواكيت', '/shop?category=outerwear while hidden: its products are still reachable by address', `${h.cards.length} ${h.h1}`)
    await b.ctx.close()
    return ok
  },
  async language(feat = FEAT, quiet = false) {
    const { ctx, page, errors } = await open('/shop?category=socks-pack', {}, feat)
    const btn = page.locator('.app-header .navbar-language').first()
    if (!(await btn.count())) { is(false, 'the language button is on the page'); await ctx.close(); return {} }
    await btn.click(); await settle(page, 1500)
    const r = await read(page)
    const res = { order: same(r.order, OWNER_EN), count: r.count === '3', heading: r.h1 === 'Socks' && r.title === 'Socks — Sporta', cards: same([...r.cards].sort(), [...SOCKS].sort()) }
    if (!quiet) {
      is(r.lang === 'en' && res.order, 'after switching to English: the owner’s English names in the owner’s order', r.order.join(' | '))
      is(res.cards && res.count, '... still only its products, the count 3', `${r.cards.length} ${r.count}`)
      is(res.heading, '... the heading and title in English', `${r.h1} / ${r.title}`)
      is(errors.length === 0, 'no page error', errors.join(' | '))
    }
    await ctx.close()
    return res
  },
  /** A kept copy with categories, then an answer without them (a server without the setting): the build's words come back. */
  async oldServer(feat = FEAT, quiet = false) {
    const { ctx, page } = await open('/shop', { kept: WITH, listed: { 'socks-pack': 3 }, content: CONTENT, contentDelay: 1500, wait: 3500 }, feat)
    const r = await read(page)
    const ok = same(r.order, BUILD_AR) && r.ours.length === 0 && !/nth-child/.test(r.styleRules)
    if (!quiet) is(ok, 'a kept copy with categories, then an answer without them: the build’s five chips and words again', r.order.join(' | '))
    await ctx.close()
    return ok
  },
  /** The layout shift of the chips. The page itself shifts a lot in this harness (the build's cards grow when their photos load: about 0.5
   *  with or without this block), so the chips are measured where they are: the row's height and the chips it shows, every painted frame from
   *  the row's first one. A returning visitor (kept copy + remembered list) must see ONE state: the final chips in the first frame. */
  async shift(feat = FEAT, quiet = false) {
    const warm = await open('/shop', { kept: WITH, listed: { 'socks-pack': 3 }, productsDelay: 1200, wait: 3500 }, feat)
    const w = await read(warm.page)
    await warm.ctx.close()
    const cold = await open('/shop', { productsDelay: 1200, wait: 3500 }, feat)
    const c = await read(cold.page)
    await cold.ctx.close()
    // the chips a shopper sees, frame by frame (the row's height also changes when the shop's web font replaces the fallback: that is the
    // build's own, measured on its own page too, so heights are printed, not judged)
    const chipsOf = (st) => [...new Set(st.map((s) => s.slice(s.indexOf(':') + 1)))]
    const ok = chipsOf(w.rowStates).length === 1
    if (!quiet) {
      is(same(w.order, OWNER_AR), 'returning visitor: the owner’s chips', w.order.join(' | '))
      is(ok, 'returning visitor: the chips are final in the row’s first painted frame (none appears, goes or is renamed later)', w.rowStates.join(' -> '))
      is(chipsOf(c.rowStates).length <= 3, 'first visit (names from the content answer, the custom chip after the product list): the chips change at most twice',
        c.rowStates.join(' -> '))
      console.log(`     (page layout shift, build cards included: returning ${w.cls.toFixed(4)}, first visit ${c.cls.toFixed(4)})`)
    }
    return ok
  },
}

head('as the build draws it')
await checks.asBuilt()
head('the owner’s names, order and hidden chips')
await checks.owner()
await checks.builtinHeading()
head('a custom category')
await checks.custom()
await checks.direct()
await checks.noChipAddress()
head('language, an older server, layout shift')
await checks.language()
await checks.oldServer()
await checks.shift()

head('mutations (each rule cut from a copy of sporta-features.js turns its check red)')
const R = { cat: FEAT.indexOf('CATEGORIES-1202 (2026-12-02'), meta: FEAT.indexOf('/* ===== META-1117 - the description'), site: FEAT.indexOf('/* ===== SITE CONTENT - begin') }
function cut(from, to, region) {
  const i = FEAT.indexOf(from, R[region])
  if (i < 0) return null
  return FEAT.slice(0, i) + to + FEAT.slice(i + from.length)
}
const MUT = [
  ['SITE CONTENT keeps no categories', 'if (cats.length) out.categories = cats', '', 'site', async (f) => !(await checks.owner(f, true)).names],
  ['the owner’s names are not written', 'texts.set(t, { orig: rec ? rec.orig : t.nodeValue, written: want })\n        t.nodeValue = want', '', 'cat', async (f) => !(await checks.owner(f, true)).names],
  ['the owner’s order is not applied', "'{order:' + at(BUILTIN[b]) + '}'", "'{}'", 'cat', async (f) => !(await checks.owner(f, true)).order],
  ['a hidden built-in is shown', "'{display:none !important}'", "'{}'", 'cat', async (f) => !(await checks.owner(f, true)).hidden],
  ['a custom category with no listed product gets a chip', 'listed[cats[i].slug] > 0', 'true', 'cat', async (f) => !(await checks.owner(f, true)).noEmpty],
  ['the other cards are not hidden', "[data-sporta-cat-out]{display:none !important}", '[data-sporta-cat-out]{}', 'cat', async (f) => !(await checks.direct(f, true))],
  ['the build’s load-more is not pressed', 'try { btn.click() } catch (e) { /* the cards drawn so far stay */ }', '', 'cat', async (f) => !(await checks.direct(f, true))],
  ['the count is not written', 'if (t.nodeValue !== want) t.nodeValue = want\n        countRec.written = want', 'countRec.written = want', 'cat', async (f) => !(await checks.custom(f, true)).count],
  ['the All chip stays pressed', "if (btn.getAttribute('aria-pressed') !== 'false') btn.setAttribute('aria-pressed', 'false')", '', 'cat', async (f) => !(await checks.custom(f, true)).all],
  ['the All chip is not put back', "if (el.getAttribute('aria-pressed') !== 'true') el.setAttribute('aria-pressed', 'true')", '', 'cat', async (f) => !(await checks.custom(f, true)).backAll],
  ['the cards are not given back', "else if (c.hasAttribute('data-sporta-cat-out')) c.removeAttribute('data-sporta-cat-out')", '', 'cat', async (f) => !(await checks.custom(f, true)).backCards],
  ['the build’s names are not put back', 'if (!e) { if (rec) { t.nodeValue = rec.orig; texts.delete(t) } continue }', 'if (!e) continue', 'cat', async (f) => !(await checks.oldServer(f, true))],
  ['the page\u2019s language is not followed', "function lang() { return /^en/i.test(document.documentElement.getAttribute('lang') || '') ? 'en' : 'ar' }", "function lang() { return 'ar' }", 'cat', async (f) => !(await checks.language(f, true)).order],
  ['the chips are not drawn in the first frame (remembered list ignored)', 'if (!listed) listed = readListed()', '', 'cat', async (f) => !(await checks.shift(f, true))],
  ['META-1117 ignores the owner’s names', "var label = typeof own === 'string' && own ? own : (", 'var label = (', 'meta', async (f) => !(await checks.builtinHeading(f, true))],
  ['META-1117 does not give the heading back', "if (w.h1 && w.h1.isConnected && (w.h1.textContent || '') === w.text) w.h1.textContent = w.orig", '', 'meta', async (f) => !(await checks.custom(f, true)).backHeading],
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
