import { chromium } from 'playwright';
import { makeCheck, makeSection } from './harness/check.mjs';

/**
 * /search's answer engine loads on the first question, not with the page.
 *
 * The owner kept the 178K first-load budget (9 December) when the engine and
 * its word tables took /search to 180.3K, so the engine is a runtime import()
 * now (WainApp.tsx and WainAiCall.tsx import search and answer-order on use). Two things that change could break, and
 * this file holds both:
 *
 *  - a shared /search?q=… link must still answer, with no dead end («ما لقينا
 *    شي») shown while the chunk is on the wire — the chunk is held 1.5s here
 *    so a flash would have time to be seen;
 *  - a chunk that does not arrive must leave a page that works and a way to
 *    ask again, and asking again must load it (a failure is not remembered).
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);
const CTX = { viewport: { width: 390, height: 844 }, locale: 'ar-KW', serviceWorkers: 'block' };
// The box itself: it has no words of its own since 22 December, so a search
// for its old heading would pass whatever was drawn. shouq-search asserts the
// same selector is there on a real miss.
const DEAD_END = '.border-dashed a[href^="/explore/?category="]';

await section('a shared /search?q= link answers, with no dead end on the way', async () => {
  const ctx = await browser.newContext(CTX);
  const p = await ctx.newPage();
  // Every chunk the page did not ask for at load is the engine (or rides with
  // it): hold each one 1.5s.
  let loaded = false;
  const late = [];
  await p.route('**/_next/static/chunks/**/*.js', async (route) => {
    if (loaded) {
      late.push(route.request().url());
      await new Promise((r) => setTimeout(r, 1500));
    }
    await route.continue();
  });
  await p.addInitScript((dead) => {
    window.__deadEnd = false;
    // Every frame until the answer: did the footer come up into the screen?
    // With nothing under the box yet it did, and dropped again when the rows
    // landed — a jump of most of the screen on a shared link (CLS 0.27).
    window.__footerUp = false;
    const look = () => {
      if (document.querySelector('[role="option"]')) return;
      const f = document.querySelector('.site-footer')?.getBoundingClientRect();
      if (f && f.height && f.top < innerHeight - 1) window.__footerUp = true;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    new MutationObserver(() => {
      if (document.querySelector(dead)) window.__deadEnd = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  }, DEAD_END);
  p.on('domcontentloaded', () => { loaded = true; });
  await p.goto(`${B}/search/?q=${encodeURIComponent('قهوة')}`, { waitUntil: 'domcontentloaded' });
  const row = await p.waitForSelector('[role="option"]', { timeout: 15000 }).then(() => true, () => false);
  ok('the link answers with result rows', row);
  ok('the dead end was never on screen while the engine loaded', !(await p.evaluate(() => window.__deadEnd)));
  ok('nor did the footer jump up into the empty screen', !(await p.evaluate(() => window.__footerUp)));
  await ctx.close();
});

await section('an engine chunk that fails leaves a retry, and the retry answers', async () => {
  const ctx = await browser.newContext(CTX);
  const p = await ctx.newPage();
  await p.goto(`${B}/search/`, { waitUntil: 'networkidle' });
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.route('**/_next/static/chunks/**/*.js', (route) => route.abort());
  await p.fill('input[type="search"], input#q, input[role="combobox"]', 'قهوة');
  const retry = p.locator('[data-again]');
  const shown = await retry.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
  ok('a failed engine chunk shows a retry', shown);
  ok('the box still works after the failure', (await p.locator('input[role="combobox"], input[type="search"]').first().isEditable().catch(() => false)));
  await p.unroute('**/_next/static/chunks/**/*.js');
  if (shown) await retry.click();
  const row = await p.waitForSelector('[role="option"]', { timeout: 15000 }).then(() => true, () => false);
  ok('the retry loads the engine and the question is answered', row);
  ok('the failure took nothing else down (no page error)', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
