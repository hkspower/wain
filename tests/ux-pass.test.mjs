import { chromium } from 'playwright';

/**
 * The UX pass of 3 October — four things the owner chose from a measured list.
 *
 *   1. A finger gets 40px. --spacing-tap is 24px under a mouse and 40px under
 *      `pointer: coarse`; the chips that measured exactly 24px tall on a phone
 *      are asserted here at both, so neither floor can drift alone.
 *   2. /search reads in the order it answers: no numbered «١ · ٢ · ٣» line,
 *      no way to narrow it that finds nothing, and شوق's answer one line with
 *      the rest folded — so the first result row is on the first screen of a
 *      phone instead of under it.
 *   3. The empty spots: /search before typing offers the call, the categories
 *      and places; the home page's picks have a heading; a place page has one
 *      way back, not two stacked.
 *   4. The first screen of the home page has something to press: the sun, whole,
 *      at every size. A bar at the foot of a computer's screen stood in for it
 *      while the picture was wider than the screen; it went with the one-page
 *      app (23 December), and its three checks with it.
 *   6. 22 December, from the same kind of list: directions under a place's
 *      name, her actions in one row, a miss said once, both choices on
 *      /find's first screen, and a true third card on /about.
 *   5. The sun is one round button you can feel (asked the same day).
 *   7. One ground for every place (22 December), the sun's since the 23rd.
 *   8. The place page's header, and the faults found under it (the same day).
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck } from './harness/check.mjs';
import { token } from './harness/token.mjs';
const { ok, fails, counts } = makeCheck();

async function open(path, { width = 390, height = 844, touch = width < 600, at } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: 'ar-KW' });
  const p = await ctx.newPage();
  // Her answer reads Kuwait's month and hour since 3 October; a section that
  // asserts on its shape pins the clock, or it would change with the season.
  if (at) await p.clock.setFixedTime(at);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  // A question is answered when the engine has arrived, which is after the page.
  if (path.includes('?q=')) await p.locator('section[aria-label*="شوق"]').first().waitFor({ timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(300);
  return { ctx, p, errors };
}

// The visible chips a finger aims at on each page: the starters, the filter
// tabs, the category links and the hangout time chips.
// A read that cannot throw. A locator that matches nothing makes
// `.evaluate()` wait 30s and throw, which ends the process and silently skips
// every section after it — the coverage hole CLAUDE.md records three times.
const one = (p, sel, fn, arg) =>
  p.locator(sel).evaluateAll((els, [src, a]) => (els[0] ? new Function('return ' + src)()(els[0], a) : null), [fn.toString(), arg]);

const chipHeights = (p) => p.evaluate(() => [...document.querySelectorAll('main button, main a')]
  .filter((e) => {
    const r = e.getBoundingClientRect();
    // Not a map pin: its position is its meaning (the same exemption as
    // audit:mobile, WCAG 2.5.8), so it is sized for the map, not the thumb.
    return r.width > 0 && r.height > 0 && /rounded-full/.test(e.className)
      && getComputedStyle(e).position !== 'fixed' && !e.closest('[data-map-frame]');
  })
  .map((e) => Math.round(e.getBoundingClientRect().height)));

console.log('\n── 1. a finger gets 40px, a mouse keeps 24 ──');
for (const path of ['/search/', '/search/?q=قهوة', '/places/kuwait-towers/', '/explore/']) {
  {
    const { ctx, p } = await open(path);
    const h = await chipHeights(p);
    ok(`${path} on a phone: every chip is at least 40px tall`, h.length > 0 && Math.min(...h) >= 40, `${h.length} chips, min ${Math.min(...h)}`);
    await ctx.close();
  }
  {
    const { ctx, p } = await open(path, { width: 1280, height: 800, touch: false });
    const h = await chipHeights(p);
    ok(`${path} under a mouse: the compact 24px is kept`, h.length > 0 && Math.min(...h) < 40 && Math.min(...h) >= 24, `${h.length} chips, min ${Math.min(...h)}`);
    await ctx.close();
  }
}

console.log('\n── 2. /search reads in the order it answers ──');
{
  // January, two in the afternoon in Kuwait: no season to bend the answer.
  const { ctx, p, errors } = await open('/search/?q=قهوة', { at: new Date('2026-01-15T11:00:00Z') });
  ok('no numbered «١. دوّر بالكتابة» line', (await p.locator('text=دوّر بالكتابة').count()) === 0);
  // «الكل», then what cuts this answer smaller, each with how many it leaves.
  const [all, ...cuts] = await p.locator('[aria-label="تصفية"] button').allInnerTexts();
  ok('every way to narrow it finds something, and says how much', all === 'الكل' && cuts.length >= 2 && cuts.every((t) => /\s[١-٩][٠-٩]*$/.test(t)), [all, ...cuts].join(' | '));
  ok('and none of them is dead',
    (await p.locator('[aria-label="تصفية"] button:disabled').count()) === 0);

  const card = (await one(p, 'section[aria-label*="شوق"]', (s) => {
    const d = s.querySelector('details');
    return { h: Math.round(s.getBoundingClientRect().height), open: d?.open ?? null, folded: d?.textContent ?? '' };
  })) ?? { h: 9999, open: null, folded: '' };
  ok('شوق leads with one line: her card is short', card.h <= 200, `${card.h}px`);
  // The rest is the best time now: the second choice was cut from the answer
  // on 3 October (it is the second card in the list).
  ok('the rest of her answer is folded, not gone', card.open === false && card.folded.includes('روح '), JSON.stringify(card));
  ok('and it offers no second place', !card.folded.includes('وإذا تبي غيره'), JSON.stringify(card));
  const summary = p.locator('section[aria-label*="شوق"] summary');
  if (await summary.count()) await summary.click();
  ok('and opens on a tap', (await one(p, 'section[aria-label*="شوق"] details', (d) => d.open)) === true);

  const firstRow = (await one(p, '[role="option"]', (e) => Math.round(e.getBoundingClientRect().top))) ?? 9999;
  ok('the first result row is on the first screen of a phone', firstRow < 844 - 60, `top ${firstRow}px`);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

console.log('\n── 3. the empty spots ──');
{
  const { ctx, p } = await open('/search/');
  ok('an empty /search offers the call',
    (await p.locator('main a[href="/callcenter/"]:visible', { hasText: 'كلّم شوق' }).count()) === 1);
  ok('…and the categories', (await p.locator('[aria-label="تصفية"] button').count()) >= 8);
  ok('…and places', (await p.locator('main a[href^="/places/"]:visible').count()) >= 4);
  const blank = await p.evaluate(() => {
    const last = [...document.querySelectorAll('main a[href^="/places/"]')].pop();
    return last ? Math.round(last.getBoundingClientRect().bottom) : 0;
  });
  ok('so the page is not six chips and a blank screen', blank > 844, `last pick ends at ${blank}px`);
  await ctx.close();
}
{
  const { ctx, p } = await open('/');
  const h = await p.locator('h2', { hasText: 'كل الأماكن' }).evaluateAll((es) => es[0]
    ? { sr: es[0].className.includes('sr-only'), w: es[0].getBoundingClientRect().width }
    : { sr: true, w: 0 });
  ok('the home page\'s list has a heading you can see', !h.sr && h.w > 40, JSON.stringify(h));
  await ctx.close();
}
{
  const { ctx, p } = await open('/places/kuwait-towers/');
  ok('a place page has no breadcrumb under the back button',
    (await p.locator('nav[aria-label="مسار التنقّل"]').count()) === 0);
  ok('…and the back button is still there', (await p.locator('[data-back-button]').count()) === 1);
  await ctx.close();
}

console.log('\n── 4. the first screen of the home page has something to press ──');
for (const [width, height] of [[390, 844], [1280, 800], [1440, 900]]) {
  const { ctx, p } = await open('/', { width, height });
  // Under the bar that stays, and over the tab bar where there is one.
  const sun = await p.evaluate(() => {
    const at = (q, side) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r?.height ? Math.round(r[side]) : null; };
    return { top: at('[data-hero-sun]', 'top'), bottom: at('[data-hero-sun]', 'bottom'), from: at('[data-app-top]', 'bottom') ?? 0, to: at('nav.app-chrome', 'top') ?? innerHeight };
  });
  ok(`at ${width}×${height} the sun is whole on the first screen`, sun.bottom > 0 && sun.top >= sun.from && sun.bottom <= sun.to, JSON.stringify(sun));
  await ctx.close();
}

console.log('\n── 5. the sun is one round button you can feel ──');
/**
 * Asked the same day: «make sun like full button with active haptic feel».
 * At rest the whole disc carries a rim (so the disc, not only the pill of words,
 * reads as the button); under the finger it sinks and the phone ticks; it
 * springs back on release. The tick is the Vibration API — Android only, iOS
 * Safari has none — so it is counted from a stub here, and the sinking is what
 * every phone sees.
 */
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await ctx.addInitScript(() => {
    window.__buzz = [];
    navigator.vibrate = (pattern) => { window.__buzz.push(pattern); return true; };
  });
  const p = await ctx.newPage();
  await p.goto(`${B}/`, { waitUntil: 'networkidle' });
  const read = () => p.evaluate(() => {
    const sun = document.querySelector('[data-hero-sun]');
    const face = sun?.querySelector('.hero-sun-face');
    const label = sun?.querySelector('.hero-sun-label');
    return {
      pressed: sun?.hasAttribute('data-pressed') ?? null,
      face: face ? getComputedStyle(face).boxShadow : '',
      scale: label ? getComputedStyle(label).scale : '',
      buzz: window.__buzz.length,
    };
  });
  const rest = await read();
  ok('at rest the whole disc carries a rim, so it reads as the button', /inset/.test(rest.face), rest.face);
  ok('…and nothing is pressed yet', rest.pressed === false && rest.buzz === 0, JSON.stringify(rest));

  const box = await p.locator('[data-hero-sun]').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height * 0.7);
  await p.mouse.down();
  await p.waitForTimeout(200);
  const down = await read();
  ok('under the finger it is pressed', down.pressed === true, JSON.stringify(down));
  ok('…the phone ticks, once', down.buzz === 1, `${down.buzz} buzzes`);
  ok('…the disc sinks: a shade from the top replaces the lift',
    /inset/.test(down.face) && down.face !== rest.face, down.face);
  ok('…and the label presses in', down.scale === '0.95', down.scale);

  // Slide off and let go outside it: released, not followed.
  await p.mouse.move(5, 5);
  await p.mouse.up();
  await p.waitForTimeout(500);
  const up = await read();
  ok('released, it springs back', up.pressed === false && up.scale !== '0.95' && up.face === rest.face, JSON.stringify(up));
  ok('…and a release is not a second tick', up.buzz === 1, `${up.buzz} buzzes`);
  await ctx.close();
}

