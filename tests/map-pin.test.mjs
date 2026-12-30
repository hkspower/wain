import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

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
import { makeCheck } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
// Reads that come AFTER a tap which may have navigated. Once the page has
// left /search the pin no longer exists, a bare getAttribute waits its full 30s
// and throws, and the uncaught throw ends the process — so one red here used
// to cancel every section after it, including the ones written to explain it.
// Short and soft: a missing pin reads as null, the assertion reports it, and
// the run goes on.
const attr = (loc, name) => loc.getAttribute(name, { timeout: 2000 }).catch(() => null);
const text = (loc) => loc.textContent({ timeout: 2000 }).catch(() => null);

const SEARCH = '/search/?q=' + encodeURIComponent('قهوة');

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
  await pin.click();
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
    await pin.click();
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
  await pin.hover();
  await p.waitForTimeout(150);
  await pin.click();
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
  await pin.tap();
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

console.log('\n── every pin is the one Wain blue ──');
{
  // This asked for MORE than one colour until 22 December, when each category
  // had its own. The owner had the colours removed («remove rainbow colors»),
  // so a mixed result set shows one now, and its picture says the kind.
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.goto(B + '/search/?q=' + encodeURIComponent('الكويت'), { waitUntil: 'networkidle' });
  const map = p.locator('section[aria-labelledby="search-map-heading"]');
  await map.waitFor({ timeout: 8000 });
  const all = await map.locator('a[href^="/places/"]').evaluateAll(
    (els) => els.map((e) => getComputedStyle(e).backgroundColor)
  );
  const colours = [...new Set(all)];
  ok('a mixed result set shows one pin colour', all.length > 2 && colours.length === 1, `${all.length} pins: ${colours.join(' | ')}`);
  ok('and it is not transparent',
    !colours.some((c) => /rgba\(0, 0, 0, 0\)/.test(c)), colours.join(' | '));
  await ctx.close();
}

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
  const geom = await map.evaluate((section) => {
    const box = section.querySelector('[data-map-frame]');
    const br = box.getBoundingClientRect();
    // An approximate pin has no tip — it is a round head CENTRED on the
    // area, and is measured on its own below.
    return [...box.children]
      .filter((c) => c.style.left && c.style.top && c.querySelector('a') && !c.hasAttribute('data-approx'))
      .slice(0, 6)
      .map((pin) => {
        const wantedY = br.top + (parseFloat(pin.style.top) / 100) * br.height;
        const wantedX = br.left + (parseFloat(pin.style.left) / 100) * br.width;
        const a = pin.querySelector('a');
        const nose = a.querySelector('span[aria-hidden]');
        const nr = nose.getBoundingClientRect();
        const ar = a.getBoundingClientRect();
        return {
          dy: +(nr.bottom - wantedY).toFixed(2),
          dx: +((nr.left + nr.right) / 2 - wantedX).toFixed(2),
          headAbove: +(wantedY - ar.top).toFixed(1),
        };
      });
  });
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
  // standing above it. «قهوة» returns one (المباركية's tea houses).
  const approx = await map.evaluate((section) => {
    const box = section.querySelector('[data-map-frame]');
    const br = box.getBoundingClientRect();
    return [...box.querySelectorAll(':scope > [data-approx]')].map((pin) => {
      const a = pin.querySelector('a');
      const ar = a.getBoundingClientRect();
      return {
        tip: !!a.querySelector(':scope > span[aria-hidden]:not([class*="ping"])'),
        dy: +((ar.top + ar.bottom) / 2 - (br.top + (parseFloat(pin.style.top) / 100) * br.height)).toFixed(2),
      };
    });
  });
  ok('an approximate pin is drawn on the page', approx.length > 0, `${approx.length}`);
  ok('it has no tip, and its head is centred on the area',
    approx.length > 0 && approx.every((g) => !g.tip && Math.abs(g.dy) <= 1.5), JSON.stringify(approx));
  await ctx.close();
}

