import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { STILL, mosaic, onTiles, serveTiles } from './harness/tiles.mjs';

/**
 * The pins, on a phone and on a desktop.
 *
 * They used to answer only to `mouseenter`, which meant a place's name was
 * readable on a desktop and nowhere else: on a phone the tap fired the link
 * immediately, so the label the map is built around had no moment in which it
 * could ever be seen. "The map and the list stay in step" was true of mice
 * only, on a site whose traffic is almost entirely phones.
 *
 * These are the two behaviours that must not drift back together: one tap on a
 * touch device selects, and one click on a desktop still opens.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck, makeSection } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);
// Reads that come AFTER a tap which may have navigated. Once the page has
// left /search the pin no longer exists, a bare getAttribute waits its full 30s
// and throws, and the uncaught throw ends the process — so one red here used
// to cancel every section after it, including the ones written to explain it.
// Short and soft: a missing pin reads as null, the assertion reports it, and
// the run goes on.
const attr = (loc, name) => loc.getAttribute(name, { timeout: 2000 }).catch(() => null);
const text = (loc) => loc.textContent({ timeout: 2000 }).catch(() => null);

/**
 * A finger, or a mouse in the hand of a phone, on a pin's head. By where it is
 * drawn: on a touch screen the map reads the finger itself and the link under
 * it takes none (SearchMap's `pressed`), because the browser pulls a tap onto
 * the nearest link and the dots beside a picked pin opened that pin's place.
 */
const headOf = async (pin) => {
  await pin.scrollIntoViewIfNeeded().catch(() => {});
  const b = await pin.boundingBox({ timeout: 2000 }).catch(() => null);
  return b ? [b.x + b.width / 2, b.y + b.height / 2] : [0, 0];
};
const tap = async (p, pin) => p.touchscreen.tap(...(await headOf(pin)));

/** The places whose coordinate is only the right area, today's and still open:
 *  this file named two of them until their pins were looked up. */
const APPROX = readFileSync(new URL('../src/lib/places.ts', import.meta.url), 'utf8')
  .split(/\n {2}\{\n/)
  .filter((r) => r.includes('coordsUnverified: true') && !/\n {4}closed:/.test(r))
  .map((r) => ({ slug: r.match(/slug: "([^"]+)"/)[1], name: r.match(/\n {4}name: "([^"]+)"/)[1] }));

const SEARCH = '/search/?q=' + encodeURIComponent('قهوة');
/** An answer ends where the good matches end (narrow.ts, 23 December) and the
 *  rest is one tap away. The checks that need a crowded map make that tap, with
 *  no mouse: one left on a row is pointing at its place, which gets the pin. */
const wholeAnswer = (p) => p.locator('[data-further]').evaluate((b) => b.click(), null, { timeout: 4000 }).catch(() => {});

async function open({ touch }) {
  const ctx = await browser.newContext(
    touch
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' }
      : { viewport: { width: 1200, height: 900 }, locale: 'ar-KW' }
  );
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + SEARCH, { waitUntil: 'networkidle' });
  // A phone gets the map from a bar under the result count (3 7 October); a
  // desktop has it in the sticky column already.
  if (touch) await p.getByRole('button', { name: /اعرض الخريطة/ }).tap();
  const map = p.locator('section[aria-labelledby="search-map-heading"]');
  await map.waitFor({ timeout: 8000 });
  return { ctx, p, map, errors };
}

console.log('\n── the map is there, with a pin per result ──');
{
  const { ctx, p, map, errors } = await open({ touch: false });
  const pins = map.locator('a[href^="/places/"]');
  const n = await pins.count();
  ok('pins are drawn', n > 0, `${n} pins`);
  ok('every pin names its place for a screen reader',
    (await pins.first().getAttribute('aria-label'))?.includes('—'),
    await pins.first().getAttribute('aria-label'));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  void p;
  await ctx.close();
}

console.log('\n── on a phone, the first tap selects instead of leaving ──');
{
  const { ctx, p, map } = await open({ touch: true });
  const pin = map.locator('a[href^="/places/"]').first();
  const href = await pin.getAttribute('href');
  await tap(p, pin);
  await p.waitForTimeout(400);
  ok('it did not navigate away', p.url().includes('/search'), p.url());
  ok('the pin reports itself as the current one', (await attr(pin, 'aria-current')) === 'true');
  // The callout is the entire reason the first tap is spent this way.
  const callout = map.locator('a[aria-current="true"]').locator('xpath=..');
  ok('the callout carries the name', ((await text(callout)) ?? '').trim().length > 0);

  console.log('\n── and the second tap opens it ──');
  // Only meaningful if the first tap stayed; if it already left, there is no
  // pin to tap again, and that failure has been reported above.
  if (p.url().includes('/search')) {
    await tap(p, pin);
    await p.waitForURL('**' + href + '**', { timeout: 8000 }).catch(() => {});
  }
  ok('the place page opens on the second tap', p.url().includes(href), p.url());
  await ctx.close();
}