console.log('\n── 6. 22 December: directions, the answer row, one miss, both choices, a true card ──');
{
  // Under a picture, which is taller than a drawing, and under a drawing.
  for (const [slug, how] of [['kuwait-towers', /destination=[\d.]+,[\d.]+$/], ['marina-mall', /destination=./]]) {
    const { ctx, p } = await open(`/places/${slug}/`);
    const d = await one(p, '[data-top-directions]', (a) => ({
      href: a.href, text: a.textContent.trim(), bottom: Math.round(a.getBoundingClientRect().bottom), h: Math.round(a.getBoundingClientRect().height),
    }));
    // A tab of an iPhone's own browser shows 664px, and the four tabs take 68.
    ok(`${slug}: «الاتجاهات» is on a phone's first screen, under the name`, d?.text === 'الاتجاهات' && d.bottom < 664 - 68 && d.h >= 40, JSON.stringify(d));
    ok('it goes to the place\'s directions', how.test(d?.href ?? ''), d?.href);
    ok('the map has no second «الاتجاهات» link', (await p.locator('#map a', { hasText: 'الاتجاهات' }).count()) === 0);
    ok('and the map is still under it', (await p.locator('#map').count()) === 1);
    await ctx.close();
  }
}
for (const width of [375, 390, 1280]) {
  const { ctx, p } = await open('/search/?q=قهوة', { width, at: new Date('2026-01-15T11:00:00Z') });
  const row = await one(p, '[data-answer-actions]', (e) => [...e.children].map((c) => {
    const r = c.getBoundingClientRect();
    return { t: c.textContent.trim().slice(0, 14), top: Math.round(r.top), right: r.right, left: r.left };
  }));
  ok(`${width}: her four actions are one row`, row?.length === 4 && new Set(row.map((r) => r.top)).size === 1, JSON.stringify(row));
  ok(`${width}: one read-aloud button, not two`, (await p.getByRole('button', { name: 'اقرا لي الجواب' }).count()) === 0
    && (await p.getByRole('button', { name: 'اسمعها' }).count()) === 1);
  ok(`${width}: nothing slides sideways`, (await p.evaluate(() => document.documentElement.scrollWidth)) <= width);
  await ctx.close();
}
{
  // The switch is on /search before the first question (31 December: a place's
  // page has none). Turned on there, it stays beside an answer, and turning it
  // off does not take it away.
  const { ctx, p } = await open('/places/kuwait-towers/');
  ok('a place\'s page has no switch of its own', (await p.getByRole('button', { name: 'اقرا لي الجواب' }).count()) === 0);
  await p.goto(`${B}/search/`, { waitUntil: 'networkidle' });
  const sw = p.getByRole('button', { name: 'اقرا لي الجواب' });
  ok('search has the switch before the first question', await sw.isVisible());
  await sw.click({ timeout: 3000 }).catch(() => {});
  await p.goto(`${B}/search/?q=قهوة`, { waitUntil: 'networkidle' });
  await p.locator('[data-answer-actions]').waitFor({ timeout: 8000 }).catch(() => {});
  ok('turned on, it is beside the answer', (await sw.count()) === 1 && (await sw.getAttribute('aria-pressed')) === 'true');
  await sw.click({ timeout: 3000 }).catch(() => {});
  ok('and turning it off does not take it away', (await sw.count()) === 1 && (await sw.getAttribute('aria-pressed')) === 'false');
  await ctx.close();
}
{
  const { ctx, p } = await open('/search/?q=zzzzqq');
  const text = await p.locator('main').innerText();
  ok('a miss is said once', (text.match(/ما لق(يت|ينا) شي/g) ?? []).length === 1, String(text.match(/ما لق(يت|ينا) شي/g)));
  const m = await p.evaluate(() => {
    const chip = [...document.querySelectorAll('main a[href^="/explore/?category="]')];
    const box = chip[0]?.closest('.border-dashed')?.getBoundingClientRect();
    if (!box) return null;
    const rs = chip.map((c) => c.getBoundingClientRect());
    return { first: Math.round(rs[0].top), left: Math.min(...rs.map((r) => r.left)) - box.left, right: box.right - Math.max(...rs.map((r) => r.right)) };
  });
  ok('the categories start on the first screen', !!m && m.first < 600, JSON.stringify(m));
  ok('and stand clear of the box\'s edge', !!m && m.left >= 12 && m.right >= 12, JSON.stringify(m));
  await ctx.close();
}
for (const [width, height] of [[390, 844], [393, 740], [1280, 800]]) {
  const { ctx, p } = await open('/find/', { width, height });
  await p.waitForTimeout(1500);
  const m = await p.evaluate(() => {
    const b = (e) => e && Math.round(e.getBoundingClientRect().bottom);
    const bar = document.querySelector('nav.app-chrome');
    const floor = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight;
    // On his card: the page's top bar links to /salem too, hidden on a phone.
    return { call: b(document.querySelector('[data-shouq-launcher="shouq"]')), type: b(document.querySelector('section[aria-label="اكتب"] a[href="/salem/"]')), floor: Math.round(floor) };
  });
  // Above the tab bar, not above the screen's edge: the bar lies over the foot
  // of this page on a phone, and 24px of clearance was still under it.
  ok(`${width}×${height}: both ways are on the first screen`, m.call < m.floor && m.type && m.type < m.floor, JSON.stringify(m));
  await ctx.close();
}
{
  const { ctx, p } = await open('/about/');
  const t = await p.locator('main').innerText();
  ok('/about claims nothing about your position', !t.includes('قربها من موقعك') && t.includes('المكان بالوقت والموقع، جاهز للجروب.'));
  await ctx.close();
}

