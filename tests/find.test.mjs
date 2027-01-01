import { chromium } from 'playwright';

/**
 * The dial, then the choice it now leads to.
 *
 * The dial used to open its own panel — the five nearest places, ranked live
 * against a GPS fix. That panel is gone; the dial is a plain link to her call
 * centre now, where the real choice is: call شوق, or type to سالم. The
 * call has to be proved a real one rather than assumed, because the first
 * draft nested the real ShouqCallButton inside a second, outer <button> whose
 * own onClick did the navigation — which silently made the OUTER button the
 * only thing that ever fired. Tapping it moved to /search having placed no call
 * at all. `wain-ai:call` firing is the proof that would have caught it; a
 * navigation to /search alone would not have, because the outer button produced
 * that too.
 *
 * Since 14 October the two are two agents: the call is شوق's
 * (NEXT_PUBLIC_ELEVENLABS_AGENT_ID), the typing is سالم's
 * (NEXT_PUBLIC_ELEVENLABS_SALEM_AGENT_ID); lib/wain-ai.ts says why nothing
 * falls back from one to the other. The earlier reversals of his identity are
 * in CLAUDE.md, not here.
 *
 * Since 23 December /find is her call centre (ShouqCenter), the same screen as
 * /callcenter: her card with the call on it and his under it, where it had two
 * full-screen photographs. What is asserted here is what both are for, and
 * where a call button may be; the rest of that screen, its numbers and its
 * recent calls, is callcenter.test.mjs's.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck, makeSection } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
// A step that throws is a red in its own part, and the parts after it still run:
// one button too many used to end the whole file with no count at all.
const section = makeSection(ok);

async function fresh(path) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW',
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  return { ctx, p, errors };
}

await section('the dial no longer opens its own panel', async () => {
  const { ctx, p, errors } = await fresh('/');
  // To /callcenter/ since 23 December: one screen, and that is its own address.
  const dial = p.locator('a[href="/callcenter/"][data-hero-sun]');
  ok('the dial is a link to her call centre', await dial.isVisible());
  ok('it no longer promises a distance figure', !(await p.locator('text=كم حواليك').count()));
  // Less text, on request: the question and one thing to do. It carried four
  // lines, one of them («اضغط ودوّر حواليك») untrue since the dial stopped
  // ranking places around you.
  const said = (await dial.innerText()).split('\n').map((t) => t.trim()).filter(Boolean);
  ok('the dial says two things: the question and «كلّم شوق»', JSON.stringify(said) === JSON.stringify(['إلى وين؟', 'كلّم شوق']), JSON.stringify(said));
  ok('and its name still says where it leads', (await dial.getAttribute('aria-label'))?.includes('كلّم شوق'));
  await dial.click();
  await p.waitForURL('**/callcenter/**');
  ok('tapping it lands there', p.url().includes('/callcenter/'));
  ok('no page errors on the way', errors.length === 0);
  await ctx.close();
});

await section('letters twice as large: the words on the sun stay on it', async () => {
  const { ctx, p } = await fresh('/');
  await p.addStyleTag({ content: 'html{font-size:200%!important}' });
  await p.waitForTimeout(200);
  // Each on one line, and every corner of the two inside the disc.
  const seen = await p.evaluate(() => {
    const sun = document.querySelector('[data-hero-sun]').getBoundingClientRect();
    const c = { x: sun.left + sun.width / 2, y: sun.top + sun.height / 2 };
    return [...document.querySelectorAll('.home-hero-title, .home-hero-go')].map((e) => {
      const r = e.getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(e);
      const lines = new Set([...words.getClientRects()].map((q) => Math.round(q.top))).size;
      const far = Math.max(...[[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].map(([x, y]) => Math.hypot(x - c.x, y - c.y)));
      return { lines, out: Math.round(far - sun.width / 2), px: Math.round(parseFloat(getComputedStyle(e).fontSize)) };
    });
  }).catch(() => []);
  ok('two of them, each on one line', seen.length === 2 && seen.every((x) => x.lines === 1), JSON.stringify(seen));
  ok('and inside the disc', seen.length === 2 && seen.every((x) => x.out <= 0), JSON.stringify(seen));
  await ctx.close();
});

const HERS = 'section[aria-label="اتصال"]';
const HIS = 'section[aria-label="اكتب"]';

await section('/find offers the two: call her, or write to him', async () => {
  const { ctx, p, errors } = await fresh('/find/');
  // The real ShouqCallButton — its accessible name names شوق, which a
  // bespoke look-alike button would have no reason to get right.
  const shouqButton = p.locator(HERS).getByRole('button', { name: /شوق/ });
  const typeLink = p.locator(HIS).getByRole('link', { name: 'اكتب له' });
  ok('كلّم شوق is offered, as the real call button', await shouqButton.isVisible());
  ok('typing to him is offered too', await typeLink.isVisible());
  ok('her card is شوق\'s alone: سالم is not named on it', await p.locator(HERS, { hasText: 'سالم' }).count() === 0);
  ok('and his names سالم', await p.locator(HIS, { hasText: 'سالم' }).isVisible());
  // 7 October: the way to write was a 26px pill that read as a label, its
  // heading was a bare «اكتب», and both halves wore a «في الكويت» pill. 44 now
  // and not 48: he is a card under hers, and 44 is the floor for a button.
  const typeBox = await typeLink.boundingBox();
  ok('«اكتب له» is a real button, at least 44px tall', (typeBox?.height ?? 0) >= 43.5, String(typeBox?.height));
  ok('his card\'s heading names him', /سالم/.test((await p.locator(`${HIS} h2`).textContent()) ?? ''));
  ok('one «في الكويت» on the page, not one per card', (await p.getByText(/في الكويت$/).count()) === 1, String(await p.getByText(/في الكويت$/).count()));
  const box = await shouqButton.boundingBox();
  // The big call variant (size-24, 96px) against the sm default (size-8,
  // 32px) — the one thing a screenshot proves and an accessible-name check
  // does not: that the prop actually reached the rendered button.
  ok('the button is the big call size, not the inline default', box.width >= 88);
  ok('no page errors', errors.length === 0);
  await ctx.close();
});

await section('the typing option leads to سالم\'s chat page', async () => {
  const { ctx, p } = await fresh('/find/');
  await p.locator(HIS).getByRole('link', { name: 'اكتب له' }).click();
  await p.waitForURL('**/salem/**');
  ok('landed on /salem', p.url().includes('/salem'));
  await ctx.close();
});

// On request, 2 October («one call icon, big, at the centre, a big mobile with
// "call"»). It was her photo full-bleed under a scrim, with an 80px portrait
// for a button; then a drawn handset; and since 23 December a place's header
// with her in it. The button has not changed through any of it, nor what it has
// to be: at a phone, a small phone and a desktop.
await section('her card has one big call button, in the middle', async () => {
  for (const [width, height] of [[390, 844], [320, 568], [1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, locale: 'ar-KW' });
    const p = await ctx.newPage();
    await p.goto(`${B}/find/`, { waitUntil: 'networkidle' });
    const m = await p.evaluate((hers) => {
      const card = document.querySelector(hers);
      const buttons = [...(card?.querySelectorAll('button[data-shouq-launcher]') ?? [])];
      const btn = buttons[0];
      const r = (e) => e?.getBoundingClientRect();
      const label = [...(card?.querySelectorAll('span') ?? [])].find((e) => e.textContent.trim() === 'اتصال');
      return {
        buttons: buttons.length,
        card: card ? { l: r(card).left, rt: r(card).right, w: r(card).width } : null,
        btn: btn ? { l: r(btn).left, w: r(btn).width, h: r(btn).height, top: r(btn).top } : null,
        photo: !!card?.querySelector('img[src^="/find/shouq-"]'),
        bg: btn ? getComputedStyle(btn).backgroundColor : null,
        btnImg: !!btn?.querySelector('img'),
        btnSvg: !!btn?.querySelector('svg'),
        labelBelow: !!(label && btn && r(label).top >= r(btn).bottom - 1),
        name: btn?.getAttribute('aria-label') ?? '',
      };
    }, HERS);
    const tag = `${width}×${height}`;
    ok(`${tag}: her card is inside the screen, with one call button on it`,
      m.buttons === 1 && !!m.card && m.card.l >= 0 && m.card.rt <= width, JSON.stringify(m));
    ok(`${tag}: the button is centred on it and big (≥ 88px)`,
      !!m.btn && !!m.card && Math.abs((m.btn.l + m.btn.w / 2) - (m.card.l + m.card.w / 2)) <= 2 && m.btn.w >= 88 && m.btn.h >= 88,
      JSON.stringify(m.btn));
    ok(`${tag}: it is a call button — green with a handset, not her portrait`, m.bg === 'rgb(31, 111, 61)' && m.btnSvg && !m.btnImg, `${m.bg} svg=${m.btnSvg} img=${m.btnImg}`);
    ok(`${tag}: her photo is on the card`, m.photo);
    ok(`${tag}: «اتصال» is printed under it, and its name starts with that word`, m.labelBelow && m.name.startsWith('اتصال'), m.name);
    await ctx.close();
  }
});

await section('كلّم شوق places a call, not just a navigation', async () => {
  const { ctx, p } = await fresh('/find/');
  const calledEvents = await p.evaluate(() => {
    window.__calls = 0;
    window.addEventListener('wain-ai:call', () => { window.__calls++; });
    return true;
  });
  ok('the listener attached', calledEvents === true);
  await p.locator(HERS).getByRole('button', { name: /شوق/ }).click();
  await p.waitForURL('**/search/**', { timeout: 8000 });
  const calls = await p.evaluate(() => window.__calls);
  ok('the tap requested a real call (wain-ai:call fired)', calls === 1);
  ok('and it also landed on /search, where the answer appears', p.url().includes('/search'));
  await ctx.close();
});

await section('what it says depends on when it is read', async () => {
  // A frozen clock, so the hour is chosen rather than whatever the machine
  // says. 09:00 UTC on 15 July is noon in Kuwait — summer, and the heat of the
  // day, when the old page offered the beach.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-07-15T09:00:00Z'));
  await p.goto(`${B}/find/`, { waitUntil: 'networkidle' });
  const said = () => p.locator(`${HERS} p`).first().textContent();
  ok('a July noon offers somewhere cool, and no sea', (await said()) === 'هلا! تبي غدا، مول مكيّف، ولا طلعة عيال؟', await said());
  await ctx.close();

  // A January morning, the tab left open across noon: the line changes on
  // the hour without a reload.
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-KW' });
  const q = await ctx2.newPage();
  await q.clock.install({ time: new Date('2026-01-10T08:59:00Z') });
  await q.goto(`${B}/find/`, { waitUntil: 'networkidle' });
  const greet = () => q.locator(`${HERS} p`).first().textContent();
  const morning = await greet();
  ok('11:59 in Kuwait in January: good morning, and the walk by the sea',
    morning.startsWith('صباح الخير!') && morning.includes('مشي على البحر'), morning);
  await q.clock.runFor(2 * 60_000);
  const noon = await greet();
  ok('two minutes later, past noon, without a reload', noon.startsWith('هلا!') && noon.includes('غدا'), noon);
  await ctx2.close();

  // And the HTML, before any script: the three things that are right at any
  // hour. One line now, on her card (findLine); the call sheet still says the
  // long one, and find-moment.test.mjs holds both to the same words.
  const html = await (await fetch(`${B}/find/`)).text();
  ok('the static page carries the any-hour greeting until it knows the hour',
    html.includes('هلا! تبي قهوة، بحر، ولا طلعة عيال؟'));
});

// 1 October, asked for: «keep call شوق only one button call». There were
// three — /find's, one in the /search box and one in the search dead end —
// one offer drawn three times. Hers is on her call centre and nowhere else;
// his is beside it on his card (23 December), and in his chat's header (7
// October). Every ShouqCallButton says whose it is in data-shouq-launcher, so
// that is what is read. The routes are the ones a visitor actually lands on,
// not only the pages that were changed.
await section('one call button for each of them, and where', async () => {
  const routes = [
    ['/callcenter/', 'shouq salem'], ['/find/', 'shouq salem'], ['/salem/', 'salem'],
    ['/', ''], ['/search/', ''], ['/search/?q=قهوة', ''], ['/search/?q=صيدلية', ''],
    ['/explore/', ''], ['/places/kuwait-towers/', ''],
  ];
  for (const [path, want] of routes) {
    const { ctx, p } = await fresh(path);
    await p.waitForTimeout(300);
    const got = (await p.locator('button[data-shouq-launcher]:visible').evaluateAll((all) => all.map((b) => b.getAttribute('data-shouq-launcher')))).join(' ');
    ok(`${path}: ${want ? `the call buttons are ${want.replace('shouq', 'hers').replace('salem', 'his').replace(' ', ' and ')}` : 'no call button'}`, got === want, `found «${got}»`);
    await ctx.close();
  }
  // And the way from /search to it is a link to her screen, not a second button.
  const { ctx, p } = await fresh('/search/');
  ok('/search still names the call, as a link to her call centre',
    await p.locator('main a[href="/callcenter/"]:visible', { hasText: /كلّمي? شوق/ }).count() === 1);
  await ctx.close();
});

await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nكل شي تمام');
console.log(`${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
