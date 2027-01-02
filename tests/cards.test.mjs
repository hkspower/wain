import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { makeCheck, makeSection } from './harness/check.mjs';
import { serveTiles } from './harness/tiles.mjs';

/**
 * The place cards, at every size they are drawn (1 January 2027).
 *
 * Every other check on them reads one phone and one computer, and the two
 * faults this holds were in between and beside those: from 640px the kind of
 * place came back as a pill, on a card that had been 270px wide when that rule
 * was written and is 173 to 216 beside the map. The pill broke over two lines
 * and the area beside it lost its end («مدينة الك…») on up to 35 of 46 cards.
 *
 * And the look the owner picked the same day: the top of the place's own page in
 * small. Its drawing stands on a line that reaches both edges of the card, with
 * the sea under it; the name has its line to itself; the price is in the words
 * the page uses; the send button is bare and clear of the card's edge. A search
 * result says its price the same way: it was three dots, and nothing on a phone.
 *
 * And the cards that are not places (2 January): what is on, the cafés, the
 * group's vote. A row is one thing to press and its words have the room two
 * rings had taken; an event says its hour; a vote is one card to a place.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

async function open(path, width, height = 844) {
  const touch = width < 640;
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: 'ar-KW', timezoneId: 'Asia/Kuwait' });
  const p = await ctx.newPage();
  await serveTiles(p);
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  return { ctx, p };
}

/** The same with the letters the visitor's own browser is set to. */
async function openLarge(px, path, width, height = 844) {
  const big = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: [`--blink-settings=defaultFontSize=${px}`] });
  const touch = width < 640;
  const ctx = await big.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: 'ar-KW', timezoneId: 'Asia/Kuwait', serviceWorkers: 'block' });
  await serveTiles(ctx);
  const p = await ctx.newPage();
  await p.goto(`${B}${path}`, { waitUntil: 'load' });
  await p.waitForTimeout(1200);
  return { ctx: { close: () => big.close() }, p };
}

await section('every card says its whole area, at every width', async () => {
  const read = await Promise.all([320, 360, 390, 640, 768, 1024, 1280, 1440].map(async (w) => {
    const { ctx, p } = await open('/explore/', w);
    // A card below the fold is not laid out until it is near (card-defer).
    await p.addStyleTag({ content: '.card-defer{content-visibility:visible!important}' });
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      // Of the words alone: a star beside them has a top of its own.
      const lines = (el) => {
        const tops = new Set();
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode()); ) { const g = document.createRange(); g.selectNodeContents(n); for (const x of g.getClientRects()) tops.add(Math.round(x.top)); }
        return tops.size;
      };
      const cards = [...document.querySelectorAll('[data-list] a.card-defer')];
      const cut = cards.flatMap((c) => [...c.querySelectorAll('.truncate')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
      const broken = cards.flatMap((c) => [...c.querySelectorAll('.rounded-full')].filter((e) => e.textContent.trim() && e.getClientRects().length && lines(e) > 1).map((e) => e.textContent));
      return { n: cards.length, cut, broken };
    });
    await ctx.close();
    return [w, r];
  }));
  for (const [w, r] of read) {
    ok(`${w}px: no area's name is cut`, r.n > 40 && r.cut.length === 0, `${r.cut.length} of ${r.n}: ${[...new Set(r.cut)].join('، ')}`);
    ok(`${w}px: no pill is broken over two lines`, r.n > 40 && r.broken.length === 0, `${r.broken.length} of ${r.n}: ${[...new Set(r.broken)].join('، ')}`);
  }
});

const SHOWN = '[data-list] a.card-defer';
const still = (p) => p.addStyleTag({ content: '.card-defer{content-visibility:visible!important}' }).then(() => p.waitForTimeout(300));