console.log('\n── 7. every place on the same blush, the same sun and sea ──');
{
  // Each category had a colour of its own until 22 December («remove rainbow
  // colors»), and for a day every place was one blue, then one sun. Since 1
  // January 2027 («make main color white and second red»): a black drawing on
  // blush, a pink sun and a red sea, and red for the pins.
  const kinds = (p, sel, of) => p.evaluate(([sel, of]) => [...new Set([...document.querySelectorAll(sel)].map((e) => getComputedStyle(e)[of]))], [sel, of]);
  let { ctx, p } = await open('/explore/');
  const [sun, disc, sea, ink, red] = await Promise.all(['coral-50', 'coral-200', 'coral-600', 'ink-900', 'coral-600'].map((n) => token(p, n)));
  const cards = await p.locator('main a[href^="/places/"] [data-card-band]').count();
  const bands = await kinds(p, 'main [data-card-band]', 'backgroundColor');
  // 46 of the 52: one that has closed is on no list.
  ok('every card on /explore stands on blush', cards >= 40 && bands.join() === sun, `${cards} cards, ${bands.join(' ')}`);
  const marks = await kinds(p, 'main [data-card-band] svg[data-drawing]', 'stroke');
  ok('and the drawing on it is black', marks.join() === ink, marks.join(' '));
  await ctx.close();
  ({ ctx, p } = await open('/search/?q=' + encodeURIComponent('الكويت')));
  await p.waitForSelector('main span.size-11', { timeout: 8000 }).catch(() => {});
  const tiles = await p.locator('main a[href^="/places/"] span.size-11').count();
  const tones = await kinds(p, 'main a[href^="/places/"] span.size-11', 'backgroundColor');
  ok('so does every result', tiles >= 5 && tones.join() === sun, `${tiles} tiles, ${tones.join(' ')}`);
  await p.locator('button', { hasText: 'اعرض الخريطة' }).first().tap({ timeout: 4000 }).catch(() => {});
  await p.waitForTimeout(800);
  // The pin is a drawing now and its link is clear, so the fill is what is read.
  const pins = await p.locator('[data-map-frame] [data-pin] path').count();
  const pinTones = await kinds(p, '[data-map-frame] [data-pin] path', 'fill');
  ok('every pin on the map is the logo\'s red', pins >= 2 && pinTones.join() === red, `${pins} pins, ${pinTones.join(' ')}`);
  await ctx.close();
  const grounds = new Set();
  // Pages that open on a drawing: the eight with a picture are landmarks.test's.
  for (const slug of ['marina-crescent', 'salhia-complex', 'mais-alghanim', 'al-shaheed-park']) {
    ({ ctx, p } = await open(`/places/${slug}/`));
    grounds.add(await one(p, '[data-place-header]', (h) => {
      const fill = (q) => { const e = h.querySelector(q); return e ? getComputedStyle(e).fill : 'none'; };
      return [getComputedStyle(h).backgroundColor, fill('[data-sun]'), fill('[data-sea]')].join(' ');
    }));
    await ctx.close();
  }
  // The page's own header is white: the blush is for the small places.
  ok('and every place page: white, the sun behind it, the sea under it', [...grounds].join(' | ') === ['rgb(255, 255, 255)', disc, sea].join(' '), [...grounds].join(' | '));
}

