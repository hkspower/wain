import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCheck, makeSection } from './harness/check.mjs';
import { requireFreshBuild } from './stale-build.mjs';

/**
 * «مركز الاتصال» (/callcenter, and /find, the same screen): her card with the
 * call on it, سالم's card under it, the six numbers, and the calls this device
 * has made. On the free build in out/.
 *
 * It was two tabs until 23 December, شوق's and سالم's whole chat behind the
 * second, and most of this file held that chat across a switch of tabs: the
 * transcript kept, his box in a short window, his header at large text. There
 * is no switch and no chat here any more, only a card with a link to his page.
 * What the chat has to do is held on that page, in salem.test.mjs; what is left
 * here is that the tab's old address still finds him.
 *
 * What each section is for:
 *   - a phone's first screen has the call and the ways round it, at the hour
 *     her greeting is longest too;
 *   - the chip says what the tap would do, and never «متاحة الحين» on a build
 *     with nobody behind it;
 *   - a number is answered as a call is, in her recorded voice, and leaves the
 *     visitor's own read-aloud switch where it was;
 *   - the recent calls ask again, are cleared, and are kept nowhere else.
 *
 * Soft throughout: a wait that times out is a red line in its own section.
 *
 * `npm run test:hangout` runs it after run-hangout.mjs, whatever that run
 * found, and fails if either did (with `&&` a red earlier suite skipped this
 * one). run-hangout's server is gone by then, so with no WAIN_URL it serves the
 * free build in out/ itself, on a port the system picks.
 */
let server = null;
if (!process.env.WAIN_URL) {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
  const OUT = join(ROOT, 'out');
  requireFreshBuild(ROOT);
  // The free build only: on an agent build the chip, and what a tap reaches,
  // are the agent's, and shouq-agent.test.mjs has those. An agent export
  // carries the call widget's file; a free one never does
  // (scripts/vendor-widget.mjs).
  const media = join(OUT, '_next/static/media');
  if (existsSync(media) && readdirSync(media).some((f) => f.startsWith('convai-'))) {
    console.error('callcenter.test.mjs: out/ is an agent build. Build the free one (no agent ids) and run again.');
    process.exit(1);
  }
  const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.webp': 'image/webp',
    '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain',
    '.xml': 'application/xml', '.mp3': 'audio/mpeg' };
  server = createServer((req, res) => {
    let path = decodeURIComponent(req.url.split('?')[0]);
    if (path.endsWith('/')) path += 'index.html';
    let f = join(OUT, path);
    if (!existsSync(f) && existsSync(f + '.html')) f += '.html';
    // `/callcenter` without its slash is a directory: serve its index, as the
    // host does, rather than throw EISDIR inside the handler (run-hangout.mjs).
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f) || !f.startsWith(OUT)) { res.writeHead(404); return res.end('nope'); }
    res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' });
    res.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
}
const B = process.env.WAIN_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

/**
 * Her voice, written down instead of played: every recorded clip the page plays
 * (`__clips`) and every sentence the device's own voice is given (`__said`).
 * Each is over at once, so an answer of three sentences takes no ten seconds.
 * That the recordings themselves play is shouq-clips.test.mjs's.
 */
const VOICE = () => {
  window.__clips = [];
  window.__said = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const src = this.currentSrc || this.src;
    if (!src.includes('/voice/')) return play.call(this).catch(() => {});
    window.__clips.push(new URL(src).pathname);
    setTimeout(() => this.dispatchEvent(new Event('ended')), 60);
    return Promise.resolve();
  };
  class Utt { constructor(t) { this.text = t; } }
  window.SpeechSynthesisUtterance = Utt;
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    speak(u) { if (u.text) window.__said.push(u.text); setTimeout(() => u.onend?.(), 10); },
    cancel() {}, getVoices() { return [{ lang: 'ar-KW', name: 'stub' }]; } } });
};

/**
 * A speech engine that connects and then listens until it is stopped: the free
 * call, held open so a test can end it. With `window.__hears` set it hears that
 * instead, and the call is answered. Chromium ships webkitSpeechRecognition,
 * which here has no engine behind it.
 */
