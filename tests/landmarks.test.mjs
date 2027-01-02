import { chromium } from 'playwright';

/**
 * «معالم الكويت» — eight landmarks, each with a generated picture since 2
 * January, on its card, at the top of its page and, six of them, in the
 * slideshow on the home page (the owner's picks on the 3 October canvas):
 *
 *   - the slideshow, direction A «القصة»: the picture edge to edge, progress
 *     bars across its top that are also the way to jump, the name over a dark
 *     fade, a pause button with a word, swipe. It is above the list, as wide as
 *     the picture over it;
 *   - a card carries its picture in the band the drawing sat in, everywhere a
 *     card appears;
 *   - a page opens on its picture, whole at 3:2 on a phone;
 *   - every one is tagged «صورة توضيحية» (a solid dark chip), «توضيحية» on a
 *     card, where both words covered half the band.
 *
 * What the words on the slideshow's pictures read like is audit:home-hero's,
 * every page's header is audit:hero's, and how sharp they are pictures.test's.
 *
 * Every read is soft: a locator that matches nothing makes `.evaluate()` wait
 * 30s and throw, which ends the run and silently skips every section after it
 * — the coverage hole CLAUDE.md records four times.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();

const ORDER = ['kuwait-towers', 'liberation-tower', 'grand-mosque', 'seif-palace', 'souq-al-mubarakiya', 'marina-beach'];
const PICTURED = [...ORDER, 'al-hamra-tower', 'sheikh-jaber-causeway'];

async function open(path, { width = 390, height = 844, touch = width < 600, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: 'ar-KW', ...opts });
  const p = await ctx.newPage();
  const errors = [];
  const pictures = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => { if (r.url().includes('/home/landmarks/')) pictures.push(r.url()); });
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  return { ctx, p, errors, pictures };
}

/** A read that cannot throw: `fn(first match, arg)`, or null when nothing matches. */
const one = (p, sel, fn, arg) =>
  p.locator(sel).evaluateAll((els, [src, a]) => (els[0] ? new Function('return ' + src)()(els[0], a) : null), [fn.toString(), arg]);

// The slideshow's state, read in one go.
const show = (p) => p.evaluate(() => {
  const slides = [...document.querySelectorAll('[data-landmark]')];
  if (!slides.length) return null;
  const box = document.querySelector('[data-landmark-box]').getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  const segs = [...document.querySelectorAll('[aria-label="اختار معلم"] button')];
  return {
    order: slides.map((s) => s.dataset.landmark),
    on: slides.filter((s) => s.classList.contains('is-on')).map((s) => s.dataset.landmark),
    inert: slides.filter((s) => s.inert).length,
    under: hit?.closest('[data-landmark]')?.dataset.landmark ?? null,
    current: segs.findIndex((b) => b.getAttribute('aria-current') === 'true'),
    fill: document.getAnimations().filter((a) => a.animationName === 'landmark-fill').map((a) => a.playState),
  };
});
// End the bar that is running, which is what moves the show on.
const finishBar = (p) => p.evaluate(() => {
  for (const a of document.getAnimations()) if (a.animationName === 'landmark-fill') a.finish();
});