await section('the drawing stands on the card’s own ground, edge to edge', async () => {
  // The widest card there is: 600px, on a computer whose letters are at 200%. A
  // shorter line stopped 90px short at both ends of one that was 572.
  const where = [
    // The other eight of the 46 carry a landmark's picture (landmarks.test.mjs).
    ['the list on a phone', '/explore/', 390, `${SHOWN}:not(:has([data-card-band="picture"]))`, 38],
    ['the list beside the map', '/explore/', 1280, `${SHOWN}:not(:has([data-card-band="picture"]))`, 38],
    ['أماكن ثانية', '/places/marina-beach/', 390, 'a.card-defer', 4],
    ['أماكن ثانية on a computer, letters at 200%', '/places/marina-beach/', 1280, 'a.card-defer', 4, 32],
  ];
  for (const [name, path, w, sel, n, px] of where) {
    const { ctx, p } = px ? await openLarge(px, path, w) : await open(path, w);
    await still(p);
    const bad = await p.evaluate((sel) => [...document.querySelectorAll(sel)].map((c) => {
      const band = c.querySelector('[data-card-band]'), svg = band.querySelector('svg[data-drawing]');
      const line = svg?.querySelector('[data-ground-line]')?.getBoundingClientRect();
      const sea = svg?.querySelector('[data-sea]')?.getBoundingClientRect();
      const b = band.getBoundingClientRect(), d = svg?.getBoundingClientRect(), slug = c.getAttribute('href').split('/')[2];
      if (!line || !sea) return `${slug}: no ground`;
      if (svg.getAttribute('data-drawing') !== slug) return `${slug}: another place's drawing`;
      if (line.left > b.left || line.right < b.right) return `${slug}: the line stops ${Math.round(Math.max(line.left - b.left, b.right - line.right))}px short`;
      if (sea.bottom < b.bottom || b.bottom - line.bottom < 4) return `${slug}: no sea under it`;
      if (d.width < 54) return `${slug}: ${Math.round(d.width)}px`;
      return '';
    }), sel);
    ok(`${name}: every drawing is its own, 56px, on a line from edge to edge over the sea`, bad.length === n && bad.every((x) => !x), `${bad.length} cards; ${bad.filter(Boolean).slice(0, 3).join('; ')}`);
    await ctx.close();
  }
});

await section('the rating lies on none of the drawing', async () => {
  // At 320 the card is 146px and the drawing 56 of it: the pill was on شارع سالم
  // المبارك's lamp, بيت المرايا's star and مارينا مول's roof.
  for (const [name, path, w, sel, n] of [['the list', '/explore/', 320, SHOWN, 25], ['the list', '/explore/', 360, SHOWN, 25], ['the list', '/explore/', 1280, SHOWN, 25], ['أماكن ثانية', '/places/marina-crescent/', 320, 'a.card-defer', 3]]) {
    const { ctx, p } = await open(path, w);
    await still(p);
    const gaps = await p.evaluate((sel) => [...document.querySelectorAll(sel)].flatMap((c) => {
      const pill = c.querySelector('[aria-label^="التقييم"]')?.getBoundingClientRect(), svg = c.querySelector('svg[data-drawing]');
      if (!pill || !svg) return [];
      const ends = [...svg.querySelectorAll('path,circle,rect,line,ellipse')].filter((e) => !e.matches('[data-ground-line],[data-sea],[data-sun]') && e.getAttribute('opacity') !== '0').map((e) => {
        const g = e.getBBox(), m = e.getScreenCTM(), half = parseFloat(getComputedStyle(e).strokeWidth) / 2 || 0;
        return (g.y - half) * m.d + m.f < pill.bottom ? (g.x + g.width + half) * m.a + m.e : -Infinity;
      });
      return [[svg.dataset.drawing, Math.round(pill.left - Math.max(...ends))]];
    }), sel);
    const near = gaps.filter(([, px]) => px < 3);
    ok(`${name} at ${w}px: 3px or more between them on all ${gaps.length}`, gaps.length >= n && !near.length, near.map((x) => x.join(' ')).join(', '));
    await ctx.close();
  }
});

