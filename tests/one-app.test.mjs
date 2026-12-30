import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { makeCheck, makeSection } from './harness/check.mjs';

/**
 * وين on one screen (23 December, «make one page app for wain»).
 *
 * The home page, the list, a category, a search and the map are one app now
 * (components/app), and a place opened from it slides up over it. What that
 * promises, and what each part here holds:
 *
 *   1. the screen: the box, the categories, the picture, all the places, and
 *      four tabs;
 *   2. a category answers under the finger, with no request in front of it, and
 *      Back undoes it;
 *   3. typing is one step in the history, not one per letter;
 *   4. a place opens over the list and gives it back exactly as it was, by ×,
 *      Back, Esc, a drag, or a tap on the edge;
 *   5. a place from a shared link is a page of its own, with none of the app's
 *      script;
 *   6. the map shows what is asked on the list, and the other way round;
 *   7. going to سالم and back finds the list where it was;
 *   8. a shared search does not flash the whole list first;
 *   9. a computer has the map beside the list and the tabs at the top;
 *  10. the places are in the HTML, for a visitor whose script never comes.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

async function open(path, { width = 390, height = 844, wait = 'networkidle', init } = {}) {
  const phone = width < 1024;
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: 'ar-KW' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route(/openstreetmap\.org/, (r) => r.abort());
  if (init) await p.addInitScript(init);
  await p.goto(`${B}${path}`, { waitUntil: wait });
  await p.waitForTimeout(250);
  return { ctx, p, errors };
}
const at = (p) => p.evaluate(() => decodeURIComponent(location.pathname + location.search));
const y = (p) => p.evaluate(() => Math.round(scrollY));
const count = (p, sel) => p.locator(sel).evaluateAll((els) => els.filter((e) => e.getClientRects().length).length);
const chip = (p, name) => p.locator('[data-rail] button', { hasText: name });
const SHEET = '[data-place-sheet] [role="dialog"]';
const gone = (p) => p.waitForSelector(SHEET, { state: 'detached' }).then(() => true, () => false);

await section('1. the screen', async () => {
  const { ctx, p, errors } = await open('/');
  ok('the box is at the top of the screen', (await p.locator('[data-app-top] input[type=search]').boundingBox())?.y < 60);
  ok('nine ways to narrow in one row', (await p.locator('[data-rail] button').count()) === 9);
  ok('every place is in the list', (await p.locator('[data-list] a[href^="/places/"]:not([data-share])').count()) === 52);
  const first = await p.locator('[data-featured] a').first().boundingBox();
  ok('the first places are on the first screen, over the bar', !!first && first.y + 100 < 844 - 68, JSON.stringify(first));
  const tabs = await p.locator('nav[aria-label="تنقّل التطبيق"] a').evaluateAll((els) => els.map((e) => `${e.textContent}${e.getAttribute('aria-current') ? '*' : ''}`));
  ok('four tabs, and the places one is current', tabs.join(' ') === 'الأماكن* الخريطة شوق سالم', tabs.join(' '));
  ok('one heading names the page', (await p.locator('h1').allTextContents()).join('|') === 'وين');
  ok('the picture leads to شوق', (await p.locator('[data-hero-sun]').getAttribute('href')) === '/callcenter/');
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('2. a category', async () => {
  const { ctx, p } = await open('/');
  const asked = [];
  p.on('request', (r) => /\/(explore|search|map)\/|\/index\.txt\?/.test(r.url().replace(/^https?:\/\/[^/]+\/(places|about|privacy|add|salem|callcenter)\/.*/, '')) && asked.push(r.url()));
  await p.evaluate(() => scrollTo(0, 900));
  await p.waitForTimeout(150);
  await chip(p, 'قهوة').tap();
  await p.waitForFunction(() => location.search.includes('category='));
  ok('the address says which', (await at(p)) === '/explore/?category=cafes' || /^\/explore\/\?category=/.test(await at(p)), await at(p));
  ok('without a request for it', asked.length === 0, asked.join('\n      '));
  const n = await count(p, '[data-list] a[href^="/places/"]:not([data-share])');
  ok('only its places are listed', n > 0 && n < 10, String(n));
  ok('read from the top', (await y(p)) === 0);
  ok('the picture is the home screen’s alone', (await p.locator('[data-home-band]').count()) === 0);
  await chip(p, 'مطاعم').tap();
  await p.waitForTimeout(200);
  await p.goBack();
  await p.waitForTimeout(400);
  ok('Back leaves the categories in one step', (await at(p)) === '/', await at(p));
  ok('and the whole list is back', (await count(p, '[data-list] a[href^="/places/"]:not([data-share])')) === 52);
  await ctx.close();
});

