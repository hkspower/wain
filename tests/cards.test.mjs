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
      const cards = [...document.querySelectorAll('[data-list] a[href^="/places/"]:not([data-share])')];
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

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