console.log('\n── the slideshow: six, one at a time ──');
{
  const { ctx, p, errors } = await open('/');
  // The box itself, not its heading: the middle of the box has to be on the
  // screen for elementFromPoint to say what a tap there would land on.
  await p.locator('[data-landmark-box]').scrollIntoViewIfNeeded().catch(() => {});
  await p.waitForFunction(() => !document.querySelector('.landmark-show.is-held'), null, { timeout: 3000 }).catch(() => {});
  let s = await show(p);
  ok('the section is there, headed «معالم الكويت»', s !== null && (await p.locator('#landmarks-h').innerText().catch(() => '')).trim() === 'معالم الكويت');
  ok('six slides, in the order the owner kept', JSON.stringify(s?.order) === JSON.stringify(ORDER), JSON.stringify(s?.order));
  const hrefs = await p.locator('[data-landmark]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  ok('each one links to its own place page', hrefs.every((h, i) => h === `/places/${ORDER[i]}/`), JSON.stringify(hrefs));
  ok('the first is on screen, and the five others are inert', JSON.stringify(s?.on) === '["kuwait-towers"]' && s?.inert === 5, JSON.stringify(s));
  ok('…and the middle of the box belongs to it', s?.under === 'kuwait-towers', String(s?.under));
  ok('its bar is the one running', s?.current === 0 && s?.fill.length === 1 && s.fill[0] === 'running', JSON.stringify(s));

  await finishBar(p);
  await p.waitForTimeout(150);
  s = await show(p);
  ok('when its bar fills, the show moves on to the second', JSON.stringify(s?.on) === '["liberation-tower"]' && s?.current === 1, JSON.stringify(s));
  ok('…and a tap now lands on the second, not on the first under it', s?.under === 'liberation-tower', String(s?.under));

  await p.locator('[aria-label="اختار معلم"] button').nth(4).click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(150);
  s = await show(p);
  ok('tapping the fifth bar jumps to the fifth', JSON.stringify(s?.on) === '["souq-al-mubarakiya"]' && s?.current === 4, JSON.stringify(s));
  const label = await one(p, '[aria-label="اختار معلم"] button[aria-current="true"]', (e) => e.getAttribute('aria-label'));
  ok('…and the bar says where it is, in words', label === '٥ من ٦، سوق المباركية', String(label));

  const first = await one(p, '[data-landmark="kuwait-towers"] img', (e) => ({ w: e.naturalWidth, src: e.currentSrc, alt: e.getAttribute('alt') }));
  ok('the first picture loaded, from its generated files', first?.w > 0 && /\/home\/landmarks\/kuwait-towers-[0-9a-f]{10}-(480|960|1440)\.(avif|webp)$/.test(first.src), JSON.stringify(first));
  ok('…with an empty alt: the link names the place', first?.alt === '', JSON.stringify(first));
  ok('no page errors', errors.length === 0, errors.join(' | '));

  await ctx.close();
}
// Over the list it left no place on a phone's first screen, and after it 46
// cards were in the way. In it, the sixth card has to end a row, or the show
// leaves a hole beside it.
for (const [width, height] of [[320, 568], [390, 844], [700, 900], [1280, 800]]) {
  const { ctx, p } = await open('/', { width, height });
  const at = await p.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), left: Math.round(r.left), right: Math.round(r.right) }; };
    const show = document.querySelector('.landmark-show');
    const cards = [...document.querySelectorAll('[data-list] a.card-defer')].map(box);
    return show && { show: box(show), band: box(document.querySelector('[data-home-band]')), list: box(document.querySelector('[data-list]')), before: cards.slice(0, 6), after: cards.slice(6) };
  });
  ok(`${width}px: it stands in the list after the first six places`, !!at && at.before.every((c) => c.bottom <= at.show.top) && at.after.length >= 30 && at.after.every((c) => c.top >= at.show.bottom), JSON.stringify(at && { show: at.show, sixth: at.before[5], seventh: at.after[0] }));
  const last = at?.before.filter((c) => c.top === at.before[5].top) ?? [];
  ok('…with no hole beside the sixth', last.length > 0 && Math.min(...last.map((c) => c.left)) - at.list.left < 2 && at.list.right - Math.max(...last.map((c) => c.right)) < 2, JSON.stringify(last));
  ok('…and as wide as the home picture', !!at && Math.abs(at.show.right - at.show.left - (at.band.right - at.band.left)) < 2, JSON.stringify(at && [at.show, at.band]));
  await ctx.close();
}

