// AJAX MEMO 1212 (owner, 2026-12-09, "1" after the AJAX scan): the storefront asked the API for the same public read up to
// three times while one page drew (products 3x, content 2x, stock 2x on /shop; scripts/ajax-scan.mjs). public/boot.js
// (AJAX MEMO 1212) wraps window.fetch for those reads: a read already in flight is shared with the callers that wait for it,
// a finished settings read is reused for 2 s, a finished stock read for 500 ms (the size tap reads live stock on purpose).
// Nothing else is touched: a failure is never kept, a caller's abort is its own, a POST, another API route, another origin
// and the admin page pass through unchanged.
//
//   npm run test:ajax-memo
//
// SCENARIOS (the real boot.js block, each in a fresh page, a fake network that counts every request that would leave the page):
//   1 in flight   two callers at once make ONE network read; both answers read on their own
//   2 reuse       content: a second call within 2 s is not a request; after 2.1 s it is
//   3 stock       within 500 ms no request; 700 ms later a new one
//   4 failure     a 500 is handed to its caller and never kept
//   5 abort       one caller aborts: AbortError for it; the other still gets the shared answer
//   6 cancel      every caller has aborted: the shared read is cancelled, the next call is a new read
//   7 POST        a POST is never shared with a GET to the same URL
//   8 others      a concurrent pair of status calls is two requests; a cross-origin URL is never shared
//   9 signal      a signal that is already aborted goes to the browser as it is
//  10 /backends   the admin page keeps the browser's own fetch
// MUTATION       each rule of the block is cut in turn; at least one scenario must go red.
// REAL STOREFRONT  (needs the capture, SPORTA_LIVE_CAPTURE=<dir>; without it that part prints SKIP): per page load each of the
//                eight public reads is asked at most once and a page makes at most nine API calls, with no page error. With the
//                block cut the same loads go over.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const BOOT_F = 'boot.js'
const BOOT = readFileSync(join(PUB, BOOT_F), 'utf8')
const BLOCK_START = '/* ===== AJAX MEMO 1212 ('
const BLOCK_END = '/* ===== AJAX MEMO 1212 - end'
const bs = BOOT.indexOf(BLOCK_START)
const be = BOOT.indexOf(BLOCK_END)
const beLine = be < 0 ? -1 : BOOT.indexOf('\n', be)
const BLOCK = bs < 0 || beLine < 0 ? null : BOOT.slice(bs, beLine)
const ONCE = ['content', 'products', 'stock', 'theme', 'text_style', 'slides', 'checkout_config', 'brands']
const MAX_CALLS = 9
const PAGE_CASES = [['/', 'ar', 390], ['/shop', 'en', 1280], ['/product/cagliari-calcio-sweatshirt-navy', 'ar', 390]]