console.log('\n── the frame on screen is the frame the bbox was built for ──');
{
  /**
   * The invariant the whole map rests on, checked where it actually matters.
   *
   * map-frame.test.mjs proves fitFrame RETURNS a bbox matching its aspect. It
   * cannot see whether the aspect then survives to the screen: the shape is
   * applied as an inline `aspect-ratio`, and any container that constrains
   * height — a max-height, a flex parent, an image beside it — would leave the
   * bbox and the box disagreeing. The embed fits the bbox to whatever box it
   * is given, so a disagreement of even a few percent slides every overlaid
   * pin off its place, silently and plausibly.
   *
   * So this measures the rendered rectangle against the bbox in the URL, on
   * real pages at both widths.
   */
  const rad = (d) => (d * Math.PI) / 180;
  const mercY = (l) => Math.log(Math.tan(Math.PI / 4 + rad(l) / 2));
  const probe = () =>
    [...document.querySelectorAll('[data-map-frame]')].map((box) => {
      const r = box.getBoundingClientRect();
      const ifr = box.querySelector('iframe');
      const pins = [...box.children].filter((c) => c.style.left && c.style.top);
      return {
        rendered: r.height > 0 ? r.width / r.height : null,
        bbox: ifr ? new URL(ifr.src).searchParams.get('bbox') : null,
        outside: pins.filter((c) => {
          const x = parseFloat(c.style.left), y = parseFloat(c.style.top);
          return x < 0 || x > 100 || y < 0 || y > 100;
        }).length,
        pins: pins.length,
      };
    });

  // A place page and a search page, on a phone and a desktop — the four shapes
  // the frame is actually asked to take.
  let worst = 0, where = null, checked = 0, invalid = [], escaped = 0;
  for (const touch of [true, false]) {
    const ctx = await browser.newContext(
      touch
        ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' }
        : { viewport: { width: 1200, height: 900 }, locale: 'ar-KW' }
    );
    const p = await ctx.newPage();
    for (const url of ['/places/kuwait-towers/', '/places/khiran/', SEARCH]) {
      await p.goto(B + url, { waitUntil: 'networkidle' });
      for (const f of await p.evaluate(probe)) {
        if (!f.bbox) continue;
        checked++;
        escaped += f.outside;
        const [W, S, E, N] = f.bbox.split(',').map(Number);
        if (![W, S, E, N].every(Number.isFinite) || W < -180 || E > 180 || S < -90 || N > 90)
          invalid.push(`${url}: ${f.bbox}`);
        const err = Math.abs(f.rendered - (rad(E) - rad(W)) / (mercY(N) - mercY(S))) / f.rendered;
        if (err > worst) { worst = err; where = `${url} @${touch ? 390 : 1200}px`; }
      }
    }
    await ctx.close();
  }
  ok(`the rendered frame matches its bbox on all ${checked} maps (worst ${(worst * 100).toFixed(3)}%)`,
    worst < 0.01, `${(worst * 100).toFixed(3)}% at ${where}`);
  ok('every bbox is a real place on Earth', invalid.length === 0, invalid.join('; '));
  ok('and no pin is drawn outside its frame', escaped === 0, `${escaped} escaped`);
}