console.log('\n── it can be stopped ──');
{
  const { ctx, p } = await open('/');
  const btn = p.getByRole('button', { name: 'وقّف العرض' });
  ok('a stop button, with a word on it', (await btn.count()) === 1 && (await btn.innerText().catch(() => '')).includes('وقّف'));
  const box = await btn.boundingBox().catch(() => null);
  ok('a full-size target for a finger', box && box.height >= 40, JSON.stringify(box));
  await btn.click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(100);
  let s = await show(p);
  ok('pressed, the running bar stops', s?.fill.length === 1 && s.fill[0] === 'paused', JSON.stringify(s?.fill));
  const drift = await p.evaluate(() => [...new Set(document.getAnimations().filter((a) => a.animationName === 'kb-a' || a.animationName === 'kb-b').map((a) => a.playState))]);
  ok('…and so does the picture\'s drift', JSON.stringify(drift) === '["paused"]', JSON.stringify(drift));
  ok('…and the button now offers «كمّل»', (await p.getByRole('button', { name: 'كمّل العرض' }).count()) === 1);
  await p.getByRole('button', { name: 'كمّل العرض' }).click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(100);
  s = await show(p);
  ok('pressed again, it runs again', s?.fill[0] === 'running', JSON.stringify(s?.fill));
  await ctx.close();
}
{
  const { ctx, p } = await open('/', { width: 1280, height: 800, touch: false });
  await p.locator('[data-landmark-box]').scrollIntoViewIfNeeded().catch(() => {});
  await p.locator('[data-landmark-box]').hover({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(100);
  const s = await show(p);
  ok('a mouse resting on it holds it', s?.fill[0] === 'paused', JSON.stringify(s?.fill));
  await p.mouse.move(5, 5);
  await p.waitForTimeout(100);
  ok('…and lets go when it leaves', (await show(p))?.fill[0] === 'running');
  await ctx.close();
}
{
  // Each slide is a picture a phone pays for: nobody watching, nothing moves on.
  const { ctx, p, pictures } = await open('/');
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await p.waitForTimeout(300);
  const off = await show(p);
  ok('scrolled off the screen, it stops', off?.fill.length === 1 && off.fill[0] === 'paused', JSON.stringify(off?.fill));
  const big = new Set(pictures.filter((u) => !u.includes('-card-')).map((u) => /landmarks\/([a-z-]+)-[0-9a-f]{10}/.exec(u)?.[1]));
  ok('…having asked for no slide after the second', [...big].every((s) => ORDER.indexOf(s) < 2), [...big].join(', '));
  await p.locator('[data-landmark-box]').scrollIntoViewIfNeeded().catch(() => {});
  await p.waitForTimeout(300);
  ok('…and goes on when it is back', (await show(p))?.fill[0] === 'running', JSON.stringify((await show(p))?.fill));
  await ctx.close();
}

console.log('\n── swipe ──');
{
  const { ctx, p } = await open('/', { width: 1280, height: 800, touch: false });
  // On a computer the hero is two screens tall: a drag at the box's page
  // position would land below the window and move nothing.
  await p.locator('[data-landmark-box]').scrollIntoViewIfNeeded().catch(() => {});
  const box = await p.locator('[data-landmark-box]').boundingBox().catch(() => null);
  const y = box ? box.y + box.height / 2 : 0;
  const drag = async (from, to) => {
    await p.mouse.move(from, y);
    await p.mouse.down();
    await p.mouse.move((from + to) / 2, y, { steps: 4 });
    await p.mouse.move(to, y, { steps: 4 });
    await p.mouse.up();
    await p.waitForTimeout(200);
  };
  if (box) {
    await drag(box.x + box.width * 0.3, box.x + box.width * 0.7);
    const moved = JSON.stringify((await show(p))?.on);
    ok('a drag towards the right moves on (the row reads right to left)', moved === '["liberation-tower"]', moved);
    ok('…and does not open the place it started on', !p.url().includes('/places/'), p.url());
    // From the second, so «goes back» cannot pass by never having moved.
    await drag(box.x + box.width * 0.7, box.x + box.width * 0.3);
    const back = JSON.stringify((await show(p))?.on);
    ok('a drag towards the left goes back', moved === '["liberation-tower"]' && back === '["kuwait-towers"]', back);
    ok('…still without opening it', !p.url().includes('/places/'), p.url());
  } else ok('the box is there to drag', false);
  const action = await one(p, '[data-landmark-box]', (e) => getComputedStyle(e).touchAction);
  ok('an up-and-down drag is left to the page (touch-action: pan-y)', action === 'pan-y', String(action));
  await ctx.close();
}
{
  // A real finger: touch events through CDP, so the pointer events are a touch's.
  const { ctx, p } = await open('/');
  const cdp = await ctx.newCDPSession(p);
  await p.locator('[data-landmark-box]').scrollIntoViewIfNeeded().catch(() => {});
  const box = await p.locator('[data-landmark-box]').boundingBox().catch(() => null);
  if (box) {
    const y = box.y + box.height / 2;
    const pts = (x) => [{ x, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(box.x + 100) });
    for (const x of [140, 190, 240, 290]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(box.x + x) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(250);
    ok('a finger swiping right on a phone moves on', JSON.stringify((await show(p))?.on) === '["liberation-tower"]', JSON.stringify((await show(p))?.on));
    ok('…and lands on no place page', !p.url().includes('/places/'), p.url());
  } else ok('the box is there to swipe', false);
  await ctx.close();
}

console.log('\n── reduced motion ──');
{
  const { ctx, p } = await open('/', { reducedMotion: 'reduce' });
  await p.locator('[data-landmark-box]').scrollIntoViewIfNeeded().catch(() => {});
  await p.waitForTimeout(700);
  const s = await show(p);
  ok('the first landmark stays on screen — not an empty box, not a spin through all six', JSON.stringify(s?.on) === '["kuwait-towers"]' && s?.under === 'kuwait-towers', JSON.stringify(s));
  ok('nothing in it runs: no bar, no drift', (await p.evaluate(() => document.getAnimations().filter((a) => ['landmark-fill', 'kb-a', 'kb-b'].includes(a.animationName)).length)) === 0);
  const full = await one(p, '[aria-label="اختار معلم"] button[aria-current="true"] .landmark-seg > span', (e) => getComputedStyle(e).transform);
  ok('its bar stands full, to say which one it is', full === 'none' || /^matrix\(1, 0, 0, 1/.test(String(full)), String(full));
  // A tap, not a click: Playwright's click is a mouse even on a phone, and a
  // mouse resting on the box holds the show — which would hide the very spin
  // this is here to catch. A bar tapped under reduced motion starts no
  // animation; if one ran, the global rule would end it at once and the show
  // would race through all six.
  // Counted, not sampled once: a show racing through six slides lands on the
  // one asked for one time in six, and a single read would pass it.
  await p.evaluate(() => {
    window.__fillEnds = 0;
    document.addEventListener('animationend', (e) => { if (e.animationName === 'landmark-fill') window.__fillEnds++; }, true);
  });
  await p.locator('[aria-label="اختار معلم"] button').nth(2).tap({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(600);
  const after = JSON.stringify((await show(p))?.on);
  const ends = await p.evaluate(() => window.__fillEnds);
  ok('the bars still work, and nothing moves on after a tap', after === '["grand-mosque"]' && ends === 0, `${after}, ${ends} bar(s) ended`);
  await ctx.close();
}

console.log('\n── the tag, the words and the shape, at five widths ──');
for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 800], [1920, 1080]]) {
  const { ctx, p } = await open('/', { width, height, touch: width < 600 });
  await p.locator('[data-landmark-box]').scrollIntoViewIfNeeded().catch(() => {});
  const wide = await p.evaluate(() => document.documentElement.scrollWidth);
  const m = await one(p, '[data-landmark-box]', (e) => {
    const b = e.getBoundingClientRect();
    const on = e.querySelector('[data-landmark].is-on');
    const tag = on?.querySelector('[data-illustrative]');
    const ts = tag && getComputedStyle(tag);
    // The drift at its far end, where the picture is at its biggest.
    for (const a of document.getAnimations()) if (['kb-a', 'kb-b'].includes(a.animationName)) a.currentTime = 6900;
    const pic = on?.querySelector('img')?.getBoundingClientRect();
    return {
      w: b.width, h: b.height,
      tag: tag ? { bg: ts.backgroundColor, color: ts.color, size: parseFloat(ts.fontSize), text: tag.textContent.trim(), hidden: tag.getAttribute('aria-hidden') } : null,
      up: pic ? b.top - pic.top : null, drifted: pic ? pic.width / b.width : 0,
      bare: pic ? pic.left > b.left + 0.5 || pic.right < b.right - 0.5 || pic.bottom < b.bottom - 0.5 : null,
    };
  });
  const want = width < 640 ? 6 / 5 : 16 / 9;
  ok(`${width}px: the box is ${width < 640 ? '6:5' : '16:9'}`, m && Math.abs(m.w / m.h - want) < 0.01, JSON.stringify(m && { w: m.w, h: m.h }));
  ok(`${width}px: no sideways scroll`, wide <= width, `${wide}px wide`);
  // 11px is the text floor (FLOOR in scripts/audit-type.mjs), the same number
  // audit:type holds every visible text to. It is written here, not imported,
  // because this suite reads the rendered page and not the audit's source.
  ok(`${width}px: «صورة توضيحية» on the slide, a solid dark chip of 11px or more`,
    m?.tag?.text === 'صورة توضيحية' && m.tag.bg === 'rgb(20, 18, 15)' && m.tag.color === 'rgb(255, 255, 255)' && m.tag.size >= 11 && m.tag.hidden === 'true', JSON.stringify(m?.tag));
  // It used to zoom from the middle and climb, which took the towers' tops off.
  ok(`${width}px: the drift takes nothing off a tower's top, and leaves no edge bare`, m?.drifted > 1.05 && Math.abs(m.up) < 0.5 && m.bare === false, JSON.stringify({ up: m?.up, drifted: m?.drifted, bare: m?.bare }));
  await ctx.close();
}

console.log('\n── its script does not arrive ──');
/** Every script of the page through `as(body, route)`. One still on its way when the page closes is nobody's. */
const scripts = (p, as) => p.route('**/_next/static/chunks/*.js', async (r) => {
  try {
    const got = await r.fetch();
    const body = await got.text();
    if (body.includes('data-landmark-box') && (await as(r)) === 'gone') return;
    await r.fulfill({ response: got, body });
  } catch { /* the page has closed */ }
});
{
  // Coming home from another view, where the script is asked for. Through
  // next/dynamic this was an error in render, and the whole screen was «صار خلل».
  // (With a service worker the request would be its own, out of route's sight.)
  const { ctx, p, errors } = await open('/explore/', { serviceWorkers: 'block' });
  let refused = 0;
  await scripts(p, async (r) => { refused++; await r.abort(); return 'gone'; });
  await p.locator('a[href="/"]:visible').first().click({ timeout: 5000 }).catch(() => {});
  await p.waitForSelector('[data-home-band]', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(600);
  const now = await p.evaluate(() => ({ cards: document.querySelectorAll('[data-list] [data-card-band]').length, show: document.querySelectorAll('[data-landmark-box], [data-landmarks-room]').length, broken: !!document.querySelector('[data-again]') }));
  ok('the home page stands without the show', refused > 0 && now.cards >= 40 && now.show === 0 && !now.broken, JSON.stringify({ refused, ...now }));
  ok('…with no page error', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
{
  // A slow line: the cards under it must not jump when the show lands.
  for (const [width, height, touch] of [[390, 844, true], [1280, 800, false]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: 'ar-KW', serviceWorkers: 'block' });
    const p = await ctx.newPage();
    await p.route('**openstreetmap.org**', (r) => r.abort());
    let land = () => {};
    const held = new Promise((r) => (land = r));
    await scripts(p, () => held);
    await p.goto(`${B}/`, { waitUntil: 'load' });
    await p.waitForSelector('[data-landmarks-room]', { timeout: 8000, state: 'attached' }).catch(() => {});
    await p.waitForTimeout(400);
    const top = () => p.evaluate(() => Math.round((document.querySelectorAll('[data-list] a.card-defer')[6]?.getBoundingClientRect().top ?? -1) + scrollY));
    const before = await top();
    land();
    await p.waitForSelector('[data-landmark-box]', { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(200);
    const after = await top();
    ok(`${width}px: the places under it do not move when it lands`, before > 0 && before === after && (await p.locator('[data-landmark-box]').count()) === 1, `${before} → ${after}`);
    await ctx.close();
  }
}

console.log('\n── in large letters ──');
for (const [px, width] of [[24, 320], [32, 320], [32, 390], [32, 768]]) {
  // The visitor's own letter size, which is what rem and the box's own query read.
  const large = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: [`--blink-settings=defaultFontSize=${px}`] });
  const ctx = await large.newContext({ viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: width < 600, locale: 'ar-KW', reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}/`, { waitUntil: 'networkidle' });
  const bad = [];
  for (let i = 0; i < 6; i++) {
    await p.locator('[aria-label="اختار معلم"] button').nth(i).click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(60);
    bad.push(...(await p.evaluate(({ want, screen }) => {
      const on = document.querySelector('.landmark-slide.is-on');
      const box = document.querySelector('[data-landmark-box]')?.getBoundingClientRect();
      if (!on || !box) return ['no slide'];
      const rect = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
      const [name, area] = on.querySelector('[data-landmark-words]').firstElementChild.children;
      const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const tag = on.querySelector('[data-illustrative]').getBoundingClientRect();
      const cue = on.querySelector('[data-landmark-words]').lastElementChild.getBoundingClientRect();
      const bars = document.querySelector('[aria-label="اختار معلم"]').getBoundingClientRect();
      const out = [];
      for (const [what, r] of [['name', rect(name)], ['area', rect(area)]]) {
        if (r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom) out.push(`${name.textContent}: its ${what} runs out of the box`);
        for (const [over, q] of [['tag', tag], ['cue', cue], ['bars', bars]]) if (q.width && hits(r, q)) out.push(`${name.textContent}: the ${over} is on its ${what}`);
      }
      if (on.dataset.landmark !== want) out.push(`the bar did not bring ${want} up`);
      // The screen's own width: a page too wide for a phone widens innerWidth with it.
      if (document.documentElement.scrollWidth > screen) out.push(`the page is ${document.documentElement.scrollWidth}px wide`);
      const pill = document.querySelector('[data-rotation]').getBoundingClientRect();
      if (pill.left < 0 || pill.right > screen) out.push('the stop button runs off the screen');
      return out;
    }, { want: ORDER[i], screen: width })));
  }
  ok(`${px / 16 * 100}% at ${width}px: every name and area whole, with nothing on them`, bad.length === 0, [...new Set(bad)].slice(0, 4).join('\n      '));
  await large.close();
}

console.log('\n── a tap opens the place ──');
{
  const { ctx, p } = await open('/');
  await p.locator('[data-landmark-box]').scrollIntoViewIfNeeded().catch(() => {});
  const box = await p.locator('[data-landmark-box]').boundingBox().catch(() => null);
  if (box) await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height * 0.6).catch(() => {});
  await p.waitForURL('**/places/kuwait-towers/**', { timeout: 5000 }).catch(() => {});
  ok('tapping the slide on screen lands on its page', p.url().includes('/places/kuwait-towers'), p.url());
  await ctx.close();
}

console.log('\n── the cards: the picture where the drawing stands ──');
{
  const { ctx, p } = await open('/explore/');
  const bands = await p.locator('[data-card-band]').evaluateAll((els) => els.map((e) => ({
    slug: e.closest('a')?.getAttribute('href')?.split('/')[2], kind: e.getAttribute('data-card-band'),
  })));
  const pics = bands.filter((b) => b.kind === 'picture');
  ok('/explore: the eight landmarks\' cards carry their picture', JSON.stringify(pics.map((b) => b.slug).sort()) === JSON.stringify([...PICTURED].sort()), JSON.stringify(pics.map((b) => b.slug)));
  // 38 of them: 46 on the list, since one that has closed is on none.
  ok('…and every other card keeps its drawing', bands.length >= 40 && bands.filter((b) => b.kind === 'icon').length === bands.length - PICTURED.length, `${bands.filter((b) => b.kind === 'icon').length} of ${bands.length}`);
  // Each measured on screen: a card off it is skipped by content-visibility
  // (.card-defer), and what it reports there is its placeholder, not its band.
  const heights = [];
  for (const slug of [...PICTURED, 'al-shaheed-park']) {
    const band = p.locator(`a[href="/places/${slug}/"] [data-card-band]`);
    await band.scrollIntoViewIfNeeded().catch(() => {});
    heights.push(Math.round(((await band.boundingBox().catch(() => null))?.height ?? 0) * 10) / 10);
  }
  ok('…in the same 58px band as a drawing', heights.every((h) => Math.abs(h - 58) < 0.5), JSON.stringify(heights));
  await p.evaluate(() => scrollTo(0, 0));
  const row = await p.evaluate(() => {
    const card = document.querySelector('a[href="/places/kuwait-towers/"]');
    const r = card.getBoundingClientRect();
    const mates = [...document.querySelectorAll('a[href^="/places/"]')].map((a) => a.getBoundingClientRect()).filter((b) => Math.abs(b.top - r.top) < 1);
    return { h: r.height, mates: mates.map((b) => b.height) };
  });
  ok('…so its card is exactly as tall as the one beside it', row.mates.length >= 2 && row.mates.every((h) => Math.abs(h - row.h) < 0.5), JSON.stringify(row));
  const card = await one(p, 'a[href="/places/kuwait-towers/"] [data-card-band]', (e) => {
    const tag = e.querySelector('[data-illustrative]');
    const chip = e.querySelector('[aria-label^="التقييم"]');
    const img = e.querySelector('img');
    const a = tag?.getBoundingClientRect();
    const b = chip?.getBoundingClientRect();
    const overlap = a && b ? !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top) : null;
    return { tag: tag?.textContent.trim(), bg: tag && getComputedStyle(tag).backgroundColor, chip: !!chip, overlap, alt: img?.getAttribute('alt'), loading: img?.getAttribute('loading') };
  });
  ok('…tagged «توضيحية», a solid dark chip', card?.tag === 'توضيحية' && card.bg === 'rgb(20, 18, 15)', JSON.stringify(card));
  ok('…not over the rating, which stays where it was', card?.chip === true && card.overlap === false, JSON.stringify(card));
  ok('…with an empty alt and a lazy load', card?.alt === '' && card.loading === 'lazy', JSON.stringify(card));
  await ctx.close();
}
{
  const { ctx, p } = await open('/explore/', { width: 320, height: 640 });
  const room = await p.locator('[data-card-band="picture"]').evaluateAll((els) => els.map((e) => e.querySelector('[data-illustrative]').getBoundingClientRect().width / e.getBoundingClientRect().width));
  ok('on the smallest phone\'s card the tag leaves the middle of the picture alone', room.length === 8 && room.every((r) => r < 0.42), JSON.stringify(room.map((r) => +r.toFixed(2))));
  await ctx.close();
}
{
  const { ctx, p } = await open('/');
  const rail = await p.locator('main a[href^="/places/"] [data-card-band]').evaluateAll((els) => Object.fromEntries(els.map((e) => [e.closest('a').getAttribute('href').split('/')[2], e.getAttribute('data-card-band')])));
  ok('the home list: all eight have their picture', PICTURED.every((s) => rail[s] === 'picture'), JSON.stringify(rail));
  await ctx.close();
}
{
  const { ctx, p } = await open('/places/liberation-tower/');
  const similar = await p.locator('section:has(h2:text("أماكن ثانية")) [data-card-band]').evaluateAll((els) => els.map((e) => e.getAttribute('data-card-band')));
  ok('«أماكن ثانية» on a landmark\'s page shows the pictures too', similar.length === 4 && similar.every((b) => b === 'picture'), JSON.stringify(similar));
  await ctx.close();
}
{
  const { ctx, p } = await open('/search/');
  const kt = await one(p, 'main a[href="/places/kuwait-towers/"] [data-card-band]', (e) => e.getAttribute('data-card-band'));
  ok('/search\'s picks show it', kt === 'picture', String(kt));
  await ctx.close();
}
{
  const { ctx, p } = await open('/salem/');
  const box = p.locator('#salem-q');
  await box.fill('أبراج الكويت', { timeout: 5000 }).catch(() => {});
  await box.press('Enter').catch(() => {});
  await p.locator('[role="log"] [data-card-band]').first().waitFor({ timeout: 12000 }).catch(() => {});
  const bands = await p.locator('[role="log"] a[href="/places/kuwait-towers/"] [data-card-band]').evaluateAll((els) => els.map((e) => e.getAttribute('data-card-band')));
  ok('…and so do سالم\'s answers', bands.length > 0 && bands.every((b) => b === 'picture'), JSON.stringify(bands));
  await ctx.close();
}

console.log('\n── the top of a landmark\'s page ──');
for (const [width, height] of [[390, 844], [768, 1024], [1280, 800]]) {
  const { ctx, p } = await open('/places/liberation-tower/', { width, height, touch: width < 1000 });
  const h = await one(p, '[data-place-hero]', (e) => {
    const b = e.getBoundingClientRect();
    const img = e.querySelector('img');
    return {
      kind: e.getAttribute('data-hero-kind'), w: b.width, h: b.height, header: e.closest('[data-place-header]').getBoundingClientRect().height,
      alt: img?.getAttribute('alt'), loading: img?.getAttribute('loading'), priority: img?.getAttribute('fetchpriority'),
      loaded: img?.complete && img.naturalWidth > 0, tag: e.querySelector('[data-illustrative]')?.textContent.trim(), h1Bottom: document.querySelector('h1').getBoundingClientRect().bottom,
    };
  });
  ok(`${width}px: it holds the picture`, h?.kind === 'picture' && h.loaded, JSON.stringify(h));
  if (width < 640) ok(`${width}px: whole, at 3:2`, h && Math.abs(h.w / h.h - 1.5) < 0.01, JSON.stringify(h && { w: h.w, h: h.h }));
  // It stood empty under the picture where the words beside it are the taller.
  else ok(`${width}px: as tall as the box it is in, and no less than 3:2`, h && Math.abs(h.h - h.header) < 1 && h.w / h.h < 1.51, JSON.stringify(h && { w: h.w, h: h.h, header: h.header }));
  ok(`${width}px: tagged, its alt saying what it is, and loaded first`, h?.tag === 'صورة توضيحية' && h.alt.startsWith('صورة توضيحية: ') && h.loading === 'eager' && h.priority === 'high', JSON.stringify(h));
  ok(`${width}px: the name is still on the first screen`, h && h.h1Bottom <= height, String(h?.h1Bottom));
  await ctx.close();
}

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
