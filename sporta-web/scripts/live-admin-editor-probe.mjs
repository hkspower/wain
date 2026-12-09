// READ-ONLY look at the LIVE /backends Catalogue product editor (the compiled admin plus the live add-ons), so an
// improvement is written against the real markup. Nothing signs in and nothing is written: every /api/admin call is
// answered in the browser with sample data built from the PUBLIC products, brands and stock routes, every non-GET request
// is answered locally (and counted), and the page is never submitted.
//
//   node scripts/live-admin-editor-probe.mjs     (on the VPS, Playwright image; the sandbox cannot reach the site)
//   VPS=1280x900,390x844   LANGQ=en|ar   ADDON_SRC=<url of sporta-admin-knet.css>   ADDON_JS=<url of sporta-admin-brands.js source>
//   NOSKEL=1 leaves the skeletons out.
//
// Output per viewport: "CAT <vp> <json>" (the Catalogue screen: header buttons, the first rows' buttons), "SKEL <vp> <i>/<n>"
// (the product editor's skeleton: tag.classes [w x h @ x,y] {layout} <attr> "text"), "EDIT <vp> <json>" (the editor's facts:
// height, scroll box, where Save and Close are, every field with its label, type, size, limits and direction, sections,
// buttons), and "POSTS <vp> n" (non-GET requests the page tried; must be 0 while only opening). Ends with PROBE_DONE.
import { chromium } from 'playwright'
const B = process.env.BASEURL || 'https://www.sporta.com.kw'
const LANGQ = process.env.LANGQ || 'en'
const VPS = (process.env.VPS || '1280x900,390x844').split(',').map((s) => s.split('x').map(Number))
const pub = async (r) => { try { return await (await fetch(B + '/api/api.php?r=' + r)).json() } catch (e) { return [] } }
const [products, stock, brands] = await Promise.all([pub('products'), pub('stock'), pub('brands')])
const P = Array.isArray(products) ? products : []
const S = Array.isArray(stock) ? stock : []
const BR = Array.isArray(brands) ? brands : []
const productsAll = P.map((p, i) => ({ id: i + 1, slug: p.slug, name_en: p.name_en, name_ar: p.name_ar, desc_en: p.desc_en || 'Breathable training top with flat seams.', desc_ar: p.desc_ar || '',
  price: Number(p.price || 9).toFixed(3), sale_price: i % 4 === 1 ? (Number(p.price || 9) * 0.8).toFixed(3) : null, sale_starts_at: null, sale_ends_at: null,
  featured: i % 5 === 0 ? 1 : 0, featured_sort: i, category: p.category || 'men', brand_slug: p.brand_slug || null, image: p.image || null, images: p.images || null,
  active: 1, fabric: null, listed: true, hidden_reasons: [] }))
const variants = S.slice(0, 60).map((v, i) => { const p = P.find((x) => x.slug === v.slug) || {}
  return { sku: v.sku || ('SKU-' + i), slug: v.slug, name_en: p.name_en || v.slug, name_ar: p.name_ar || '', category: p.category || 'men', price: Number(p.price || 9),
    size: v.size, stock: 8, cost_aed: 40, unit_cost_kwd: 3.35, low_stock_threshold: 2, inventory_version: 10 + i, sold_qty: 1, received_qty: 10, returned_qty: 0, damaged_qty: 0 } })
const MOCK = { me: { email: 'owner@example.com' }, google_available: { available: false }, products_all: productsAll, products: productsAll, variants,
  brands: BR.map((b, i) => ({ id: i + 1, slug: b.slug, name_en: b.name_en, name_ar: b.name_ar, logo: null, active: 1, sort: i, products: 1, products_active: 1 })),
  brand_products: productsAll.map((p) => ({ slug: p.slug, name_en: p.name_en, name_ar: p.name_ar, brand_slug: p.brand_slug, active: p.active, category: p.category })),
  products_state: productsAll.map((p) => ({ slug: p.slug, price: p.price, active: 1 })),
  stats: { paid_count: 0, paid_revenue: '0.000', pending_count: 0, review_count: 0, failed_count: 0, unfulfilled_count: 0, paid_today: 0, revenue_today: '0.000', paid_7d: 0, revenue_7d: '0.000', cod_awaiting_count: 0, cod_awaiting_amount: '0.000' },
  inventory_finance: { delivery_expense: 0, ads_expense: 0, fixed_expense: 0, variable_expense: 0, returns_expense: 0, damage_expense: 0 }, inventory_movements: [] }

