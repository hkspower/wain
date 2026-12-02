// READ-ONLY look at the LIVE /backends Inventory screen (the compiled admin plus the live add-ons), so a redesign is
// written against the real markup. Nothing signs in and nothing is written: every /api/admin call is answered in the
// browser with sample data built from the PUBLIC products and stock routes, and every non-GET request is answered locally.
//
//   node scripts/live-admin-inventory-probe.mjs     (on the VPS, Playwright image; the sandbox cannot reach the site)
//
// Output, per viewport (1280x900 and 390x844): a skeleton of the Inventory screen (tag.classes [w x h @ x,y] "text"),
// printed as chunks "SKEL <vp> <i>/<n> <json>", then "FACTS <vp> <json>" (page width, sideways scroll, tables, tiles,
// buttons, headings) and the screen's sticky/fixed layers. Ends with PROBE_DONE.
// ADDON_SRC=<url of a sporta-admin-knet.css> measures the page twice: with the live file ("live") and with that file put in its
// place IN THE BROWSER ("branch"); NOSKEL=1 leaves the skeleton out. The server is never written to.
import { chromium } from 'playwright'
const B = process.env.BASEURL || 'https://www.sporta.com.kw'
const pub = async (r) => { try { return await (await fetch(B + '/api/api.php?r=' + r)).json() } catch (e) { return [] } }
const [products, stock] = await Promise.all([pub('products'), pub('stock')])
const P = Array.isArray(products) ? products : []
const S = Array.isArray(stock) ? stock : []
const variants = S.slice(0, 40).map((v, i) => { const p = P.find((x) => x.slug === v.slug) || {}
  return { sku: v.sku || ('SKU-' + i), slug: v.slug, name_en: p.name_en || v.slug, name_ar: p.name_ar || '', category: p.category || 'men', price: Number(p.price || 9),
    size: v.size, stock: i % 7 === 0 ? 0 : (i % 5 === 0 ? 1 : 8), cost_aed: 40, unit_cost_kwd: i % 3 ? 3.35 : null, low_stock_threshold: 2, inventory_version: 10 + i,
    sold_qty: i % 4, received_qty: 10, returned_qty: 0, damaged_qty: 0 } })
const productsAll = P.map((p, i) => ({ id: i + 1, slug: p.slug, name_en: p.name_en, name_ar: p.name_ar, price: Number(p.price || 0).toFixed(3), sale_price: null,
  category: p.category, brand_slug: p.brand_slug || null, image: p.image || null, images: p.images || null, active: 1, featured: 0 }))
const MOCK = { me: { email: 'owner@example.com' }, google_available: { available: false }, variants, products_all: productsAll,
  inventory_movements: variants.slice(0, 6).map((v, i) => ({ id: 20 - i, sku: v.sku, type: ['receive', 'sale', 'adjust'][i % 3], before_stock: 10, after_stock: 9, delta: -1,
    before_unit_cost_kwd: 3.35, after_unit_cost_kwd: 3.35, before_low_stock_threshold: 2, after_low_stock_threshold: 2, inventory_version: 5, note: 'Sample', actor_admin_id: null,
    actor_email: 'owner@example.com', created_at: '2026-11-30 10:00:00' })),
  inventory_finance: { delivery_expense: 0, ads_expense: 0, fixed_expense: 0, variable_expense: 0, returns_expense: 0, damage_expense: 0 },
  stats: { paid_count: 0, paid_revenue: '0.000', pending_count: 0, review_count: 0, failed_count: 0, unfulfilled_count: 0, paid_today: 0, revenue_today: '0.000', paid_7d: 0, revenue_7d: '0.000', cod_awaiting_count: 0, cod_awaiting_amount: '0.000' } }