await section('large letters and a zoomed page: one card to a row, and nothing lost', async () => {
  // The letters are the browser's own setting, which a media query and a rem both
  // read; a page zoomed to 150% on a phone is one 260px wide.
  for (const [name, px, w, cols] of [['letters at 150%', 24, 390, 1], ['letters at 200%', 32, 390, 1], ['a page zoomed to 150%', 16, 260, 1], ['the smallest phone as it comes', 16, 320, 2]]) {
    const big = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: [`--blink-settings=defaultFontSize=${px}`] });
    const ctx = await big.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true, locale: 'ar-KW', serviceWorkers: 'block' });
    await serveTiles(ctx);
    const p = await ctx.newPage();
    await p.goto(`${B}/explore/`, { waitUntil: 'load' });
    await p.waitForTimeout(600);
    await still(p);
    // Against the screen's own width: a page too wide for a phone widens innerWidth with it.
    const r = await p.evaluate(({ sel, w }) => {
      const cs = [...document.querySelectorAll(sel)], top = cs[0].getBoundingClientRect().top;
      const under = (c) => {
        const pill = c.querySelector('[aria-label^="التقييم"]')?.getBoundingClientRect();
        return pill && [...c.querySelectorAll('svg[data-drawing] g *')].some((e) => { const b = e.getBoundingClientRect(); return b.top < pill.bottom && b.right > pill.left; });
      };
      return { n: cs.length, cols: cs.filter((c) => Math.abs(c.getBoundingClientRect().top - top) < 2).length, cut: cs.filter((c) => [...c.querySelectorAll('.truncate')].some((e) => e.scrollWidth > e.clientWidth)).length, under: cs.filter(under).length, sideways: document.documentElement.scrollWidth - w };
    }, { sel: SHOWN, w });
    ok(`${name}: ${cols} to a row, every area whole, no rating on a drawing`, r.n === 46 && r.cols === cols && !r.cut && !r.under && !r.sideways, JSON.stringify(r));
    await big.close();
  }
});

await section('a card below the fold holds the room it will take', async () => {
  for (const w of [390, 1024, 1280]) {
    const { ctx, p } = await open('/explore/', w);
    const said = await p.locator(SHOWN).last().evaluate((e) => parseFloat(getComputedStyle(e).containIntrinsicHeight.replace('auto ', '')));
    await still(p);
    const hs = (await p.locator(SHOWN).evaluateAll((cs) => cs.map((c) => c.getBoundingClientRect().height))).sort((a, b) => a - b);
    const real = hs[Math.floor(hs.length / 2)];
    ok(`${w}px: what it is given is within 4px of what it measures`, Math.abs(said - real) <= 4, `${said}px given, ${real}px drawn`);
    await ctx.close();
  }
});

