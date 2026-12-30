import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCheck, makeSection } from './harness/check.mjs';
import { requireFreshBuild } from './stale-build.mjs';

/**
 * «مركز الاتصال» (/callcenter): شوق's tab and سالم's, on the free build in
 * out/. Nothing tested /callcenter before 2 December's scan, and
 * each block below is one thing that scan measured wrong on the shipped page:
 *
 *   - the tabs unmounted the panel they left, so his chat (transcript, the half
 *     typed message, and on an agent build his line) went with every switch,
 *     and the switch back re-read the whole old conversation into the live log
 *     (C1, C18). The agent build's half — one line across switches — is in
 *     salem-agent.test.mjs, which run-shouq runs on its agent export;
 *   - the tab was not in the address, so Back from a place landed on شوق's tab
 *     with his chat hidden (C22);
 *   - the tablist was half a tab pattern: no arrows, two Tab stops, and an
 *     aria-controls naming a panel that was not there (C44); the page had no
 *     heading of its own (C43);
 *   - on a short or sideways phone his box sat under the tab bar or below the
 *     fold (C23); at large text his header pushed his call off the frame (C17).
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
  // The free build only. On an agent build his chat opens a socket nothing
  // here answers, and the switch sections read red as if the page were at
  // fault. An agent export carries the call widget's file; a free one never
  // does (scripts/vendor-widget.mjs).
  const media = join(OUT, '_next/static/media');
  if (existsSync(media) && readdirSync(media).some((f) => f.startsWith('convai-'))) {
    console.error('callcenter.test.mjs: out/ is an agent build. Build the free one (no agent ids) and run again.');
    process.exit(1);
  }
  const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.webp': 'image/webp',
    '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain',
    '.xml': 'application/xml' };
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
 * What a screen reader is handed: the text added INSIDE a live log that was
 * already on the page. A log inserted with its content in it is not counted
 * (a region's first content is not announced), nor is anything under an
 * aria-live="off" below the log, or hidden. Counting starts once the parser
 * is done, so the HTML as sent is not read as additions.
 */
const LIVE_RECORDER = () => {
  window.__announced = [];
  const spoken = (node) => {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 || node.getAttribute('aria-live') === 'off' || node.hidden || node.getAttribute('aria-hidden') === 'true') return '';
    let s = '';
    for (const c of node.childNodes) s += spoken(c);
    return s;
  };
  new MutationObserver((records) => {
    for (const r of records) {
      const target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      const log = target?.closest('[role="log"]');
      if (!log || log.getAttribute('aria-live') === 'off') continue;
      const off = target.closest('[aria-live="off"]');
      if (off && off !== log && log.contains(off)) continue;
      // Added under something hidden (the share panel's closed chips): not read.
      const unseen = target.closest('[hidden], [aria-hidden="true"]');
      if (unseen && log.contains(unseen)) continue;
      for (const n of r.addedNodes) {
        const t = spoken(n).trim();
        if (t) window.__announced.push(t);
      }
    }
  }).observe(document, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => { window.__announced = []; });
};

/**
 * A speech engine that connects and then listens until it is stopped, and a
 * voice that says nothing: the free call, held open so a test can end it.
 * Chromium ships webkitSpeechRecognition, which here has no engine behind it.
 */
const LISTENING = () => {
  class Utt { constructor(t) { this.text = t; } }
  window.SpeechSynthesisUtterance = Utt;
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    speak(u) { setTimeout(() => u.onend?.(), 10); }, cancel() {}, getVoices() { return [{ lang: 'ar-KW', name: 'stub' }]; } } });
  class Rec {
    start() { setTimeout(() => this.onstart?.(), 120); }
    stop() { this.onend?.(); }
    abort() { setTimeout(() => { this.onerror?.({ error: 'aborted' }); this.onend?.(); }, 30); }
  }
  window.SpeechRecognition = Rec;
};