let pass = 0, fail = 0
// a scenario that hangs must end the run with a failing line, not hold the release gate until its own timeout
setTimeout(() => { console.log('FAIL watchdog: the suite did not finish in 15 minutes'); process.exit(1) }, 15 * 60 * 1000).unref()
// printed as it happens: a scenario that crashes later must not swallow what was already measured
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
// a check that reads a field a broken page does not have is a check that fails, not a crash
const holds = (check, r) => { try { return check(r) === true } catch (e) { return false } }
const limit = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out after ${ms / 1000} s`)), ms).unref())])

// ---------------------------------------------------------------------------------------------------------- the fake network
// Runs before the page's own scripts (and before boot.js): window.fetch becomes a counting fake that answers after a delay,
// honours an abort signal the way the browser does, and records every call it receives.
const FAKE = `
window.__calls = []; window.__delay = 30; window.__status = 200;
window.__native = function (input, init) {
  var url = typeof input === 'string' ? input : String(input && input.url || input);
  var rec = { url: url, method: (init && init.method) || 'GET', signal: (init && init.signal) || null };
  window.__calls.push(rec);
  return new Promise(function (resolve, reject) {
    var sig = rec.signal;
    if (sig && sig.aborted) { reject(new DOMException('aborted', 'AbortError')); return; }
    var t = setTimeout(function () {
      resolve(new Response(JSON.stringify({ n: window.__calls.indexOf(rec) + 1 }), { status: window.__status, headers: { 'content-type': 'application/json' } }));
    }, window.__delay);
    if (sig) sig.addEventListener('abort', function () { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')); });
  });
};
window.fetch = window.__native;
`

// Each scenario is a function that runs IN the page (so it may use only window and its own arguments).
const SCENARIOS = {
  async inflight() {
    const ctl = new AbortController()
    const a = fetch('/api/api.php?r=products', { credentials: 'omit' })
    const b = fetch('/api/api.php?r=products', { credentials: 'same-origin', signal: ctl.signal })
    const [ra, rb] = await Promise.all([a, b])
    const [ja, jb] = await Promise.all([ra.json(), rb.json()])
    return { natives: window.__calls.filter((c) => c.url.includes('r=products')).length, same: JSON.stringify(ja) === JSON.stringify(jb), bodies: ja !== null && jb !== null }
  },
  async reuse() {
    const r1 = await (await fetch('/api/api.php?r=content')).json()
    const b1 = window.__calls.length
    const r2 = await (await fetch('/api/api.php?r=content')).json()
    const within = window.__calls.length - b1
    await new Promise((r) => setTimeout(r, 2100))
    const b2 = window.__calls.length
    await (await fetch('/api/api.php?r=content')).json()
    return { within, after: window.__calls.length - b2, r1: !!r1, r2: !!r2 }
  },
  async stock() {
    await (await fetch('/api/api.php?r=stock')).json()
    const b1 = window.__calls.length
    await (await fetch('/api/api.php?r=stock')).json()
    const quick = window.__calls.length - b1
    await new Promise((r) => setTimeout(r, 700))
    const b2 = window.__calls.length
    await (await fetch('/api/api.php?r=stock')).json()
    return { quick, late: window.__calls.length - b2 }
  },
  async failure() {
    window.__status = 500
    const r1 = await fetch('/api/api.php?r=products')
    window.__status = 200
    const b = window.__calls.length
    const r2 = await fetch('/api/api.php?r=products')
    return { first: r1.status, extra: window.__calls.length - b, second: r2.status }
  },
  async abortOne() {
    window.__delay = 300
    const ctl = new AbortController()
    const a = fetch('/api/api.php?r=products', { signal: ctl.signal })
    const b = fetch('/api/api.php?r=products')
    setTimeout(() => ctl.abort(), 60)
    let aName = 'resolved'
    try { await a } catch (e) { aName = e.name }
    const rb = await b
    window.__delay = 30
    return { aName, bStatus: rb.status, natives: window.__calls.filter((c) => c.url.includes('r=products')).length }
  },
  async abortAll() {
    window.__delay = 300
    const ctl = new AbortController()
    const a = fetch('/api/api.php?r=products', { signal: ctl.signal })
    setTimeout(() => ctl.abort(), 60)
    try { await a } catch (e) { /* the caller's own AbortError */ }
    const first = window.__calls.filter((c) => c.url.includes('r=products'))
    const cancelled = !!(first[0] && first[0].signal && first[0].signal.aborted)
    window.__delay = 30
    const b = window.__calls.length
    const r = await fetch('/api/api.php?r=products')
    return { cancelled, freshAfter: window.__calls.length - b, status: r.status }
  },
  async post() {
    await (await fetch('/api/api.php?r=products', { method: 'POST', body: '{}' })).json()
    const g = await (await fetch('/api/api.php?r=products')).json()
    return {
      gets: window.__calls.filter((c) => c.method === 'GET' && c.url.includes('r=products')).length,
      posts: window.__calls.filter((c) => c.method === 'POST').length,
      ok: !!g,
    }
  },
  async others() {
    const s = await Promise.all([fetch('/api/api.php?r=status&id=1'), fetch('/api/api.php?r=status&id=1')])
    const statusNatives = window.__calls.filter((c) => c.url.includes('r=status')).length
    await fetch('https://elsewhere.example/api/api.php?r=products')
    await fetch('https://elsewhere.example/api/api.php?r=products')
    const crossNatives = window.__calls.filter((c) => c.url.startsWith('https://elsewhere.example')).length
    return { statusNatives, crossNatives, ok: s.length === 2 }
  },
  async preAborted() {
    const ctl = new AbortController()
    ctl.abort()
    let name = 'resolved'
    try { await fetch('/api/api.php?r=products', { signal: ctl.signal }) } catch (e) { name = e.name }
    return { name, natives: window.__calls.filter((c) => c.url.includes('r=products')).length }
  },
  async backends() {
    return { same: window.fetch === window.__native }
  },
}

const CHECKS = [
  ['1 in flight: two callers at once make one network read, and both answers read on their own', 'inflight', '/memo-test/', (r) => r.natives === 1 && r.same === true && r.bodies === true],
  ['2 reuse: a settings read within 2 s is not sent again; after 2.1 s it is', 'reuse', '/memo-test/', (r) => r.within === 0 && r.after === 1 && r.r1 && r.r2],
  ['3 stock: within 500 ms no request; 700 ms later a new one (the size tap reads live stock)', 'stock', '/memo-test/', (r) => r.quick === 0 && r.late === 1],
  ['4 failure: a 500 is handed to its caller and is not kept', 'failure', '/memo-test/', (r) => r.first === 500 && r.extra === 1 && r.second === 200],
  ['5 abort: the caller that aborts gets AbortError; the other still gets the shared answer', 'abortOne', '/memo-test/', (r) => r.aName === 'AbortError' && r.bStatus === 200 && r.natives === 1],
  ['6 cancel: when nobody waits any more the shared read is cancelled; the next call is a new read', 'abortAll', '/memo-test/', (r) => r.cancelled === true && r.freshAfter === 1 && r.status === 200],
  ['7 POST: a POST is never shared with a GET to the same URL', 'post', '/memo-test/', (r) => r.gets === 1 && r.posts === 1 && r.ok === true],
  ['8 other routes and origins: two concurrent status calls are two requests; cross-origin calls are never shared', 'others', '/memo-test/', (r) => r.statusNatives === 2 && r.crossNatives === 2 && r.ok === true],
  ['9 signal: an already aborted signal goes to the browser as it is (AbortError, one request)', 'preAborted', '/memo-test/', (r) => r.name === 'AbortError' && r.natives === 1],
  ['10 /backends: the admin page keeps the browser fetch', 'backends', '/backends', (r) => r.same === true],
]

// ---------------------------------------------------------------------------------------------------------- the scenario runner
const withServer = (handler) => new Promise((resolve) => {
  const s = createServer(handler).listen(0, '127.0.0.1', () => resolve({ s, base: `http://127.0.0.1:${s.address().port}` }))
})
const blank = await withServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end('<!doctype html><meta charset="utf-8"><title>memo test</title><p>memo test</p>') })

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
// blockSource: the memo as it is, a mutant of it, or null (no memo at all)
async function runScenarios(blockSource) {
  const out = {}
  for (const [, scen, path, check] of CHECKS) {
    const ctx = await browser.newContext()
    try {
      const page = await ctx.newPage()
      await page.addInitScript(FAKE)
      if (blockSource !== null) await page.addInitScript(blockSource)
      await page.goto(`${blank.base}${path}`, { waitUntil: 'load' })
      out[scen] = await limit(page.evaluate(SCENARIOS[scen]), 30000, scen)
    } catch (e) {
      out[scen] = { error: String(e && e.message || e).split('\n')[0] }
    } finally {
      await Promise.race([ctx.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000).unref())])
    }
  }
  return out
}