const SKEL = (root) => {
  const lines = []
  const cls = (e) => (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 6).join('.')
  const walk = (e, d) => {
    if (lines.length > 320) return
    const r = e.getBoundingClientRect(), c = getComputedStyle(e)
    if (c.display === 'none' || e.tagName === 'OPTION' || e.tagName === 'PATH') return
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim().slice(0, 40)
    const extra = []
    if (['grid', 'flex', 'inline-flex', 'inline-grid'].includes(c.display)) extra.push(c.display + (c.display.includes('grid') ? '(' + c.gridTemplateColumns.split(' ').length + ')' : (c.flexDirection === 'column' ? ' col' : '') + (c.flexWrap === 'wrap' ? ' wrap' : '')))
    if (c.position === 'sticky' || c.position === 'fixed') extra.push(c.position)
    if (c.overflowY === 'auto' || c.overflowY === 'scroll') extra.push('oy:' + c.overflowY)
    const at = ['type', 'name', 'aria-label', 'placeholder', 'maxlength', 'required', 'dir', 'inputmode', 'step', 'role', 'for'].map((a) => e.getAttribute(a) != null ? a + '=' + String(e.getAttribute(a)).slice(0, 22) : '').filter(Boolean).join(' ')
    lines.push('  '.repeat(d) + e.tagName.toLowerCase() + (cls(e) ? '.' + cls(e) : '') + ' [' + Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top) + ']' +
      (extra.length ? ' {' + extra.join(' ') + '}' : '') + (at ? ' <' + at + '>' : '') + (own ? ' "' + own + '"' : ''))
    let kids = [...e.children]
    if (e.tagName === 'TBODY' || e.tagName === 'UL' || e.tagName === 'OL' || e.tagName === 'SELECT' || e.tagName === 'DATALIST') kids = kids.slice(0, 3)
    else if (kids.length > 24) kids = kids.slice(0, 24)
    for (const k of kids) walk(k, d + 1)
  }
  walk(root, 0)
  return lines
}
const findEditor = (before) => {
  const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' }
  const dlg = [...document.querySelectorAll('[role=dialog], [aria-modal=true], dialog[open]')].filter(vis)
  const fixed = [...document.querySelectorAll('body *')].filter((e) => { const c = getComputedStyle(e), b = e.getBoundingClientRect(); return c.position === 'fixed' && b.width >= innerWidth * 0.6 && b.height >= innerHeight * 0.6 && vis(e) && e.querySelector('input, textarea, select') && !e.closest('.admin-sidebar') })
  const forms = [...document.querySelectorAll('main form, .admin-content form')].filter((f) => vis(f) && f.querySelectorAll('input, textarea, select').length >= 4)
  const pick = dlg[0] || fixed[0] || forms.find((f) => !before.includes(f.className)) || forms[0]
  if (!pick) return null
  pick.setAttribute('data-probe-editor', '1')
  return pick.tagName.toLowerCase() + '.' + String(pick.className).split(' ').slice(0, 4).join('.')
}
const FACTS = () => {
  const root = document.querySelector('[data-probe-editor]')
  const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' }
  const rb = root.getBoundingClientRect()
  let scroller = null
  for (const a of [root, ...root.querySelectorAll('*')]) { const c = getComputedStyle(a); if ((c.overflowY === 'auto' || c.overflowY === 'scroll') && a.scrollHeight > a.clientHeight + 1) { scroller = a; break } }
  if (!scroller) for (let a = root.parentElement; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a); if ((c.overflowY === 'auto' || c.overflowY === 'scroll') && a.scrollHeight > a.clientHeight + 1) { scroller = a; break } }
  const labelOf = (f) => { if (f.id) { const l = document.querySelector('label[for="' + f.id + '"]'); if (l) return l.textContent.trim() } const l = f.closest('label'); if (l) return l.textContent.trim(); return f.getAttribute('aria-label') || f.getAttribute('placeholder') || '' }
  const fields = [...root.querySelectorAll('input, select, textarea')].filter((f) => vis(f) || f.type === 'file').map((f) => { const r = f.getBoundingClientRect(), c = getComputedStyle(f)
    return { tag: f.tagName.toLowerCase(), type: f.type || '', name: f.name || f.id || '', label: labelOf(f).slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top + (scroller ? scroller.scrollTop : 0)),
      req: f.required || f.getAttribute('aria-required') === 'true', max: f.maxLength > 0 ? f.maxLength : null, dir: f.getAttribute('dir') || c.direction, im: f.getAttribute('inputmode') || '', step: f.getAttribute('step') || '',
      fs: parseFloat(c.fontSize), val: f.type === 'checkbox' ? f.checked : String(f.value || '').slice(0, 24), bd: c.borderColor, desc: f.getAttribute('aria-describedby') ? 'y' : '' } })
  const heads = [...root.querySelectorAll('h1,h2,h3,h4,legend,fieldset > summary, .text-sm.font-semibold')].filter(vis).map((h) => h.tagName + ' ' + h.textContent.trim().slice(0, 36)).slice(0, 30)
  const btns = [...root.querySelectorAll('button')].filter(vis).map((b) => { const r = b.getBoundingClientRect(); return (b.textContent.trim() || b.getAttribute('aria-label') || '?').slice(0, 26) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.top) + (getComputedStyle(b).position === 'sticky' || b.closest('[style*=sticky]') ? ' sticky' : '') })
  const save = [...root.querySelectorAll('button')].filter(vis).filter((b) => /save|update/i.test(b.textContent)).pop()
  const sb = save ? save.getBoundingClientRect() : null
  const stickies = [...root.querySelectorAll('*')].filter((e) => { const p = getComputedStyle(e).position; return (p === 'sticky' || p === 'fixed') && vis(e) }).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ').slice(0, 3).join('.') + ' h' + Math.round(e.getBoundingClientRect().height))
  const addons = [...root.querySelectorAll('[class*="spt-"], [class*="spn-"], [class*="spf"], [class*="sporta"], [data-sporta]')].filter(vis).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]).filter((v, i, a) => a.indexOf(v) === i).slice(0, 20)
  return { root: root.tagName.toLowerCase() + '.' + String(root.className).slice(0, 80), box: [Math.round(rb.left), Math.round(rb.top), Math.round(rb.width), Math.round(rb.height)], vw: innerWidth, vh: innerHeight,
    scroller: scroller ? { cls: String(scroller.className).slice(0, 60), sh: scroller.scrollHeight, ch: scroller.clientHeight } : null, docH: document.documentElement.scrollHeight,
    hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, role: root.getAttribute('role') || (root.closest('[role=dialog]') ? 'in-dialog' : ''),
    save: sb ? { text: save.textContent.trim().slice(0, 20), top: Math.round(sb.top), bottom: Math.round(sb.bottom), inView: sb.top >= 0 && sb.bottom <= innerHeight } : null,
    nFields: fields.length, fields, heads, btns: btns.slice(0, 40), stickies, addons }
}
const emit = (tag, s) => { const n = Math.ceil(s.length / 3500); for (let i = 0; i < n; i++) console.log(tag + ' ' + (i + 1) + '/' + n + ' ' + s.slice(i * 3500, (i + 1) * 3500)) }
const ADDON = process.env.ADDON_SRC ? await (await fetch(process.env.ADDON_SRC)).text() : null
const ADDON_JS = process.env.ADDON_JS ? await (await fetch(process.env.ADDON_JS)).text() : null