console.log('\n── on a phone, a pointer that hovers first still needs a second tap ──');
{
  // The section above passed about eight runs in nine and failed the ninth,
  // and the reason is that it depended on a race: Playwright's click sends
  // mouseenter BEFORE pointerdown, the pin selected itself on the enter, and
  // whether pointerdown saw that depended on React committing in the gap.
  // A pause makes the commit certain, so this fails every time the hover is
  // allowed to select — which on a real device is a stylus hovering above
  // the glass of a tablet that reports no hover.
  const { ctx, p, map } = await open({ touch: true });
  const pin = map.locator('a[href^="/places/"]').first();
  const head = await headOf(pin);
  await p.mouse.move(...head);
  await p.waitForTimeout(150);
  await p.mouse.click(...head);
  await p.waitForTimeout(400);
  ok('hover, a pause, then a tap: it did not navigate away', p.url().includes('/search'), p.url());
  ok('and the tap is what selected it', (await attr(pin, 'aria-current')) === 'true');
  await ctx.close();
}
{
  // And a real touch, which fires pointerdown before the browser's synthetic
  // mouse events — the order a finger actually produces.
  const { ctx, p, map } = await open({ touch: true });
  const pin = map.locator('a[href^="/places/"]').first();
  await tap(p, pin);
  await p.waitForTimeout(400);
  ok('a touch tap selects without navigating', p.url().includes('/search'), p.url());
  ok('and marks the pin current', (await attr(pin, 'aria-current')) === 'true');
  await ctx.close();
}

console.log('\n── on a desktop, one click still opens ──');
{
  const { ctx, p, map } = await open({ touch: false });
  const pin = map.locator('a[href^="/places/"]').first();
  const href = await pin.getAttribute('href');
  await pin.click();
  await p.waitForURL('**' + href + '**', { timeout: 8000 });
  ok('no second click is asked for', p.url().includes(href), p.url());
  await ctx.close();
}

console.log('\n── hovering still selects, for the mouse ──');
{
  const { ctx, p, map } = await open({ touch: false });
  const pin = map.locator('a[href^="/places/"]').first();
  ok('nothing is selected to begin with', (await map.locator('[aria-current="true"]').count()) === 0);
  await pin.hover();
  await p.waitForTimeout(300);
  ok('hovering selects it', (await pin.getAttribute('aria-current')) === 'true');
  await ctx.close();
}

console.log('\n── every pin is the logo\'s, in the logo\'s red ──');
{
  // This asked for MORE than one colour until 22 December, when each category
  // had its own. The owner had the colours removed («remove rainbow colors»),
  // and the next day picked the look whose pin is the one in the logo.
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.goto(B + '/search/?q=' + encodeURIComponent('الكويت'), { waitUntil: 'networkidle' });
  const map = p.locator('section[aria-labelledby="search-map-heading"]');
  await map.waitFor({ timeout: 8000 });
  const drawn = await map.locator('[data-mark]').evaluateAll((els) => {
    const red = getComputedStyle(document.documentElement).getPropertyValue('--color-coral-600').trim();
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = red;
    const want = getComputedStyle(probe).color;
    probe.remove();
    return { want, all: els.map((e) => {
      const path = e.querySelector('svg[data-pin] path');
      // A pin's drawing, an approximate one's dashed head, or a dot.
      return path ? getComputedStyle(path).fill : getComputedStyle(e.querySelector(e.dataset.mark === 'pin' ? 'a > span' : ':scope > span')).backgroundColor;
    }) };
  });
  const colours = [...new Set(drawn.all)];
  ok('a mixed result set shows one colour, pins and dots alike', drawn.all.length > 6 && colours.length === 1, `${drawn.all.length} marks: ${colours.join(' | ')}`);
  ok('and it is the logo\'s red', colours[0] === drawn.want, `${colours[0]} against ${drawn.want}`);
  await ctx.close();
}

/** Where a mark stands, in the frame's own pixels: the search maps write it in
 *  pixels (MapMarks), the place page as a share of the frame. In the page. */
const SPOTS = `(frame) => [...frame.querySelectorAll('[style*="left"]')]
  .filter((n) => n.style.left && n.style.top && n.querySelector(':scope > a, :scope > span > a') && !n.parentElement.closest('[style*="left"]'))
  .map((n) => {
    const at = (v, full) => (v.endsWith('%') ? (parseFloat(v) / 100) * full : parseFloat(v));
    return { n, a: n.querySelector('a'), x: at(n.style.left, frame.clientWidth), y: at(n.style.top, frame.clientHeight), approx: !!(n.matches('[data-approx]') || n.querySelector('[data-approx]')) };
  })`;