const SKEL = (sel) => {
  const root = document.querySelector(sel) || document.body
  const lines = []
  const cls = (e) => (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 6).join('.')
  const walk = (e, d) => {
    if (lines.length > 260) return
    const r = e.getBoundingClientRect(), c = getComputedStyle(e)
    if (c.display === 'none') return
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim().slice(0, 36)
    const extra = []
    if (['grid', 'flex', 'inline-flex', 'inline-grid'].includes(c.display)) extra.push(c.display + (c.display.includes('grid') ? '(' + c.gridTemplateColumns.split(' ').length + ')' : (c.flexDirection === 'column' ? ' col' : '') + (c.flexWrap === 'wrap' ? ' wrap' : '')))
    if (c.position === 'sticky' || c.position === 'fixed') extra.push(c.position)
    if (c.overflowX === 'auto' || c.overflowX === 'scroll') extra.push('ox:' + c.overflowX)
    const at = e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('type') || ''
    lines.push('  '.repeat(d) + e.tagName.toLowerCase() + (cls(e) ? '.' + cls(e) : '') + ' [' + Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top + scrollY) + ']' +
      (extra.length ? ' {' + extra.join(' ') + '}' : '') + (at ? ' <' + at.slice(0, 24) + '>' : '') + (own ? ' "' + own + '"' : ''))
    let kids = [...e.children]
    if (e.tagName === 'TBODY' || e.tagName === 'UL' || e.tagName === 'OL') kids = kids.slice(0, 2)
    else if (kids.length > 14) kids = kids.slice(0, 14)
    for (const k of kids) walk(k, d + 1)
  }
  walk(root, 0)
  return lines
}
const FACTS = () => {
  const doc = document.documentElement
  const main = document.querySelector('main') || document.body
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  return {
    vw: innerWidth, docW: doc.scrollWidth, hscroll: doc.scrollWidth > doc.clientWidth + 1, docH: doc.scrollHeight,
    h: [...main.querySelectorAll('h1,h2,h3')].filter(vis).map((x) => x.tagName + ' ' + x.textContent.trim().slice(0, 40) + ' ' + getComputedStyle(x).fontSize).slice(0, 12),
    tables: [...main.querySelectorAll('table')].filter(vis).map((t) => ({ cls: t.className.slice(0, 60), w: Math.round(t.getBoundingClientRect().width), cols: (t.tHead && t.tHead.rows[0] ? t.tHead.rows[0].cells.length : 0),
      head: t.tHead && t.tHead.rows[0] ? [...t.tHead.rows[0].cells].map((c) => c.textContent.trim().slice(0, 18)) : [], rows: t.tBodies[0] ? t.tBodies[0].rows.length : 0,
      boxW: Math.round(t.parentElement.getBoundingClientRect().width), boxOx: getComputedStyle(t.parentElement).overflowX })),
    buttons: [...main.querySelectorAll('button, a.btn, [role=button]')].filter(vis).map((b) => b.textContent.trim().slice(0, 24) + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)).slice(0, 40),
    inputs: [...main.querySelectorAll('input, select')].filter(vis).length,
    fixed: [...document.querySelectorAll('body *')].filter((e) => { const p = getComputedStyle(e).position; return (p === 'fixed' || p === 'sticky') && vis(e) }).map((e) => e.tagName.toLowerCase() + '.' + (typeof e.className === 'string' ? e.className.split(' ').slice(0, 3).join('.') : '') + ' ' + getComputedStyle(e).position + ' h' + Math.round(e.getBoundingClientRect().height)).slice(0, 12),
  }
}
const POS = () => {
  const one = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height)] }
  const wrap = document.querySelector('.inventory-table-wrap'), tbl = document.querySelector('.inventory-table')
  const lastBtn = document.querySelector('.inventory-table tbody tr td:last-child button')
  const card = document.querySelector('article.inventory-card')
  return {
    heading: one('.inventory-heading'), actions: one('.inventory-heading__actions'), stats: one('.inventory-stats'), toolbar: one('.inventory-toolbar'),
    search: one('.inventory-search'), list: one('.inventory-table-wrap') || one('.inventory-mobile-list'), finance: one('.inventory-finance'),
    table: tbl && wrap && tbl.getBoundingClientRect().width > 0 ? { tableW: Math.round(tbl.getBoundingClientRect().width), boxW: Math.round(wrap.clientWidth), scrolls: wrap.scrollWidth > wrap.clientWidth + 1,
      adjustRight: lastBtn ? Math.round(lastBtn.getBoundingClientRect().right) : null, boxRight: Math.round(wrap.getBoundingClientRect().right),
      rowH: Math.round((document.querySelector('.inventory-table tbody tr') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height) } : null,
    card: card ? { h: Math.round(card.getBoundingClientRect().height), adjust: (() => { const b = card.querySelector('.inventory-adjust-button'); if (!b) return null; const r = b.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height) })(),
      badge: (() => { const b = card.querySelector('.inventory-stock-badge'); if (!b) return null; const r = b.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height) })(),
      overflow: card.scrollWidth > card.clientWidth + 1 } : null,
    buttons: [...document.querySelectorAll('.inventory-heading__actions > button')].map((b) => { const r = b.getBoundingClientRect(); return b.textContent.trim().slice(0, 14) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top + scrollY) + (b.scrollWidth > b.clientWidth + 1 ? ' CUT' : '') }),
    hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }
}
const ADDON = process.env.ADDON_SRC ? await (await fetch(process.env.ADDON_SRC)).text() : null
const emit = (tag, s) => { const n = Math.ceil(s.length / 3500); for (let i = 0; i < n; i++) console.log(tag + ' ' + (i + 1) + '/' + n + ' ' + s.slice(i * 3500, (i + 1) * 3500)) }

