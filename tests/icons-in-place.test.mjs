import { chromium } from 'playwright';
import { loadCatalogue } from './catalogue.mjs';
import { makeCheck, makeSection } from './harness/check.mjs';

/**
 * The icons where they stand (23 December, «improve icons», «create icons»).
 *
 * audit:icons measures the drawings and never sees a page, so nothing held them
 * to their places:
 *
 *   1. the tab you are on is solid and the rest are outlines, on every address
 *      that has the bar and for the two tabs that come and go;
 *   2. a kind of place has the sun and the sea in it on a white chip and on the
 *      black one it becomes when chosen, where only its line turns white;
 *   3. every fact under a place's name has a sign, and on a phone four facts are
 *      still one line. The day the signs went in, the last fact fell onto a line
 *      of its own on five pages. And every sign has a colour in it: with the kind
 *      in two colours and the rest plain black, one row of pills was two sets;
 *   4. the form's kinds of place have the same black line as everywhere, where the
 *      word beside them is grey;
 *   5. a map pin draws its place at the weight its size calls for.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

const phone = async (init) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  // A colour of theme.css, as the page computes it.
  await ctx.addInitScript(() => {
    window.token = (name) => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.color = `var(--color-${name})`;
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    };
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  await p.route(/openstreetmap\.org/, (r) => r.abort());
  return { ctx, p };
};

await section('1. the tab you are on is solid, and only that one', async () => {
  const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const live = {
    'wain:orders': [{ id: '3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', token: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', reference: '3F2B1C', placeSlug: 'kuwait-towers', placeNameAr: 'أبراج الكويت', totalFils: 2750, pickupAt: '18:30', placedAt: new Date().toISOString() }],
    'wain:queue': [{ id: '9f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', token: 'b1c2d3e4f5a60718293a4b5c6d7e8f90', number: 7, placeSlug: 'kuwait-towers', placeNameAr: 'أبراج الكويت', salonKind: 'men', day, joinedAt: new Date().toISOString() }],
  };
  const { ctx, p } = await phone({ fn: (l) => { for (const [k, v] of Object.entries(l)) localStorage.setItem(k, JSON.stringify(v)); }, arg: live });
  const here = [['/', 'الأماكن'], ['/map/', 'الخريطة'], ['/callcenter/', 'شوق'], ['/salem/', 'سالم'], ['/places/kuwait-towers/', 'الأماكن'], ['/orders/', 'طلباتي'], ['/queue/', 'دوري']];
  for (const [path, name] of here) {
    await p.goto(B + path, { waitUntil: 'networkidle' });
    // The live two are drawn a tick after the page, once their module is read.
    await p.waitForFunction(() => document.querySelectorAll('nav[aria-label="تنقّل التطبيق"] a').length === 6);
    const tabs = await p.locator('nav[aria-label="تنقّل التطبيق"] a').evaluateAll((els) =>
      els.map((e) => ({ name: e.textContent.trim(), here: e.getAttribute('aria-current') === 'page', solid: !!e.querySelector('svg [fill="currentColor"]') })));
    const solid = tabs.filter((t) => t.solid);
    ok(`${path}: «${name}» is solid, the other five are outlines`, solid.length === 1 && solid[0].name === name && solid[0].here, JSON.stringify(tabs));
  }
  await ctx.close();
});

await section('2. a kind of place keeps its colours when it is chosen', async () => {
  const { ctx, p } = await phone();
  await p.goto(`${B}/explore/?category=coffee`, { waitUntil: 'networkidle' });
  const { chips, sun, sea, mark, held, ink } = await p.evaluate(() => {
    const chips = [...document.querySelectorAll('[data-rail] button')].map((b) => {
      const svg = b.querySelector('svg');
      const used = [...(svg?.children ?? [])].flatMap((s) => { const c = getComputedStyle(s); return [c.fill, c.stroke]; });
      return { name: b.textContent.trim(), chosen: b.getAttribute('aria-pressed') === 'true', line: svg && getComputedStyle(svg).stroke, used: [...new Set(used)].filter((c) => c !== 'none') };
    });
    return { chips, sun: window.token('coral-200'), sea: window.token('coral-600'), mark: window.token('coral-400'), held: window.token('coral-100'), ink: window.token('ink-900') };
  });
  const white = 'rgb(255, 255, 255)';
  ok('every chip in the row has its picture', chips.length === 9 && chips.every((c) => c.line), JSON.stringify(chips));
  // Chosen, the chip is red, so its second colour turns blush. On white the filled part is
  // the lighter red (the black line shows on it) and the water is a line of the full red.
  const second = (c) => (c.chosen ? [held] : [mark, sea]);
  const both = (c) => c.used.includes(sun) && second(c).some((x) => c.used.includes(x));
  ok('each has the sun and a second colour in it', chips.every(both),
    chips.filter((c) => !both(c)).map((c) => `${c.name}: ${c.used.join(' ')}`).join('\n      '));
  ok('and no colour of its own beside them', chips.every((c) => c.used.every((u) => [sun, ...second(c), ink, white, c.line].includes(u))),
    chips.map((c) => `${c.name}: ${c.used.join(' ')}`).join('\n      '));
  const chosen = chips.filter((c) => c.chosen);
  ok('the chosen one, on red, has a white line', chosen.length === 1 && chosen[0].name === 'قهوة' && chosen[0].line === white, JSON.stringify(chosen));
  ok('and the rest have a dark one', chips.filter((c) => !c.chosen).every((c) => c.line !== white));
  await ctx.close();
});

await section('3. the facts under a place’s name', async () => {
  const { ctx, p } = await phone();
  // The catalogue, not the home page's list: a place that has closed is not on it.
  const { places } = await loadCatalogue();
  const bare = [];
  const broken = [];
  const plain = [];
  let signs = 0;
  for (const { slug } of places) {
    const path = `/places/${slug}/`;
    await p.goto(B + path, { waitUntil: 'domcontentloaded' });
    const facts = await p.evaluate(async () => {
      await document.fonts.ready;
      const colours = ['coral-100', 'coral-200', 'coral-400', 'coral-600'].map(window.token);
      return [...document.querySelectorAll('header[data-place-header] li')].map((li) => ({
        says: li.textContent.trim(),
        sign: !!li.querySelector('svg'),
        // The rating's star is the colour itself, and the rest have it inside a black line.
        coloured: [...li.querySelectorAll('svg *')].some((s) => colours.includes(getComputedStyle(s).fill)),
        top: Math.round(li.getBoundingClientRect().top),
      }));
    });
    signs += facts.length;
    for (const f of facts) if (!f.coloured) plain.push(`${path}: ${f.says}`);
    if (!facts.length || facts.some((f) => !f.sign || !f.says)) bare.push(`${path}: ${facts.filter((f) => !f.sign).map((f) => f.says).join(', ') || 'no facts'}`);
    if (facts.length <= 4 && new Set(facts.map((f) => f.top)).size > 1) broken.push(path);
  }
  ok(`every fact has a sign and a word, on all ${places.length} pages`, places.length > 0 && bare.length === 0, bare.join('\n      '));
  ok('four facts are one line at 390px', broken.length === 0, broken.join(' '));
  ok(`every one of the ${signs} signs has a colour in it`, signs > 0 && plain.length === 0, `${plain.length} plain: ${plain.slice(0, 6).join(', ')}`);
  await ctx.close();
});

await section('4. the kinds of place in the form', async () => {
  const { ctx, p } = await phone();
  await p.goto(`${B}/add/`, { waitUntil: 'networkidle' });
  const row = p.getByRole('radiogroup', { name: 'التصنيف' });
  await row.getByRole('radio', { name: 'قهوة' }).click();
  await p.waitForFunction(() => document.querySelector('[role="radio"][aria-checked="true"]'));
  await p.waitForTimeout(400); // the chip's own colours take 150ms to turn
  const { kinds, ink } = await row.evaluate((el) => {
    const kinds = [...el.querySelectorAll('[role="radio"]')].map((b) => ({ name: b.textContent.trim(), chosen: b.getAttribute('aria-checked') === 'true', line: getComputedStyle(b.querySelector('svg')).stroke, word: getComputedStyle(b).color }));
    return { kinds, ink: window.token('ink-900') };
  });
  const rest = kinds.filter((k) => !k.chosen);
  ok('the ones not chosen have a black line, whatever the word beside it', rest.length === 7 && rest.every((k) => k.line === ink), JSON.stringify(rest));
  const [on] = kinds.filter((k) => k.chosen);
  ok('and the chosen one turns white with its word', on?.name === 'قهوة' && on.line === on.word && on.line !== ink, JSON.stringify(on));
  await ctx.close();
});

await section('5. a map pin draws its place at the weight it was drawn for', async () => {
  const { ctx, p } = await phone();
  await p.goto(`${B}/map/`, { waitUntil: 'load' });
  await p.waitForSelector('[data-map-frame] svg[viewBox="0 0 48 48"]');
  await p.waitForTimeout(400);
  // PlaceIcon reads its size from the class to choose its line (3 at 16px down to 2 at 80px).
  // The pins pass «size-[20px]», which it did not read, so every pin was drawn for 40px.
  const pins = await p.locator('[data-map-frame] svg[viewBox="0 0 48 48"]:not([data-colour])').evaluateAll((els) =>
    els.map((e) => ({ px: parseFloat(getComputedStyle(e).width), line: +e.getAttribute('stroke-width') })));
  const want = (px) => 3 - Math.min(1, Math.max(0, (px - 16) / 64));
  const thin = pins.filter((q) => Math.abs(q.line - want(q.px)) > 0.01);
  ok('every pin\u2019s drawing has its size\u2019s line', pins.length > 5 && !thin.length, `${pins.length} pins, off: ${JSON.stringify(thin.slice(0, 3))}`);
  await ctx.close();
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
if (fails.length) console.log('failed:\n  ' + fails.join('\n  '));
process.exit(fails.length ? 1 : 0);