head('the memo: each rule on a fake network')
if (BLOCK === null) {
  is(false, 'public/boot.js has the AJAX MEMO 1212 block between its markers')
} else {
  is(true, 'public/boot.js has the AJAX MEMO 1212 block between its markers')
  const real = await runScenarios(BLOCK)
  for (const [label, scen, , check] of CHECKS) {
    is(holds(check, real[scen]), label, real[scen] && real[scen].error ? real[scen].error : JSON.stringify(real[scen] || {}).slice(0, 200))
  }

  head('mutation: each rule cut in turn, and a scenario must go red')
  const MUTANTS = [
    ['no sharing of a read in flight', 'var share = inflight[key]', 'var share = null'],
    ['no reuse of a settings read', 'REUSE_MS.content = 2000', 'REUSE_MS.content = 0'],
    ['stock reused for five seconds', 'REUSE_MS.stock = 500', 'REUSE_MS.stock = 5000'],
    ['a failure is kept', 'if (res.ok && reuse > 0) finished[key]', 'if (reuse > 0) finished[key]'],
    ['the caller\'s signal is passed to the shared read', 'netInit.signal = ctl.signal', 'netInit.signal = sig || ctl.signal'],
    ['no cancel when nobody waits', 'share.ctl.abort()', 'void 0'],
    ['POST and bodies are memoised', 'if (init && ((init.body !== undefined && init.body !== null) ||', 'if (false && ((init.body !== undefined && init.body !== null) ||'],
    ['other API routes are memoised', 'if (reuse === undefined) return pass(args)', 'if (reuse === undefined) reuse = 0'],
    ['cross-origin URLs are memoised', "if (u.origin !== window.location.origin || u.pathname !== '/api/api.php') return pass(args)", "if (u.pathname !== '/api/api.php') return pass(args)"],
    ['the admin page is wrapped', 'if (/^\\/backends(?:\\/|$)/.test(window.location.pathname)) return', ''],
    ['an already aborted signal is shared', 'if (sig && sig.aborted) return pass(args)', ''],
  ]
  for (const [label, oldText, newText] of MUTANTS) {
    if (!BLOCK.includes(oldText)) { is(false, `mutant "${label}": the text to cut is in the block`); continue }
    const mutated = BLOCK.replace(oldText, newText)
    const res = await runScenarios(mutated)
    const red = CHECKS.filter(([, scen, , check]) => !holds(check, res[scen])).map(([, scen]) => scen)
    is(red.length > 0, `mutant "${label}": a scenario goes red (${red.join(', ') || 'none'})`)
  }
}

