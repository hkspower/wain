import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'
const L = liveDir()
const CONTENT = JSON.parse(readFileSync(join(L, 'api', 'content.json'), 'utf8'))
const CATS = [{ slug: 'men', name_en: 'Gentlemen', name_ar: 'رجالي', hidden: false }, { slug: 'socks-pack', name_en: 'Socks', name_ar: 'جوارب', hidden: false }, { slug: 'women', name_en: 'Ladies', name_ar: 'سيدات', hidden: false }, { slug: 'outerwear', name_en: 'H', name_ar: 'هوديز وجواكيت', hidden: true }, { slug: 'accessories', name_en: 'Gear', name_ar: 'عدة', hidden: false }]
const srv = await serveLive({})
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })
for (const mode of ['absent', 'warm', 'namesOnly']) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } })
  const kept = mode === 'warm' ? { ...CONTENT, categories: CATS } : mode === 'namesOnly' ? { ...CONTENT, categories: CATS.filter(c => c.slug !== 'socks-pack') } : null
  await ctx.addInitScript(([k]) => { if (k) { localStorage.setItem('sporta_content_v1', k); localStorage.setItem('sporta_cat_listed_v1', '{"socks-pack":3}') }
    window.__ls = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__ls.push({ v: e.value, t: Math.round(e.startTime), s: e.sources.map(s => (s.node && s.node.nodeType === 1 ? s.node.tagName + '.' + String(s.node.className).slice(0, 40) : String(s.node && s.node.nodeName)) + ' ' + JSON.stringify([s.previousRect.y, s.currentRect.y, s.previousRect.height, s.currentRect.height])) }) }).observe({ type: 'layout-shift', buffered: true }) }, [kept ? JSON.stringify(kept) : ''])
  const p = await ctx.newPage()
  await p.route(/r=content/, r => mode === 'absent' ? r.fulfill({ status: 404, body: '{}' }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(kept) }))
  await p.route((u) => !u.href.startsWith(srv.base), (r) => r.abort())
  await p.goto(srv.base + '/shop', { waitUntil: 'load' }); await p.waitForTimeout(3000)
  console.log(mode, JSON.stringify(await p.evaluate(() => window.__ls), null, 0))
  await ctx.close()
}
await b.close(); await srv.close()
