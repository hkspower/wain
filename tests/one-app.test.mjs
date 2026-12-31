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
 *   3. the box on a phone: a sheet over the page, where typing is a draft and
 *      «بحث» asks; one step in the history, not one per letter;
 *   3b. what the sheet offers: ideas before a word is typed, half a word read
 *      for what it is heading for, the last questions;
 *   3c. an answer holds what was asked, cut smaller by what a person would ask
 *      for, with the rest one tap away;
 *   4. a place opens over the list and gives it back exactly as it was, by ×,
 *      Back, Esc, a drag, or a tap on the edge;
 *   5. a place from a shared link is a page of its own, with none of the app's
 *      script;
 *   6. the map shows what is asked on the list, and the other way round; a
 *      finger on it always means a place, or moves it; and «موقعي» is asked for
 *      by its button alone;
 *   7. going to سالم and back finds the list where it was;
 *   8. a shared search does not flash the whole list first;
 *   9. a computer has the map beside the list and the tabs at the top;
 *  10. the places are in the HTML, for a visitor whose script never comes.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
/** The places there is something to go to: six of them have closed. */
const OPEN = (readFileSync(new URL('../src/lib/places.ts', import.meta.url), 'utf8').match(/^ {4}slug: /gm) ?? []).length - (readFileSync(new URL('../src/lib/places.ts', import.meta.url), 'utf8').match(/^ {4}closed: /gm) ?? []).length;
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
  ok('every open place is in the list', (await p.locator('[data-list] a[href^="/places/"]:not([data-share])').count()) === OPEN, String(OPEN));
  const first = await p.locator('[data-list] a[href^="/places/"]:not([data-share])').first().boundingBox();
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
  ok('and the whole list is back', (await count(p, '[data-list] a[href^="/places/"]:not([data-share])')) === OPEN);
  await ctx.close();
});

const BOX = 'input[type=search]';
const PANEL = '[data-search-panel]';
const rows = (p) => p.locator(`${PANEL} [role="option"]`).evaluateAll((els) => els.map((e) => ({ kind: e.dataset.row, text: e.dataset.name ?? e.textContent })));
/** Type on a phone, and wait for the rows of exactly these words. */
const typed = async (p, words) => {
  await p.locator(BOX).tap();
  await p.locator(BOX).fill('');
  await p.locator(BOX).pressSequentially(words, { delay: 45 });
  await p.waitForSelector(`${PANEL} [role="option"]`).catch(() => {});
  await p.waitForTimeout(350);
};