console.log('\n── the pin points at its own coordinate ──');
{
  // A disc centred on the point is mute about WHICH point — a crosshair drawn
  // at the true position vanishes under it. The pointer says it, and the whole
  // claim rests on the tip landing where the projection put it.
  //
  // This is exactly the assertion that caught the two things that were wrong:
  // reserving the nose's SIDE rather than half its diagonal left the tip 4.6px
  // short, and the head's 2px border — which an absolutely positioned child is
  // laid out against — took another 1.4px.
  const { ctx, map } = await open({ touch: false });
  const geom = await map.evaluate((section, spots) => {
    const box = section.querySelector('[data-map-frame]');
    const br = box.getBoundingClientRect();
    // An approximate pin has no tip — it is a round head CENTRED on the
    // area, and is measured on its own below.
    return eval(spots)(box).filter((s) => !s.approx).slice(0, 6).map((s) => {
      const wantedY = br.top + box.clientTop + s.y;
      const wantedX = br.left + box.clientLeft + s.x;
      // The tip, read off the drawing: (44, 442) in the pin's own units, on a
      // canvas that starts at -14 and is 332 by 471 (map-marks.ts, MapPin.tsx).
      const r = s.a.querySelector('svg[data-pin]').getBoundingClientRect();
      return {
        dy: +(r.top + (456 / 471) * r.height - wantedY).toFixed(2),
        dx: +(r.left + (58 / 332) * r.width - wantedX).toFixed(2),
        headAbove: +(wantedY - s.a.getBoundingClientRect().top).toFixed(1),
      };
    });
  }, SPOTS);
  const worstY = Math.max(...geom.map((g) => Math.abs(g.dy)));
  const worstX = Math.max(...geom.map((g) => Math.abs(g.dx)));
  ok(`the tip sits on the coordinate, within a pixel (worst ${worstY}px)`, worstY <= 1.5,
    geom.map((g) => g.dy).join(', '));
  ok(`and is centred on it horizontally (worst ${worstX}px)`, worstX <= 1.5,
    geom.map((g) => g.dx).join(', '));
  // If this ever goes negative the pin has stopped standing above its point,
  // which means the -translate-y-full was lost and every pin is half a pin low.
  ok('the head stands above the point, not on top of it',
    geom.every((g) => g.headAbove > 20), geom.map((g) => g.headAbove).join(', '));

  // An approximate coordinate is «the right area, not the right building»: no
  // tip to claim a door, and the round head sits ON the area instead of
  // standing above it. On the map of the whole guide the farms at Wafra are one,
  // and far from everything.
  const p2 = await ctx.newPage();
  await p2.goto(B + '/', { waitUntil: 'networkidle' });
  const sea = p2.locator('section[aria-labelledby="search-map-heading"]');
  await sea.waitFor({ timeout: 8000 });
  const approx = await sea.evaluate((section, spots) => {
    const box = section.querySelector('[data-map-frame]');
    const br = box.getBoundingClientRect();
    return eval(spots)(box).filter((s) => s.approx).map((s) => {
      const ar = s.a.getBoundingClientRect();
      return { tip: !!s.a.querySelector('svg[data-pin]'), dy: +((ar.top + ar.bottom) / 2 - (br.top + box.clientTop + s.y)).toFixed(2) };
    });
  }, SPOTS);
  ok('an approximate pin is drawn on the page', approx.length > 0, `${approx.length}`);
  ok('it has no tip, and its head is centred on the area',
    approx.length > 0 && approx.every((g) => !g.tip && Math.abs(g.dy) <= 1.5), JSON.stringify(approx));
  await ctx.close();
}