await section('the name has its line to itself, and the price is a word', async () => {
  for (const [w, two] of [[320, 5], [390, 1], [1280, 1]]) {
    const { ctx, p } = await open('/explore/', w);
    await still(p);
    const r = await p.evaluate((sel) => [...document.querySelectorAll(sel)].map((c) => {
      const h = c.querySelector('h3'), g = document.createRange(); g.selectNodeContents(h);
      const words = [...c.querySelectorAll('span')].filter((e) => /^(اقتصادي|متوسط|راقي)$/.test([...e.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join('').trim()));
      return {
        slug: c.getAttribute('href').split('/')[2], lines: new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size,
        alone: Math.abs(h.getBoundingClientRect().width - c.querySelector('p').getBoundingClientRect().width) < 1,
        price: words.filter((e) => e.getClientRects().length).map((e) => e.textContent.replace(/\s+/g, ' ').trim())[0] ?? '', dots: /د\.ك/.test(c.textContent), h: c.getBoundingClientRect().height,
      };
    }), SHOWN);
    ok(`${w}px: the name is as wide as the words under it`, r.length === 46 && r.every((x) => x.alone), `${r.filter((x) => !x.alone).length} share their line`);
    ok(`${w}px: no more than ${two} on a second line, and none on a third`, r.filter((x) => x.lines > 1).length <= two && r.every((x) => x.lines < 3), r.filter((x) => x.lines > 1).map((x) => x.slug).join(', '));
    if (w === 320) ok('320px: no room for the price, and the area keeps its own', r.every((x) => !x.price && !x.dots));
    else ok(`${w}px: each says its price in a word, and what the word is`, r.every((x) => /^مستوى الأسعار: (اقتصادي|متوسط|راقي)$/.test(x.price) && !x.dots), JSON.stringify(r.find((x) => !x.price || x.dots) ?? ''));
    if (w === 390) {
      // A row is as tall as its tallest card, so a name on two lines is a row of them.
      const tall = r.filter((x) => x.h > 156).length, long = r.filter((x) => x.lines > 1).length;
      ok('390px: and a card is as tall as it was, 154px', tall <= long * 2 && r.every((x) => x.h < 156 || Math.abs(x.h - 174) < 1.5), `${[...new Set(r.map((x) => Math.round(x.h)))].join('/')}, ${tall} tall for ${long} long names`);
      // The word its own page uses, for one of each.
      for (const word of ['اقتصادي', 'متوسط', 'راقي']) {
        const one = r.find((x) => x.price.endsWith(word));
        const html = one ? await (await fetch(`${B}/places/${one.slug}/`)).text() : '';
        ok(`…the word on its page: ${one?.slug} is «${word}»`, new RegExp(`مستوى الأسعار: </span>${word}`).test(html));
      }
    }
    await ctx.close();
  }
  // A distance takes the price's place, and never the area's name.
  for (const w of [320, 360, 390, 1280]) {
    const { ctx, p } = await open('/places/al-shaheed-park/', w);
    await still(p);
    const r = await p.locator('a.card-defer').evaluateAll((cs) => cs.map((c) => ({ km: /(كم|متر|قريب)/.test(c.textContent), price: /مستوى الأسعار|د\.ك/.test(c.textContent), cut: [...c.querySelectorAll('.truncate')].some((e) => e.scrollWidth > e.clientWidth) })));
    ok(`أماكن ثانية at ${w}px: the distance, the whole area, and no price`, r.length === 4 && r.every((x) => x.km && !x.price && !x.cut), JSON.stringify(r));
    await ctx.close();
  }
});

await section('a search result says its price in the same words', async () => {
  const level = Object.fromEntries((await (await fetch(`${B}/data/places.json`)).json()).map((r) => [r.slug, r]));
  const WORD = ['', 'اقتصادي', 'متوسط', 'راقي'];
  for (const w of [320, 390, 768, 1280]) {
    const seen = {};
    for (const q of ['مدينة الكويت', 'العيال']) {
      const { ctx, p } = await open(`/search/?q=${encodeURIComponent(q)}`, w);
      await p.waitForSelector('[data-result-index]', { timeout: 10000 }).catch(() => {});
      for (const r of await p.locator('[data-result-index]').evaluateAll((rows) => rows.map((a) => {
        const inside = a.getBoundingClientRect();
        // On screen: a word that wrapped out of its one line is in the page and drawn nowhere.
        const shown = (e) => { const g = document.createRange(); g.selectNodeContents(e); const b = [...g.getClientRects()].at(-1), c = e.closest('.overflow-hidden')?.getBoundingClientRect() ?? inside; return !!b && b.width > 1 && b.top >= c.top - 1 && b.bottom <= c.bottom + 1; };
        const word = [...a.querySelectorAll('span')].find((e) => /^(اقتصادي|متوسط|راقي)$/.test([...e.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join('').trim()));
        return {
          slug: a.getAttribute('href').split('/')[2], place: a.getAttribute('href').startsWith('/places/'), h: Math.round(inside.height),
          says: word?.textContent.replace(/\s+/g, ' ').trim() ?? '', drawn: !!word && shown(word), dots: /د\.ك/.test(a.textContent),
          cut: [...a.querySelectorAll('.text-xs.truncate, .text-xs .truncate')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
        };
      }))) seen[r.slug] = r;
      await ctx.close();
    }
    const rows = Object.values(seen), places = rows.filter((r) => r.place);
    const right = (r) => r.says === `مستوى الأسعار: ${WORD[level[r.slug]?.price_level]}`;
    // On the narrowest phone the longest areas leave it no room, and it gives way to them.
    const shown = places.filter((r) => r.drawn).length;
    ok(`${w}px: every place found says its word${w === 320 ? ', on screen where there is room' : ', on screen'}`, places.length > 20 && places.every(right) && (w === 320 ? shown > places.length / 2 : shown === places.length), `${shown} of ${places.length} on screen: ${JSON.stringify(places.find((r) => !right(r) || !r.drawn) ?? '')}`);
    ok(`${w}px: no dots, and no area cut for it`, places.length > 20 && places.every((r) => !r.dots && r.cut.length === 0), JSON.stringify(places.find((r) => r.dots || r.cut.length) ?? ''));
    ok(`${w}px: the row is as tall as it was, 64px`, places.every((r) => r.h === 64), [...new Set(places.map((r) => r.h))].join('/'));
    ok(`${w}px: what is not a place has no price`, rows.filter((r) => !r.place).every((r) => !r.says), rows.filter((r) => !r.place && r.says).map((r) => r.slug).join(', '));
  }
  // Found by its name, and shut: what it cost is not the news.
  const shut = await open(`/search/?q=${encodeURIComponent('بيت ديكسون')}`, 390);
  await shut.p.waitForSelector('[data-result-index]', { timeout: 10000 }).catch(() => {});
  const t = await shut.p.locator('[data-result-index][href*="dickson"]').first().textContent().catch(() => '');
  ok('one that has closed says so, and no price', /مسكّر/.test(t) && !/مستوى الأسعار/.test(t), t);
  await shut.ctx.close();
});

await section('the send button: bare, clear of the edge, and moving with its card', async () => {
  for (const w of [320, 390, 1280]) {
    const { ctx, p } = await open('/explore/', w);
    await still(p);
    const r = await p.evaluate((sel) => [...document.querySelectorAll(sel)].map((c) => {
      const a = c.parentElement.querySelector('[data-share]'), i = a.querySelector('svg').getBoundingClientRect(), b = c.getBoundingClientRect(), t = a.getBoundingClientRect();
      const ring = [a, ...a.querySelectorAll('span')].some((e) => parseFloat(getComputedStyle(e).borderTopWidth) > 0);
      const inside = Math.min(b.bottom - i.bottom, i.left - b.left, b.right - i.right);
      const line = c.querySelector('.truncate').getBoundingClientRect(), mid = (x) => (x.top + x.bottom) / 2;
      return { inside: Math.round(inside), off: Math.abs(mid(i) - mid(line)), target: Math.min(t.width, t.height), ring, marks: c.querySelectorAll(':scope > :not([data-card-band]) svg').length };
    }), SHOWN);
    ok(`${w}px: 40px to press, its mark 6px or more inside the card, and no ring`, r.length === 46 && r.every((x) => x.inside >= 6 && x.target >= 40 && !x.ring), JSON.stringify(r.find((x) => x.inside < 6 || x.target < 40 || x.ring) ?? ''));
    ok(`${w}px: level with the words beside it`, r.every((x) => x.off <= 0.6), `${r[0]?.off}px off`);
    ok(`${w}px: and no arrow on the card beside it`, r.every((x) => x.marks <= 1), `${r[0]?.marks} marks under the picture`);
    await ctx.close();
  }
  const { ctx, p } = await open('/explore/', 1280);
  const card = p.locator(SHOWN).nth(1), send = p.locator('[data-list] [data-share]').nth(1);
  const at = async () => [(await card.boundingBox()).y, (await send.boundingBox()).y];
  const before = await at();
  await card.hover();
  await p.waitForTimeout(500);
  const after = await at();
  ok('under a mouse the two rise together', before[0] - after[0] > 1 && Math.abs(before[0] - after[0] - (before[1] - after[1])) < 0.3, `${before} → ${after}`);
  await ctx.close();
});

await section('what is on: a card says «اليوم» on the day, not «الحين»', async () => {
  // A concert at 9:30 tonight said «الحين» from midnight, while her list under
  // the same title said «اليوم» (2 January 2027). Whatever is next on the rail
  // today is opened again on its own day.
  const { trends } = JSON.parse(readFileSync(new URL('../data/trends.json', import.meta.url), 'utf8'));
  const PILL = '[data-now] li > button';
  const read = (p) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((b) => b.innerText.split('\n').map((t) => t.trim()).filter(Boolean)), PILL);
  const first = await open('/', 390);
  const later = (await read(first.p)).map((said) => trends.find((t) => said.includes(t.titleAr))).find((t) => t?.from > new Date().toISOString().slice(0, 10));
  await first.ctx.close();
  if (!later) return console.log('  (nothing on the rail starts after today)');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW', timezoneId: 'Asia/Kuwait' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date(`${later.from}T12:00:00+03:00`));
  await p.goto(`${B}/`, { waitUntil: 'networkidle' });
  const on = (await read(p)).find((t) => t.includes(later.titleAr));
  ok(`«${later.titleAr}» at noon on its day`, on?.some((t) => t.startsWith('اليوم')) && !on.includes('الحين'), JSON.stringify(on));
  await ctx.close();
});

const ON = `/search/?q=${encodeURIComponent('شنو صاير بالكويت')}`, CAFES = `/search/?q=${encodeURIComponent('كافيه هادي')}`;
const TRENDS = JSON.parse(readFileSync(new URL('../data/trends.json', import.meta.url), 'utf8')).trends;

await section('what is on, on the home page: its hour too, and no taller for it', async () => {
  // «Is it tonight?» took a tap to answer. The hour had a line of its own at
  // first, and that line put the first places' names under a phone's tab bar.
  const { ctx, p } = await open('/', 390);
  const r = await p.evaluate(() => ({
    cards: [...document.querySelectorAll('[data-now] li > button')].map((b) => b.innerText.replace(/\s+/g, ' ')),
    name: document.querySelector('[data-list] a.card-defer h3')?.getBoundingClientRect().bottom,
    bar: document.querySelector('nav.app-chrome').getBoundingClientRect().top,
  }));
  const timed = r.cards.map((c) => [c, TRENDS.find((t) => c.includes(t.titleAr))]).filter(([, t]) => /[٠-٩]:[٠-٩]/.test(t?.whenAr ?? '') && t.from === t.until);
  ok('each with one hour says it', timed.length > 0 && timed.every(([c, t]) => c.includes(/[٠-٩]+:[٠-٩]+/.exec(t.whenAr)[0])), timed.map(([c]) => c).join(' | ') || 'none with an hour on the rail');
  ok('the first place’s name is over the tab bar', r.name < r.bar, `${Math.round(r.name)} of ${Math.round(r.bar)}`);
  await ctx.close();
});

await section('what is on, on the home page: no time is cut short', async () => {
  // Cut to one line, a computer's card said «الجمعة، ٤:٣٠ العصر و٨:٣٠ ب…», and a
  // long run of hours lost its end everywhere. Each card is given the longest
  // one there is, so the check does not depend on what is on that week.
  const longest = TRENDS.map((t) => t.whenAr ?? '').reduce((a, b) => (b.length > a.length ? b : a), '');
  for (const width of [390, 1280]) {
    const { ctx, p } = await open('/', width);
    const r = await p.evaluate((text) => {
      const spans = [...document.querySelectorAll('[data-now] li > button > span:first-child > span:nth-child(2)')];
      const own = spans.filter((s) => s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1).map((s) => s.textContent);
      for (const s of spans) s.textContent = text;
      const long = spans.filter((s) => s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1).length;
      return { n: spans.length, own, long };
    }, longest);
    ok(`${width}: every event's time is whole`, r.n > 0 && r.own.length === 0, `${r.n} cards, cut: ${r.own.join(' | ') || 'none'}`);
    ok(`${width}: the longest time there is fits`, r.n > 0 && r.long === 0, `${r.long} of ${r.n} cut`);
    await ctx.close();
  }
});

/** A finger on the middle of a thing, and what opened. Not `tap()`, which refuses
 *  to press words that lie under their row's link. */
async function finger(ctx, p, at) {
  await at.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await p.waitForTimeout(150);
  const b = await at.boundingBox(), from = p.url();
  const own = ctx.waitForEvent('page', { timeout: 2500 }).then(async (x) => { await x.close(); return 'a page of its own'; }, () => '');
  await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  return (await own) || (p.url() === from ? '' : p.url());
}

await section('a finger anywhere on a row or a card opens it', async () => {
  // Where the link's cover lies is not enough to ask. Every link here shrinks a
  // little under a finger, and one that shrinks is the box its own cover is
  // measured from: the cover drew in to the link's words as it was pressed, and
  // the finger came up over nothing (2 January, before it was live).
  for (const [name, path, sel] of [
    ['an event, on what it is', ON, '[data-trend] p:last-child'],
    ['an event, on its day', ON, '[data-trend] > span'],
    ['a café, on what it is known for', CAFES, '[data-cafe] p:nth-child(3)'],
    ['the vote, on its drawing', '/pick/?p=marina-mall,al-shaheed-park', 'main ol > li svg'],
    ['the map’s card, on its drawing', '/map/', '[data-card] svg'],
  ]) {
    const { ctx, p } = await open(path, 390);
    // Somebody else's site is not asked for: that a page opens is the check.
    await ctx.route((u) => !u.href.startsWith(B), (r) => r.abort());
    await p.waitForSelector(sel, { timeout: 15000 });
    const got = await finger(ctx, p, p.locator(sel).first());
    ok(name, !!got, got || 'nothing opened');
    await ctx.close();
  }
  // And the one with nothing but its place to open, on what it is.
  const { ctx, p } = await open(ON, 390);
  await p.waitForSelector('[data-trend]', { timeout: 15000 });
  const only = p.locator('[data-trend]:has([data-row][href^="/places/"]) p:last-child');
  if (await only.count()) ok('an event with only its place, on what it is', (await finger(ctx, p, only.first())).includes('/places/'));
  await ctx.close();
});

await section('a row is one thing to press, and its words have the row', async () => {
  // A name that did nothing, beside one ring or two with no words on them: the
  // words had 210px of a phone's 338 (152 of 268 on the smallest).
  const row = (sel) => [...document.querySelectorAll(sel)].slice(0, 6).map((li) => {
    li.scrollIntoView({ block: 'center' });
    const b = li.getBoundingClientRect(), col = [...li.children].find((c) => c.tagName === 'DIV').getBoundingClientRect();
    let all = 0, dead = 0;
    for (let y = b.top + 8; y < b.bottom - 7; y += 8) for (let x = b.left + 2; x < b.right; x += 14) { all++; if (!li.contains(document.elementFromPoint(x, y)?.closest('a'))) dead++; }
    const main = li.querySelector('[data-row]');
    return { id: li.dataset.trend ?? li.dataset.cafe, words: Math.round((col.width / b.width) * 100), dead: Math.round((dead / all) * 100), shown: !!main && (getComputedStyle(main).textDecorationLine === 'underline' || !!main.parentElement.querySelector('svg')) };
  });
  for (const [name, path, sel] of [['what is on', ON, '[data-trend]'], ['the cafés', CAFES, '[data-cafe]']]) {
    for (const w of [320, 390]) {
      const { ctx, p } = await open(path, w);
      await p.waitForSelector(sel, { timeout: 15000 });
      const r = await p.evaluate(`(${row})(${JSON.stringify(sel)})`);
      ok(`${name} at ${w}px: three quarters of the row or more is its words`, r.length > 3 && r.every((x) => x.words >= 75), r.map((x) => `${x.id} ${x.words}%`).join(', '));
      ok(`${name} at ${w}px: its link covers it, and shows`, r.length > 3 && r.every((x) => !x.dead && x.shown), r.filter((x) => x.dead || !x.shown).map((x) => `${x.id}: ${x.dead}% does nothing`).join(', '));
      await ctx.close();
    }
  }
});

await section('what its row says is not said over it as well', async () => {
  // Her card, and his bubble, described the first thing on in the words of the
  // row under them.
  const { ctx, p } = await open(ON, 390);
  await p.waitForSelector('[data-trend]', { timeout: 15000 });
  const her = await p.evaluate(() => ({ card: document.querySelector('section[aria-label^="شوق"]').textContent, id: document.querySelector('[data-trend]').dataset.trend }));
  const what = (id) => TRENDS.find((t) => t.id === id).whatAr;
  ok('on her card', her.card.includes(TRENDS.find((t) => t.id === her.id).titleAr) && !her.card.includes(what(her.id)), her.card.slice(0, 160));
  await ctx.close();
  const his = await open('/salem/', 390);
  await his.p.locator('#salem-q').fill('شنو صاير بالكويت؟');
  await his.p.keyboard.press('Enter');
  await his.p.waitForSelector('[data-salem-told] [data-trend]', { timeout: 15000 });
  const r = await his.p.evaluate(() => ({ bubbles: [...document.querySelectorAll('[role="log"] p')].filter((e) => !e.closest('[data-salem-told]')).map((e) => e.textContent).join(' '), id: document.querySelector('[data-salem-told] [data-trend]').dataset.trend }));
  ok('in his bubble', r.bubbles.includes(TRENDS.find((t) => t.id === r.id).titleAr) && !r.bubbles.includes(what(r.id)), r.bubbles.slice(-160));
  await his.ctx.close();
});

await section('the day in the square is read aloud', async () => {
  // The line beside it does not say the date again.
  const { ctx, p } = await open(ON, 390);
  await p.waitForSelector('[data-trend]', { timeout: 15000 });
  const r = await p.evaluate(() => [...document.querySelectorAll('[data-trend]')].map((li) => {
    const c = li.cloneNode(true);
    c.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove());
    return [li.dataset.trend, c.textContent];
  }));
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuwait' });
  const next = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10);
  const later = r.map(([id, t]) => [TRENDS.find((x) => x.id === id), t]).filter(([t]) => t.from > next);
  const day = (t) => `${[...String(Number(t.from.slice(8)))].map((d) => '٠١٢٣٤٥٦٧٨٩'[d]).join('')} ${MONTHS[Number(t.from.slice(5, 7)) - 1]}`;
  if (!later.length) return console.log('  (nothing on the list starts after tomorrow)');
  ok('each that is still to come says its day', later.every(([t, said]) => said.includes(day(t))), later.map(([t, said]) => `${day(t)}: ${said.slice(0, 50)}`).join(' | '));
  await ctx.close();
});