await section('3. typing', async () => {
  const { ctx, p, errors } = await open('/');
  const steps = await p.evaluate(() => history.length);
  const box = p.locator(BOX);
  await typed(p, 'قهوة هادية');
  ok('the address waits for the question', (await at(p)) === '/', await at(p));
  ok('and so does the page behind', (await p.locator('[data-result-index]').count()) === 0 && (await p.locator('[data-list]').count()) === 1);
  await p.keyboard.press('Enter');
  await p.waitForSelector('[data-result-index]');
  await p.waitForTimeout(500);
  ok('«بحث» asks, and puts the sheet and the keyboard away', (await p.locator(PANEL).count()) === 0 && (await p.evaluate(() => document.activeElement?.tagName)) !== 'INPUT');
  ok('the address carries the words', (await at(p)) === '/search/?q=قهوة هادية', await at(p));
  ok('one step in the history, not one per letter', (await p.evaluate(() => history.length)) === steps + 1, `${steps} → ${await p.evaluate(() => history.length)}`);
  ok('her answer heads the results', await p.locator('section[aria-label^="شوق"]').first().isVisible());
  ok('no category stays chosen under a question', (await p.locator('[data-rail] [aria-pressed="true"]').textContent())?.startsWith('الكل'));
  await p.locator('button[aria-label="مسح البحث"]').tap();
  await p.waitForFunction(() => location.pathname === '/');
  ok('× gives the list back, and the box for another', (await p.locator('[data-list]').count()) === 1 && (await p.locator(PANEL).count()) === 1 && (await box.inputValue()) === '');
  await box.pressSequentially('بحر', { delay: 40 });
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => location.search.includes('q='));
  await p.goBack();
  await p.waitForTimeout(400);
  ok('and so does Back', (await at(p)) === '/' && (await box.inputValue()) === '', `${await at(p)} «${await box.inputValue()}»`);
  // A question changed and thought better of.
  await typed(p, 'متحف');
  await p.keyboard.press('Enter');
  await p.waitForSelector('[data-result-index]');
  await typed(p, 'سوق');
  await p.getByRole('button', { name: 'إلغاء' }).tap();
  await p.waitForTimeout(300);
  ok('«إلغاء» goes back to the question there was', (await box.inputValue()) === 'متحف' && (await p.locator(PANEL).count()) === 0, await box.inputValue());
  // The keyboard's own «تم»: it takes the cursor away and presses nothing.
  await typed(p, 'سوق');
  await box.evaluate((e) => e.blur());
  await p.waitForTimeout(500);
  ok('putting the keyboard away asks what is in the box', (await at(p)) === '/search/?q=سوق' && (await p.locator(PANEL).count()) === 0, await at(p));
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('3b. what the box offers', async () => {
  const { ctx, p, errors } = await open('/');
  await p.locator(BOX).tap();
  await p.waitForSelector(PANEL);
  await p.waitForTimeout(400);
  const words = async () => (await p.locator(`${PANEL} button`).allTextContents()).map((t) => t.trim());
  ok('an empty box suggests things to look for, and areas', (await words()).length >= 10 && (await words()).some((t) => t.startsWith('السالمية')), (await words()).join(' · '));
  ok('and covers the page: nothing behind it takes a tap', await p.evaluate(() => [120, 300, 500].every((y) => document.elementFromPoint(195, y)?.closest('[data-search-panel]'))));
  await typed(p, 'ق');
  const one = await rows(p);
  ok('one letter offers what begins with it, and never «ما لقيت»', one.some((r) => r.text.startsWith('قهوة')) && one.some((r) => r.kind === 'place') && !(await p.locator(PANEL).textContent()).includes('ما لقيت'), JSON.stringify(one));
  await typed(p, 'الاف');
  ok('half a name is the place', (await rows(p))[0]?.text === 'الأفنيوز', JSON.stringify(await rows(p)));
  await p.locator(`${PANEL} [data-row="place"]`).first().tap();
  await p.waitForSelector(SHEET);
  await p.waitForFunction(() => location.pathname.includes('/places/the-avenues'), null, { timeout: 8000 }).catch(() => {});
  ok('a tap on it opens the place, and the box is itself again', (await at(p)).startsWith('/places/') && (await p.locator(PANEL).count()) === 0 && (await p.locator(`${SHEET} h1, ${SHEET} h2`).first().textContent())?.includes('الأفنيوز'), await at(p));
  await p.locator(`${SHEET} button[aria-label="سكّر"]`).tap();
  await gone(p);
  ok('with nothing left asked behind it', (await at(p)) === '/', await at(p));
  await typed(p, 'قهوة بالس');
  ok('half a word at the end of a question is finished in place', (await rows(p))[0]?.text === 'قهوة بالسالمية', JSON.stringify(await rows(p)));
  await p.locator(`${PANEL} [data-row="word"]`).first().tap();
  await p.waitForSelector('[data-result-index]');
  await p.waitForTimeout(400);
  ok('a tap on a word asks it', (await at(p)) === '/search/?q=قهوة بالسالمية' && (await p.locator(BOX).inputValue()) === 'قهوة بالسالمية', await at(p));
  // A place among the rows the words found: closing it leads back to them.
  await typed(p, 'سوق');
  await p.locator(`${PANEL} [data-row="place"]`).nth(4).tap();
  await p.waitForSelector(SHEET);
  await p.waitForFunction(() => location.pathname.startsWith('/places/'));
  await p.waitForTimeout(500);
  await p.goBack();
  await gone(p);
  await p.waitForTimeout(500);
  ok('closing a place the words found leads back to them', (await at(p)) === '/search/?q=سوق', await at(p));
  await p.locator('button[aria-label="مسح البحث"]').tap();
  await p.waitForSelector('[data-recent]');
  const kept = (await p.locator('[data-recent] li').allTextContents()).map((t) => t.trim());
  ok('the last questions are kept, the newest first', kept[0] === 'سوق' && kept.includes('قهوة بالسالمية') && kept.includes('الأفنيوز'), kept.join(' · '));
  await p.getByRole('button', { name: 'امسحها' }).tap();
  await p.waitForTimeout(200);
  ok('and forgotten when told, with the box still open', (await p.locator('[data-recent]').count()) === 0 && (await p.locator(PANEL).count()) === 1 && (await p.evaluate(() => localStorage.getItem('wain:recent'))) === null);
  const small = await p.locator(`${PANEL} button, ${PANEL} a`).evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.height < 40 || r.width < 40).length);
  ok('every one of them is big enough for a finger', small === 0, String(small));
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('3c. what an answer holds', async () => {
  const { ctx, p, errors } = await open('/search/?q=' + encodeURIComponent('مطعم رخيص بالسالمية'));
  await p.waitForSelector('[data-result-index]');
  const n = () => count(p, '[data-result-index]');
  const first = await n();
  ok('the places that fit, not every one that shares a word', first > 3 && first < 11, String(first));
  ok('no row says «مكان»', !(await p.locator('[data-result-index]').allTextContents()).some((t) => /(^|\s)مكان(\s|$)/.test(t)));
  ok('a rating on the row, on a phone too', (await count(p, '[data-result-index] [aria-label^="التقييم"]')) > 2);
  const chips = (await p.locator('[data-rail] button').allTextContents()).map((t) => t.trim());
  ok('the cuts are an area, a price, a kind of place', chips[0] === 'الكل' && chips.some((c) => c.startsWith('السالمية')) && !chips.some((c) => /أماكن|تصنيفات|مناطق/.test(c)), chips.join(' · '));
  await chip(p, 'السالمية').tap();
  await p.waitForTimeout(300);
  const cut = await p.locator('[data-result-index]').allTextContents();
  ok('a cut leaves only what it says', cut.length > 1 && cut.length < first && cut.every((t) => t.includes('السالمية')), cut.join(' | '));
  const said = await p.locator('section[aria-label^="شوق"]').first().textContent();
  const names = await p.locator('[data-result-index][data-name]').evaluateAll((els) => els.map((e) => e.dataset.name));
  ok('and her answer is the first of them', names.length > 0 && said.includes(names[0]), `${names[0]} / ${said.slice(0, 80)}`);
  await chip(p, 'السالمية').tap();
  await p.waitForTimeout(300);
  ok('the same tap undoes it', (await n()) === first, String(await n()));
  await p.locator('[data-further]').tap();
  await p.waitForTimeout(400);
  ok('the rest is one tap away', (await n()) > first + 10 && (await p.locator('[data-further]').count()) === 0, String(await n()));
  await typed(p, 'سينما');
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelectorAll('[data-result-index]').length < 6);
  ok('and belongs to its own question', (await n()) < 6, String(await n()));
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
  // The sheet is pinned to the screen's bottom edge now (PlaceSheet's outer
  // div), so the bar cannot slide under a tap on the sheet's foot when the
  // phone field blurs. The bar is drawn over the sheet, and the sheet's
  // scroll body keeps room under its last control so nothing ends under it.
  const box = await p.locator('[data-place-sheet]').boundingBox();
  const vh = await p.evaluate(() => innerHeight);
  ok('it reaches the bottom of the screen', Math.abs(box.y + box.height - vh) <= 1, `${box.y + box.height} of ${vh}`);
  ok('the tab bar is drawn over the sheet, not behind it', await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('nav[aria-label="تنقّل التطبيق"]'), [bar.x + bar.width / 2, bar.y + bar.height / 2]));
  const pad = await p.locator('[data-place-sheet] [data-sheet-body]').evaluate((e) => parseFloat(getComputedStyle(e).paddingBottom));
  ok('its scroll body keeps room under the bar', pad >= bar.height - 1, `padding ${pad}px, bar ${Math.round(bar.height)}px`);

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
  await p.locator('[data-list] a[href^="/places/"]:not([data-share])').nth(1).tap();
  await p.waitForSelector(`${SHEET} h1`);
  ok('from which a place slides up', true);
  await ctx.close();
});