console.log('\n── the street pictures are asked for as this site, and every pin is on them ──');
{
  /**
   * The still map was OpenStreetMap's embed in a frame sandboxed to scripts
   * only. A page locked that way sends no referrer with anything it asks for,
   * and OpenStreetMap's tile rules refuse a request without one (31 December).
   * The pictures are the page's own now. Whether a pin is on its place is asked
   * of the picture under it: its address says which square of the world it is.
   */
  const PAGES = [SEARCH, '/search/?q=' + encodeURIComponent('بحر'), '/pick/?p=kuwait-towers,marina-mall,souq-al-mubarakiya', '/places/liberation-tower/', '/places/mais-alghanim/'];
  const faults = [], off = [], unnamed = [];
  let maps = 0, pins = 0, pictures = 0, frames = 0;
  for (const width of [390, 1280]) {
    const phone = width < 600;
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ar-KW', serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    const p = await ctx.newPage();
    const asked = await serveTiles(p);
    await p.route(/www\.openstreetmap\.org/, (r) => r.abort());
    const rows = new Map((await (await p.request.get(`${B}/data/places.json`)).json()).map((r) => [r.slug, r]));
    for (const url of PAGES) {
      await p.goto(B + url, { waitUntil: 'load' });
      if (url.includes('?q=')) await wholeAnswer(p);
      if (phone) await p.getByRole('button', { name: /اعرض الخريطة/ }).tap({ timeout: 1500 }).catch(() => {});
      await p.locator('[data-map-frame]').first().scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
      await p.waitForSelector('[data-map-frame] [data-still-map] img', { state: 'attached', timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(250);
      frames += await p.locator('iframe').count();
      // Dots too: a dot is on its place or it is nothing.
      const m = await p.evaluate(([still, spots]) => {
        const f = document.querySelector('[data-map-frame]');
        if (!f) return null;
        const drawn = eval(spots)(f).map((s) => ({ slug: s.a.getAttribute('href').split('/')[2], x: s.x, y: s.y }));
        const dots = [...f.querySelectorAll('[data-mark="dot"]')].map((n) => ({ slug: n.dataset.slug, x: parseFloat(n.style.left), y: parseFloat(n.style.top) }));
        return { tiles: eval(still)(f), w: f.clientWidth, h: f.clientHeight, marks: [...drawn, ...dots] };
      }, [STILL, SPOTS]).catch(() => null);
      const where = `${decodeURIComponent(url)} @${width}`;
      const bad = m ? mosaic(m.tiles, m.w, m.h) : 'no map';
      if (bad) { faults.push(`${where}: ${bad}`); continue; }
      maps++;
      if (m.tiles.some((t) => t.cors !== 'anonymous')) faults.push(`${where}: a picture asked for with cookies`);
      for (const d of m.marks) {
        const t = onTiles(m.tiles[0], rows.get(d.slug));
        pins++;
        const by = Math.hypot(d.x - t.x, d.y - t.y);
        if (by > 4) off.push(`${d.slug} ${by.toFixed(0)}px off, ${where}`);
      }
    }
    pictures += asked.length;
    for (const a of asked) if (a.headers.referer !== `${B}/` || a.headers.cookie) unnamed.push(`${a.url} as ${a.headers.referer}`);
    await ctx.close();
  }
  ok(`${maps} maps, each a whole mosaic of square pictures, asked for anonymously`, maps === 10 && faults.length === 0, faults.slice(0, 5).join('; '));
  ok(`every picture is asked for as this site, so it is served (${pictures})`, pictures > 20 && unnamed.length === 0, unnamed.slice(0, 3).join('; '));
  ok(`${pins} pins and dots, each within 4px of its place on the picture`, pins > 40 && off.length === 0, `${off.length}: ${off.slice(0, 6).join('; ')}`);
  ok('and no page of another site is framed', frames === 0, `${frames}`);
}

console.log('\n── no pin is cut off by the top of its own frame ──');
{
  /**
   * A pin points at its place from above it. The frame clips its overflow so
   * the rounded corners hold, so a frame fitted only to the POINTS puts the
   * northernmost pin's head outside its own border and cuts it off.
   *
   * It was not a rounding error. Measured across the queries and place pages
   * below, at three widths: 79 of 438 drawn pins were clipped, and the worst
   * lost 23 of its 32 pixels — always the top result on the map, which is to
   * say a place the search had just decided was worth showing.
   *
   * map-frame.test.mjs proves fitFrame RESERVES the room. Only a browser can
   * say whether the pin then fits in it, because the pin's height is CSS.
   */
  const probe = (spots) => {
    const out = [];
    for (const frame of document.querySelectorAll('[data-map-frame]')) {
      const fr = frame.getBoundingClientRect();
      for (const { a: body } of eval(spots)(frame)) {
        const r = body.getBoundingClientRect();
        out.push({
          name: (body.getAttribute('aria-label') || '').trim().slice(0, 24),
          over: +(fr.top - r.top).toFixed(1),
          height: +r.height.toFixed(1),
        });
      }
    }
    return out;
  };

  const QUERIES = ['مطاعم', 'قهوة', 'بحر', 'متحف', 'برجر', 'الكويت'];
  const PLACES = ['/places/kuwait-towers/', '/places/khiran/', '/places/grand-mosque/'];
  let clipped = 0, total = 0, worst = 0, who = '';
  for (const w of [390, 720, 1100]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: 'ar-KW' });
    const p = await ctx.newPage();
    await p.route('**openstreetmap.org**', (r) => r.abort());
    const urls = [...QUERIES.map((q) => '/search/?q=' + encodeURIComponent(q)), ...PLACES];
    for (const url of urls) {
      await p.goto(B + url, { waitUntil: 'networkidle' });
      await p.waitForTimeout(200);
      for (const x of await p.evaluate(probe, SPOTS)) {
        total++;
        if (x.over > 0.5) {
          clipped++;
          if (x.over > worst) { worst = x.over; who = `${url} @${w}px — ${x.name} (${x.over} of ${x.height}px)`; }
        }
      }
    }
    await ctx.close();
  }
  ok(`every one of ${total} drawn pins is whole (${clipped} clipped)`, clipped === 0, who);
}

console.log('\n── an approximate pin does not send anyone to an exact wrong door ──');
{
  /**
   * Some coordinates are flagged `coordsUnverified` in the catalogue — «the
   * right area, not the right building», in its own words — and the flag was
   * read by nothing in the app. Their pin was drawn with the confidence of a
   * surveyed one and «الاتجاهات» handed a driver the raw pair, which is the one
   * place the difference costs somebody a wrong turn.
   *
   * So for those the destination is the name and the area, which Google
   * resolves against its own listing. For the rest the coordinate stays: it is
   * better than a name lookup every time it is true.
   */
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.route('**openstreetmap.org**', (r) => r.abort());
  const directions = async (slug) => {
    await p.goto(`${B}/places/${slug}/`, { waitUntil: 'domcontentloaded' });
    return p.getAttribute('a[href*="google.com/maps/dir"]', 'href');
  };

  const [area] = APPROX;
  const vague = await directions(area.slug);
  // The name is the English one on purpose — it is Google's index being asked.
  ok('an unverified place is routed to by name, not by its guessed pair',
    vague.includes(`destination=${encodeURIComponent(area.name)}`) && !/destination=[\d.]+,/.test(vague), vague);
  ok('and the page says the pin is approximate',
    (await p.locator('text=الدبوس على المنطقة تقريباً').count()) === 1);

  const exact = await directions('grand-mosque');
  ok('a verified place still routes to its coordinate', /destination=29\.\d+,4\d\.\d+/.test(exact), exact);
  ok('and says nothing about being approximate',
    (await p.locator('text=الدبوس على المنطقة تقريباً').count()) === 0);
  await ctx.close();
}

