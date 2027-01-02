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
  // /pick on a computer is the widest card there is (572px), and the one a
  // shorter line stopped 90px short on, at both ends.
  const where = [
    // The other eight of the 46 carry a landmark's picture (landmarks.test.mjs).
    ['the list on a phone', '/explore/', 390, `${SHOWN}:not(:has([data-card-band="picture"]))`, 38],
    ['the list beside the map', '/explore/', 1280, `${SHOWN}:not(:has([data-card-band="picture"]))`, 38],
    ['أماكن ثانية', '/places/marina-beach/', 390, 'a.card-defer', 4],
    ['the vote on a computer', '/pick/?p=marina-mall,al-shaheed-park,tunis-street&when=weekend', 1280, 'a.card-defer', 3],
  ];
  for (const [name, path, w, sel, n] of where) {
    const { ctx, p } = await open(path, w);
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
  const later = (await read(first.p)).map(([, title]) => trends.find((t) => t.titleAr === title)).find((t) => t?.from > new Date().toISOString().slice(0, 10));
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

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