await section('the group’s vote: one card to a place', async () => {
  // It was a place card inside a box, between a grey column and a button, which
  // left the place 205px of a phone's 390.
  const PICK = '/pick/?p=marina-mall,al-shaheed-park,tunis-street';
  const { ctx, p } = await open(PICK, 390);
  const r = await p.evaluate(() => {
    const bar = document.querySelector('nav.app-chrome').getBoundingClientRect().top;
    return { bar, cards: [...document.querySelectorAll('main ol > li')].map((li) => {
      const b = li.getBoundingClientRect(), h = li.querySelector('h2').closest('div').getBoundingClientRect(), t = li.querySelector('button').getBoundingClientRect();
      const boxes = [...li.querySelectorAll('*')].filter((e) => parseFloat(getComputedStyle(e).borderTopWidth) > 0).length;
      return { bottom: b.bottom, words: Math.round((h.width / b.width) * 100), button: Math.round((t.width / b.width) * 100), tall: t.height, boxes, text: li.innerText };
    }) };
  });
  ok('no box inside the card', r.cards.length === 3 && r.cards.every((c) => !c.boxes), r.cards.map((c) => c.boxes).join(' '));
  ok('the place has two thirds of it or more, and the button nearly all', r.cards.every((c) => c.words >= 66 && c.button >= 85 && c.tall >= 44), r.cards.map((c) => `${c.words}% ${c.button}%`).join(', '));
  ok('all three are over the tab bar of a phone', r.cards[2]?.bottom <= r.bar, `${Math.round(r.cards[2]?.bottom)} of ${Math.round(r.bar)}`);
  ok('each says its area, its price in words and its rating', r.cards.every((c) => /اقتصادي|متوسط|راقي/.test(c.text) && /[٠-٩]٫[٠-٩]/.test(c.text)), r.cards[0]?.text.replace(/\s+/g, ' '));
  await ctx.close();
  const shut = await open('/pick/?p=souq-sharq,marina-mall', 390);
  const t = (await shut.p.locator('main ol > li').first().innerText()).replace(/\s+/g, ' ');
  ok('one that has shut since says so, and no price', /مسكّر/.test(t) && !/مستوى الأسعار/.test(t), t);
  await shut.ctx.close();
});

