import { chromium } from 'playwright';

/**
 * Touch presses, and the transitions a phone keeps.
 *
 * On a phone (pointer: coarse) globals.css used to set `transition: transform
 * 120ms` and a transform press on every link and button. The rule was
 * unlayered, so it beat the `transition` utility: colour, background and shadow
 * stopped easing on touch, and the press stacked a second squeeze on top of
 * active:scale-95, which compiles to the individual `scale` property. The
 * default now sits in @layer base and presses with `scale`, so any utility
 * wins over it, and nothing stacks.
 *
 * The press is measured as the effective scale (transform × scale) while the
 * pointer is held down; the held state is the only one a finger shows.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();

// Effective scale of an element right now: its transform's x-scale times its scale property.
const EFFECTIVE = (el) => {
  const cs = getComputedStyle(el);
  const m = cs.transform.match(/^matrix\(([^,]+)/);
  const t = m ? parseFloat(m[1]) : 1;
  const s = cs.scale === 'none' ? 1 : parseFloat(cs.scale);
  return +(t * s).toFixed(3);
};
const TRANSITIONS = (el) => getComputedStyle(el).transitionProperty.split(',').map((s) => s.trim());

// A fresh touch page for each press: pressing a control and releasing it
// navigates or starts a call, so a press is only ever measured while held.
async function heldScale(path, selector, { inject = false, before = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(2000);
  if (inject) {
    // A control with no classes at all: it gets only the base press.
    await p.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<button id="press-probe" style="position:fixed;left:8px;top:420px;width:140px;height:48px;z-index:9999">p</button>');
    });
  }
  if (before) await before(p);
  const el = p.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  await p.waitForTimeout(300);
  const box = await el.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(300);
  const held = { active: await el.evaluate((n) => n.matches(':active')), scale: await el.evaluate(EFFECTIVE) };
  await ctx.close();
  return held;
}

console.log('\n── on a phone, the transitions a button has are its own ──');
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.goto(`${B}/find/`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(2000);
  ok('the context is a touch device', await p.evaluate(() => matchMedia('(pointer: coarse)').matches));
  const call = await p.locator('section[aria-label="اتصال"] button').first().evaluate(TRANSITIONS);
  ok('the call button keeps its colour and shadow transitions on touch', call.includes('background-color') && call.includes('box-shadow'), call.join(' '));
  // His card's own link: the page's top bar has one to /salem too, hidden on a phone.
  const link = await p.locator('section[aria-label="اكتب"] a[href="/salem/"]').evaluate(TRANSITIONS);
  ok('the typing link keeps its colour and shadow transitions on touch', link.includes('background-color') && link.includes('box-shadow'), link.join(' '));
  await ctx.close();
}

console.log('\n── a finger presses each control to its own depth ──');
{
  const callHeld = await heldScale('/find/', 'section[aria-label="اتصال"] button');
  ok('the call button is pressed by the utility alone (0.95), not squeezed twice', callHeld.active && Math.abs(callHeld.scale - 0.95) < 0.005, JSON.stringify(callHeld));
  // «اكتب له» is a plain black button since 23 December, with no press of its
  // own (it had one while it was a pill on a photograph), so it takes the
  // default every such button takes.
  const linkHeld = await heldScale('/find/', 'section[aria-label="اكتب"] a[href="/salem/"]');
  ok('the typing link gets the default press, 0.975', linkHeld.active && Math.abs(linkHeld.scale - 0.975) < 0.005, JSON.stringify(linkHeld));
  const plainHeld = await heldScale('/find/', '#press-probe', { inject: true });
  ok('a control with no press utility still gets the default 0.975', plainHeld.active && Math.abs(plainHeld.scale - 0.975) < 0.005, JSON.stringify(plainHeld));
  // A pin on a touch screen takes no pointer events of its own since 23 December:
  // the frame reads the finger, because a phone pulls a tap onto the nearest
  // link. So the frame is what makes it sink (MapMarks.tsx, pressMarks), and
  // the finger here is a real touch. On the results' small map, and on the
  // big one, where the pin under the finger is already grown.
  const pinPress = async (path, frame, before) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
    const p = await ctx.newPage();
    await p.route(/openstreetmap/, (r) => r.abort());
    await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
    if (before) await before(p);
    await p.waitForSelector(`${frame} [data-mark="pin"]`, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(900);
    // Its head, clear of the page's own bars.
    const at = await p.evaluate((frame) => {
      const heads = [...document.querySelectorAll(`${frame} [data-mark="pin"]`)].map((e) => ({ slug: e.dataset.slug, r: e.firstElementChild.getBoundingClientRect() }));
      const h = heads.find(({ r }) => r.left > 24 && r.right < innerWidth - 80 && r.top > 170 && r.bottom < innerHeight - 260);
      return h ? { slug: h.slug, x: h.r.left + h.r.width / 2, y: h.r.top + h.r.height / 2 } : null;
    }, frame);
    const size = () => p.evaluate(({ frame, slug }) => {
      const el = document.querySelector(`${frame} [data-slug="${slug}"]`)?.firstElementChild;
      return el ? parseFloat(getComputedStyle(el.querySelector?.('a') ?? el).scale) || 1 : null;
    }, { frame, slug: at?.slug });
    const cdp = await ctx.newCDPSession(p);
    const rest = await size();
    const touch = (type, dx = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: at.x + dx, y: at.y }] });
    if (at) await touch('touchStart');
    await p.waitForTimeout(350);
    const held = await size();
    // A finger that moves is moving the map.
    if (at) await touch('touchMove', 24);
    await p.waitForTimeout(350);
    const moved = await size();
    if (at) await touch('touchEnd');
    await ctx.close();
    return { rest, held, moved };
  };
  const MAP = 'section[aria-labelledby="search-map-heading"] [data-map-frame]';
  const small = await pinPress(`/search/?q=${encodeURIComponent('قهوة')}`, MAP, async (p) => {
    await p.getByRole('button', { name: /اعرض الخريطة/ }).tap();
  });
  ok('a pin sinks under a finger, and lets go when it moves', small.rest > 0 && small.held < small.rest - 0.03 && small.moved > small.held, JSON.stringify(small));
  const big = await pinPress('/map/', '[data-map-view]');
  ok('and so does one on the big map', big.rest > 0 && big.held < big.rest - 0.03 && big.moved > big.held, JSON.stringify(big));
}

console.log('\n── a mouse keeps its transitions and its hover ──');
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.goto(`${B}/find/`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(2000);
  ok('the context is a mouse', await p.evaluate(() => matchMedia('(pointer: fine)').matches));
  const call = await p.locator('section[aria-label="اتصال"] button').first().evaluate(TRANSITIONS);
  ok('desktop: the call button keeps its colour and shadow transitions', call.includes('background-color') && call.includes('box-shadow'), call.join(' '));
  await ctx.close();
}

console.log('\n── in Windows high contrast, the keyboard can see where it is ──');
{
  // The focus ring is a box-shadow, which forced colours drop, and the rule
  // took the outline away as well: nothing showed where the keyboard was. The
  // chosen tab's sun pill is dropped the same way.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW', forcedColors: 'active' });
  const p = await ctx.newPage();
  await p.goto(`${B}/search/?q=${encodeURIComponent('قهوة')}`, { waitUntil: 'networkidle' });
  await p.waitForSelector('[role="option"]', { timeout: 8000 }).catch(() => {});
  const stops = [];
  for (let i = 0; i < 8; i++) {
    await p.keyboard.press('Tab');
    stops.push(await p.evaluate(() => {
      const s = getComputedStyle(document.activeElement);
      return { at: (document.activeElement.getAttribute('aria-label') || document.activeElement.textContent || '').trim().slice(0, 16), ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 };
    }));
  }
  ok('every stop of the keyboard has an outline round it', stops.every((x) => x.ring), JSON.stringify(stops.filter((x) => !x.ring)));
  await ctx.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW', forcedColors: 'active' });
  const q = await phone.newPage();
  await q.goto(`${B}/explore/`, { waitUntil: 'networkidle' });
  const marked = await q.evaluate(() => [...document.querySelectorAll('nav[aria-label="تنقّل التطبيق"] a')].map((a) => ({ on: a.getAttribute('aria-current') === 'page', ring: getComputedStyle(a).outlineStyle !== 'none' })));
  ok('and the chosen tab is still told apart', marked.filter((m) => m.on).length === 1 && marked.every((m) => m.on === m.ring), JSON.stringify(marked));
  await phone.close();
}

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
await browser.close();
process.exit(fails.length ? 1 : 0);