await section('6. the map', async () => {
  const { ctx, p, errors } = await open('/');
  const box = p.locator(BOX);
  await typed(p, 'متحف');
  await p.keyboard.press('Enter');
  await p.waitForSelector('[data-result-index]');
  await p.waitForFunction(() => location.search.includes('q='));
  const found = await p.locator('[data-result-index][href^="/places/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  const tab = (name) => p.locator('nav[aria-label="تنقّل التطبيق"] a', { hasText: name });
  await tab('الخريطة').tap();
  await p.waitForSelector('[data-map-view] .leaflet-container');
  await p.waitForTimeout(600);
  ok('the map keeps the question', (await at(p)) === '/map/?q=متحف' && (await box.inputValue()) === 'متحف', await at(p));
  const cards = await p.locator('[data-map-view] [data-card] a[href^="/places/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  ok('and shows those places, in that order', cards.length > 1 && cards.join() === found.join(), `${cards.length} / ${found.length}`);
  const frame = await p.locator('[data-map-view]').boundingBox();
  const bar = await p.locator('nav[aria-label="تنقّل التطبيق"]').boundingBox();
  const top = await p.locator('[data-app-top]').boundingBox();
  ok('it fills the screen between the two bars', Math.abs(frame.y - (top.y + top.height)) <= 1 && Math.abs(frame.y + frame.height - bar.y) <= 1, JSON.stringify({ frame, top, bar }));
  ok('no footer under a full screen', (await count(p, '.site-footer')) === 0);

  await p.locator('[data-map-view] ul').evaluate((e) => e.scrollBy({ left: -560, behavior: 'instant' }));
  await p.waitForTimeout(500);
  const lit = await p.locator('[data-map-view] [data-card] a[aria-current="true"]').getAttribute('href').catch(() => null);
  ok('swiping the cards points at the place it stops on', lit === cards[2], `${lit} / ${cards[2]}`);
  await p.locator('[data-map-view] [data-card] a[href^="/places/"]').nth(2).tap();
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

/** The big pin, the lit card, and where a mark's head is on the screen. */
const picked = (p) => p.evaluate(() => ({
  pin: document.querySelector('[data-map-view] [data-on]')?.dataset.slug ?? null,
  card: document.querySelector('[data-map-view] [data-card]:has(a[aria-current="true"])')?.dataset.card ?? null,
}));
const headAt = (p, which) => p.evaluate((which) => {
  const top = document.querySelector('[data-app-top]').getBoundingClientRect().bottom + 30;
  const foot = document.querySelector('[data-map-view] ul').getBoundingClientRect().top - 40;
  // Clear of the round buttons on the right, and of the edge.
  const m = [...document.querySelectorAll('[data-map-view] [data-mark="pin"]')].filter((e) => (which === 'other' ? !e.dataset.on : e.dataset.on)).map((e) => {
    const r = e.firstElementChild.getBoundingClientRect();
    return { slug: e.dataset.slug, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }).find((h) => h.x > 30 && h.x < innerWidth - 80 && h.y > top && h.y < foot);
  return m ?? null;
}, which);

await section('6b. a finger on the map', async () => {
  const { ctx, p, errors } = await open('/map/');
  await p.waitForSelector('[data-map-view] .leaflet-container');
  await p.waitForSelector('[data-map-view] [data-on]', { state: 'attached' });
  await p.waitForTimeout(500);
  const first = await picked(p);
  ok('it opens with one place picked, on the map and in the row', !!first.pin && first.pin === first.card, JSON.stringify(first));
  const every = await p.locator('[data-map-view] [data-mark]').count();
  ok('every place is on it', every === await p.locator('[data-map-view] [data-card]').count() && every > 40, `${every}`);
  ok('and each card has its way there', (await p.locator('[data-map-view] [data-card] a[href^="https://www.google.com/maps/dir/"]').count()) === every);

  const other = await headAt(p, 'other');
  await p.touchscreen.tap(other.x, other.y);
  await p.waitForTimeout(900);
  const then = await picked(p);
  ok('a tap on a pin picks it and brings its card', then.pin === other.slug && then.card === other.slug && (await at(p)) === '/map/', JSON.stringify({ other: other.slug, then }));
  const mid = await p.locator(`[data-card="${other.slug}"]`).boundingBox();
  ok('to the middle of the row', !!mid && Math.abs(mid.x + mid.width / 2 - 195) < 4, JSON.stringify(mid));
  const on = await headAt(p, 'on');
  await p.touchscreen.tap(on.x, on.y);
  await p.waitForSelector(`${SHEET} h1`).catch(() => {});
  ok('a second tap opens it', (await at(p)) === `/places/${other.slug}/`, await at(p));
  await p.goBack();
  await gone(p);

  // A drag that starts on a pin. A link under the finger swallowed it, and on
  // a phone most of the map is pins.
  const from = await headAt(p, 'on');
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', from.x, from.y);
  for (let i = 1; i <= 8; i++) await touch('touchMove', from.x - i * 8, from.y + i * 6);
  await touch('touchEnd');
  await p.waitForTimeout(700);
  const to = await p.evaluate(() => { const r = document.querySelector('[data-map-view] [data-on]')?.firstElementChild.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  ok('a drag that starts on a pin moves the map, and opens nothing', !!to && from.x - to.x > 40 && to.y - from.y > 25 && (await at(p)) === '/map/', JSON.stringify({ from, to }));
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('6c. where am I', async () => {
  const HERE = { latitude: 29.3385, longitude: 48.0286, accuracy: 40 };
  const button = (p) => p.locator('[data-map-view] button[aria-label^="موقعي"]');
  const said = (p) => p.locator('[data-map-view] [role="status"]').allTextContents();
  {
    const { ctx, p } = await open('/map/');
    await p.waitForSelector('[data-map-view] [data-on]', { state: 'attached' });
    const asked = await p.evaluate(() => navigator.permissions.query({ name: 'geolocation' }).then((s) => s.state));
    ok('nothing asks for the place of the visitor until they press', asked === 'prompt' && (await p.locator('[data-here]').count()) === 0, asked);
    await ctx.grantPermissions(['geolocation']);
    await ctx.setGeolocation(HERE);
    await button(p).tap();
    await p.waitForSelector('[data-here]', { state: 'attached' }).catch(() => {});
    await p.waitForTimeout(700);
    ok('pressed, it puts them on the map', (await p.locator('[data-here]').count()) === 1);
    const rows = await p.evaluate(async (me) => {
      const places = new Map((await (await fetch('/data/places.json')).json()).map((r) => [r.slug, r]));
      const km = (a) => { const R = Math.PI / 180, h = Math.sin(((a.lat - me.latitude) * R) / 2) ** 2 + Math.sin(((a.lng - me.longitude) * R) / 2) ** 2 * Math.cos(a.lat * R) * Math.cos(me.latitude * R); return 12742 * Math.asin(Math.sqrt(h)); };
      return [...document.querySelectorAll('[data-map-view] [data-card]')].map((c) => ({ slug: c.dataset.card, km: km(places.get(c.dataset.card)), says: c.querySelector('[data-away]')?.textContent ?? '' }));
    }, HERE);
    ok('the cards run from the nearest', rows.length > 40 && rows.every((r, i) => !i || r.km >= rows[i - 1].km - 1e-6), rows.slice(0, 3).map((r) => `${r.slug} ${r.km.toFixed(1)}`).join(' '));
    ok('each says how far', rows.every((r) => /متر|كم|قريب/.test(r.says)), rows.find((r) => !r.says)?.slug);
    ok('and the nearest is the one picked', (await picked(p)).pin === rows[0].slug, JSON.stringify(await picked(p)));
    ok('nothing was kept on the phone', !(await p.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes('29.33'));
    await ctx.close();
  }
  {
    // Playwright refuses what was not granted, which is a visitor's «no».
    const { ctx, p } = await open('/map/');
    await p.waitForSelector('[data-map-view] [data-on]', { state: 'attached' });
    await ctx.clearPermissions();
    await p.evaluate(() => { navigator.geolocation.getCurrentPosition = (_, no) => no({ code: 1 }); });
    await button(p).tap();
    await p.waitForTimeout(200);
    ok('a «no» is answered with what to do', (await said(p)).some((t) => t.includes('إذن الموقع')), (await said(p)).join(' | '));
    ok('and the map stays as it was', (await p.locator('[data-here]').count()) === 0 && (await count(p, '[data-map-view] [data-card]')) > 40);
    await p.evaluate(() => { navigator.geolocation.getCurrentPosition = (yes) => yes({ coords: { latitude: 51.5, longitude: -0.12, accuracy: 30 } }); });
    await button(p).tap();
    await p.waitForTimeout(200);
    ok('someone far away is told so, and is not sent there', (await said(p)).some((t) => t.includes('بعيد')) && (await p.locator('[data-here]').count()) === 0, (await said(p)).join(' | '));
    await ctx.close();
  }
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
  // The box took the cursor by itself here, and the tabs step aside for a
  // phone's keyboard: a shared search opened with no way to the map.
  const bar = p.locator('nav[aria-label="تنقّل التطبيق"]');
  ok('and the four tabs are there', await bar.evaluate((n) => getComputedStyle(n).visibility === 'visible' && Math.abs(n.getBoundingClientRect().bottom - innerHeight) <= 1));
  const box = p.locator('input[type=search]');
  await box.tap();
  await p.waitForTimeout(120);
  ok('they step aside while the keyboard is up', await bar.evaluate((n) => getComputedStyle(n).visibility === 'hidden'));
  await p.getByRole('button', { name: 'إلغاء' }).tap();
  await p.waitForTimeout(400);
  ok('and come back with it gone', await bar.evaluate((n) => getComputedStyle(n).visibility === 'visible'));
  await ctx.close();

  // The tap that leaves the box is the tap on what the visitor saw: the bar
  // must not come back between the finger going down and coming up. On a short
  // screen the rows reach down to where it stands.
  const short = await open('/', { height: 500 });
  await typed(short.p, 'سوق');
  const low = await short.p.evaluate(() => {
    const row = document.elementFromPoint(195, innerHeight - 34)?.closest('[data-search-panel] a');
    return row ? row.getAttribute('href') : null;
  });
  ok('a row stands where the bar comes back', !!low);
  await short.p.touchscreen.tap(195, 500 - 34);
  await short.p.waitForTimeout(900);
  ok('and the first tap on it opens it', (await at(short.p)) === low, `${await at(short.p)} for ${low}`);
  await short.ctx.close();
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

  // The box: the page answers as it is typed, and only ideas drop down.
  const field = p.locator(BOX);
  await field.click();
  await p.waitForSelector(PANEL);
  const drop = await p.locator(PANEL).boundingBox();
  const at_ = await field.boundingBox();
  ok('an empty box drops ideas under itself, no wider than it', !!drop && Math.abs(drop.x - at_.x) < 2 && Math.abs(drop.width - at_.width) < 2 && drop.y >= at_.y + at_.height, JSON.stringify({ drop, at_ }));
  await field.pressSequentially('قه', { delay: 60 });
  await p.waitForSelector(`${PANEL} [role="option"]`);
  await p.waitForSelector('[data-result-index]');
  ok('half a word drops what it is heading for, and the page answers it', (await rows(p))[0]?.text.startsWith('قهوة') && (await p.locator('main').textContent()).includes('لـ«قهوة»'));
  await p.keyboard.press('ArrowDown');
  ok('the arrows go to it first', (await field.getAttribute('aria-activedescendant')) === (await p.locator(`${PANEL} [aria-selected="true"]`).getAttribute('id')));
  await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
  ok('Enter takes it', (await field.inputValue()) === 'قهوة' && (await p.locator(PANEL).count()) === 0, await field.inputValue());
  ok('nothing is dropped over a whole answer', (await p.locator(PANEL).count()) === 0 && (await count(p, '[data-result-index]')) > 2);
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  await p.waitForSelector(`${SHEET} h1`);
  ok('and the arrows are the results’ again', /^\/places\//.test(await at(p)), await at(p));
  await p.goBack();
  await gone(p);
  await field.click();
  await field.fill('الاف');
  await p.waitForSelector(`${PANEL} [role="option"]`);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(150);
  ok('Escape closes the ideas and keeps the words', (await p.locator(PANEL).count()) === 0 && (await field.inputValue()) === 'الاف', await field.inputValue());
  await field.fill('');
  await field.click();
  await p.waitForSelector(PANEL);
  await p.mouse.click(1240, 700);
  await p.waitForTimeout(200);
  ok('and a click elsewhere closes them', (await p.locator(PANEL).count()) === 0);
  ok('nothing threw', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('10. the HTML itself', async () => {
  const html = readFileSync(new URL('../out/index.html', import.meta.url), 'utf8');
  const slugs = new Set([...html.matchAll(/href="\/places\/([a-z0-9-]+)\/"/g)].map((m) => m[1]));
  ok('every open place is linked from the home page as it was sent', slugs.size === OPEN, String(slugs.size));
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