const LISTENING = () => {
  class Rec {
    start() {
      setTimeout(() => this.onstart?.(), 120);
      if (window.__hears) setTimeout(() => {
        const heard = [{ transcript: window.__hears }];
        heard.isFinal = true;
        this.onresult?.({ resultIndex: 0, results: [heard] });
        this.onend?.();
      }, 1100);
    }
    stop() { this.onend?.(); }
    abort() { setTimeout(() => { this.onerror?.({ error: 'aborted' }); this.onend?.(); }, 30); }
  }
  window.SpeechRecognition = Rec;
};

/**
 * A page in its own browser. `calls` and `stored` are this device's storage as
 * an earlier visit left it, put there once and not on every navigation; `at` is
 * the hour on its clock.
 */
async function fresh(path, { viewport = { width: 390, height: 844 }, mobile = true, init = [], calls = null, stored = {}, at = null } = {}) {
  const local = { ...stored, ...(calls ? { 'wain:calls:v1': JSON.stringify(calls) } : {}) };
  const ctx = await browser.newContext({
    viewport, isMobile: mobile, hasTouch: mobile, locale: 'ar-KW',
    storageState: { cookies: [], origins: [{ origin: B, localStorage: Object.entries(local).map(([name, value]) => ({ name, value })) }] },
  });
  await ctx.addInitScript(VOICE);
  for (const script of init) await ctx.addInitScript(script);
  const p = await ctx.newPage();
  p.setDefaultTimeout(10_000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // The tiles are refused by this sandbox; failing them at once keeps the
  // network-idle wait short and changes nothing measured here.
  await p.route('**openstreetmap.org**', (r) => r.abort());
  if (at) await p.clock.setFixedTime(new Date(at));
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' }).catch(() => {});
  return { ctx, p, errors };
}

const HERS = 'section[aria-label="اتصال"]';
const HIS = 'section[aria-label="اكتب"]';
const KEYS = '[data-call-keys] button';
const CALLS = '[data-recent-calls]';
const at = (p) => new URL(p.url());
const goesTo = (p, path) => p.waitForURL((u) => new URL(u).pathname === path, { timeout: 6000 }).then(() => true, () => false);
const text = (l) => l.textContent({ timeout: 3000 }).then((t) => t.replace(/\s+/g, ' ').trim(), () => null);

await section('one screen at two addresses, headed by who you are calling', async () => {
  for (const path of ['/callcenter/', '/find/']) {
    const { ctx, p, errors } = await fresh(path);
    const h1s = await p.locator('h1').allTextContents().catch(() => []);
    ok(`${path}: one h1, her name and whose switchboard it is`, h1s.length === 1 && h1s[0].trim() === 'شوق — مركز اتصال وين', JSON.stringify(h1s));
    const canonical = await p.locator('link[rel="canonical"]').getAttribute('href', { timeout: 2000 }).catch(() => null);
    ok(`${path}: and /callcenter/ is the address it gives as its own`, canonical === 'https://www.wainkw.com/callcenter/', String(canonical));
    // His chat used to sit behind a second tab here, 47K of it on this page's
    // bill for whoever only came to call her.
    ok(`${path}: his chat is not on it, nor the tabs it was behind`,
      (await p.locator('#salem-q').count()) === 0 && (await p.locator('[role="tab"]').count()) === 0);
    ok(`${path}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
});

/** Where everything sits, against the tab bar that covers the screen's foot.
 *  `w` is the phone's own width: a phone that is given a wider page zooms out to
 *  it and reports the page's width as innerWidth, so the two never differ. */
const layout = (p) => p.evaluate(([hers, his, keys, w]) => {
  const r = (el) => {
    const b = el?.getBoundingClientRect();
    return b ? { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right) } : null;
  };
  const bar = document.querySelector('nav.app-chrome');
  const card = document.querySelector(hers);
  return {
    floor: Math.round(bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight),
    call: r(card?.querySelector('[data-shouq-launcher]')),
    word: r([...(card?.querySelectorAll('span') ?? [])].find((e) => e.textContent.trim() === 'اتصال')),
    hers: r(card), his: r(document.querySelector(his)),
    // How many lines her greeting takes: the text's own boxes, by where they start.
    lines: (() => {
      const p = card?.querySelector('p');
      if (!p?.firstChild) return 0;
      const range = document.createRange();
      range.selectNodeContents(p.firstChild);
      return new Set([...range.getClientRects()].map((b) => Math.round(b.top))).size;
    })(),
    keys: [...document.querySelectorAll(keys)].map(r),
    wide: document.documentElement.scrollWidth, w,
  };
}, [HERS, HIS, KEYS, p.viewportSize().width]).catch(() => null);

await section('a phone\'s first screen has the call, and the ways round it', async () => {
  // The greeting is the hour's, and a summer evening's is the longest there is:
  // a line that wrapped then pushed the numbers under the tab bar.
  for (const [when, hour] of [['a December noon', '2026-12-23T09:30:00Z'], ['a July evening', '2026-07-23T15:10:00Z']]) {
    const { ctx, p } = await fresh('/callcenter/', { at: hour });
    const m = await layout(p);
    ok(`390×844, ${when}: her card and the call are above the tab bar`, !!m?.call && !!m.word && m.hers.b <= m.floor && m.word.b <= m.floor, JSON.stringify(m));
    ok('…her greeting one line', m?.lines === 1, `${m?.lines} lines`);
    ok('…with سالم\'s card', !!m?.his && m.his.b <= m.floor, JSON.stringify(m?.his));
    ok('…and the first row of numbers', m?.keys.length === 6 && m.keys.slice(0, 3).every((k) => k.b <= m.floor), JSON.stringify(m?.keys));
    ok('…and nothing pushed sideways', !!m && m.wide <= m.w, `${m?.wide} of ${m?.w}`);
    await ctx.close();
  }
  const small = await fresh('/callcenter/', { viewport: { width: 320, height: 568 }, at: '2026-07-23T15:10:00Z' });
  const s = await layout(small.p);
  ok('320×568: the call and its word are above the tab bar', !!s?.call && !!s.word && s.word.b <= s.floor, JSON.stringify(s));
  ok('…and nothing pushed sideways', !!s && s.wide <= s.w, `${s?.wide} of ${s?.w}`);
  await small.ctx.close();
  const big = await fresh('/callcenter/', { viewport: { width: 1280, height: 800 }, mobile: false, at: '2026-07-23T15:10:00Z' });
  const l = await layout(big.p);
  ok('1280×800: her card on the right, his and the numbers beside it, all of it on the screen',
    !!l?.hers && l.his.r <= l.hers.l && l.hers.b <= l.floor && l.keys.length === 6 && l.keys.every((k) => k.b <= l.floor && k.r <= l.hers.l), JSON.stringify(l));
  await big.ctx.close();
});

await section('at large text nothing is cut, covered or pushed off', async () => {
  /* The two sizes salem.test.mjs holds his header to (C17): 200% text, and 195px,
     which is what a phone zoomed to 200% lays out. His card was one row that could
     not break, so his buttons stood outside it, over his own words, and stretched
     the page to 462px; and the pad kept three keys to a row, «مع العيال» over the
     key beside it. 145% is the pad's own hard case, about the largest text that
     still has three to a row, each too narrow for its icon and its word side by
     side. */
  const calls = [{ who: 'shouq', at: Date.now() - 60_000, q: 'قهوة هادية' }, { who: 'salem', at: Date.now() - 120_000, q: null }];
  for (const [label, viewport, size] of [['390 at 145% text', { width: 390, height: 844 }, '145%'], ['390 at 200% text', { width: 390, height: 844 }, '200%'], ['195, a phone zoomed to 200%', { width: 195, height: 422 }, null], ['320, as it is', { width: 320, height: 568 }, null]]) {
    const { ctx, p } = await fresh('/callcenter/', { viewport, calls });
    if (size) await p.evaluate((t) => { document.documentElement.style.fontSize = t; }, size).catch(() => {});
    await p.waitForTimeout(300);
    const m = await p.evaluate(([hers, his, keys, list]) => {
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
      const inside = (a, b) => a.l >= b.l - 0.5 && a.r <= b.r + 0.5 && a.t >= b.t - 0.5 && a.b <= b.b + 0.5;
      const apart = (a, b) => a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t + 0.5 || b.b <= a.t + 0.5;
      /** The words themselves, line by line, not the box they were given. */
      const words = (el) => { const r = document.createRange(); r.selectNodeContents(el); return [...r.getClientRects()].map((b) => ({ l: b.left, r: b.right, t: b.top, b: b.bottom })); };
      const card = document.querySelector(his);
      const press = [...card.querySelectorAll('a, button')].map(box);
      return {
        wide: document.documentElement.scrollWidth,
        hers: [...document.querySelectorAll(`${hers} h1, ${hers} p, ${hers} button`)].every((e) => inside(box(e), box(document.querySelector(hers)))),
        his: press.length === 2 && press.every((b) => inside(b, box(card))),
        covered: [...card.querySelectorAll('h2, p')].flatMap(words).some((w) => press.some((b) => !apart(w, b))),
        // With 4px of the key's own ground round them: «مع العيال» ran up to its edge.
        keys: [...document.querySelectorAll(keys)].filter((k) => { const b = box(k); return !words(k).every((w) => inside(w, { l: b.l + 4, r: b.r - 4, t: b.t + 4, b: b.b - 4 })); }).map((k) => k.innerText.replace(/\s+/g, ' ')),
        rows: [...document.querySelectorAll(`${list} li span.block, ${list} li span[class*="line-clamp"]`)].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent),
      };
    }, [HERS, HIS, KEYS, CALLS]).catch((e) => ({ threw: String(e) }));
    ok(`${label}: the page is the phone's width`, m.wide <= viewport.width, `${m.wide} of ${viewport.width} ${m.threw ?? ''}`);
    ok(`${label}: everything on her card is on it`, m.hers === true);
    ok(`${label}: his two buttons are on his card, and cover none of his words`, m.his === true && m.covered === false, JSON.stringify({ on: m.his, covered: m.covered }));
    ok(`${label}: every key holds its own word, clear of its edge`, m.keys?.length === 0, JSON.stringify(m.keys));
    ok(`${label}: and the calls read whole`, m.rows?.length === 0, JSON.stringify(m.rows));
    await ctx.close();
  }
});

await section('the chip says what the tap would do', async () => {
  const { ctx, p } = await fresh('/callcenter/');
  const said = await text(p.locator(HERS));
  ok('a build with nobody behind the call says she answers from the search', !!said?.includes('ترد عليك من دليل وين'), String(said));
  ok('…and not that she is available', !said?.includes('متاحة الحين') && (await p.locator('[data-reachable]').count()) === 0, String(said));
  await ctx.close();
  // The HTML is made at build, and cannot know whether her line is up.
  const html = await (await fetch(`${B}/callcenter/`)).text();
  ok('the page as sent makes no promise either', html.includes('ترد عليك من دليل وين') && !html.includes('متاحة الحين'));
});

await section('the tab\'s old address, #salem, goes to his page', async () => {
  const his = async (p) => (await goesTo(p, '/salem/')) && p.locator('#salem-q').waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
  const direct = await fresh('/callcenter/#salem');
  ok('a link to /callcenter/#salem opens his chat', await his(direct.p), direct.p.url());
  await direct.ctx.close();
  // What was handed to the tab goes with it: a question from the call sheet.
  const asked = await fresh(`/callcenter/?q=${encodeURIComponent('قهوة')}&from=call#salem`);
  await his(asked.p);
  const line = asked.p.locator('[role="log"] p', { hasText: /^قهوة$/ });
  await line.first().waitFor({ timeout: 6000 }).catch(() => {});
  ok('…and the question that came with it is asked there', (await line.count()) === 1, asked.p.url());
  await asked.ctx.close();
  const open = await fresh('/callcenter/');
  ok('control: without it the page is her call centre', at(open.p).pathname === '/callcenter/' && (await open.p.locator(HERS).count()) === 1);
  await open.p.evaluate(() => { window.location.hash = '#salem'; }).catch(() => {});
  ok('…and so does #salem followed on the page itself', await his(open.p), open.p.url());
  await open.ctx.close();
});

await section('the numbers are a phone\'s pad', async () => {
  const { ctx, p } = await fresh('/callcenter/');
  const keys = await p.locator(KEYS).evaluateAll((all) => all.map((b) => {
    const r = b.getBoundingClientRect();
    return { say: b.innerText.replace(/\s+/g, ' ').trim(), x: r.left, y: r.top };
  })).catch(() => []);
  ok('six of them, a number and what it asks for',
    keys.map((k) => k.say).join(' · ') === '١ قهوة · ٢ مطاعم · ٣ بحر · ٤ مع العيال · ٥ تسوّق · ٦ معالم', keys.map((k) => k.say).join(' · '));
  // On a page that runs right to left, «١» would fall in the right-hand corner.
  // A phone's pad starts at the left in Arabic too.
  ok('١ ٢ ٣ from the left, ٤ ٥ ٦ under them', keys.length === 6 && keys[0].x < keys[1].x && keys[1].x < keys[2].x
    && keys[3].x === keys[0].x && keys[5].x === keys[2].x && keys[3].y > keys[0].y, JSON.stringify(keys.map((k) => [Math.round(k.x), Math.round(k.y)])));
  const asks = [];
  for (let i = 0; i < 6; i++) {
    await p.goto(`${B}/callcenter/`, { waitUntil: 'networkidle' }).catch(() => {});
    await p.locator(KEYS).nth(i).click({ timeout: 3000 }).catch(() => {});
    await goesTo(p, '/search/');
    asks.push(at(p).pathname === '/search/' ? at(p).searchParams.get('q') : null);
  }
  ok('and each asks its own question on /search', asks.join(' · ') === 'قهوة · مطعم · بحر · طلعة مع العيال · تسوق · معالم', asks.join(' · '));
  await ctx.close();
});

const toggle = (p) => p.getByRole('button', { name: 'اقرا لي الجواب' });
const voice = (p) => p.evaluate(() => ({ clips: window.__clips, said: window.__said, kept: localStorage.getItem('wain-voice-enabled') })).catch(() => null);
/** Wait for her to have said the whole answer: something said, then quiet. */
async function finished(p) {
  await p.waitForFunction(() => window.__clips.length + window.__said.length > 0, null, { timeout: 8000 }).catch(() => {});
  let n = -1;
  for (let quiet = 0; quiet < 3; ) {
    await p.waitForTimeout(300);
    const v = await voice(p);
    const now = (v?.clips.length ?? 0) + (v?.said.length ?? 0);
    quiet = now === n ? quiet + 1 : 0;
    n = now;
  }
}

await section('a number is answered out loud, once', async () => {
  const { ctx, p, errors } = await fresh('/callcenter/');
  await p.locator(KEYS).first().click({ timeout: 3000 }).catch(() => {});
  ok('control: the first number went to /search', await goesTo(p, '/search/'), p.url());
  await finished(p);
  const v = await voice(p);
  ok('she says the answer in her own recorded voice', (v?.clips.length ?? 0) >= 1 && v.clips.every((c) => c.startsWith('/voice/shouq/')), JSON.stringify(v?.clips));
  ok('…with no sentence left to the device\'s', v?.said.length === 0, JSON.stringify(v?.said));
  ok('and her card answers it in writing, a place of hers on it',
    !!(await text(p.locator('section[aria-label^="شوق"]')))?.includes('جرّب'), String(await text(p.locator('section[aria-label^="شوق"]'))));
  // A keyboard opening over the answer that was asked for.
  ok('the search box does not take the focus', await p.evaluate(() => document.activeElement?.tagName !== 'INPUT').catch(() => false),
    await p.evaluate(() => document.activeElement?.tagName).catch(() => ''));
  // A call leaves «اقرا لي الجواب» on for good. Whoever pressed «١» asked to
  // hear one answer, not every search after it.
  ok('the visitor\'s read-aloud setting is not written', v?.kept !== '1', String(v?.kept));
  ok('…and its switch is off again once she has finished', (await toggle(p).getAttribute('aria-pressed', { timeout: 3000 }).catch(() => null)) === 'false');
  await p.evaluate(() => { window.__clips = []; window.__said = []; });
  await p.locator('input[type="search"], main input').first().fill('بحر', { timeout: 3000 }).catch(() => {});
  // On a phone what is typed is a draft until «بحث».
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => new URL(location.href).searchParams.get('q') === 'بحر', null, { timeout: 4000 }).catch(() => {});
  await p.waitForTimeout(1200);
  const later = await voice(p);
  ok('so the next question, typed, is answered in writing only', at(p).searchParams.get('q') === 'بحر' && later?.clips.length === 0 && later.said.length === 0, `${at(p).search} ${JSON.stringify(later)}`);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  const on = await fresh('/callcenter/', { stored: { 'wain-voice-enabled': '1' } });
  await on.p.locator(KEYS).first().click({ timeout: 3000 }).catch(() => {});
  await goesTo(on.p, '/search/');
  await finished(on.p);
  ok('for a visitor who had it on, a number leaves it on',
    (await voice(on.p))?.kept === '1' && (await toggle(on.p).getAttribute('aria-pressed', { timeout: 3000 }).catch(() => null)) === 'true');
  await on.ctx.close();

  // Her pad, so her answer. A visitor who had picked سالم to read for them on
  // /search got his voice, which is the device's: he has no recordings.
  const his = await fresh('/callcenter/', { stored: { 'wain-voice-persona': 'salem' } });
  await his.p.locator(KEYS).first().click({ timeout: 3000 }).catch(() => {});
  await goesTo(his.p, '/search/');
  await finished(his.p);
  const h = await voice(his.p);
  ok('and it is she who answers, for a visitor who has سالم read for them',
    (h?.clips.length ?? 0) >= 1 && h.clips.every((c) => c.startsWith('/voice/shouq/')) && h.said.length === 0, JSON.stringify(h));
  ok('…with their choice of him left as it was', (await his.p.evaluate(() => localStorage.getItem('wain-voice-persona')).catch(() => '')) === 'salem');
  await his.ctx.close();
});

await section('the calls made on this device', async () => {
  const none = await fresh('/callcenter/');
  ok('nothing is said about calls before there is one', (await none.p.locator(CALLS).count()) === 0);
  await none.ctx.close();

  const min = 60_000;
  const now = Date.now();
  const long = 'أبي مكان هادي على البحر حق العيال والوالدة ما تقدر تمشي وايد وعندهم قهوة زينة وموقف قريب من الباب';
  const calls = [
    { who: 'shouq', at: now - min, q: 'قهوة هادية' }, { who: 'salem', at: now - 2 * min, q: 'بحر' },
    { who: 'shouq', at: now - 3 * min, q: null }, { who: 'shouq', at: now - 4 * min, q: long },
  ];
  for (const width of [390, 320]) {
    const { ctx, p } = await fresh('/callcenter/', { calls, viewport: { width, height: 844 } });
    const m = await layout(p);
    // The grid's column was as wide as its widest line wants to be, and one
    // long question in the list stretched the whole page on a phone.
    ok(`${width}: a long question in the list does not stretch the page`, !!m && m.wide <= m.w && m.hers.r <= m.w, `${m?.wide} of ${m?.w}`);
    await ctx.close();
  }

  const { ctx, p, errors } = await fresh('/callcenter/', { calls });
  const rows = p.locator(`${CALLS} li`);
  const said = (await rows.allTextContents().catch(() => [])).map((t) => t.replace(/\s+/g, ' ').trim());
  ok('who, when and what was asked, the latest first',
    said.length === 4 && said[0] === 'اسأل مرة ثانية: قهوة هاديةشوق · قبل شوي' && said[1].startsWith('اسأل مرة ثانية: بحرسالم'), JSON.stringify(said));
  ok('a call nothing was asked on says so, and is not something to press',
    said[2]?.startsWith('مكالمة بدون سؤال') && (await rows.nth(2).locator('button').count()) === 0 && (await rows.nth(0).locator('button').count()) === 1, String(said[2]));
  // The list hears of a call placed from another tab.
  const other = await ctx.newPage();
  await other.goto(`${B}/about/`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await other.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('wain:calls:v1'));
    localStorage.setItem('wain:calls:v1', JSON.stringify([{ who: 'shouq', at: Date.now(), q: 'معالم' }, ...list]));
  }).catch(() => {});
  await other.close();
  await p.waitForFunction((sel) => document.querySelector(`${sel} li`)?.textContent.includes('معالم'), CALLS, { timeout: 3000 }).catch(() => {});
  ok('a call made in another tab joins it without a reload', !!(await text(rows.first()))?.includes('معالم'), String(await text(rows.first())));

  await rows.nth(1).locator('button').click({ timeout: 3000 }).catch(() => {});
  ok('one of hers asks her again, on /search', (await goesTo(p, '/search/')) && at(p).searchParams.get('q') === 'قهوة هادية', p.url());
  await finished(p);
  const v = await voice(p);
  // In her recording or in the phone's voice: a café by name has no recording.
  ok('…answered out loud, the setting left alone', (v?.clips.length ?? 0) + (v?.said.length ?? 0) >= 1 && v.kept !== '1', JSON.stringify(v));
  await p.goBack({ waitUntil: 'networkidle' }).catch(() => {});
  await goesTo(p, '/callcenter/');
  await p.locator(`${CALLS} button`, { hasText: 'بحر' }).filter({ hasText: 'سالم' }).click({ timeout: 3000 }).catch(() => {});
  ok('one of his asks him again, in his chat', await goesTo(p, '/salem/'), p.url());
  const line = p.locator('[role="log"] p', { hasText: /^بحر$/ });
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
  ok('…where it is asked, and answered', (await line.count()) === 1 && (await p.locator('[role="log"] a[href^="/places/"]').count()) >= 1);
  const chat = await text(p.locator('[role="log"]'));
  ok('…as his own caller\'s, not hers', !!chat?.includes('بحر') && !chat.includes('مكالمتك مع شوق'), String(chat).slice(0, 160));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  const c = await fresh('/callcenter/', { calls });
  await c.p.getByRole('button', { name: 'امسحها' }).click({ timeout: 3000 }).catch(() => {});
  ok('«امسحها» takes the list off the page', (await c.p.locator(CALLS).count()) === 0);
  ok('…and off the device', (await c.p.evaluate(() => localStorage.getItem('wain:calls:v1')).catch(() => 'x')) === null);
  // The button leaves with the list, and focus used to fall to the body with it.
  ok('…and the focus stays on the page, at the numbers', await c.p.evaluate(() => document.activeElement?.id === 'centre-keys').catch(() => false),
    await c.p.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id}`).catch(() => ''));
  await c.ctx.close();

  const broken = await fresh('/callcenter/', { stored: { 'wain:calls:v1': '{"who":' } });
  ok('a list that does not read is no list, and no error',
    (await broken.p.locator(CALLS).count()) === 0 && (await broken.p.locator(KEYS).count()) === 6 && broken.errors.length === 0, broken.errors.join(' | '));
  await broken.ctx.close();
});

await section('the keyboard shows which call it is on', async () => {
  /* The list cuts its rows to its own round corners, and the site's focus ring is
     drawn outside what it is on: a row had a line over it and one under it, and
     the first row the one under it. Read off the screen, side by side. */
  const now = Date.now();
  const { ctx, p } = await fresh('/callcenter/', { calls: ['قهوة هادية', 'بحر', 'معالم'].map((q, i) => ({ who: 'shouq', at: now - (i + 1) * 60_000, q })) });
  await p.getByRole('button', { name: 'امسحها' }).focus({ timeout: 3000 }).catch(() => {});
  for (const which of ['first', 'middle', 'last']) {
    await p.keyboard.press('Tab');
    await p.evaluate(() => document.activeElement?.scrollIntoView({ block: 'center', behavior: 'instant' })).catch(() => {});
    await p.waitForTimeout(300);
    const row = await p.evaluate((list) => {
      const a = document.activeElement;
      if (!a?.closest(`${list} li`)) return null;
      const b = a.getBoundingClientRect();
      return { x: b.left - 6, y: b.top - 6, width: b.width + 12, height: b.height + 12 };
    }, CALLS).catch(() => null);
    const png = row ? (await p.screenshot({ clip: row }).catch(() => null))?.toString('base64') : null;
    const dark = png ? await p.evaluate(async (data) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
      c.drawImage(img, 0, 0);
      const px = c.getImageData(0, 0, img.width, img.height).data;
      const black = (x, y) => { const i = (y * img.width + x) * 4; return px[i] + px[i + 1] + px[i + 2] < 150; };
      // The picture is the row and 6px round it, so this looks 8px into the row:
      // short of its photo, its words and its icon.
      const near = [...Array(14).keys()];
      const mid = (n) => [0.35, 0.5, 0.65].map((k) => Math.round(n * k));
      return {
        right: mid(img.height).every((y) => near.some((d) => black(img.width - 1 - d, y))),
        left: mid(img.height).every((y) => near.some((d) => black(d, y))),
        top: mid(img.width).every((x) => near.some((d) => black(x, d))),
        bottom: mid(img.width).every((x) => near.some((d) => black(x, img.height - 1 - d))),
      };
    }, png).catch((e) => ({ threw: String(e) })) : null;
    ok(`the ${which} row is outlined on all four sides`, !!dark && ['top', 'right', 'bottom', 'left'].every((side) => dark[side] === true), JSON.stringify(dark));
  }
  await ctx.close();
});

await section('a call placed here ends up in the list, and leaves the page where it was', async () => {
  const { ctx, p, errors } = await fresh('/callcenter/', { init: [LISTENING, () => { window.__hears = 'قهوة هادية'; }] });
  await p.locator(`${HERS} [data-shouq-launcher]`).click({ timeout: 3000 }).catch(() => {});
  const up = await p.locator('#wain-ai-panel').waitFor({ timeout: 6000 }).then(() => true, () => false);
  // /find pushes /search on the tap. This page is where whoever hangs up
  // should find themselves, so it moves only when there is an answer.
  ok('the call opens over the page it was placed from', up && at(p).pathname === '/callcenter/', p.url());
  ok('she answers on /search', (await goesTo(p, '/search/')) && at(p).searchParams.get('q') === 'قهوة هادية', p.url());
  await p.locator('#wain-ai-bar').waitFor({ timeout: 6000 }).catch(() => {});
  await p.goBack({ waitUntil: 'networkidle' }).catch(() => {});
  await goesTo(p, '/callcenter/');
  await p.locator(CALLS).waitFor({ timeout: 4000 }).catch(() => {});
  ok('and the call is the first line of the list', ((await text(p.locator(`${CALLS} li`).first())) ?? '').includes('قهوة هاديةشوق · قبل شوي'), String(await text(p.locator(`${CALLS} li`).first())));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('a call put away gives the focus back to the button it came from', async () => {
  /* Two call buttons on one page. The sheet used to give the focus back to the
     page's first one whoever had been called, and with his behind a hidden tab
     it fell to the body (UX survey M15; the review of 2 December). */
  for (const [name, card] of [['شوق', HERS], ['سالم', HIS]]) {
    const { ctx, p, errors } = await fresh('/callcenter/', { init: [LISTENING] });
    await p.locator(`${card} [data-shouq-launcher]`).click({ timeout: 3000 }).catch(() => {});
    await p.waitForFunction(() => document.querySelector('#wain-ai-panel')?.contains(document.activeElement), null, { timeout: 5000 }).catch(() => {});
    ok(`${name}: control: the call is up, and the sheet has the focus`,
      await p.evaluate(() => document.querySelector('#wain-ai-panel')?.contains(document.activeElement) === true).catch(() => false));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('#wain-ai-panel'), null, { timeout: 4000 }).catch(() => {});
    ok(`${name}: control: Escape put the call away`, (await p.locator('#wain-ai-panel').count()) === 0);
    await p.waitForTimeout(300);
    const got = await p.evaluate((sel) => {
      const a = document.activeElement;
      return { mine: !!a?.matches('[data-shouq-launcher]') && !!a.closest(sel), on: a === document.body ? 'body' : `${a?.tagName}${a?.id ? '#' + a.id : ''}` };
    }, card).catch(() => null);
    ok(`${name}: the focus is back on the call button it came from`, !!got?.mine, JSON.stringify(got));
    ok(`${name}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
});

await section('/privacy says what is kept, and where', async () => {
  const { ctx, p } = await fresh('/privacy/');
  const said = (await text(p.locator('main'))) ?? '';
  ok('the last five calls: whose, when and what was asked, in this browser alone',
    said.includes('آخر خمس مكالمات لك') && said.includes('متصفحك أنت بس'), said.slice(said.indexOf('مكالمات') - 40, said.indexOf('مكالمات') + 120));
  // «ما تنحفظ بأي مكان» was true until there was a list.
  ok('and nothing on the page still says a call is kept nowhere', !said.includes('ما تنحفظ بأي مكان'));
  await ctx.close();
});

await browser.close();
server?.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nكل شي تمام');
console.log(`${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