const browser = await chromium.launch({ args: ['--no-sandbox'] })
for (const mode of ADDON ? ['live', 'branch'] : ['live']) for (const [vw, vh] of [[1280, 900], [390, 844], [820, 1180]]) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: vw < 600, colorScheme: 'light', locale: 'en-US', reducedMotion: 'reduce' })
  const pg = await ctx.newPage()
  const unknown = new Set()
  await pg.route('**/*', (route) => {
    const req = route.request(), u = new URL(req.url())
    if (u.origin !== new URL(B).origin) return route.continue()
    if (mode === 'branch' && u.pathname === '/sporta-admin-knet.css') return route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: ADDON })
    if (u.pathname.includes('/api/admin')) { const r = u.searchParams.get('r') || ''
      if (req.method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
      if (!(r in MOCK)) unknown.add(r)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK[r] ?? []) }) }
    if (req.method() !== 'GET' && req.method() !== 'HEAD') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    return route.continue()
  })
  const VP = mode + ' ' + vw + 'x' + vh
  await pg.goto(B + '/backends?tab=inventory&lang=en', { waitUntil: 'networkidle', timeout: 60000 })
  await pg.waitForTimeout(2500)
  let onInv = await pg.evaluate(() => /inventory|stock/i.test((document.querySelector('main h1, main h2') || {}).textContent || ''))
  if (!onInv) {
    await pg.evaluate(() => { const b = [...document.querySelectorAll('button, a')].find((e) => /^(Inventory|Stock)\b/.test((e.textContent || '').trim()) && e.getBoundingClientRect().width > 0); if (b) b.click() })
    await pg.waitForTimeout(2500)
  }
  console.log('NAV ' + VP + ' url=' + pg.url() + ' h=' + (await pg.evaluate(() => ((document.querySelector('main h1, main h2') || {}).textContent || '').trim().slice(0, 40))) + ' unmocked=' + [...unknown].join(','))
  if (process.env.NOSKEL !== '1') { emit('SKEL ' + VP, JSON.stringify(await pg.evaluate(SKEL, 'main'))); console.log('FACTS ' + VP + ' ' + JSON.stringify(await pg.evaluate(FACTS))) }
  console.log('POS ' + VP + ' ' + JSON.stringify(await pg.evaluate(POS)))
  await ctx.close()
}
await browser.close()
console.log('PROBE_DONE')