// ---------------------------------------------------------------------------------------------------------- the real storefront
head('the real storefront (the capture): api calls per page load')
if (!liveDir()) {
  console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); the real-page part was not measured')
} else {
  const loads = async (bootOverride) => {
    const srv = await serveLive(bootOverride === null ? {} : { js: { 'boot.js': bootOverride } })
    const out = []
    try {
      for (const [path, lang, width] of PAGE_CASES) {
        const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
        const calls = [], errs = []
        try {
          const page = await ctx.newPage()
          page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)))
          page.on('request', (req) => {
            const t = req.resourceType()
            if (t !== 'fetch' && t !== 'xhr') return
            const u = new URL(req.url())
            if (u.pathname === '/api/api.php') calls.push(u.searchParams.get('r') || '')
          })
          const sep = path.includes('?') ? '&' : '?'
          await page.goto(`${srv.base}${path}${lang === 'en' ? `${sep}lang=en` : ''}`, { waitUntil: 'load' })
          await page.waitForTimeout(2500)
        } finally {
          await Promise.race([ctx.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000).unref())])
        }
        out.push({ path, lang, width, calls, errs })
      }
    } finally {
      await srv.close()
    }
    return out
  }
  const overLimit = (rec) => {
    const over = ONCE.filter((r) => rec.calls.filter((x) => x === r).length > 1).map((r) => `${r} x${rec.calls.filter((x) => x === r).length}`)
    if (rec.calls.length > MAX_CALLS) over.push(`${rec.calls.length} api calls`)
    return over
  }
  // null: the capture harness serves the repo's public/boot.js as it is
  const real = await loads(null)
  for (const rec of real) {
    const over = overLimit(rec)
    is(over.length === 0 && rec.errs.length === 0, `${rec.path} ${rec.lang} ${rec.width}px: ${rec.calls.length} api calls (${rec.calls.join(', ')}), each public read at most once, no page error`,
      [...over, ...rec.errs].join('; '))
  }
  if (BLOCK !== null) {
    const without = await loads(BOOT.replace(BLOCK, ''))
    const anyOver = without.some((rec) => overLimit(rec).length > 0)
    is(anyOver, 'with the memo cut out the same loads go over the limit', without.map((rec) => `${rec.path} ${rec.lang}: ${rec.calls.length}`).join('; '))
  }
}

await browser.close()
await new Promise((r) => blank.s.close(r))
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