const browser = await chromium.launch({ args: ['--no-sandbox'] })
for (const [vw, vh] of VPS) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: vw < 600, colorScheme: 'light', locale: LANGQ === 'ar' ? 'ar-KW' : 'en-US', reducedMotion: 'reduce' })
  const pg = await ctx.newPage()
  const unknown = new Set(); let posts = 0
  await pg.route('**/*', (route) => {
    const req = route.request(), u = new URL(req.url())
    if (u.origin !== new URL(B).origin) return route.continue()
    if (ADDON && u.pathname === '/sporta-admin-knet.css') return route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: ADDON })
    if (ADDON_JS && u.pathname === '/sporta-admin-brands.full.js') return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: ADDON_JS })
    if (u.pathname.includes('/api/admin')) { const r = u.searchParams.get('r') || ''
      if (req.method() !== 'GET') { posts++; return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }) }
      if (!(r in MOCK)) unknown.add(r)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK[r] ?? []) }) }
    if (req.method() !== 'GET' && req.method() !== 'HEAD') { posts++; return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }) }
    return route.continue()
  })
  const VP = vw + 'x' + vh + ' ' + LANGQ
  await pg.goto(B + '/backends?tab=catalogue&lang=' + LANGQ, { waitUntil: 'networkidle', timeout: 60000 })
  await pg.waitForTimeout(2000)
  const onCat = await pg.evaluate(() => /catalog|products|الكتالوج|المنتجات/i.test(((document.querySelector('main h1') || {}).textContent || '')))
  if (!onCat) {
    await pg.evaluate(() => { const b = [...document.querySelectorAll('button, a')].find((e) => /^(Catalogue|Products|الكتالوج)\b/.test((e.textContent || '').trim()) && e.getBoundingClientRect().width > 0); if (b) b.click() })
    await pg.waitForTimeout(1500)
    const still = await pg.evaluate(() => /catalog|products/i.test(((document.querySelector('main h1') || {}).textContent || '')))
    if (!still) { await pg.evaluate(() => { const m = [...document.querySelectorAll('button')].find((e) => /menu/i.test((e.getAttribute('aria-label') || '') + e.textContent)); if (m) m.click() }); await pg.waitForTimeout(500)
      await pg.evaluate(() => { const b = [...document.querySelectorAll('button, a')].find((e) => /^(Catalogue|Products)\b/.test((e.textContent || '').trim()) && e.getBoundingClientRect().width > 0); if (b) b.click() }); await pg.waitForTimeout(1500) }
  }
  const cat = await pg.evaluate(() => {
    const main = document.querySelector('main') || document.body
    const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' }
    const h1 = (main.querySelector('h1') || {}).textContent || ''
    const headBtns = [...main.querySelectorAll('header button, .admin-page-header button')].filter(vis).map((b) => b.textContent.trim().slice(0, 20) + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height))
    const rows = [...main.querySelectorAll('tbody tr, li, article')].filter(vis).slice(0, 2).map((r) => ({ cls: String(r.className).slice(0, 60), btns: [...r.querySelectorAll('button, a')].filter(vis).map((b) => (b.textContent.trim() || b.getAttribute('aria-label') || '?').slice(0, 20) + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)) }))
    return { url: location.href, h1: h1.trim().slice(0, 40), headBtns, rows }
  })
  console.log('CAT ' + VP + ' ' + JSON.stringify(cat) + ' unmocked=' + [...unknown].join(','))
  const before = await pg.evaluate(() => [...document.querySelectorAll('main form')].map((f) => f.className))
  const clicked = await pg.evaluate(() => {
    const main = document.querySelector('main') || document.body
    const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' }
    const all = [...main.querySelectorAll('tbody tr button, tbody tr a, li button, article button')].filter(vis)
    const b = all.find((e) => /^(edit|تعديل)/i.test((e.textContent || '').trim() + ' ' + (e.getAttribute('aria-label') || '')) || /edit/i.test(e.getAttribute('aria-label') || '')) ||
      [...main.querySelectorAll('button')].filter(vis).find((e) => /^edit$/i.test(e.textContent.trim()))
    if (!b) return ''
    b.scrollIntoView({ block: 'center' }); b.click(); return (b.textContent.trim() || b.getAttribute('aria-label') || '').slice(0, 30)
  })
  await pg.waitForTimeout(1500)
  const ed = clicked ? await pg.evaluate(findEditor, before) : null
  console.log('OPEN ' + VP + ' clicked=' + JSON.stringify(clicked) + ' editor=' + ed + ' unmocked=' + [...unknown].join(','))
  if (ed) {
    if (process.env.NOSKEL !== '1') emit('SKEL ' + VP, JSON.stringify(await pg.evaluate(SKEL, await pg.$('[data-probe-editor]'))))
    emit('EDIT ' + VP, JSON.stringify(await pg.evaluate(FACTS)))
  }
  console.log('POSTS ' + VP + ' ' + posts)
  await ctx.close()
}
await browser.close()
console.log('PROBE_DONE')