await section('a place’s page: one red button to a card', async () => {
  // «افتحه بقوقل ماب» and «اسمع» were red too, under «رسّلها» and «الاتجاهات».
  const { ctx, p } = await open('/places/kuwait-towers/', 390);
  const red = await p.evaluate(() => [...document.querySelectorAll('#map a, #map button, [data-place-voice] button')].filter((e) => getComputedStyle(e).backgroundColor === 'rgb(208, 18, 39)').map((e) => e.innerText.trim()));
  ok('none of them is beside the map', !red.length, red.join('، '));
  await ctx.close();
  const form = await open('/add/', 390);
  const price = await form.p.locator('[role="radiogroup"][aria-label="مستوى الأسعار"] [role="radio"]').evaluateAll((l) => l.map((e) => e.innerText.trim()));
  ok('and a shop is asked its price in the words its card will say', price.join(' ') === 'اقتصادي متوسط راقي', price.join(' | '));
  await form.ctx.close();
});

await section('large letters: the rows and the vote, whole and not sideways', async () => {
  for (const [name, path, sel] of [['what is on', ON, '[data-trend]'], ['the cafés', CAFES, '[data-cafe]'], ['the vote', '/pick/?p=marina-mall,al-shaheed-park,tunis-street', 'main ol > li']]) {
    const { ctx, p } = await openLarge(32, path, 320, 568);
    await p.waitForSelector(sel, { timeout: 15000 }).catch(() => {});
    const r = await p.evaluate((sel) => ({
      n: document.querySelectorAll(sel).length,
      sideways: document.documentElement.scrollWidth - 320,
      cut: [...document.querySelectorAll(`${sel} *:not(.sr-only)`)].filter((e) => (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') || (e.scrollHeight > e.clientHeight + 4 && getComputedStyle(e).overflowY === 'hidden')).map((e) => e.textContent.slice(0, 20)),
    }), sel);
    ok(`${name}, letters at 200% on the smallest phone`, r.n > 2 && !r.sideways && !r.cut.length, JSON.stringify(r).slice(0, 160));
    await ctx.close();
  }
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
