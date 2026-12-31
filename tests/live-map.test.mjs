import { chromium } from 'playwright';

/**
 * The map you can move, and the map you get for free.
 *
 * A map in a page of this site is a fixed OpenStreetMap embed with our own pins
 * projected on top. `LiveMap` upgrades that on request: Leaflet takes over the
 * view and the pins are re-projected as it moves. The upgrade is opt-in and
 * costs 42.4K, so the two things worth proving are that it does not arrive
 * until somebody asks, and that once it does, the pins still belong to the
 * ground underneath them.
 *
 * TILES DO NOT LOAD HERE. `tile.openstreetmap.org` is refused by the sandbox
 * gateway, the same block the static embed already sits behind, so nothing in
 * this file can say the map LOOKS right. Leaflet itself is bundled, so
 * everything below — the panes, the projection, the pins following a pan — is
 * real and measured. What is not measured is a painted tile, and no assertion
 * here pretends otherwise.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck, makeSection } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

const SEARCH = '/search/?q=' + encodeURIComponent('قهوة');
const MAP = 'section[aria-labelledby="search-map-heading"]';

async function open(path = SEARCH, selector = MAP) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  const errors = [];
  const asked = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // Every script the page fetches, so «did Leaflet arrive?» is answered by the
  // network rather than by whether something on screen looks different.
  p.on('request', (r) => { if (r.resourceType() === 'script') asked.push(r.url()); });
  await p.goto(B + path, { waitUntil: 'networkidle' });
  const map = p.locator(selector);
  await map.waitFor({ timeout: 8000 });
  return { ctx, p, map, errors, asked };
}

/** The chunk carrying Leaflet has a content-hashed name, so ask by weight. */
const leafletish = (urls) => urls.filter((u) => /_next\/static\/chunks\/[a-f0-9]{8}\./.test(u));

console.log('\n── nobody pays for a map they did not ask to move ──');
{
  const { ctx, p, map, errors, asked } = await open();
  ok('the still basemap is street pictures, and nothing is framed',
    (await map.locator('[data-still-map] img').count()) > 0 && (await map.locator('iframe').count()) === 0);
  ok('and Leaflet has not been fetched',
    (await p.locator('.leaflet-container').count()) === 0 && leafletish(asked).length === 0,
    leafletish(asked).join(' '));
  ok('the offer to move it is there', await map.getByRole('button', { name: /حرّك الخريطة/ }).isVisible());
  // The still pictures' connection is warmed; the live map's is not until it is reached for.
  const warm = await p.locator('link[rel="preconnect"]').evaluateAll((els) =>
    els.filter((e) => e.href.includes('tile.')).map((e) => e.crossOrigin));
  ok('and the tile host is warmed for the still pictures only', warm.length === 1 && warm[0] === 'anonymous', JSON.stringify(warm));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  void p;
  await ctx.close();
}

/**
 * The approach pays for the tap.
 *
 * Measured on the built export at 390px, ×6 CPU, clock from the click: with
 * no warning at all the map is up at ~330ms, and with the 80ms a finger gives
 * between touching and letting go it is up at ~150. Most of that is not the
 * download — it is Leaflet parsing, which `import()` does before it resolves,
 * so priming the module moves the parse and not merely the bytes.
 *
 * What is asserted here is that the work STARTS on approach, which is the
 * mechanism. The saving itself is a stopwatch reading and would be a flaky
 * assertion on a shared runner.
 */
