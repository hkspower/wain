import { chromium } from 'playwright';

/**
 * The 31 December UX review, the findings that were built:
 *
 *   1  The home page's rail of six featured places repeated six places already
 *      in the list below. The rail is gone (the owner's choice, 31 December):
 *      every open place is on the home page once.
 *   2  /find — سالم's row says he answers in writing or by voice, because his
 *      free call is on that row.
 *   3  A place page has one «الاتجاهات» (the hero's), not two. The map keeps
 *      «افتحه بقوقل ماب», and its note points at the button above.
 *   4  The place page's voice row has one «اسمع» button. The read-aloud switch
 *      («اقرا لي الجواب») is not on the place page; it lives on /search,
 *      where the answers are.
 *   7  /salem: the greeting starts at the top of the transcript, and the box
 *      stays at the bottom (the owner's choice, 31 December).
 *   8  /salem: the read-aloud button in the header says whether it is on, in
 *      words (its tooltip and description) and as a pressed state.
 *
 * Decided, and not checked here: /callcenter is the address (the owner's
 * choice, 31 December; /find redirects to it).
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck, makeSection } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

async function fresh(path) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW', timezoneId: 'Asia/Kuwait',
  });
  const p = await ctx.newPage();
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  return { ctx, p };
}

await section("finding 2: سالم's row on /find says he answers in writing or by voice", async () => {
  const { ctx, p } = await fresh('/find/');
  const text = await p.locator('body').innerText();
  ok('the row says «يرد عليك كتابة أو صوت»', text.includes('يرد عليك كتابة أو صوت'));
  ok('the old «يرد عليك كتابة» alone is gone', !/يرد عليك كتابة(?! أو صوت)/.test(text));
  await ctx.close();
});

await section('finding 3: one directions link on a place page, and the note points at it', async () => {
  // A place whose pin is an area, so the note under the map is on the page.
  const { ctx, p } = await fresh('/places/mubarakiya-tea-houses/');
  const dirs = await p.evaluate(() => [...document.querySelectorAll('a')].filter((a) => (a.innerText || '').trim() === 'الاتجاهات').length);
  ok('one «الاتجاهات» on the page, not two', dirs === 1, `found ${dirs}`);
  const note = await p.evaluate(() => {
    const el = [...document.querySelectorAll('p')].find((e) => (e.textContent || '').includes('الدبوس على المنطقة'));
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  });
  ok('the note under the map says the button is above', note.includes('فوق'), note.slice(0, 90));
  await ctx.close();
});

await section('finding 4: the place page has one «اسمع» and no read-aloud switch', async () => {
  const { ctx, p } = await fresh('/places/mubarakiya-tea-houses/');
  const voice = p.locator('[data-place-voice]');
  ok('the voice row is on the page', (await voice.count()) === 1);
  const labels = await voice.locator('button').evaluateAll((bs) => bs.map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()));
  ok('the row holds exactly one button, «اسمع»', JSON.stringify(labels) === JSON.stringify(['اسمع']), JSON.stringify(labels));
  await ctx.close();
});

await section('finding 8: the read-aloud button in the chat header says whether it is on', async () => {
  const { ctx, p } = await fresh('/salem/');
  const b = p.locator('button[aria-label^="اقرا لي الردود"]');
  ok('there is one read-aloud button in the header', (await b.count()) === 1, `found ${await b.count()}`);
  const pressed = await b.first().getAttribute('aria-pressed');
  ok('it reports a pressed state', pressed === 'true' || pressed === 'false', String(pressed));
  // The accessible name stays fixed («اقرا لي الردود»), with aria-pressed for the
  // state; the words go in the tooltip, which a desktop shows and a screen
  // reader reads as the description.
  const name = (await b.first().getAttribute('aria-label')) || '';
  ok('its name is the fixed action', name === 'اقرا لي الردود', name);
  const title = (await b.first().getAttribute('title')) || '';
  ok('its tooltip says the state in words', title.includes('مطفي') || title.includes('مشغّل'), title);
  await ctx.close();
});

await section('finding 1: no rail repeats the list, and each open place is on it once', async () => {
  // The moving show is six pictures, which the owner asked for (1 January), and
  // not a second list.
  const cards = (p) => p.evaluate(() => [...document.querySelectorAll('a[href^="/places/"]:not([data-landmark])')]
    .map((a) => a.getAttribute('href'))
    .filter((h) => /^\/places\/[^/#?]+\/$/.test(h)));
  const home = await fresh('/');
  const homeCards = await cards(home.p);
  await home.ctx.close();
  const seen = {};
  for (const h of homeCards) seen[h] = (seen[h] || 0) + 1;
  const repeated = Object.keys(seen).filter((h) => seen[h] > 1);
  ok('no place is listed on the home page twice', homeCards.length >= 40 && repeated.length === 0, repeated.join(' '));
  const again = await fresh('/');
  ok('no rail of featured places above the list', (await again.p.locator('[data-featured]').count()) === 0);
  ok('no «أماكن ما ينقال لها لا» heading', (await again.p.locator('h2', { hasText: 'أماكن ما ينقال لها لا' }).count()) === 0);
  await again.ctx.close();
  // The same places as /explore/: the list lost none of them.
  const ex = await fresh('/explore/');
  const exploreCards = await cards(ex.p);
  await ex.ctx.close();
  const homeSet = new Set(homeCards), exploreSet = new Set(exploreCards);
  ok('the home list holds the same places as /explore/', homeSet.size === exploreSet.size && [...homeSet].every((h) => exploreSet.has(h)),
    `home ${homeSet.size}, explore ${exploreSet.size}`);
});

await section('finding 7: /salem opens with the greeting at the top of the transcript', async () => {
  const { ctx, p } = await fresh('/salem/');
  const gap = await p.evaluate(() => {
    const log = document.querySelector('[role="log"]');
    if (!log) return null;
    const visible = (e) => e.getBoundingClientRect().width > 4 && !e.closest('.sr-only,[aria-hidden="true"]');
    // The greeting itself, not the column around it: the column is as tall as the
    // transcript, so its top always sits at the top of the log.
    const greet = [...log.querySelectorAll('p, span, div')].find((e) => e.children.length === 0 && visible(e) && (e.textContent || '').includes('أنا سالم'));
    if (!greet) return null;
    return Math.round(greet.getBoundingClientRect().top - log.getBoundingClientRect().top);
  });
  ok('the greeting starts within 40px of the top of the transcript', gap !== null && gap <= 40, `gap ${gap}px`);
  await ctx.close();
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