await section('3. typing', async () => {
  const { ctx, p, errors } = await open('/');
  const steps = await p.evaluate(() => history.length);
  const box = p.locator('input[type=search]');
  await box.tap();
  await box.pressSequentially('قهوة هادية', { delay: 70 });
  await p.waitForSelector('[data-result-index]');
  await p.waitForTimeout(500);
  ok('the address carries the words', (await at(p)) === '/search/?q=قهوة هادية', await at(p));
  ok('one step in the history, not one per letter', (await p.evaluate(() => history.length)) === steps + 1, `${steps} → ${await p.evaluate(() => history.length)}`);
  ok('her answer heads the results', await p.locator('section[aria-label^="شوق"]').first().isVisible());
  ok('no category stays chosen under a question', (await p.locator('[data-rail] [aria-pressed="true"]').textContent())?.startsWith('الكل'));
  await p.locator('button[aria-label="مسح البحث"]').tap();
  await p.waitForFunction(() => location.pathname === '/');
  ok('× gives the list back', await p.locator('[data-list]').isVisible());
  await box.pressSequentially('بحر', { delay: 40 });
  await p.waitForFunction(() => location.search.includes('q='));
  await p.goBack();
  await p.waitForTimeout(400);
  ok('and so does Back', (await at(p)) === '/' && (await box.inputValue()) === '', `${await at(p)} «${await box.inputValue()}»`);
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('4. a place over the list', async () => {
  const { ctx, p, errors } = await open('/');
  const card = () => p.locator('[data-list] a[href^="/places/"]:not([data-share])').nth(20);
  await card().scrollIntoViewIfNeeded();
  await p.waitForTimeout(250);
  const from = await y(p);
  const href = await card().getAttribute('href');
  const name = await card().locator('h3').textContent();
  const openIt = async () => {
    await card().tap();
    await p.waitForSelector(`${SHEET} h1`);
    await p.waitForTimeout(350);
  };
  await openIt();
  ok('the sheet is that place', (await p.locator(`${SHEET} h1`).textContent()) === name);
  ok('with its own address and name in the tab', (await at(p)).startsWith(href) && (await p.title()).startsWith(name), `${await at(p)} ${await p.title()}`);
  ok('the list behind it has not moved', (await y(p)) === from, `${from} → ${await y(p)}`);
  ok('and cannot be reached behind it', await p.locator('[data-app]').evaluate((e) => e.inert));
  ok('its own back button and logo are not drawn twice', (await count(p, `${SHEET} [data-back-button], ${SHEET} [data-back-spacer]`)) === 0);
  ok('the focus is in it', await p.evaluate((s) => document.querySelector(s)?.contains(document.activeElement), SHEET));
  const bar = await p.locator('nav[aria-label="تنقّل التطبيق"]').boundingBox();
  const box = await p.locator(SHEET).boundingBox();
  ok('it stands on the tab bar', Math.abs(box.y + box.height - bar.y) <= 1, `${box.y + box.height} ${bar.y}`);

  await p.locator(`${SHEET} button[aria-label="سكّر"]`).tap();
  ok('× closes it', await gone(p));
  await p.waitForTimeout(250);
  ok('onto the same spot', (await at(p)) === '/' && (await y(p)) === from, `${await at(p)} ${from} → ${await y(p)}`);
  ok('with the focus on the card it came from', await p.evaluate((h) => document.activeElement?.getAttribute('href') === h, href));

  await openIt();
  await p.goBack();
  ok('Back closes it', await gone(p));
  await p.waitForTimeout(250);
  ok('onto the same spot', (await y(p)) === from, `${from} → ${await y(p)}`);

  await openIt();
  await p.keyboard.press('Escape');
  ok('Esc closes it', await gone(p));

  await openIt();
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, x, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
  await touch('touchStart', 195, 35);
  for (const d of [40, 80, 120, 170]) await touch('touchMove', 195, 35 + d);
  await touch('touchEnd');
  ok('a drag down on its bar closes it', await gone(p));

  await openIt();
  await p.locator(`${SHEET} [data-similar] a`).first().scrollIntoViewIfNeeded();
  await p.locator(`${SHEET} [data-similar] a`).first().tap();
  await p.waitForFunction((n) => document.querySelector('[data-place-sheet] h1')?.textContent !== n, name);
  await p.waitForTimeout(300);
  ok('a similar place opens in the same sheet, from its top', (await p.locator('[data-sheet-body]').evaluate((e) => e.scrollTop)) === 0);
  await p.locator(`${SHEET} button[aria-label="سكّر"]`).tap();
  ok('and × closes both at once', (await gone(p)) && (await at(p)) === '/', await at(p));
  await p.waitForTimeout(250);
  ok('onto the same spot', (await y(p)) === from, `${from} → ${await y(p)}`);

  await p.locator('[data-list] a[data-share]').nth(20).tap();
  await p.waitForSelector(`${SHEET} h1`);
  await p.waitForTimeout(900);
  const share = await p.locator(`${SHEET} #share`).boundingBox();
  ok('«رسّلها» on a card opens the place at its share panel', !!share && share.y > 0 && share.y < 400, JSON.stringify(share));
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('5. a place from a link', async () => {
  const { ctx, p } = await open('/places/kuwait-towers/');
  ok('is a page, not a sheet', (await p.locator('[data-place-sheet]').count()) === 0 && (await p.locator('[data-app]').count()) === 0);
  ok('with the way back and the logo', (await count(p, '[data-back-button]')) === 1 && (await count(p, '[data-back-spacer] a[href="/"] svg')) === 1);
  await p.locator('nav[aria-label="تنقّل التطبيق"] a', { hasText: 'الأماكن' }).tap();
  await p.waitForSelector('[data-list]');
  ok('one tap from the list', (await at(p)) === '/');
  await p.locator('[data-featured] a').nth(1).tap();
  await p.waitForSelector(`${SHEET} h1`);
  ok('from which a place slides up', true);
  await ctx.close();
});

await section('6. the map', async () => {
  const { ctx, p, errors } = await open('/');
  const box = p.locator('input[type=search]');
  await box.tap();
  await box.pressSequentially('متحف', { delay: 40 });
  await p.waitForSelector('[data-result-index]');
  await p.waitForFunction(() => location.search.includes('q='));
  const found = await p.locator('[data-result-index][href^="/places/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  await box.blur();
  const tab = (name) => p.locator('nav[aria-label="تنقّل التطبيق"] a', { hasText: name });
  await tab('الخريطة').tap();
  await p.waitForSelector('[data-map-view] .leaflet-container');
  await p.waitForTimeout(600);
  ok('the map keeps the question', (await at(p)) === '/map/?q=متحف' && (await box.inputValue()) === 'متحف', await at(p));
  const cards = await p.locator('[data-map-view] [data-card] a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  ok('and shows those places, in that order', cards.length > 1 && cards.join() === found.join(), `${cards.length} / ${found.length}`);
  const frame = await p.locator('[data-map-view]').boundingBox();
  const bar = await p.locator('nav[aria-label="تنقّل التطبيق"]').boundingBox();
  const top = await p.locator('[data-app-top]').boundingBox();
  ok('it fills the screen between the two bars', Math.abs(frame.y - (top.y + top.height)) <= 1 && Math.abs(frame.y + frame.height - bar.y) <= 1, JSON.stringify({ frame, top, bar }));
  ok('no footer under a full screen', (await count(p, '.site-footer')) === 0);

  await p.locator('[data-map-view] ul').evaluate((e) => e.scrollBy({ left: -560, behavior: 'instant' }));
  await p.waitForTimeout(500);
  const lit = await p.locator('[data-map-view] [data-card] a.border-ink-900').getAttribute('href').catch(() => null);
  ok('swiping the cards points at the place it stops on', lit === cards[2], `${lit} / ${cards[2]}`);
  await p.locator('[data-map-view] [data-card] a').nth(2).tap();
  await p.waitForSelector(`${SHEET} h1`);
  ok('a card opens its place over the map', (await at(p)) === cards[2]);
  await p.goBack();
  ok('and Back is the map again, with the question', (await gone(p)) && (await at(p)) === '/map/?q=متحف' && (await p.locator('[data-map-view] [data-card]').count()) === cards.length, await at(p));
  await tab('الأماكن').tap();
  await p.waitForSelector('[data-result-index]');
  ok('the list shows the same question', (await at(p)) === '/search/?q=متحف', await at(p));
  await tab('الأماكن').tap();
  await p.waitForSelector('[data-home-band]');
  ok('and the tab you are on goes home', (await at(p)) === '/' && (await box.inputValue()) === '', await at(p));
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('7. to سالم and back', async () => {
  const { ctx, p, errors } = await open('/');
  await chip(p, 'تسوّق').tap();
  await p.waitForFunction(() => location.search.includes('category='));
  await p.evaluate(() => scrollTo(0, 420));
  await p.waitForTimeout(200);
  const from = await y(p);
  const where = await at(p);
  const tab = (name) => p.locator('nav[aria-label="تنقّل التطبيق"] a', { hasText: name });
  await tab('سالم').tap();
  await p.waitForSelector('#salem-q');
  ok('his chat is the page', (await count(p, '[data-app]')) === 0);
  await tab('الأماكن').tap();
  await p.waitForFunction(() => document.querySelector('[data-app]:not([hidden])'));
  await p.waitForTimeout(400);
  ok('the list is where it was left', (await at(p)) === where && Math.abs((await y(p)) - from) <= 2 && from > 100, `${where} ${from} → ${await at(p)} ${await y(p)}`);
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('8. a shared search', async () => {
  const { ctx, p } = await open('/search/?q=' + encodeURIComponent('بحر'), {
    wait: 'commit',
    init: () => {
      window.__seen = 0;
      const look = () => {
        const l = document.querySelector('[data-browse]');
        if (l && l.getClientRects().length && getComputedStyle(l).visibility === 'visible') window.__seen++;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    },
  });
  await p.waitForSelector('[data-result-index]');
  ok('never draws the whole list first', (await p.evaluate(() => window.__seen)) === 0, `${await p.evaluate(() => window.__seen)} frames`);
  ok('and leaves no mark behind', !(await p.evaluate(() => document.documentElement.hasAttribute('data-asking'))));
  ok('the box holds the words', (await p.locator('input[type=search]').inputValue()) === 'بحر');
  await ctx.close();
});

await section('9. a computer', async () => {
  const { ctx, p, errors } = await open('/', { width: 1280, height: 800 });
  ok('the four ways are at the top', (await count(p, 'nav[aria-label="أقسام وين"] a')) === 4 && (await count(p, 'nav[aria-label="تنقّل التطبيق"]')) === 0);
  const map = await p.locator('aside [data-map-frame]').boundingBox();
  const list = await p.locator('[data-list]').boundingBox();
  ok('the map is beside the list, on the first screen', !!map && map.y < 300 && map.x + map.width <= list.x, JSON.stringify({ map, list }));
  await p.mouse.wheel(0, 2500);
  await p.waitForTimeout(400);
  const stuck = await p.locator('aside [data-map-frame]').boundingBox();
  ok('and stays there while the list scrolls', !!stuck && stuck.y > 90 && stuck.y < 220, JSON.stringify(stuck));
  await p.locator('[data-list] a[href^="/places/"]:not([data-share])').nth(12).click();
  await p.waitForSelector(`${SHEET} h1`);
  await p.waitForTimeout(350);
  const box = await p.locator(SHEET).boundingBox();
  ok('a place opens in the middle, at a reading width', box.width <= 770 && Math.abs(box.x + box.width / 2 - 640) < 12, JSON.stringify(box));
  await p.mouse.click(60, 400);
  ok('and a click beside it closes it', await gone(p));
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('10. the HTML itself', async () => {
  const html = readFileSync(new URL('../out/index.html', import.meta.url), 'utf8');
  const slugs = new Set([...html.matchAll(/href="\/places\/([a-z0-9-]+)\/"/g)].map((m) => m[1]));
  ok('every place is linked from the home page as it was sent', slugs.size === 52, String(slugs.size));
  for (const f of ['explore', 'search', 'map']) {
    const h = readFileSync(new URL(`../out/${f}/index.html`, import.meta.url), 'utf8');
    ok(`/${f}/ has a title and an address of its own`, h.includes(`href="https://www.wainkw.com/${f}/"`) && /<title>(?!وين؟ —)/.test(h));
  }
  const place = readFileSync(new URL('../out/places/kuwait-towers/index.html', import.meta.url), 'utf8');
  const home = [...html.matchAll(/_next\/static\/chunks\/([^"\\]+\.js)/g)].map((m) => m[1]);
  const app = home.filter((f) => readFileSync(new URL(`../out/_next/static/chunks/${decodeURIComponent(f)}`, import.meta.url), 'utf8').includes('data-app-top'));
  ok('the app is in a script of its own', app.length >= 1, home.join(' '));
  ok('that a shared place does not carry', app.every((f) => !place.includes(f)));
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