async function fresh(path, { viewport = { width: 390, height: 844 }, mobile = true, init = null } = {}) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, locale: 'ar-KW' });
  await ctx.addInitScript(LIVE_RECORDER);
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.setDefaultTimeout(10_000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // The tiles are refused by this sandbox; failing them at once keeps the
  // network-idle wait short and changes nothing measured here.
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' }).catch(() => {});
  return { ctx, p, errors };
}

const tab = (p, name) => p.getByRole('tab', { name, exact: true });
const selected = (p) =>
  p.locator('[role="tab"][aria-selected="true"]').textContent({ timeout: 2000 }).then((t) => t?.trim() ?? null, () => null);
/** Choose a tab with a tap, and wait for its panel to be the one shown. */
async function choose(p, name) {
  await tab(p, name).click({ timeout: 3000 }).catch(() => {});
  await p.waitForFunction((n) => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.trim() === n,
    name, { timeout: 3000 }).catch(() => {});
}

/** Type a question in his box and wait for the answer (soft). */
async function ask(p, q) {
  const LINES = '[role="log"] p:not([data-typing])';
  const before = await p.locator(LINES).count();
  try {
    await p.locator('#salem-q').fill(q, { timeout: 3000 });
    await p.locator('#salem-q').press('Enter', { timeout: 3000 });
  } catch {
    return;
  }
  await p.waitForFunction(([sel, n]) =>
    document.querySelectorAll(sel).length >= n + 2 && !document.querySelector('[role="log"] [data-typing]'),
  [LINES, before], { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(300);
}
const lines = (p) => p.locator('[role="log"] p:not([data-typing])').allTextContents().catch(() => []);

await section('the page has a heading of its own, and only one (C43)', async () => {
  const { ctx, p, errors } = await fresh('/callcenter/');
  const h1s = () => p.locator('h1').evaluateAll((hs) => hs.map((h) => {
    const r = h.getBoundingClientRect();
    return { text: h.textContent.trim(), drawn: r.width > 1 && r.height > 1 };
  })).catch(() => []);
  let found = await h1s();
  ok('on شوق\'s tab the page has one h1', found.length === 1, JSON.stringify(found));
  ok('…naming the page', found[0]?.text === 'مركز الاتصال', JSON.stringify(found));
  ok('…and it is for a screen reader only: nothing on screen is added', found[0]?.drawn === false, JSON.stringify(found));
  await choose(p, 'سالم');
  await p.locator('#salem-q').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  found = await h1s();
  ok('on سالم\'s tab it is still the one h1', found.length === 1 && found[0]?.text === 'مركز الاتصال', JSON.stringify(found));
  const his = await p.locator('#cc-panel-salem header h2').textContent({ timeout: 2000 }).catch(() => null);
  ok('…and his name is a heading under it', his?.trim() === 'سالم', String(his));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('the tabs are one tab stop, with arrows, and name panels that exist (C44)', async () => {
  const { ctx, p, errors } = await fresh('/callcenter/', { viewport: { width: 1280, height: 800 }, mobile: false });
  const state = () => p.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => ({
    name: t.textContent.trim(), selected: t.getAttribute('aria-selected'), tabindex: t.getAttribute('tabindex'),
    resolves: !!document.getElementById(t.getAttribute('aria-controls') ?? ''),
  }))).catch(() => []);
  let s = await state();
  ok('control: two tabs', s.length === 2, JSON.stringify(s));
  ok('each tab\'s aria-controls names a panel on the page (شوق\'s tab open)', s.length === 2 && s.every((t) => t.resolves), JSON.stringify(s));
  ok('only the chosen tab is in the Tab order', s.find((t) => t.name === 'شوق')?.tabindex === '0' && s.find((t) => t.name === 'سالم')?.tabindex === '-1', JSON.stringify(s));
  const focused = () => p.evaluate(() => document.activeElement?.textContent?.trim() ?? null).catch(() => null);
  await tab(p, 'شوق').focus({ timeout: 2000 }).catch(() => {});
  await p.keyboard.press('Tab');
  const out = await p.evaluate(() => document.activeElement?.getAttribute('role')).catch(() => null);
  ok('Tab from the chosen tab leaves the tablist: one stop, not two', out !== 'tab', String(out));
  // Each key from a tab chosen and focused by a click first, so a key that
  // does nothing leaves the focus where the click put it and reads red.
  const from = async (name, key) => {
    await choose(p, name);
    await tab(p, name).focus({ timeout: 2000 }).catch(() => {});
    await p.keyboard.press(key);
    return `${await focused()} / ${await selected(p)}`;
  };
  let got = await from('شوق', 'ArrowLeft');
  ok('ArrowLeft (the next tab, right to left) moves to سالم and chooses him', got === 'سالم / سالم', got);
  got = await from('سالم', 'ArrowRight');
  ok('ArrowRight goes back to شوق', got === 'شوق / شوق', got);
  got = await from('شوق', 'End');
  ok('End goes to the last tab', got === 'سالم / سالم', got);
  got = await from('سالم', 'Home');
  ok('Home goes to the first tab', got === 'شوق / شوق', got);
  // From the tab that has the focus, which is not always the one chosen: a
  // screen reader's cursor, or a script, can rest on the other.
  await choose(p, 'شوق');
  await tab(p, 'سالم').focus({ timeout: 2000 }).catch(() => {});
  ok('control: the tab not chosen has the focus', (await focused()) === 'سالم' && (await selected(p)) === 'شوق');
  await p.keyboard.press('ArrowRight');
  got = `${await focused()} / ${await selected(p)}`;
  ok('an arrow moves from the tab that has the focus, not from the one chosen', got === 'شوق / شوق', got);
  // Alt with an arrow is the browser's Back and Forward, and Ctrl and Meta
  // with one are the system's: left alone. Sent as events, so a browser that
  // obeys Alt+← cannot leave the page in the middle of the test.
  const mods = await p.evaluate(() => {
    const el = document.getElementById('cc-tab-shouq');
    el?.focus();
    const out = {};
    for (const mod of ['altKey', 'ctrlKey', 'metaKey']) {
      const e = new KeyboardEvent('keydown', { key: 'ArrowLeft', [mod]: true, bubbles: true, cancelable: true });
      el?.dispatchEvent(e);
      out[mod] = { prevented: e.defaultPrevented, chosen: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.trim() };
    }
    return out;
  }).catch(() => null);
  ok('Alt, Ctrl or Meta with an arrow is not stopped, and no tab moves',
    !!mods && Object.values(mods).every((v) => !v.prevented && v.chosen === 'شوق'), JSON.stringify(mods));
  await choose(p, 'سالم');
  s = await state();
  ok('each tab\'s aria-controls names a panel on the page (سالم\'s tab open)', s.length === 2 && s.every((t) => t.resolves), JSON.stringify(s));
  ok('…and the Tab order follows the choice', s.find((t) => t.name === 'سالم')?.tabindex === '0' && s.find((t) => t.name === 'شوق')?.tabindex === '-1', JSON.stringify(s));
  ok('the panel not chosen is hidden', await p.locator('#cc-panel-shouq').evaluate((el) => el.hidden).catch(() => false));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('a switch keeps his chat: the conversation, the half-typed message, the place read (C1, C18)', async () => {
  const { ctx, p, errors } = await fresh('/callcenter/');
  ok('a visitor who never opens his tab has no chat started', (await p.locator('#salem-q').count()) === 0);
  ok('…while his tab\'s panel is on the page, waiting', (await p.locator('#cc-panel-salem').count()) === 1);
  await choose(p, 'سالم');
  await p.locator('#salem-q').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  await ask(p, 'بحر');
  await ask(p, 'شكراً');
  const before = await lines(p);
  ok('control: he answered', before.some((t) => t.trim() === 'بحر') && before.length >= 4, JSON.stringify(before.slice(0, 6)));
  // Read an earlier part of the transcript: an upward move of the visitor's
  // own, after the page's own follow has settled.
  await p.waitForTimeout(1700);
  const read = await p.evaluate(() => {
    const log = document.querySelector('[role="log"]');
    log.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    log.scrollTop = Math.max(0, Math.round(log.scrollTop - 150));
    return log.scrollTop;
  }).catch(() => -1);
  await p.waitForTimeout(300);
  await p.locator('#salem-q').fill('أبي مطعم على البح', { timeout: 3000 }).catch(() => {});
  await p.evaluate(() => { window.__announced = []; });
  for (let i = 0; i < 2; i++) {
    await choose(p, 'شوق');
    await choose(p, 'سالم');
  }
  await p.waitForTimeout(500);
  const after = await lines(p);
  // A guard: the free build restored it from storage before too. The agent
  // build, which did not, is in salem-agent.test.mjs.
  ok('after two switches the conversation is the same, line for line', JSON.stringify(after) === JSON.stringify(before),
    `${after.length} lines vs ${before.length}`);
  const draft = await p.locator('#salem-q').inputValue({ timeout: 2000 }).catch(() => null);
  ok('the half-typed message is still in the box', draft === 'أبي مطعم على البح', String(draft));
  const top = await p.evaluate(() => document.querySelector('[role="log"]')?.scrollTop ?? -1).catch(() => -1);
  ok('the transcript is where it was being read', read > 0 && Math.abs(top - read) <= 1, `${top} vs ${read}`);
  const said = await p.evaluate(() => window.__announced).catch(() => null);
  ok('nothing old is read out again on coming back', Array.isArray(said) && said.length === 0, JSON.stringify(said).slice(0, 200));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('a call placed from his tab gives the focus back to his call button (C1)', async () => {
  /* With both panels kept on the page, شوق's call button stayed in the DOM
     behind his tab, ahead of his. When the sheet closed it gave the focus to
     the page's first call button — hers, in a hidden panel, which cannot take
     it — so the focus fell to the body and the next Tab left the page (UX
     survey M15, met again by the C1 change; the review of 2 December). */
  const placed = async (name, panel) => {
    const { ctx, p, errors } = await fresh('/callcenter/', { init: LISTENING });
    if (name !== 'شوق') await choose(p, name);
    const button = p.locator(`#${panel} [data-shouq-launcher]`);
    await button.click({ timeout: 3000 }).catch(() => {});
    await p.waitForFunction(() => document.querySelector('#wain-ai-panel')?.contains(document.activeElement), null, { timeout: 4000 }).catch(() => {});
    ok(`${name}: control: the call is up, and the sheet has the focus`,
      await p.evaluate(() => document.querySelector('#wain-ai-panel')?.contains(document.activeElement) === true).catch(() => false));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('#wain-ai-panel'), null, { timeout: 4000 }).catch(() => {});
    ok(`${name}: control: Escape put the call away`, (await p.locator('#wain-ai-panel').count()) === 0);
    await p.waitForTimeout(300);
    const at = await p.evaluate((id) => {
      const a = document.activeElement;
      return { mine: !!a?.matches('[data-shouq-launcher]') && !!a.closest(`#${id}`), on: a === document.body ? 'body' : `${a?.tagName}${a?.id ? '#' + a.id : ''}` };
    }, panel).catch(() => null);
    ok(`${name}: the focus is back on the call button it came from`, !!at?.mine, JSON.stringify(at));
    ok(`${name}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  };
  await placed('سالم', 'cc-panel-salem');
  // A guard, true before as well: her call from her own tab.
  await placed('شوق', 'cc-panel-shouq');
});

await section('the tab is in the address, so Back comes back to it (C22)', async () => {
  const { ctx, p, errors } = await fresh('/callcenter/');
  await choose(p, 'سالم');
  ok('choosing سالم puts #salem in the address', new URL(p.url()).hash === '#salem', p.url());
  await choose(p, 'شوق');
  ok('choosing شوق takes it off again', new URL(p.url()).hash === '' && new URL(p.url()).pathname === '/callcenter/', p.url());
  await choose(p, 'سالم');
  await p.locator('#salem-q').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  await ask(p, 'بحر');
  await p.getByRole('link', { name: 'تصفّح كل الأماكن' }).first().click({ timeout: 3000 }).catch(() => {});
  await p.waitForURL((u) => new URL(u).pathname === '/explore/', { timeout: 6000 }).catch(() => {});
  ok('control: the link left for /explore', new URL(p.url()).pathname === '/explore/', p.url());
  await p.goBack().catch(() => {});
  await p.waitForURL((u) => new URL(u).pathname === '/callcenter/', { timeout: 6000 }).catch(() => {});
  await p.locator('#salem-q').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  ok('Back lands on سالم\'s tab', (await selected(p)) === 'سالم', String(await selected(p)));
  ok('…with his chat on screen', await p.locator('#salem-q').isVisible().catch(() => false));
  ok('…and the conversation back', (await p.locator('[role="log"] p', { hasText: /^بحر$/ }).count()) === 1);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  const direct = await fresh('/callcenter/#salem');
  await direct.p.waitForTimeout(300);
  ok('a link to /callcenter/#salem opens on his tab', (await selected(direct.p)) === 'سالم', String(await selected(direct.p)));
  await direct.ctx.close();
});

for (const [width, height] of [[390, 500], [667, 375], [844, 390]]) {
  await section(`a short or sideways phone: his box is in the window, ${width}×${height} (C23)`, async () => {
    const { ctx, p } = await fresh('/callcenter/', { viewport: { width, height } });
    await choose(p, 'سالم');
    await p.locator('#salem-q').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(300);
    const m = await p.evaluate(() => {
      const box = document.getElementById('salem-q').getBoundingClientRect();
      const bar = document.querySelector('nav.app-chrome');
      const floor = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight;
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        top: Math.round(box.top), bottom: Math.round(box.bottom), floor: Math.round(floor), scrollY,
        hit: hit?.id || hit?.tagName, log: document.querySelector('[role="log"]').clientHeight,
      };
    }).catch(() => null);
    const tag = `${width}×${height}`;
    ok(`${tag}: the box is inside the window, above the tab bar when there is one`, !!m && m.top >= 0 && m.bottom <= m.floor, JSON.stringify(m));
    ok(`${tag}: …and a tap on it reaches it`, m?.hit === 'salem-q', JSON.stringify(m));
    ok(`${tag}: …with room left for the conversation`, (m?.log ?? 0) >= 40, JSON.stringify(m));
    await ctx.close();
  });
}
await section('the usual phones keep the frame they had (C23)', async () => {
  for (const [width, height, frame] of [[390, 844, 620], [320, 568, 384]]) {
    const { ctx, p } = await fresh('/callcenter/', { viewport: { width, height } });
    await choose(p, 'سالم');
    await p.locator('#salem-q').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const h = await p.evaluate(() => Math.round(document.querySelector('#cc-panel-salem header').parentElement.getBoundingClientRect().height)).catch(() => -1);
    ok(`${width}×${height}: the chat frame is ${frame}px, as before`, Math.abs(h - frame) <= 1, String(h));
    await ctx.close();
  }
});

/** His header, read against the frame it sits in. */
const header = (p) => p.evaluate(() => {
  const head = document.querySelector('#cc-panel-salem header');
  if (!head) return null;
  const frame = head.parentElement.getBoundingClientRect();
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) }; };
  const pill = head.querySelector('[data-shouq-launcher]');
  const read = head.querySelector('button[aria-pressed]');
  const name = head.querySelector('h1, h2');
  const pb = pill.getBoundingClientRect();
  const hit = document.elementFromPoint(pb.left + pb.width / 2, pb.top + pb.height / 2);
  return {
    frame: { l: Math.round(frame.left), r: Math.round(frame.right) },
    first: r(head.firstElementChild), pill: r(pill), read: r(read),
    name: { client: name.clientWidth, scroll: name.scrollWidth },
    pillHit: !!hit && pill.contains(hit),
  };
}).catch(() => null);
const inside = (box, frame) => !!box && box.l >= frame.l - 0.5 && box.r <= frame.r + 0.5;

await section('his header fits at large text, and keeps one row at the usual size (C17)', async () => {
  for (const [width, height, mobile] of [[320, 700, true], [390, 844, true], [1280, 800, false]]) {
    const { ctx, p } = await fresh('/callcenter/', { viewport: { width, height }, mobile });
    await choose(p, 'سالم');
    await p.locator('#salem-q').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const m = await header(p);
    ok(`${width}: his header is one row: the call is level with the back button`, !!m && Math.abs(m.pill.t - m.first.t) <= 1, JSON.stringify(m));
    await ctx.close();
  }
  for (const [label, viewport, text] of [['390 at 200% text', { width: 390, height: 844 }, '200%'], ['195, a phone zoomed to 200%', { width: 195, height: 422 }, null]]) {
    const { ctx, p } = await fresh('/callcenter/', { viewport });
    if (text) await p.evaluate((t) => { document.documentElement.style.fontSize = t; }, text).catch(() => {});
    await choose(p, 'سالم');
    await p.locator('#salem-q').waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(300);
    const m = await header(p);
    ok(`${label}: «كلّم سالم» is inside the frame`, !!m && inside(m.pill, m.frame), JSON.stringify(m));
    ok(`${label}: …and a tap reaches it`, !!m?.pillHit, JSON.stringify(m));
    ok(`${label}: «اقرا لي الردود» is inside the frame`, !!m && inside(m.read, m.frame), JSON.stringify(m));
    ok(`${label}: his name is shown whole`, !!m && m.name.client > 0 && m.name.scroll <= m.name.client + 1, JSON.stringify(m?.name));
    /* And the box. The header wrapped to three rows (345px at 200%) inside a
       frame whose floor had come down to fit short windows (C23): the frame
       could not hold its own rows, and the box was cut off below it, where
       no scroll reaches (measured: the box at 767–855, the frame ending at
       694). Read without scrolling the frame itself, which would hide that. */
    const b = await p.evaluate(() => {
      const frame = document.querySelector('#cc-panel-salem header')?.parentElement;
      const box = document.getElementById('salem-q');
      const log = document.querySelector('[role="log"]');
      if (!frame || !box || !log) return null;
      // Instant: the page scrolls smoothly, and a rect read mid-glide is not
      // where the box will be.
      window.scrollTo({ top: 0, behavior: 'instant' });
      const fr = frame.getBoundingClientRect(), br = box.getBoundingClientRect();
      const bar = document.querySelector('nav.app-chrome');
      const floor = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight;
      window.scrollBy({ top: br.bottom - floor + 8, behavior: 'instant' });
      const r = box.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const hit = at === box;
      const cs = getComputedStyle(log);
      return {
        box: [Math.round(br.top), Math.round(br.bottom)], frame: [Math.round(fr.top), Math.round(fr.bottom)],
        frameScrolled: frame.scrollTop, hit, at: at?.tagName, y: [Math.round(r.top), Math.round(r.bottom), Math.round(floor)],
        room: log.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      };
    }).catch(() => null);
    ok(`${label}: the box is inside the frame, not cut off below it`, !!b && b.frameScrolled === 0 && b.box[0] >= b.frame[0] - 0.5 && b.box[1] <= b.frame[1] + 0.5, JSON.stringify(b));
    ok(`${label}: …and a tap reaches it, the page scrolled to it`, !!b?.hit, JSON.stringify(b));
    ok(`${label}: …with room left for the conversation`, !!b && b.room >= 2.5 * b.rem - 1, JSON.stringify(b));
    await ctx.close();
  }
});

await browser.close();
server?.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nكل شي تمام');
console.log(`${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