console.log('\n── but reaching for it starts the work the tap would ──');
{
  const { ctx, p, map, errors, asked } = await open();
  const btn = map.getByRole('button', { name: /حرّك الخريطة/ });
  await btn.scrollIntoViewIfNeeded();

  // A real pointer arriving, so the component's own handlers do the work —
  // calling the hook's warm() directly would prove the hook and not the wiring.
  const box = await btn.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.waitForTimeout(600);

  ok('a pointer on the button fetches Leaflet, before any click',
    leafletish(asked).length > 0, 'nothing was fetched on approach');
  ok('and the map has NOT been mounted by merely being approached',
    (await p.locator('.leaflet-container').count()) === 0);
  // Tiles are plain <img>, a no-CORS request: a preconnect carrying
  // `crossorigin` warms a pool entry the image cannot use. See warmTiles.
  // Read as a list rather than asked of `.first()`: an evaluate on a locator
  // that matches nothing THROWS, and an uncaught throw in a file like this
  // takes the process with it — so one red assertion would silently cancel
  // every section after it. That is the coverage hole CLAUDE.md records under
  // the shouq-flow correction, met here while proving this very test can fail.
  const pre = await p.locator('link[rel="preconnect"]').evaluateAll((els) =>
    els.filter((e) => e.href.includes('tile.')).map((e) => e.crossOrigin)
  );
  ok('the tile host is preconnected for the live map now', pre.length === 2, JSON.stringify(pre));
  ok('without crossorigin, or the warmed connection is the wrong one',
    pre.filter((c) => c === null).length === 1, JSON.stringify(pre));

  // The offer must still work after being warmed — an idempotent warm that
  // left `loading` set would disable the button it was meant to speed up.
  await btn.click();
  await p.locator('.leaflet-container').waitFor({ timeout: 15000 });
  ok('and the tap still opens the map after all that',
    (await map.locator('[data-still-map]').count()) === 0);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

console.log('\n── tapping it swaps the frame for a real map ──');
{
  const { ctx, p, map, errors } = await open();
  // Every place: the pins, and the dots of those without room for one.
  const before = await map.locator('[data-mark]').count();

  await map.getByRole('button', { name: /حرّك الخريطة/ }).click();
  await p.locator('.leaflet-container').waitFor({ timeout: 15000 });

  ok('the still basemap is gone', (await map.locator('[data-still-map]').count()) === 0);
  ok('every place came across', (await map.locator('[data-mark]').count()) === before,
    `${before} before`);
  ok('zoom is offered in the site\'s own controls',
    (await map.getByRole('button', { name: 'تكبير الخريطة' }).count()) === 1 &&
    (await map.getByRole('button', { name: 'تصغير الخريطة' }).count()) === 1);
  ok('the credit for the data is on the map itself',
    (await map.getByText(/OpenStreetMap/).count()) > 0);
  // Leaflet's own is English, in a Latin-first corner box, on an RTL page.
  ok('and it is ours, not Leaflet\'s own control',
    (await map.locator('.leaflet-control-attribution').count()) === 0);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

console.log('\n── the pins belong to the ground, not to the frame ──');
{
  const { ctx, p, map, errors } = await open();
  await map.getByRole('button', { name: /حرّك الخريطة/ }).click();
  await p.locator('.leaflet-container').waitFor({ timeout: 15000 });
  await p.waitForTimeout(500);

  const pin = map.locator('a[href^="/places/"]').first();
  const at = async () => {
    const b = await pin.boundingBox();
    return b ? { x: Math.round(b.x), y: Math.round(b.y) } : null;
  };

  const start = await at();
  ok('a pin has a position to begin with', start !== null, JSON.stringify(start));

  // This is the assertion the whole component exists for. The static embed
  // could not be panned because the overlay had its own idea of where the map
  // was looking; moving the view here must move the pins with it.
  //
  // Dragged from the MAP's own centre, read at the moment of the drag. The
  // first version of this used fixed viewport coordinates and moved nothing —
  // /search puts the map well down the page, so (600,450) was over the result
  // list, and the assertion failed for pointing at the wrong element rather
  // than for anything the map did.
  await map.scrollIntoViewIfNeeded();
  await p.waitForTimeout(200);
  const box = await p.locator('.leaflet-container').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  await p.mouse.move(cx - 140, cy, { steps: 10 });
  await p.mouse.up();
  await p.waitForTimeout(500);

  const moved = await at();
  ok('dragging the map carried the pin with it',
    moved !== null && start !== null && Math.abs(moved.x - start.x) > 20,
    `${JSON.stringify(start)} → ${JSON.stringify(moved)}`);

  const beforeZoom = await at();
  await map.getByRole('button', { name: 'تكبير الخريطة' }).click();
  await p.waitForTimeout(600);
  const afterZoom = await at();
  ok('zooming re-projects it too',
    afterZoom !== null && beforeZoom !== null &&
    (Math.abs(afterZoom.x - beforeZoom.x) > 4 || Math.abs(afterZoom.y - beforeZoom.y) > 4),
    `${JSON.stringify(beforeZoom)} → ${JSON.stringify(afterZoom)}`);

  ok('no page errors through all of it', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/**
 * How it follows, not just that it does.
 *
 * The section above passes under both implementations: it drags, waits half a
 * second and asks where the pin ended up, which was true when every frame was
 * a React render of all thirty pins. That cost one second of dragging 3.5
 * SECONDS of long tasks on a 6×-throttled phone — a 33ms median frame against
 * 60fps' 16.7 — and no assertion here could see it. So these two name the
 * mechanism instead of the outcome.
 */
console.log('\n── and it follows on the compositor, not through React ──');
{
  const { ctx, p, map, errors } = await open();
  await map.getByRole('button', { name: /حرّك الخريطة/ }).click();
  await p.locator('.leaflet-container').waitFor({ timeout: 15000 });
  await p.waitForTimeout(500);
  await map.scrollIntoViewIfNeeded();
  await p.waitForTimeout(200);

  // The <span> that carries the position; the link is its child.
  const pin = map.locator('[data-mark="pin"]').first();
  const left = () => pin.evaluate((el) => el.style.left);
  const screenX = () => pin.evaluate((el) => Math.round(el.getBoundingClientRect().x));

  const box = await p.locator('.leaflet-container').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  const leftBefore = await left();
  const xBefore = await screenX();

  await p.mouse.move(cx, cy);
  await p.mouse.down();
  await p.mouse.move(cx - 120, cy, { steps: 12 });

  const leftDuring = await left();
  const xDuring = await screenX();

  ok('mid-drag the pin has moved on screen',
    Math.abs(xDuring - xBefore) > 40, `${xBefore} → ${xDuring}`);
  // The whole point: its own `left` is untouched, so no render produced that
  // movement — the overlay rode one transform.
  ok('but its own left is untouched, so no render drew the move',
    leftDuring === leftBefore && leftBefore !== '', `${leftBefore} → ${leftDuring}`);

  // A pause before letting go, so Leaflet's inertia is not still carrying the
  // map when the settled position is read.
  await p.waitForTimeout(250);
  await p.mouse.up();
  await p.waitForTimeout(600);

  /**
   * And the transform is a loan, not a ledger.
   *
   * When the view settles the pins are re-projected for real and the offset is
   * re-based to zero, so the next drag starts from the truth. Without it the
   * transform would accumulate and every position handed to the callout logic
   * — which decides from `at[i].x` which way a callout may open — would be
   * one drag stale, for ever.
   */
  const leftAfter = await left();
  ok('and once it settles the pin carries its new position in its own left',
    leftAfter !== leftBefore, `${leftBefore} → ${leftAfter}`);
  ok('with the pan offset given back, not carried forward',
    (await pin.evaluate((el) => {
      const t = getComputedStyle(el.parentElement).transform;
      return t === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(t);
    })), 'the pin layer still holds a translate after the drag ended');

  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/**
 * A new answer, with the live map already open.
 *
 * /search keeps the map mounted while the query changes, and the pins'
 * positions used to be recomputed only when the map MOVED. So growing the
 * answer read past the end of the old positions and the page became
 * «Application error» — the search box with it; shrinking drew every pin
 * where a different place had been. Measured on the shipped build, both.
 *
 * «Drawn where it belongs» is asked without reaching into Leaflet: zoom in
 * and back out, which re-projects every pin at the same view, and a pin that
 * was right does not move. A stale one jumps to where it should have been.
 *
 * Every wait here is soft. After the crash this guards against there is no
 * box to type in, and an uncaught timeout would cancel every section after
 * this one — the coverage hole this file already records once.
 */
console.log('\n── a new answer is drawn where it is, with the map already open ──');
{
  const { ctx, p, map, errors } = await open();
  await map.getByRole('button', { name: /حرّك الخريطة/ }).click();
  await p.locator('.leaflet-container').waitFor({ timeout: 15000 });
  await p.waitForTimeout(400);

  const box = p.getByRole('combobox', { name: 'ابحث في كل محتوى وين' });
  const PINS = `${MAP} a[href^="/places/"]`;
  // Places DRAWN, not pins: with more results some have room for a dot only.
  const MARKS = `${MAP} [data-mark]`;
  const count = () => p.locator(MARKS).count();
  const where = () =>
    p.locator(MARKS).evaluateAll((els) =>
      els.map((m) => `${m.dataset.slug}@${Math.round(parseFloat(m.style.left))},${Math.round(parseFloat(m.style.top))}`)
    );
  const ask = async (q) => {
    await box.fill(q, { timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(900);
  };
  const reprojected = async () => {
    const zoomIn = map.getByRole('button', { name: 'تكبير الخريطة' });
    const zoomOut = map.getByRole('button', { name: 'تصغير الخريطة' });
    await zoomIn.click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(500);
    await zoomOut.click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(500);
    return where();
  };
  const inside = () =>
    p.locator(PINS).evaluateAll((els) => {
      const frame = document.querySelector('.leaflet-container')?.getBoundingClientRect();
      return !!frame && els.length > 0 && els.every((a) => {
        const r = a.getBoundingClientRect();
        const x = r.left + r.width / 2;
        return x >= frame.left && x <= frame.right && r.top >= frame.top - r.height && r.top <= frame.bottom;
      });
    });

  const before = await count();
  await ask('السالمية');
  const grown = await count();
  ok('growing the answer keeps the page alive', errors.length === 0 && (await box.count()) === 1, errors.join(' | '));
  ok('and draws a pin for every new result', grown > before, `${before} → ${grown}`);
  const grownAt = await where();
  ok('each where a fresh projection puts it', grownAt.length > 0 && JSON.stringify(grownAt) === JSON.stringify(await reprojected()),
    grownAt.slice(0, 2).join(' '));

  await ask('قهوة');
  ok('shrinking it too', (await count()) === before, `${await count()} pins for ${before} results`);
  const shrunkAt = await where();
  ok('and no pin is left standing where another place was',
    shrunkAt.length > 0 && JSON.stringify(shrunkAt) === JSON.stringify(await reprojected()), shrunkAt.slice(0, 2).join(' '));

  // Ninety kilometres south: the view has to follow the answer, or every pin
  // of it is drawn off the edge of a map still looking at the old town.
  await ask('الخيران');
  ok('a new answer elsewhere moves the view to it', await inside(), (await where()).slice(0, 3).join(' '));
  ok('no page errors through all of it', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

console.log('\n── a place page gets the same upgrade ──');
{
  const { ctx, p, map: frame, errors } = await open('/places/kuwait-towers/', '[data-map-frame]');
  ok('it starts static', (await frame.locator('[data-still-map] img').count()) > 0);
  const credits = () => p.locator('#map').getByText(/OpenStreetMap/).filter({ visible: true }).count();
  ok('while still, one OpenStreetMap credit, under it', (await credits()) === 1, `${await credits()}`);

  await frame.getByRole('button', { name: /حرّك الخريطة/ }).click();
  await p.locator('.leaflet-container').waitFor({ timeout: 15000 });
  ok('and moves when asked', (await frame.locator('[data-still-map]').count()) === 0);
  // The page is about one place: its own marker is not a link, and it has to
  // survive the swap or the map stops answering the question the page asks.
  ok('the place it is about is still marked',
    (await frame.getByText('أبراج الكويت — هنا').count()) > 0);
  // The card under it said it a second time (31 December). What is left links
  // to the licence, as the card's did.
  ok('one OpenStreetMap credit while it moves, not two', (await credits()) === 1, `${await credits()}`);
  ok('and it links to OpenStreetMap', (await frame.locator('a[href="https://www.openstreetmap.org/copyright"]').count()) === 1);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

console.log('\n── on a phone, one finger still scrolls the page ──');
{
  // Leaflet's dragging sets touch-action:none over the whole map, so opening
  // it used to trap a thumb: a swipe that landed on the map panned it, and the
  // results under it could not be reached. Read the computed touch-action —
  // it is what the browser decides a swipe by.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.goto(B + SEARCH, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: /اعرض الخريطة/ }).tap();
  const map = p.locator(MAP);
  await map.getByRole('button', { name: /حرّك الخريطة/ }).tap();
  await p.locator('.leaflet-container').waitFor({ timeout: 15000 });
  const touchAction = () => p.locator('.leaflet-container').evaluate((e) => getComputedStyle(e).touchAction);
  ok('the open map lets a swipe scroll the page', (await touchAction()) === 'pan-x pan-y', await touchAction());
  const toggle = map.getByRole('button', { name: 'حرّكها بإصبعك' });
  const offered = (await toggle.count()) === 1;
  ok('and offers to move the map by finger instead', offered);
  // Taps only on what is there: a tap on a missing button waits 30s and
  // throws, and the throw would cancel every section after this one.
  if (offered) {
    await toggle.tap();
    ok('asked, one finger moves the map', (await touchAction()) === 'none', await touchAction());
    const back = map.getByRole('button', { name: 'ثبّت الخريطة' });
    ok('and says how to give the page back', (await back.getAttribute('aria-pressed', { timeout: 2000 }).catch(() => null)) === 'true');
    if ((await back.count()) === 1) await back.tap();
    ok('which it does', (await touchAction()) === 'pan-x pan-y', await touchAction());
  }
  await ctx.close();

  // A mouse is not trapped by a drag — it has a wheel — so it drags as before
  // and is offered nothing.
  const { ctx: c2, p: d, map: m2 } = await open();
  await m2.getByRole('button', { name: /حرّك الخريطة/ }).click();
  await d.locator('.leaflet-container').waitFor({ timeout: 15000 });
  ok('with a mouse the map drags as it did, and no toggle is drawn',
    (await d.locator('.leaflet-container.leaflet-touch-drag, .leaflet-container.leaflet-grab').count()) === 1 &&
      (await m2.getByRole('button', { name: 'حرّكها بإصبعك' }).count()) === 0);
  await c2.close();
}

console.log('\n── asked for less motion, the map does not animate ──');
{
  // The site's reduced-motion reset reaches CSS animations; Leaflet moves its
  // panes from script, so it has to be told. Its own markers of an animated
  // map: `leaflet-fade-anim` on the container and a zoom proxy element.
  const animated = async (reducedMotion) => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ar-KW', reducedMotion });
    const p = await ctx.newPage();
    await p.goto(B + SEARCH, { waitUntil: 'networkidle' });
    await p.locator(MAP).getByRole('button', { name: /حرّك الخريطة/ }).click();
    await p.locator('.leaflet-container').waitFor({ timeout: 15000 });
    const r = await p.evaluate(() => ({
      fade: document.querySelector('.leaflet-container').classList.contains('leaflet-fade-anim'),
      zoom: document.querySelectorAll('.leaflet-proxy').length > 0,
    }));
    await ctx.close();
    return r;
  };
  const normal = await animated('no-preference');
  const calm = await animated('reduce');
  ok('it animates for a visitor who did not ask otherwise', normal.fade && normal.zoom, JSON.stringify(normal));
  ok('and not at all for one who did', !calm.fade && !calm.zoom, JSON.stringify(calm));
}

await section('the map beside the list is told when its frame changes shape', async () => {
  // Its shape came from the places, so a category changed its height, and
  // Leaflet, which hears only of the window, went on fitting to the old one. On a
  // computer the window's height decides the shape now, and on a phone the
  // places still do.
  const read = (p) => p.evaluate((sel) => {
    const f = document.querySelector(`${sel} [data-map-frame]`);
    return { h: f.clientHeight, at: [...f.querySelectorAll('[data-mark]')].map((m) => [m.dataset.slug, Math.round(parseFloat(m.style.left)), Math.round(parseFloat(m.style.top))].join(' ')) };
  }, MAP);
  const told = async (p, cut) => {
    await p.evaluate(() => dispatchEvent(new Event('resize')));
    await p.waitForTimeout(500);
    const now = await read(p);
    ok('its places stand where they do once it has been told', JSON.stringify(cut.at) === JSON.stringify(now.at), JSON.stringify([cut.at.slice(0, 2), now.at.slice(0, 2)]));
  };
  const open = async (context, path = '/') => {
    const ctx = await browser.newContext({ locale: 'ar-KW', ...context });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    await p.route(/openstreetmap\.org/, (r) => r.abort());
    await p.goto(B + path, { waitUntil: 'networkidle' });
    return { ctx, p };
  };
  const live = async (p, act) => {
    await p.locator(MAP).getByRole('button', { name: /حرّك الخريطة/ })[act]();
    await p.locator(`${MAP} .leaflet-container`).waitFor();
    await p.waitForTimeout(500);
  };
  {
    const { ctx, p } = await open({ viewport: { width: 1280, height: 900 } });
    await live(p, 'click');
    const all = await read(p);
    await p.setViewportSize({ width: 1280, height: 700 });
    await p.waitForTimeout(700);
    const cut = await read(p);
    ok('a computer: (the frame did change)', cut.h < all.h && cut.at.length > 1, `${all.h} → ${cut.h}`);
    // Leaflet keeps what was in the middle in the middle: each place moves by
    // half the height the frame lost. A map that never heard of it stays put.
    const at = (s) => new Map(s.at.map((m) => { const [slug, x, y] = m.split(' '); return [slug, [Number(x), Number(y)]]; }));
    const before = at(all);
    const off = [...at(cut)].filter(([slug, [x, y]]) => !before.has(slug) || Math.abs(x - before.get(slug)[0]) > 1 || Math.abs(y - before.get(slug)[1] - (cut.h - all.h) / 2) > 1.5);
    ok('…and its places moved with it', off.length === 0, JSON.stringify(off.slice(0, 3)));
    await told(p, cut);
    await ctx.close();
  }
  {
    // A phone's map opens under a search; a filter of it narrows the places.
    const { ctx, p } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, `/search/?q=${encodeURIComponent('بحر')}`);
    await p.getByRole('button', { name: /اعرض الخريطة/ }).tap();
    await live(p, 'tap');
    const all = await read(p);
    await p.locator('[data-rail] button', { hasText: 'الخيران' }).tap();
    await p.waitForTimeout(700);
    const cut = await read(p);
    ok('a phone: (the frame did change)', cut.h !== all.h && cut.at.length > 1 && cut.at.length < all.at.length, `${all.h} → ${cut.h}`);
    await told(p, cut);
    await ctx.close();
  }
});

/* ── «الخريطة»: the whole screen ─────────────────────────────────────────── */

const FAHAHEEL = { latitude: 29.0825, longitude: 48.1303, accuracy: 40 };
const JAHRA = { latitude: 29.3375, longitude: 47.6581, accuracy: 40 };
const SALMIYA = { latitude: 29.3385, longitude: 48.0786, accuracy: 40 };

async function big({ width = 390, height = 844, path = '/map/', init, here, ...more } = {}) {
  const touch = width < 1024;
  const ctx = await browser.newContext({
    viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: 'ar-KW',
    ...(here && { geolocation: here, permissions: ['geolocation'] }), ...more,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  await p.route(/openstreetmap\.org/, (r) => r.abort());
  if (init) await p.addInitScript(init);
  await p.goto(B + path, { waitUntil: 'networkidle' });
  await p.waitForSelector('[data-map-view] [data-mark]', { state: 'attached' });
  await p.waitForTimeout(500);
  return { ctx, p };
}
const locate = (p) => p.locator('[data-map-view] button[aria-label^="موقعي"]');
const tab = (p, name) => p.locator('nav[aria-label="تنقّل التطبيق"] a', { hasText: name });
/** The map, what the cards leave of it, and where on it things stand. */
const read = (p) => p.evaluate(() => {
  const v = document.querySelector('[data-map-view]').getBoundingClientRect();
  const list = document.querySelector('[data-map-view] ul').getBoundingClientRect();
  const beside = list.left > v.left + 40 && list.height > v.height - 2;
  const free = { left: v.left, top: v.top, right: beside ? list.left : v.right, bottom: beside ? v.bottom : list.top };
  // A mark is a box of no size, on the place's own point.
  const point = (e) => { const r = e.getBoundingClientRect(); return { slug: e.dataset.slug ?? 'me', x: Math.round(r.left), y: Math.round(r.top), in: r.left > free.left && r.left < free.right && r.top > free.top && r.top < free.bottom }; };
  const one = (sel) => { const e = document.querySelector(`[data-map-view] ${sel}`); return e ? point(e) : null; };
  return {
    beside, free, picked: one('[data-on]'), me: one('[data-here]'),
    seen: [...document.querySelectorAll('[data-map-view] [data-mark]')].map(point).filter((m) => m.in).length,
    lit: document.querySelector('[data-map-view] [data-card]:has(a[aria-current="true"])')?.dataset.card ?? null,
    tools: [...document.querySelectorAll('[data-map-view] button')].map((b) => b.getBoundingClientRect()).every((r) => r.top >= v.top && r.bottom <= v.bottom && r.left >= v.left),
    cards: [...document.querySelectorAll('[data-map-view] [data-card]')].map((c) => c.dataset.card),
    row: Math.round(list.height),
  };
}).catch(() => null);

await section('no place starts under the map’s buttons', async () => {
  // The buttons stand over the map's lower corner, and the places were framed
  // with no room kept for them: on a 375×667 phone the zoom buttons hid half of
  // one pin, and on a 360×640 one two of them sat on it.
  for (const [width, height] of [[375, 667], [360, 640], [390, 844]]) {
    const { ctx, p } = await big({ width, height });
    const r = await p.evaluate(() => {
      const hit = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      const buttons = [...document.querySelectorAll('[data-map-view] button')].map((b) => [b.getAttribute('aria-label'), b.getBoundingClientRect()]);
      const marks = [...document.querySelectorAll('[data-map-view] [data-mark] > :first-child')];
      const under = marks.flatMap((m) => buttons.filter(([, b]) => hit(m.getBoundingClientRect(), b) > 12).map(([label]) => `${m.parentElement.dataset.slug} under ${label}`));
      return { buttons: buttons.length, marks: marks.length, under };
    });
    ok(`@${width}×${height}: no pin or dot is under a button`, r.buttons === 3 && r.marks > 40 && r.under.length === 0, JSON.stringify(r));
    await ctx.close();
  }
});

await section('«موقعي» takes the map there, on the first press', async () => {
  // The new order of the cards was a new list to the map, which went back to that
  // list's own view a moment after it had gone to the visitor.
  for (const [name, here, reducedMotion] of [['from الفحيحيل', FAHAHEEL, 'no-preference'], ['asked for less motion, from الجهراء', JAHRA, 'reduce']]) {
    const { ctx, p } = await big({ here, reducedMotion });
    await locate(p).tap();
    await p.waitForSelector('[data-here]', { state: 'attached' }).catch(() => {});
    await p.waitForTimeout(1200);
    const r = await read(p);
    ok(`${name}: the visitor and the nearest place are on the map`, !!r?.me?.in && !!r.picked?.in && r.picked.slug === r.cards[0] && r.lit === r.cards[0], JSON.stringify({ me: r?.me, picked: r?.picked }));
    await ctx.close();
  }
});

/** The phone's answer, when the test says so. */
const HOLD = () => {
  const asked = [];
  Object.assign(window, { asked, answer: (c) => asked.at(-1)[0]({ coords: c }) });
  navigator.geolocation.getCurrentPosition = (yes, no) => asked.push([yes, no]);
};

await section('a slow answer is about the list on the screen now', async () => {
  const { ctx, p } = await big({ init: HOLD });
  await locate(p).tap();
  await p.locator('[data-rail] button', { hasText: 'ثقافة' }).tap();
  await p.waitForTimeout(500);
  await p.evaluate((c) => window.answer(c), SALMIYA);
  await p.waitForTimeout(1300);
  const r = await read(p);
  ok('it goes to the nearest of the chosen kind', r?.cards.length > 2 && r.cards.length < 30 && r.picked?.slug === r.cards[0] && r.picked.in && !!r.me?.in, JSON.stringify({ n: r?.cards.length, me: r?.me, picked: r?.picked, first: r?.cards[0] }));
  await ctx.close();
});

await section('a question the browser never answers does not hold the button', async () => {
  const { ctx, p } = await big({ init: HOLD });
  for (let i = 0; i < 3; i++) await locate(p).tap();
  ok('another press asks again', (await p.evaluate(() => window.asked.length)) === 3, `${await p.evaluate(() => window.asked.length)} asked`);
  await ctx.close();
  const slow = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  const q = await slow.newPage();
  q.setDefaultTimeout(8000);
  await q.clock.install();
  await q.route(/openstreetmap\.org/, (r) => r.abort());
  await q.addInitScript(HOLD);
  await q.goto(B + '/map/', { waitUntil: 'networkidle' });
  await q.waitForSelector('[data-map-view] [data-mark]', { state: 'attached' });
  await locate(q).tap();
  const busy = await locate(q).getAttribute('aria-busy');
  await q.clock.fastForward(21_000);
  await q.waitForTimeout(300);
  const said = await q.locator('[data-map-view] [role="status"]').allTextContents();
  ok('and it says so in the end, and stops turning', busy === 'true' && (await locate(q).getAttribute('aria-busy')) === 'false' && said.some((t) => t.includes('ما قدرنا نعرف موقعك')), `${busy} ${said.join(' | ')}`);
  await q.evaluate((c) => window.answer(c), SALMIYA);
  await q.waitForSelector('[data-here]', { state: 'attached' }).catch(() => {});
  ok('a late answer still counts', (await q.locator('[data-here]').count()) === 1);
  await slow.close();
});

await section('«أنت هني» is not kept for ever', async () => {
  const later = (p) => p.evaluate(() => { const now = Date.now; Date.now = () => now() + 11 * 60_000; });
  const { ctx, p } = await big({ here: SALMIYA });
  await locate(p).tap();
  await p.waitForSelector('[data-here]', { state: 'attached' });
  await tab(p, 'الأماكن').tap();
  await p.waitForSelector('[data-list]');
  await tab(p, 'الخريطة').tap();
  await p.waitForSelector('[data-map-view] [data-mark]', { state: 'attached' });
  await p.waitForTimeout(400);
  ok('(back at once, they are still on the map)', (await p.locator('[data-here]').count()) === 1);
  await later(p);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.waitForTimeout(400);
  ok('an app opened again later has let them go', (await p.locator('[data-here]').count()) === 0 && (await p.locator('[data-away]').count()) === 0);
  await locate(p).tap();
  await p.waitForSelector('[data-here]', { state: 'attached' });
  await tab(p, 'الأماكن').tap();
  await p.waitForSelector('[data-list]');
  await later(p);
  await tab(p, 'الخريطة').tap();
  await p.waitForSelector('[data-map-view] [data-mark]', { state: 'attached' });
  await p.waitForTimeout(400);
  ok('and so has the map, opened again', (await p.locator('[data-here]').count()) === 0);
  await ctx.close();
});

await section('coming back to the map finds the place that was picked', async () => {
  const { ctx, p } = await big();
  // الكوت مول is in الفحيحيل, thirty kilometres under the town the map opens on.
  await p.locator('[data-card="al-kout-mall"]').evaluate((c) => c.scrollIntoView({ inline: 'center', block: 'nearest' }));
  await p.waitForTimeout(1300);
  const left = await read(p);
  ok('(the row stops on a far place, and the map goes to it)', left?.picked?.slug === 'al-kout-mall' && left.picked.in, JSON.stringify(left?.picked));
  await tab(p, 'الأماكن').tap();
  await p.waitForSelector('[data-list]');
  // Its first drawn frame: on a slow machine the row's own stop used to bring the
  // map there a moment later, and on a quick one never.
  await p.evaluate(() => {
    const look = () => {
      const m = document.querySelector('[data-map-view] [data-on]');
      if (!m) return requestAnimationFrame(look);
      const at = m.getBoundingClientRect();
      const v = document.querySelector('[data-map-view]').getBoundingClientRect();
      const foot = document.querySelector('[data-map-view] ul').getBoundingClientRect().top;
      window.first = { slug: m.dataset.slug, x: Math.round(at.left), y: Math.round(at.top), in: at.left > v.left && at.left < v.right && at.top > v.top && at.top < foot };
    };
    look();
  });
  await tab(p, 'الخريطة').tap();
  await p.waitForSelector('[data-map-view] [data-on]', { state: 'attached' });
  await p.waitForTimeout(500);
  const [back, first] = [await read(p), await p.evaluate(() => window.first ?? null)];
  ok('its card is lit and it is on the map, from the first frame', back?.lit === 'al-kout-mall' && back.picked?.slug === 'al-kout-mall' && back.picked.in && first?.slug === 'al-kout-mall' && first.in, JSON.stringify({ lit: back?.lit, picked: back?.picked, first }));
  // And with the phone turned round, which changes what the cards leave of it.
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForTimeout(700);
  const side = await read(p);
  ok('and still is once the phone is turned', !!side?.beside && side.picked?.slug === 'al-kout-mall' && side.picked.in, JSON.stringify({ beside: side?.beside, picked: side?.picked, free: side?.free }));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(700);
  const up = await read(p);
  ok('and turned back', up && !up.beside && up.lit === 'al-kout-mall' && !!up.picked?.in, JSON.stringify({ beside: up?.beside, picked: up?.picked }));
  await ctx.close();
});

await section('the map’s two messages cover no button', async () => {
  // Without the street picture the note saying so stands at the foot of the
  // map, where the buttons are too when the cards are beside it: the zoom-out
  // button was hidden on every computer and sideways phone. And «موقعي» refused
  // put its message over the zoom buttons of an upright phone, which for those
  // seven seconds took no tap.
  const over = (p, words) => p.evaluate((words) => {
    const note = [...document.querySelectorAll('[data-map-view] [role="status"]')].find((e) => e.textContent.includes(words));
    if (!note) return null;
    const a = note.getBoundingClientRect();
    return [...document.querySelectorAll('[data-map-view] button')]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return Math.min(a.right, r.right) - Math.max(a.left, r.left) > 1 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1;
      })
      .map((b) => b.getAttribute('aria-label'));
  }, words);
  for (const [width, height] of [[390, 844], [320, 568], [667, 375], [844, 390], [1280, 800]]) {
    const { ctx, p } = await big({ width, height });
    const streets = await over(p, 'صورة الشوارع');
    ok(`${width}×${height}: the note that the streets did not arrive covers no button`, streets?.length === 0, JSON.stringify(streets));
    await locate(p).click();
    await p.waitForSelector('text=ما عندنا إذن الموقع', { timeout: 5000 });
    const refused = await over(p, 'ما عندنا إذن');
    ok(`${width}×${height}: «موقعي» refused says so without covering one`, refused?.length === 0, JSON.stringify(refused));
    await ctx.close();
  }
});

await section('a phone held sideways', async () => {
  // The room kept for pins was more than the map is tall: Leaflet answered with
  // its closest zoom and no place on it, or the furthest and one heap.
  for (const [width, height] of [[844, 390], [844, 340], [667, 375]]) {
    const { ctx, p } = await big({ width, height });
    const r = await read(p);
    ok(`${width}×${height}: the town is on it, with its places apart`, r && r.seen > 15 && !!r.picked?.in, JSON.stringify({ seen: r?.seen, picked: r?.picked, free: r?.free }));
    ok(`${width}×${height}: the cards are beside it, and its buttons are whole`, !!r?.beside && r.tools, JSON.stringify({ beside: r?.beside, tools: r?.tools }));
    await ctx.close();
  }
  // A keyboard makes a phone's window as short as that and leaves it upright.
  const { ctx, p } = await big({ height: 400 });
  const r = await read(p);
  ok('an upright phone made short by its keyboard keeps its row', r && !r.beside && r.row < 140, JSON.stringify({ beside: r?.beside, row: r?.row }));
  await ctx.close();
});

await section('a name on the big map is whole, or not written', async () => {
  // «شاطئ المسيلة» stood half under «موقعي» on the map a phone opens.
  const hidden = (p) => p.evaluate(() => {
    const over = [...document.querySelectorAll('[data-map-view] button, [data-map-view] [data-card]')].map((e) => e.getBoundingClientRect());
    const names = [...document.querySelectorAll('[data-map-view] [data-name]')];
    return {
      names: names.length,
      half: names.filter((n) => {
        const r = n.getBoundingClientRect();
        // The picked one stands on a black box 7px wider than its letters.
        const more = n.closest('[data-on]') ? 7 : 0;
        return over.some((b) => r.left - more < b.right && b.left < r.right + more && r.top < b.bottom && b.top < r.bottom);
      }).map((n) => n.textContent),
    };
  });
  for (const [width, height] of [[390, 844], [844, 390], [667, 375], [1280, 800]]) {
    const { ctx, p } = await big({ width, height });
    const r = await hidden(p);
    ok(`${width}×${height}: none of ${r.names} is half under a card or a button`, r.names > 1 && r.half.length === 0, r.half.join(', '));
    await ctx.close();
  }
  // The picked one is always written, so the map makes the room.
  const { ctx, p } = await big();
  await p.locator('[data-card="messilah-beach"]').evaluate((c) => c.scrollIntoView({ inline: 'center', block: 'nearest' }));
  await p.waitForTimeout(1300);
  const [r, on] = [await hidden(p), await read(p)];
  ok('and the picked one stands clear of the buttons', on?.picked?.slug === 'messilah-beach' && on.picked.in && r.half.length === 0, JSON.stringify({ picked: on?.picked, half: r.half }));
  await ctx.close();
});

await section('a finger twice on one dot opens its place', async () => {
  // The dot becomes a pin whose head stands 30px over the finger, and the second
  // tap meant a neighbour, or nothing.
  const { ctx, p } = await big();
  for (let i = 0; i < 2; i++) {
    await p.locator('button[aria-label="تكبير الخريطة"]').tap();
    await p.waitForTimeout(500);
  }
  const dot = await p.evaluate(() => {
    const v = document.querySelector('[data-map-view]').getBoundingClientRect();
    const foot = document.querySelector('[data-map-view] ul').getBoundingClientRect().top;
    const all = [...document.querySelectorAll('[data-map-view] [data-mark]')].map((m) => { const r = m.getBoundingClientRect(); return { slug: m.dataset.slug, pin: m.dataset.mark === 'pin', x: r.left, y: r.top, head: m.firstElementChild.getBoundingClientRect(), name: m.querySelector('[data-name]')?.getBoundingClientRect() }; });
    const clear = (d) => all.every((o) => o === d || (Math.hypot(o.x - d.x, o.y - d.y) > 12 && (!o.pin || (Math.hypot(d.x - o.head.left - o.head.width / 2, d.y - o.head.top - o.head.height / 2) > o.head.width / 2 + 8 && !(o.name && d.x > o.name.left - 8 && d.x < o.name.right + 8 && d.y > o.name.top - 8 && d.y < o.name.bottom + 8)))));
    const few = (d) => all.filter((o) => Math.hypot(o.x - d.x, o.y - d.y) <= 22).length < 3;
    return all.filter((d) => !d.pin && d.x > 30 && d.x < v.right - 80 && d.y > v.top + 40 && d.y < foot - 40 && clear(d) && few(d)).map(({ slug, x, y }) => ({ slug, x, y }))[0] ?? null;
  });
  if (!dot) return ok('a dot stands apart enough to be tapped', false);
  await p.touchscreen.tap(dot.x, dot.y);
  await p.waitForTimeout(900);
  const one = await read(p);
  ok('the first tap picks it', one?.picked?.slug === dot.slug, JSON.stringify({ dot, picked: one?.picked }));
  await p.touchscreen.tap(dot.x, dot.y);
  await p.waitForTimeout(900);
  ok('the second opens it', (await p.evaluate(() => location.pathname)) === `/places/${dot.slug}/`, `${dot.slug}: ${await p.evaluate(() => location.pathname)}`);
  await ctx.close();
});

await section('a place that has closed says so on its card', async () => {
  const { ctx, p } = await big({ path: '/map/?q=' + encodeURIComponent('أكوا بارك') });
  const card = p.locator('[data-card="aqua-park"]');
  const said = (await card.textContent().catch(() => '')) ?? '';
  ok('«مسكّر», where the others have their rating', said.includes('مسكّر') && (await card.locator('[aria-label^="التقييم"]').count()) === 0, said);
  ok('and no way there', (await card.locator('a[href^="https://www.google.com/maps/dir/"]').count()) === 0 && (await card.locator('a[href^="/places/aqua-park"]').count()) === 1);
  await ctx.close();
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