console.log('\n── no street picture is asked for twice, or for nothing ──');
{
  /**
   * The frame's shape depends on how wide the box is: the aspect cap is
   * tighter on a phone, and the pin nudge is budgeted in pixels. That width
   * used to be GUESSED at 720 and corrected by a ResizeObserver afterwards.
   *
   * On a desktop the guess was right and nothing showed. On a phone it was
   * wrong every time, and the correction was not free: the first frame was
   * built at the desktop aspect, its basemap fetched, and the whole thing was
   * then thrown away and fetched again, with a white flash between — on the
   * device nearly all of this site's traffic uses.
   */
  for (const [label, w, mobile] of [['a phone', 390, true], ['a desktop', 1200, false]]) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: 900 }, locale: 'ar-KW', serviceWorkers: 'block',
      ...(mobile ? { isMobile: true, hasTouch: true } : {}),
    });
    const p = await ctx.newPage();
    const asked = await serveTiles(p);
    await p.goto(B + SEARCH, { waitUntil: 'networkidle' });
    await p.waitForTimeout(900);
    if (mobile) {
      // 7 October: a phone's map is a bar until tapped, so a search costs the
      // basemap nothing at all — what follows is what the TAP then costs.
      ok(`a query on ${label} asks for no street picture until the bar is opened (${asked.length})`, asked.length === 0);
      await p.getByRole('button', { name: /اعرض الخريطة/ }).tap();
      await p.waitForTimeout(900);
    }
    const drawn = await p.evaluate((still) => eval(still)(document.querySelector('[data-map-frame]')).map((t) => `${t.z}/${t.x}/${t.y}`), STILL).catch(() => []);
    const got = asked.map((a) => a.url.match(/(\d+\/\d+\/\d+)\.png/)?.[1]);
    ok(`one query on ${label} asks for each picture once, and only for what it draws (${got.length} of ${drawn.length})`,
      got.length > 0 && new Set(got).size === got.length && got.every((u) => drawn.includes(u)), `${got.join(' ')} | ${drawn.join(' ')}`);
    await ctx.close();
  }
}

/** The squares of the world the first map is drawn from: a new view is new ones. */
const pictures = (p) => p.locator('[data-map-frame]').first().locator('[data-still-map] img')
  .evaluateAll((els) => els.map((e) => e.getAttribute('src').match(/\d+\/\d+\/\d+(?=\.png)/)?.[0]).join(' ')).catch(() => '');