console.log('\n── 8. the place page: its header, and nothing squashed, cut or missing under it ──');
for (const width of [390, 1280]) {
  const { ctx, p } = await open('/places/souq-al-mubarakiya/', { width, height: width < 600 ? 844 : 800 });
  const r = await p.evaluate(() => {
    const box = (e) => { const b = e?.getBoundingClientRect(); return b && { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), h: Math.round(b.height), w: Math.round(b.width) }; };
    const btn = (t) => [...document.querySelectorAll('main button')].find((b) => b.textContent.trim() === t);
    const header = document.querySelector('[data-place-header]');
    const grid = document.querySelector('[data-similar]');
    return {
      header: box(header),
      inHeader: ['h1', '[data-top-directions]', '[data-top-share]', '[data-place-hero]'].every((q) => header?.querySelector(q)),
      chips: [...(header?.querySelectorAll('li') ?? [])].map((c) => c.textContent.trim()),
      go: box(document.querySelector('[data-top-directions]')), send: box(document.querySelector('[data-top-share]')),
      facts: [...document.querySelectorAll('main dt')].map((d) => d.textContent.trim()),
      panel: box(btn('رسّلها')),
      voice: [...(document.querySelector('[data-place-voice]')?.querySelectorAll('button') ?? [])].map((b) => Math.round(b.getBoundingClientRect().height)),
      cards: grid ? [...grid.children].map(box) : [],
      map: box(document.querySelector('[data-map-frame]')),
    };
  });
  // On a phone its picture is above the words, and the box still ends over the tabs.
  ok(`${width}: name, picture and both buttons are in one box`, r.inHeader && r.header.bottom < (width < 600 ? 664 - 68 : 480), JSON.stringify(r.header));
  ok(`${width}: its facts are said in words`, ['تسوّق', 'مستوى الأسعار: اقتصادي', 'داخلي وبرا', 'فيه شيشة'].every((t) => r.chips.includes(t)), r.chips.join(' | '));
  ok(`${width}: the two buttons are a pair, 48px tall`, r.go?.top === r.send?.top && r.go?.h === 48 && r.send?.h === 48, JSON.stringify([r.go, r.send]));
  // Last: what it costs and when it opens come first, for a place that has them.
  ok(`${width}: when to go is under them`, r.facts.slice(-2).join() === 'أحسن وقت,الموسم', r.facts.join());
  ok(`${width}: the share panel's button is a button, not a sliver`, r.panel?.h >= 40, JSON.stringify(r.panel));
  ok(`${width}: its one voice button is 40px or taller`, r.voice.length === 1 && r.voice[0] >= 40, r.voice.join());
  // Every row of the grid is full: as many cards as columns, twice or once.
  const rows = Object.values(Object.groupBy(r.cards, (c) => c.top)).map((c) => c.length);
  const cols = r.cards.length ? Math.round((r.header.w + 8) / (r.cards[0].w + 8)) : 0;
  ok(`${width}: «أماكن ثانية» leaves no hole`, rows.length > 0 && rows.every((n) => n === cols), `rows of ${rows.join(', ')} in ${cols} columns`);
  if (width > 600) ok('1280: the map leaves room for the page', r.map?.h <= 0.62 * 800, `${r.map?.h}px of 800`);
  await ctx.close();
}
{
  const { ctx, p } = await open('/places/mubarakiya-tea-houses/');
  const h = await one(p, '[data-place-header]', (e) => ({ all: ['h1', '[data-top-directions]', '[data-top-share]', '[data-place-hero]'].every((q) => e.querySelector(q)), bottom: Math.round(e.getBoundingClientRect().bottom) }));
  ok('and with a drawing, in a shorter one', h?.all === true && h.bottom < 420, JSON.stringify(h));
  await ctx.close();
}
// Where it did happen: a long category beside a distance on a computer, and
// the longest area beside one on the narrowest phone.
for (const [slug, width] of [['al-shaheed-park', 1280], ['al-fanar-mall', 320]]) {
  const { ctx, p } = await open(`/places/${slug}/`, { width, height: 800 });
  const areas = await p.evaluate(() => [...document.querySelectorAll('main section:last-of-type a.card-defer .truncate')].map((e) => [e.textContent, e.scrollWidth > e.clientWidth]));
  ok(`${width}: no similar place's area is cut short`, areas.length >= 3 && areas.every(([, cut]) => !cut), JSON.stringify(areas));
  await ctx.close();
}
{
  const { ctx, p } = await open('/places/souq-al-mubarakiya/');
  await p.locator('[data-top-share]').tap({ timeout: 4000 }).catch(() => {});
  await p.waitForTimeout(900);
  const top = await one(p, '#share', (e) => Math.round(e.getBoundingClientRect().top));
  ok('«رسّلها للربع» brings the panel up', top !== null && top >= 0 && top < 420, String(top));
  // An approximate pin's edge is dashed, and the pin's own red does not show
  // through the gaps. The disc is inside the link, since the pin is a drawing.
  // شاطئ الشعب is beside this one, and its spot is only the right area.
  const near = await open('/places/green-island/');
  // The pins are placed once the frame has been measured.
  await near.p.locator('[data-map-frame] [data-approx] a').first().waitFor({ timeout: 6000 }).catch(() => {});
  const pin = await one(near.p, '[data-map-frame] [data-approx] a > span', (a) => ({ edge: getComputedStyle(a).borderTopStyle, clip: getComputedStyle(a).backgroundClip }));
  ok('an approximate pin is a disc with a dashed edge, not a cog', pin?.edge === 'dashed' && pin.clip === 'padding-box', JSON.stringify(pin));
  await near.ctx.close();
  // The placeholder stands where the page's own pin does.
  ok('nothing is left under the page\'s own pin', (await p.locator('[data-map-frame] > span:has-text("الخريطة")').count()) === 0);
  await ctx.close();
}

console.log('\n── 9. letters twice the size do not push a place page sideways ──');
{
  // «قبل لا تطلع» held its label at full width, so at 200% its words were left
  // 45px and ran past the box, and the page and its bar scrolled 18px
  // sideways on a 320 phone. Its status, «مسكّر», and the share panel's plan
  // did the same: 17 of the 52 pages.
  const slugs = (await import('node:fs')).readdirSync(new URL('../out/places/', import.meta.url)).filter((n) => !n.startsWith('[') && !n.includes('.'));
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('style');
    s.textContent = 'html{font-size:200% !important}';
    document.head.appendChild(s);
  }));
  const sideways = [];
  for (const slug of slugs) {
    await p.goto(`${B}/places/${slug}/`, { waitUntil: 'load' });
    await p.waitForTimeout(150);
    const w = await p.evaluate(() => document.documentElement.scrollWidth);
    if (w > 320) sideways.push(`${slug} ${w}`);
  }
  ok(`none of the ${slugs.length} place pages scrolls sideways`, slugs.length > 40 && sideways.length === 0, sideways.join(', '));
  await ctx.close();
}

await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nكل شي تمام');
console.log(`${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