console.log('\n── every pin is on its place, on a map that zooms in whole steps ──');
{
  /**
   * Our pins are drawn over a page of OpenStreetMap's, and whether they are on
   * their places depends on how that page reads the area it is asked for. It
   * cannot be opened from where these run, so this stands in for it: a Leaflet
   * map with nothing set, which zooms in whole steps, given the bbox — and once
   * more free to stop between steps, because nobody here has seen which it is.
   *
   * The pins were placed as if it fitted the area exactly. On this stand-in
   * «قهوة» had one 27px from its place on a phone and 85 on a computer, which is
   * 900m and 2.8km (22 December).
   */
  const at = (f) => readFileSync(new URL(`../node_modules/leaflet/dist/${f}`, import.meta.url), 'utf8');
  const [leaflet, sheet] = [at('leaflet.js'), at('leaflet.css')];
  const standIn = (snap) => `<!doctype html><style>${sheet} html,body,#map{margin:0;height:100%}</style><div id="map"></div>
    <script>${leaflet}</script><script>
      const [w, s, e, n] = new URLSearchParams(location.search).get('bbox').split(',').map(Number);
      const map = L.map('map', { zoomSnap: ${snap} });
      map.fitBounds([[s, w], [n, e]], { animate: false });
      window.placeAt = (p) => map.latLngToContainerPoint([p.lat, p.lng]);
    </script>`;
  const PAGES = [SEARCH, '/search/?q=' + encodeURIComponent('بحر'), '/pick/?p=kuwait-towers,marina-mall,souq-al-mubarakiya', '/places/liberation-tower/', '/places/mais-alghanim/'];
  for (const [snap, how, most] of [[1, 'in whole steps', 4], [0, 'to any scale', 7]]) {
    const off = [];
    let pins = 0;
    for (const width of [390, 1280]) {
      const phone = width < 600;
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ar-KW', serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const p = await ctx.newPage();
      await p.route('**/export/embed.html**', (r) => r.fulfill({ contentType: 'text/html', body: standIn(snap) }));
      const rows = new Map((await (await p.request.get(`${B}/data/places.json`)).json()).map((r) => [r.slug, r]));
      for (const url of PAGES) {
        await p.goto(B + url, { waitUntil: 'load' });
        if (phone) await p.getByRole('button', { name: /اعرض الخريطة/ }).tap({ timeout: 1500 }).catch(() => {});
        const embed = p.locator('[data-map-frame] iframe').first();
        await embed.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
        const map = await (await embed.elementHandle({ timeout: 3000 }).catch(() => null))?.contentFrame();
        if (!(await map?.waitForFunction(() => window.placeAt, null, { timeout: 5000 }).then(() => true, () => false))) { off.push(`${url} @${width}: no map`); continue; }
        const drawn = await p.evaluate(() => {
          const f = document.querySelector('[data-map-frame]');
          return [...f.querySelectorAll('a[href^="/places/"]')].map((a) => {
            let n = a;
            while (n !== f && !n.style.left) n = n.parentElement;
            return { slug: a.getAttribute('href').split('/')[2], x: (parseFloat(n.style.left) / 100) * f.clientWidth, y: (parseFloat(n.style.top) / 100) * f.clientHeight };
          });
        });
        for (const d of drawn) {
          const t = await map.evaluate((r) => window.placeAt(r), rows.get(d.slug));
          pins++;
          const by = Math.hypot(d.x - t.x, d.y - t.y);
          if (by > most) off.push(`${d.slug} ${by.toFixed(0)}px off, ${decodeURIComponent(url)} @${width}`);
        }
      }
      await ctx.close();
    }
    ok(`a map that zooms ${how}: ${pins} pins, each within ${most}px of its place`, pins > 20 && off.length === 0, `${off.length}: ${off.slice(0, 6).join('; ')}`);
  }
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
  const probe = () => {
    const out = [];
    for (const frame of document.querySelectorAll('[data-map-frame]')) {
      const fr = frame.getBoundingClientRect();
      for (const pin of [...frame.children].filter((c) => c.style.left && c.style.top)) {
        const body = pin.querySelector('a') || pin.querySelector('span.relative');
        if (!body) continue;
        const r = body.getBoundingClientRect();
        out.push({
          name: (body.getAttribute('aria-label') || pin.textContent || '').trim().slice(0, 24),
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
      for (const x of await p.evaluate(probe)) {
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
   * right area, not the right building», in its own words; sixteen of 52 on
   * 1 October, and this said «eight of forty-four» long after it stopped being —
   * and the flag was read by nothing in the app. Their pin was drawn with the
   * confidence of a surveyed one and «الاتجاهات» handed a driver the raw pair,
   * which is the one place the difference costs somebody a wrong turn.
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

  const vague = await directions('al-salam-palace');
  // The name is the English one on purpose — it is Google's index being asked.
  ok('an unverified place is routed to by name, not by its guessed pair',
    /destination=Al%20Salam%20Palace/.test(vague) && !/destination=[\d.]+,/.test(vague), vague);
  ok('and the page says the pin is approximate',
    (await p.locator('text=الدبوس على المنطقة تقريباً').count()) === 1);

  const exact = await directions('grand-mosque');
  ok('a verified place still routes to its coordinate', /destination=29\.\d+,4\d\.\d+/.test(exact), exact);
  ok('and says nothing about being approximate',
    (await p.locator('text=الدبوس على المنطقة تقريباً').count()) === 0);
  await ctx.close();
}

console.log('\n── the basemap is fetched once, not twice ──');
{
  /**
   * The frame's shape depends on how wide the box is: the aspect cap is
   * tighter on a phone, and the pin nudge is budgeted in pixels. That width
   * used to be GUESSED at 720 and corrected by a ResizeObserver afterwards.
   *
   * On a desktop the guess was right and nothing showed. On a phone it was
   * wrong every time, and the correction was not free: the first frame was
   * built at the desktop aspect, the basemap iframe fetched that bbox from
   * openstreetmap.org, and the whole thing was then thrown away and fetched
   * again. Two cross-origin round trips, two frame heights, and a white flash
   * — on the device nearly all of this site's traffic uses.
   */
  for (const [label, w, mobile] of [['a phone', 390, true], ['a desktop', 1200, false]]) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: 900 }, locale: 'ar-KW',
      ...(mobile ? { isMobile: true, hasTouch: true } : {}),
    });
    const p = await ctx.newPage();
    const bboxes = [];
    await p.route('**openstreetmap.org**', (r) => {
      bboxes.push(new URL(r.request().url()).searchParams.get('bbox'));
      r.abort();
    });
    await p.goto(B + SEARCH, { waitUntil: 'networkidle' });
    await p.waitForTimeout(900);
    if (mobile) {
      // 7 October: a phone's map is a bar until tapped, so a search costs the
      // basemap nothing at all — the once below is what the TAP then costs.
      ok(`a query on ${label} fetches no basemap until the bar is opened (${bboxes.length})`, bboxes.length === 0);
      await p.getByRole('button', { name: /اعرض الخريطة/ }).tap();
      await p.waitForTimeout(900);
    }
    ok(`one query on ${label} fetches the basemap once (${bboxes.length})`,
      bboxes.length === 1, bboxes.join('\n      '));
    await ctx.close();
  }
}

console.log('\n── grouped where the heads meet, drawn where the places are ──');
{
  /**
   * Places are grouped where their HEADS would cover each other as well as
   * where their points are close (map-frame's `clusterPoints`). The first
   * version grouped by heads alone, by lifting every surveyed point 23.8px
   * before the grid: groups the points had always made came apart — «مطعم» at
   * 390 dropped مجمع الصالحية out of its bubble and half under the top result
   * — and every bubble was drawn at its members' heads, 12–24px north of the
   * places it holds, on 40 of 48 /search maps (15 October).
   *
   * The clock is pinned: the order of an answer, so which pin is on top and
   * kept apart, moves with Kuwait's hour.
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
    if (phone) await p.getByRole('button', { name: /اعرض الخريطة/ }).tap({ timeout: 4000 }).catch(() => {});
    await p.locator('[data-map-frame] iframe').first().waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(400);
    return { ctx, p };
  };
  // Where each result's point is, from the frame's own bbox (the embed's) and
  // the export's own rows; then the bubbles' centres, weighted by how many
  // each holds, against the points of the places no pin draws. Equal when
  // every bubble stands at its members' points, whichever places they are.
  const weigh = (p) => p.evaluate(async () => {
    const frame = document.querySelector('[data-map-frame]');
    const src = frame?.querySelector('iframe')?.src;
    if (!src) return null;
    const rows = new Map((await (await fetch('/data/places.json')).json()).map((r) => [r.slug, r]));
    const [, south, , north] = new URL(src).searchParams.get('bbox').split(',').map(Number);
    const rad = (d) => (d * Math.PI) / 180;
    const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2));
    const box = frame.getBoundingClientRect();
    const top = box.top + frame.clientTop;
    // The embed is asked for 0.985 of the frame (map-frame's ASK), about its middle.
    const middle = (merc(north) + merc(south)) / 2, tall = (merc(north) - merc(south)) / 0.985;
    const pointY = (slug) => top + (0.5 + (middle - merc(rows.get(slug).lat)) / tall) * frame.clientHeight;
    const drawn = new Set([...frame.querySelectorAll('a[href^="/places/"]')].map((a) => a.getAttribute('href').split('/')[2]));
    const results = [...new Set([...document.querySelectorAll('main a[href^="/places/"]')]
      .filter((a) => !a.closest('[data-map-frame]')).map((a) => a.getAttribute('href').split('/')[2]))];
    const held = results.filter((s) => !drawn.has(s));
    const bubbles = [...frame.querySelectorAll('button[data-count]')].map((b) => {
      const r = b.getBoundingClientRect();
      return { n: Number(b.dataset.count), y: r.top + r.height / 2 };
    });
    const n = bubbles.reduce((s, b) => s + b.n, 0);
    return {
      bubbles: bubbles.length, held: held.length, n,
      dy: n ? (bubbles.reduce((s, b) => s + b.n * b.y, 0) - held.reduce((s, x) => s + pointY(x), 0)) / n : 0,
    };
  }).catch(() => null);
  for (const w of [390, 1280]) {
    const { ctx, p } = await at(w);
    const m = await weigh(p);
    ok(`«مطعم» at ${w}: the bubbles hold the places no pin draws`, !!m && m.bubbles > 0 && m.n === m.held, JSON.stringify(m));
    ok(`«مطعم» at ${w}: …and stand where those places are, not 24px north of them`, !!m && Math.abs(m.dy) < 1, JSON.stringify(m));
    await ctx.close();
  }
  {
    // How much of each pin's head another marker on the map covers, sampled
    // with elementFromPoint after scrolling it into view. Points the frame
    // clips, or that land on anything that is not the map, count neither way.
    const { ctx, p } = await at(390);
    const covered = await p.evaluate(() => {
      const frame = document.querySelector('[data-map-frame]');
      const out = [];
      for (const pin of frame?.querySelectorAll('a[href^="/places/"]') ?? []) {
        pin.scrollIntoView({ block: 'center' });
        const r = pin.getBoundingClientRect();
        const R = r.width / 2;
        let all = 0, under = 0;
        for (let dx = -R + 1; dx < R; dx += 2)
          for (let dy = -R + 1; dy < R; dy += 2) {
            if (dx * dx + dy * dy > (R - 1) * (R - 1)) continue;
            all++;
            const hit = document.elementFromPoint(r.left + R + dx, r.top + R + dy);
            if (hit && frame.contains(hit) && !pin.contains(hit) && hit.closest('a[href^="/places/"], button[data-count]')) under++;
          }
        out.push({ slug: pin.getAttribute('href').split('/')[2], pct: all ? Math.round((under / all) * 100) : 0 });
      }
      return out;
    }).catch(() => null);
    const worst = (covered ?? []).filter((c) => c.pct > 25);
    ok('«مطعم» at 390: a pin per result that is not in a bubble', (covered?.length ?? 0) > 0, JSON.stringify(covered));
    ok('«مطعم» at 390: no pin is more than a quarter hidden by another, the top result included', !!covered && worst.length === 0, JSON.stringify(worst));
    await ctx.close();
  }
}

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
await browser.close();
if (fails.length) { console.log('FAILED: ' + fails.join(' | ')); process.exit(1); }