console.log('\n── a crowded map: every place is on it, and nothing hides anything ──');
{
  /**
   * Places too close to draw as pins used to be one black disc with a number.
   * They are red dots now (map-marks.ts, 23 December), each on its own place,
   * and the pins with room say their names. What the discs taught is still
   * asked here: every result is drawn once, no pin's head is covered by
   * another, and what stands for a place stands ON it.
   *
   * The clock is pinned: the order of an answer, so who gets a pin first, moves
   * with Kuwait's hour.
   */
  const at = async (w) => {
    const phone = w < 1024;
    const ctx = await browser.newContext({
      viewport: { width: w, height: phone ? 844 : 900 }, locale: 'ar-KW',
      ...(phone ? { isMobile: true, hasTouch: true } : {}),
    });
    const p = await ctx.newPage();
    await p.clock.setFixedTime(new Date('2026-10-15T07:00:00Z')).catch(() => {});
    await p.route('**openstreetmap.org**', (r) => r.abort());
    await p.goto(`${B}/search/?q=${encodeURIComponent('مطعم')}`, { waitUntil: 'networkidle' }).catch(() => {});
    await wholeAnswer(p);
    if (phone) await p.getByRole('button', { name: /اعرض الخريطة/ }).tap({ timeout: 4000 }).catch(() => {});
    await p.locator('[data-map-frame] [data-still-map]').first().waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(400);
    return { ctx, p };
  };
  const read = (p) => p.evaluate(() => {
    const frame = document.querySelector('[data-map-frame]');
    const f = frame.getBoundingClientRect();
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left - f.left, y: r.top - f.top, w: r.width, h: r.height }; };
    const marks = [...frame.querySelectorAll('[data-mark]')];
    const results = [...new Set([...document.querySelectorAll('main a[href^="/places/"]')].filter((a) => !a.closest('[data-map-frame]')).map((a) => a.getAttribute('href').split('/')[2]))];
    return {
      results,
      marks: marks.map((m) => m.dataset.slug),
      heads: marks.filter((m) => m.dataset.mark === 'pin').map((m) => ({ slug: m.dataset.slug, ...box(m.querySelector('a')) })),
      dots: marks.filter((m) => m.dataset.mark === 'dot').length,
      names: marks.filter((m) => m.querySelector('[data-name]')).map((m) => ({ slug: m.dataset.slug, ...box(m.querySelector('[data-name]')) })),
      wide: frame.clientWidth, high: frame.clientHeight,
    };
  }).catch(() => null);
  const meet = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
  for (const w of [390, 1280]) {
    const { ctx, p } = await at(w);
    const m = await read(p);
    ok(`«مطعم» at ${w}: every result is on the map, once`, !!m && m.results.length > 10 && m.marks.length === m.results.length && new Set(m.marks).size === m.marks.length, m && `${m.marks.length} drawn, ${m.results.length} results`);
    ok(`«مطعم» at ${w}: …the crowded ones as dots`, !!m && m.dots > 0 && m.heads.length > 2, m && `${m.heads.length} pins, ${m.dots} dots`);
    ok(`«مطعم» at ${w}: the first answer is a pin`, !!m && m.heads.some((h) => h.slug === m.results[0]), m && `${m.results[0]}; ${m.heads.map((h) => h.slug).join(' ')}`);
    const hidden = (m?.heads ?? []).flatMap((a, i) => m.heads.slice(i + 1).filter((b) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2) < 32).map((b) => `${a.slug}/${b.slug}`));
    ok(`«مطعم» at ${w}: no pin's head is under another's`, !!m && hidden.length === 0, hidden.join(' '));
    const crossed = (m?.names ?? []).flatMap((n, i) => [
      ...m.heads.filter((h) => h.slug !== n.slug && meet(n, { x: h.x + 4, y: h.y + 4, w: h.w - 8, h: h.h - 8 })).map((h) => `${n.slug} over ${h.slug}`),
      ...m.names.slice(i + 1).filter((o) => meet(n, o)).map((o) => `${n.slug} over the name of ${o.slug}`),
      ...(n.x < 0 || n.x + n.w > m.wide || n.y + n.h > m.high ? [`${n.slug} out of the frame`] : []),
    ]);
    ok(`«مطعم» at ${w}: pins say their names, and no name is written over a pin, a name or the edge`, !!m && m.names.length > 1 && crossed.length === 0, m && `${m.names.length} names; ${crossed.join(', ')}`);
    await ctx.close();
  }
  {
    // A finger on a dot, and on a crowd of them.
    const { ctx, p } = await at(390);
    // Read again for the second finger: the first one moved who has the room.
    const spots = () => p.evaluate(() => {
      document.querySelector('[data-map-frame]').scrollIntoView({ block: 'center' });
      const f = document.querySelector('[data-map-frame]').getBoundingClientRect();
      const all = [...document.querySelectorAll('[data-map-frame] [data-mark]')].map((m) => ({ slug: m.dataset.slug, dot: m.dataset.mark === 'dot', x: f.left + 1 + parseFloat(m.style.left), y: f.top + 1 + parseFloat(m.style.top) }));
      const dots = all.filter((d) => d.dot);
      const near = (a) => dots.filter((b) => Math.hypot(a.x - b.x, a.y - b.y) <= 22);
      // On the dot, and clear of every pin (which answers a little past its own
      // edge) and of every name.
      const pins = [...document.querySelectorAll('[data-map-frame] [data-mark="pin"] a, [data-map-frame] [data-name]')].map((e) => ({ r: e.getBoundingClientRect(), name: e.hasAttribute('data-name') }));
      const free = (a) => pins.every(({ r, name }) => (name
        ? a.x < r.left - 1 || a.x > r.right + 1 || a.y < r.top - 1 || a.y > r.bottom + 1
        : Math.hypot(a.x - r.left - r.width / 2, a.y - r.top - r.height / 2) > r.width / 2 + 7 && !(a.x < r.left + r.width / 2 && a.x > r.left - 6 && a.y > r.top + 16 && a.y < r.bottom + 18)));
      return { lone: dots.find((d) => near(d).length <= 2 && free(d)) ?? null, crowd: dots.find((d) => near(d).length > 2 && free(d)) ?? null };
    });
    const spot = { lone: (await spots()).lone };
    if (spot.lone) {
      await p.touchscreen.tap(spot.lone.x, spot.lone.y);
      await p.waitForTimeout(300);
      const now = await p.locator(`[data-map-frame] [data-slug="${spot.lone.slug}"] a[aria-current="true"]`).count();
      ok('a finger on a dot makes it the pin being pointed at', now === 1 && p.url().includes('/search'), `${spot.lone.slug}: ${now}`);
    } else ok('a dot stands apart enough to be tapped', false, JSON.stringify(spot));
    spot.crowd = (await spots()).crowd;
    if (spot.crowd) {
      const before = await pictures(p);
      await p.touchscreen.tap(spot.crowd.x, spot.crowd.y);
      await p.waitForTimeout(500);
      const after = await pictures(p);
      ok('a finger on a crowd brings the map closer instead of choosing for you', !!before && before !== after && (await p.getByRole('button', { name: 'شوف الكل' }).count()) === 1, JSON.stringify([spot.crowd, before === after, p.url().slice(-40)]));
    } else ok('three dots or more stand together somewhere', false, JSON.stringify(spot));
    await ctx.close();
  }
}

/** The view the first map draws, the steps in the history, and the address. */
const streets = async (p) => ({
  pins: await pictures(p),
  steps: await p.evaluate(() => history.length),
  at: await p.evaluate(() => decodeURIComponent(location.pathname + location.search)),
});

await section('the streets are not a step in the browser\'s history', async () => {
  /**
   * The one frame, sent to a new area, was a page visited: Back moved the streets
   * under the pins and nothing else, and × on a place opened over the list went
   * back through the areas its map had shown and left the place on the screen.
   */
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    await serveTiles(p);
    await p.goto(B + '/', { waitUntil: 'networkidle' });
    await p.waitForTimeout(500);
    const home = await streets(p);
    ok('(the streets are drawn)', !!home.pins, JSON.stringify(home));
    // Pressed with nothing pointed at first, as a finger does: a mouse on a crowd
    // has lit one of it, and its click opens that one.
    await p.evaluate(() => {
      const frame = document.querySelector('[data-map-frame]');
      const f = frame.getBoundingClientRect();
      const dots = [...frame.querySelectorAll('[data-mark="dot"]')].map((m) => ({ clientX: f.left + 1 + parseFloat(m.style.left), clientY: f.top + 1 + parseFloat(m.style.top) }));
      const near = (a) => dots.filter((b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) < 20).length;
      frame.dispatchEvent(new MouseEvent('click', { bubbles: true, ...dots.sort((a, b) => near(b) - near(a))[0] }));
    });
    await p.waitForTimeout(700);
    const closer = await streets(p);
    if (closer.pins === home.pins) ok('a crowd pressed is another area', false, JSON.stringify(closer));
    ok('an area brought closer is no step', closer.steps === home.steps && closer.pins !== home.pins, JSON.stringify({ home, closer }));

    await p.goto(B + '/', { waitUntil: 'networkidle' });
    const box = p.locator('input[type=search]');
    await box.click();
    await box.pressSequentially('قهوة', { delay: 40 });
    await p.waitForFunction(() => location.pathname.startsWith('/search'), null, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(900);
    const asked = await streets(p);
    await p.evaluate(() => history.back());
    await p.waitForTimeout(900);
    const back = await streets(p);
    ok('Back undoes the question, and the streets go back with it', asked.at.startsWith('/search') && back.at === '/' && back.pins === home.pins && back.pins !== asked.pins, JSON.stringify({ home, asked, back }));
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    await serveTiles(p);
    await p.goto(B + '/', { waitUntil: 'networkidle' });
    await p.locator('[data-list] a[href^="/places/marina-mall"]:not([data-share])').first().tap();
    const SHEET = '[data-place-sheet]';
    await p.waitForSelector(`${SHEET} [data-map-frame]`);
    await p.locator(`${SHEET} [data-map-frame]`).evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await p.waitForTimeout(800);
    const before = await streets(p);
    await p.setViewportSize({ width: 844, height: 390 });
    await p.waitForTimeout(700);
    const turned = await streets(p);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(700);
    const after = await streets(p);
    ok('a phone turned round and back adds no step', turned.pins !== before.pins && after.steps === before.steps, JSON.stringify({ before, turned, after }));
    await p.locator(`${SHEET} button[aria-label="سكّر"]`).tap();
    const shut = await p.waitForSelector(SHEET, { state: 'detached', timeout: 3000 }).then(() => true, () => false);
    ok('and × still closes the place', shut && (await p.evaluate(() => location.pathname)) === '/', await p.evaluate(() => location.pathname));
    await ctx.close();
  }
  {
    // The map a shop owner points on: every press of + and − is another area.
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    await serveTiles(p);
    await p.goto(B + '/add/', { waitUntil: 'networkidle' });
    const frame = p.locator('[data-map-frame]');
    await frame.scrollIntoViewIfNeeded();
    await p.waitForTimeout(500);
    const now = async () => ({ area: await pictures(p), steps: await p.evaluate(() => history.length) });
    const before = await now();
    for (const name of ['تكبير', 'تكبير', 'تصغير']) {
      await p.getByRole('button', { name, exact: true }).click();
      await p.waitForTimeout(350);
    }
    const after = await now();
    ok('nor does the map a shop owner points on, as it comes closer', !!before.area && after.area !== before.area && after.steps === before.steps, JSON.stringify({ before, after }));
    // Two buttons there ask where the owner is standing. Refused, both did nothing.
    await p.evaluate(() => (navigator.geolocation.getCurrentPosition = (_, no) => no({ code: 1 })));
    const said = [];
    for (const name of ['خذها من موقعي', 'موقعي']) {
      await p.getByRole('button', { name, exact: true }).click();
      await p.waitForTimeout(250);
      said.push(await p.locator('p[role="alert"]', { hasText: 'إذن الموقع' }).count());
    }
    ok('and a refused location is said, whichever button asked', said.join(' ') === '1 2', said.join(' '));
    await ctx.close();
  }
});

await section('a mouse that rests on a dot lights one place, and its click opens that one', async () => {
  // Lit, the dot is a pin whose head stands 30px over the mouse, which then meant
  // its neighbour: the lit place changed at every pixel, and a click zoomed, did
  // nothing, or opened another place.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  await p.route(/openstreetmap\.org/, (r) => r.abort());
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  await p.waitForTimeout(400);
  const lit = () => p.evaluate(() => document.querySelector('[data-map-frame] [data-on]')?.dataset.slug ?? null);
  const dots = await p.evaluate(() => {
    const f = document.querySelector('[data-map-frame]').getBoundingClientRect();
    return [...document.querySelectorAll('[data-map-frame] [data-mark="dot"]')].map((m) => [f.left + 1 + parseFloat(m.style.left), f.top + 1 + parseFloat(m.style.top)]).slice(0, 12);
  });
  const hops = [];
  for (const [x, y] of dots) {
    await p.mouse.move(640, 40);
    await p.mouse.move(x, y);
    const first = await lit();
    const seen = new Set();
    for (let i = 0; i < 5; i++) {
      await p.mouse.move(x + (i % 2 ? 0 : 1), y);
      seen.add(await lit());
    }
    if (!first || seen.size !== 1 || !seen.has(first)) hops.push(`${first}: ${[...seen].join(' ')}`);
  }
  ok(`${dots.length} dots, and it stays on each`, dots.length > 8 && hops.length === 0, hops.slice(0, 4).join(' | '));
  const [x, y] = dots[0];
  await p.mouse.move(640, 40);
  await p.mouse.move(x, y);
  const one = await lit();
  await p.mouse.down();
  await p.mouse.up();
  await p.waitForTimeout(600);
  ok('the click opens the lit one', !!one && (await p.evaluate(() => location.pathname)) === `/places/${one}/`, `${one}: ${await p.evaluate(() => location.pathname)}`);
  await ctx.close();
});

await section('the still map speaks of places, and leads to our own', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  await p.route(/openstreetmap\.org/, (r) => r.abort());
  const MAP = 'section[aria-labelledby="search-map-heading"]';
  const read = async (path) => {
    await p.goto(B + path, { waitUntil: 'networkidle' });
    await p.waitForSelector(`${MAP} [data-still-map]`, { state: 'attached' });
    return p.evaluate((sel) => {
      const m = document.querySelector(sel);
      // On the one screen the list's map opens in place (a button, «حرّك الخريطة»);
      // an answer's map is a link to the app's own map, «كبّر الخريطة».
      const big = [...m.querySelectorAll('a')].find((a) => a.textContent.includes('كبّر الخريطة'));
      const move = [...m.querySelectorAll('button')].some((b) => b.textContent.includes('حرّك الخريطة'));
      return { big: big ? decodeURIComponent(big.getAttribute('href')) : null, move, away: m.querySelectorAll('a[href^="http"]:not([href$="/copyright"])').length };
    }, MAP);
  };
  const home = await read('/');
  ok('beside the whole list: the app\'s own map, in place or by link, and no other site', (home.big === '/map/' || home.move) && home.away === 0, JSON.stringify(home));
  const asked = await read('/search/?q=' + encodeURIComponent('قهوة'));
  ok('beside an answer: the same question on it', asked.big === '/map/?q=قهوة', JSON.stringify(asked));
  await p.locator(`${MAP} a`, { hasText: 'كبّر الخريطة' }).click();
  await p.waitForSelector('[data-map-view] [data-card]', { state: 'attached' });
  ok('and it opens there, in the app', (await p.evaluate(() => decodeURIComponent(location.pathname + location.search))) === '/map/?q=قهوة');
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  await p.locator(MAP).getByRole('button', { name: /حرّك الخريطة/ }).click();
  await p.locator(`${MAP} .leaflet-container`).waitFor();
  const label = await p.locator(`${MAP} .leaflet-container`).getAttribute('aria-label');
  ok('the one that moves counts places too', /خريطة [٠-٩]+ مكان/.test(label ?? ''), label);
  // A shortlist is on no other map of ours.
  await p.goto(B + '/pick/?p=kuwait-towers,souq-al-mubarakiya,marina-beach&when=tomorrow', { waitUntil: 'networkidle' });
  ok('/pick offers no map its places are not on', (await p.locator('a', { hasText: 'كبّر الخريطة' }).count()) === 0);
  await ctx.close();
});

await section('a name on the map keeps the feet of its letters', async () => {
  // The bowls of ج ح خ ع end under their line, and the box that keeps a name to
  // two lines ended above them: 22 of 46 names were cut flat, by up to 2px.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.route(/openstreetmap\.org/, (r) => r.abort());
  await p.goto(B + '/map/', { waitUntil: 'networkidle' });
  await p.waitForSelector('[data-map-view] [data-name]', { state: 'attached', timeout: 8000 });
  await p.evaluate(() => document.fonts.ready);
  const cut = await p.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d');
    return [...document.querySelectorAll('[data-map-view] [data-name] > span')].map((s) => {
      const c = getComputedStyle(s);
      pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      // A box of no height sits on the last line's own baseline.
      const mark = Object.assign(document.createElement('i'), { style: 'display:inline-block' });
      s.append(mark);
      const line = mark.getBoundingClientRect().bottom;
      mark.remove();
      const box = s.getBoundingClientRect();
      const k = box.height / s.offsetHeight || 1;
      return { name: s.textContent, over: pen.measureText(s.textContent).actualBoundingBoxDescent - (box.bottom - line) / k, lines: Math.round(s.scrollHeight / 13), tall: s.offsetHeight };
    });
  });
  const flat = cut.filter((c) => c.over > 0.6);
  ok(`none of ${cut.length} is cut at the foot`, cut.length > 5 && flat.length === 0, flat.map((c) => `${c.name} by ${c.over.toFixed(1)}px`).join(', '));
  ok('and none shows the top of a third line', cut.every((c) => c.lines <= 2), cut.filter((c) => c.lines > 2).map((c) => c.name).join(', '));
  await ctx.close();
});

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
await browser.close();
if (fails.length) { console.log('FAILED: ' + fails.join(' | ')); process.exit(1); }
