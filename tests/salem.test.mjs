import { chromium } from 'playwright';

/**
 * سالم's typed chat at /salem, as the LIVE site ships it: the free build.
 *
 * Since 2 October the live site carries no ElevenLabs at all (src/lib/wain-ai.ts
 * — the account ran dry and the widget printed its quota error in English over
 * our own call sheet). Before this, a build without the agent showed «المحادثة
 * مو متاحة الحين» on a disabled box under a notice that the chat was being
 * saved: a dead end that also claimed something untrue. Now سالم answers from
 * وين's own search inside the page.
 *
 * What this holds, all of it on the default build that run-hangout serves:
 * nothing is sent anywhere (no WebSocket is even constructed, no request
 * leaves for any voice host), the box works from the first frame, a typed
 * question gets a sentence plus the real place cards and the hangout panel,
 * a miss gets a way on rather than silence, the notice says what is true, and
 * the layout keeps the newest answer and the box on screen.
 *
 * The socket client — the sandbox build, staging only — is
 * tests/salem-agent.test.mjs, run by run-shouq against its agent export.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck, makeSection } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
// Each part of this file is a section: a wait that times out is one red line
// named after its part, and the parts after it still run. Before this the
// file ended at its first unguarded wait — three results and no total, 29
// parts never run.
const section = makeSection(ok);

async function fresh(path, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  // Count every WebSocket the page tries to open, and every request to a
  // voice host — the free build must make neither.
  await ctx.addInitScript(() => {
    window.__sockets = 0;
    const Real = window.WebSocket;
    window.WebSocket = function (...a) { window.__sockets++; return new Real(...a); };
  });
  const p = await ctx.newPage();
  // A broken page costs each part this much, not the 30 seconds Playwright's
  // default would: a page that never shows its box is then ~a minute of red,
  // not a quarter of an hour. Passing waits are far shorter than this.
  p.setDefaultTimeout(10_000);
  // A winter evening, 19:00 in Kuwait: the starters and the buttons follow the
  // hour and the season (lib/salem-suggest.ts), and this is the moment whose
  // starters are the four the parts below click by name.
  await p.clock.setFixedTime(new Date('2027-01-15T16:00:00Z'));
  const errors = [];
  const voiceHosts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => { if (/elevenlabs|\/api\/tts\.php/.test(r.url())) voiceHosts.push(r.url()); });
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  return { ctx, p, errors, voiceHosts };
}

/** Type a question and wait for سالم's answer to it (soft: never throws).
 *  The typing dots are a `p` in the log too, so they are not counted, and the
 *  wait lasts until they are gone: counted, the visitor's line and the dots
 *  were already «two more» before any answer had come. */
async function ask(p, q) {
  const LINES = '[role="log"] p:not([data-typing])';
  const before = await p.locator(LINES).count();
  try {
    await p.locator('#salem-q').fill(q, { timeout: 3000 });
    await p.locator('#salem-q').press('Enter', { timeout: 3000 });
  } catch {
    return; // a box that cannot be typed into fails the assertions after it, not the run
  }
  await p.waitForFunction(([sel, n]) =>
    document.querySelectorAll(sel).length >= n + 2 && !document.querySelector('[role="log"] [data-typing]'),
  [LINES, before], { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(300);
}

/** What he said last: his bubbles are the start-side lines of the log. */
const lastSaid = async (p) =>
  (await p.locator('[role="log"] div[data-line].justify-start > p').last().textContent({ timeout: 2000 }).catch(() => '')) ?? '';

await section('/salem works with nothing behind it but the page', async () => {
  const { ctx, p, errors, voiceHosts } = await fresh('/salem/');
  ok('the header names سالم', await p.locator('header', { hasText: 'سالم' }).isVisible());
  // The heading itself: the call pill «كلّم سالم» and the status line carry his
  // name too, so the header's text cannot tell a heading that said شوق from
  // one that said سالم. Soft, so a missing heading is one
  // red line and not the end of the part.
  const heading = await p.locator('header h1').textContent({ timeout: 2000 }).catch(() => null);
  ok('and its heading is his name', heading?.trim() === 'سالم', String(heading));
  ok('and says he is ready, not connecting or unavailable',
    await p.locator('header', { hasText: 'جاهز' }).isVisible() && !(await p.locator('text=مو متاحة').count()));
  ok('he greets first, in words this page owns', await p.locator('[role="log"] >> text=أدوّر لك بين أماكن وين').isVisible());
  ok('the box is usable from the first frame', await p.locator('#salem-q').isEnabled({ timeout: 3000 }).catch(() => false));
  // The starters arrive with the help module (none is in the HTML).
  ok('the starters are offered', await p.getByRole('button', { name: 'قهوة هادية', exact: true }).waitFor({ timeout: 4000 }).then(() => true).catch(() => false));
  const starter = await p.getByRole('button', { name: 'قهوة هادية', exact: true }).boundingBox().catch(() => null);
  ok('a starter is a 40px chip', (starter?.height ?? 0) >= 39.5, String(starter?.height));
  ok('no WebSocket is opened', (await p.evaluate(() => window.__sockets)) === 0);
  ok('no page errors', errors.length === 0, errors.join(' | '));

  const notice = await p.locator('form').evaluate((f) => f.previousElementSibling?.textContent ?? '');
  ok('the notice says what is true: nothing leaves the device', notice.includes('يبقى بجهازك'), notice);
  ok('and no longer claims the chat is saved', !notice.includes('تنحفظ'), notice);
  ok('nothing on the page names the voice provider', !(await p.locator('body').innerText()).includes('ElevenLabs'));

  console.log('\n── a question gets an answer, the places, and the group panel ──');
  await ask(p, 'قهوة');
  ok('the visitor\'s line is drawn', await p.locator('[role="log"] p', { hasText: /^قهوة$/ }).count() === 1);
  const reply = (await p.locator('[role="log"] p.bg-white').last().textContent({ timeout: 2000 }).catch(() => '')) ?? '';
  ok('he answers with a sentence that names a place', reply.length > 20 && !reply.includes('ما لقيت'), reply);
  ok('his face sits beside his reply', await p.locator('[role="log"] p.bg-white').last().evaluate((b) => b.previousElementSibling?.tagName === 'IMG'));
  ok('the real place cards follow it', await p.locator('[role="log"] a[href^="/places/"]').count() >= 1);
  ok('with the send-to-the-group panel', await p.locator('[role="log"] h2', { hasText: 'رسّلها للربع' }).count() >= 1);
  ok('the starters leave once the conversation has begun', await p.getByRole('button', { name: 'قهوة هادية' }).count() === 0);

  console.log('\n── a miss is said, with a way on ──');
  const cards = await p.locator('[role="log"] a[href^="/places/"]').count();
  await ask(p, 'زززققق');
  ok('a question nothing matches says so', await p.locator('[role="log"] p', { hasText: 'ما لقيت شي يطابق' }).count() === 1);
  ok('and draws no cards for it', (await p.locator('[role="log"] a[href^="/places/"]').count()) === cards);

  ok('still no socket, and no request to any voice host, after all of it',
    (await p.evaluate(() => window.__sockets)) === 0 && voiceHosts.length === 0, voiceHosts.join(', '));
  await ctx.close();
});

await section('a finger on a card does not move the map under it (iPhone)', async () => {
  // On an iPhone a finger «enters» a card at touchstart; choosing it popped
  // its pin out of a map bubble, and WebKit's ContentChangeObserver reads new
  // content under a tap as a hover menu and drops the click — the first tap on
  // any card but the first opened nothing (8 October). Chromium has no such
  // observer, so what is held here is the cause: a finger's pointerenter
  // lights nothing, and a mouse's lights the card (so the check can see the
  // ring). Since 2 December a mouse only LIGHTS it: the share panel's place is
  // moved by a choice alone (C8, the section after this one).
  const { ctx, p } = await fresh('/salem/');
  await ask(p, 'قهوة');
  const second = p.locator('[data-salem-places]').last().locator('li[data-slug]').nth(1);
  const ringed = () => second.evaluate((li) => li.className.includes('ring-sun-400'), null, { timeout: 2000 }).catch(() => null);
  // What a tap sends on iOS, and what a mouse sends: a pointerover of its
  // own type, then the mouseover every tap also produces for compatibility.
  const enter = (type) => second.evaluate((li, t) => {
    const card = li.querySelector('a') ?? li;
    card.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: t, isPrimary: true, relatedTarget: null }));
    card.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: null }));
  }, type, { timeout: 2000 }).catch(() => {});
  ok('the answer has a second card to touch', (await second.count()) === 1);
  ok('…not chosen to begin with', (await ringed()) === false);
  await enter('touch');
  await p.waitForTimeout(300);
  ok('a finger touching it chooses nothing, so the map stays still under the tap', (await ringed()) === false);
  // The share panel's place: the plan line names it.
  const pressed = () => p.locator('[data-salem-places]').last().locator('[data-plan-what]')
    .first().textContent({ timeout: 2000 }).then((t) => t?.trim() ?? null, () => null);
  const restingChoice = await pressed();
  await enter('mouse');
  await p.waitForTimeout(300);
  ok('a mouse pointing at it lights it', (await ringed()) === true);
  ok('…and does not choose it: the share panel stays on the place it was on', (await pressed()) === restingChoice && !!restingChoice,
    `${await pressed()} vs ${restingChoice}`);
  await ctx.close();
});

/** The share panel's chosen place, the job's pick, and the ring, on the newest answer. */
const choiceState = (p) => p.evaluate(() => {
  const block = [...document.querySelectorAll('[data-salem-places]')].at(-1);
  const job = (() => { try { return JSON.parse(sessionStorage.getItem('wain:job:v1') ?? 'null'); } catch { return null; } })();
  return {
    // The share panel's place: its plan line names it.
    pressed: block?.querySelector('[data-plan-what]')?.textContent.trim() ?? null,
    picked: job?.picked ?? null,
    ringed: [...(block?.querySelectorAll('li[data-slug]') ?? [])].filter((li) => li.className.includes('ring-sun-400')).map((li) => li.dataset.slug),
  };
}).catch(() => null);
/** The newest answer's cards: slug and name, in order. */
const answerCards = (p) => p.locator('[data-salem-places]').last().locator('li[data-slug]').evaluateAll((lis) =>
  lis.map((li) => ({ slug: li.dataset.slug, name: li.querySelector('h2')?.textContent.trim() ?? '', text: li.textContent }))).catch(() => []);
/** The share panel's «أي مكان؟» chips on the newest answer, opened with «غيّر» first. */
async function placeChips(p) {
  const block = p.locator('[data-salem-places]').last();
  const change = block.getByRole('button', { name: 'غيّر' });
  if (await change.count()) await change.first().click({ timeout: 3000 }).catch(() => {});
  return block.locator('fieldset').filter({ has: p.locator('legend', { hasText: 'أي مكان؟' }) }).locator('button');
}

await section('a mouse crossing a card lights it; only a choice moves the panel, the job and «وينه؟» (C8)', async () => {
  /* On a desktop a mouse passing over the third card chose it: the share panel
     moved to it, «وينه؟» and «كم سعره؟» answered about it, and the handover job
     told the next agent the visitor had picked it (2 December's scan, C8 — the
     split /search was given on 26 November, M1). The keyboard's version of the
     same: tabbing across the cards chose the last one crossed. */
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10_000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await ask(p, 'مطعم');
  const cards = await answerCards(p);
  ok('control: «مطعم» has at least three cards', cards.length >= 3, JSON.stringify(cards.slice(0, 4)));
  const [first, , third] = cards;
  const rest = await choiceState(p);
  ok('control: at rest the panel is on the first place and nothing is picked', rest?.pressed === first?.name && rest?.picked === null, JSON.stringify(rest));

  const card3 = p.locator('[data-salem-places]').last().locator('li[data-slug]').nth(2);
  await card3.locator('a').first().focus({ timeout: 2000 }).catch(() => {});
  await p.waitForTimeout(200);
  let s = await choiceState(p);
  ok('keyboard focus on the third card lights it', JSON.stringify(s?.ringed) === JSON.stringify([third?.slug]), JSON.stringify(s));
  ok('…and chooses nothing: the panel and the job are where they were', s?.pressed === first?.name && s?.picked === null, JSON.stringify(s));
  await p.evaluate(() => document.activeElement?.blur()).catch(() => {});

  const box = await card3.boundingBox().catch(() => null);
  if (box) await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await p.waitForTimeout(300);
  s = await choiceState(p);
  ok('a mouse over the third card lights it', JSON.stringify(s?.ringed) === JSON.stringify([third?.slug]), JSON.stringify(s));
  ok('…and the share panel stays on the first place', s?.pressed === first?.name, JSON.stringify(s));
  ok('…and the job is not told it was picked', s?.picked === null, JSON.stringify(s));
  const input = await p.locator('#salem-q').boundingBox().catch(() => null);
  if (input) await p.mouse.move(input.x + input.width / 2, input.y + input.height / 2, { steps: 4 });
  await p.waitForTimeout(300);
  s = await choiceState(p);
  ok('the mouse leaving it puts the light out', (s?.ringed ?? ['?']).length === 0, JSON.stringify(s));
  await ask(p, 'وينه؟');
  let said = await lastSaid(p);
  ok('«وينه؟» after the mouse crossed a card is about the first place', said.includes(first?.name ?? '∅') && !said.includes(third?.name ?? '∅'), said);

  const chosen = await placeChips(p);
  await chosen.filter({ hasText: third?.name ?? '∅' }).first().click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(300);
  s = await choiceState(p);
  ok('a choice in the panel moves it', s?.pressed === third?.name, JSON.stringify(s));
  ok('…and is the pick the job carries', s?.picked === third?.slug, JSON.stringify(s));
  await ask(p, 'كم سعره؟');
  said = await lastSaid(p);
  ok('…and «كم سعره؟» is then about it', said.includes(third?.name ?? '∅'), said);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  // A guard, true before as well (focus chose then): a card clicked is a
  // choice, and the place it opens is the pick the job carries.
  const second = cards[1];
  await p.locator('[data-salem-places]').first().locator('li[data-slug]').nth(1).locator('a').first().click({ timeout: 3000 }).catch(() => {});
  await p.waitForURL((u) => new URL(u).pathname.startsWith('/places/'), { timeout: 6000 }).catch(() => {});
  const opened = await p.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('wain:job:v1') ?? 'null')?.picked ?? null; } catch { return null; } }).catch(() => null);
  ok('a card clicked opens its place, and is the pick the job carries', !!second && opened === second.slug && new URL(p.url()).pathname === `/places/${second.slug}/`, `${opened} at ${p.url()}`);
  await ctx.close();
});

/** A pin on the newest answer's map for a place other than `not` (or for
 *  `want`), whose middle a pointer reaches, with the map scrolled into the
 *  transcript's view first. */
const pinOn = (p, not, want = null) => p.evaluate(([skip, only]) => {
  const block = [...document.querySelectorAll('[data-salem-places]')].at(-1);
  block?.querySelector('[data-map-frame]')?.scrollIntoView({ block: 'center' });
  for (const a of block?.querySelectorAll('[data-map-frame] a[href^="/places/"]') ?? []) {
    const slug = a.getAttribute('href').match(/^\/places\/([^/?#]+)/)?.[1];
    if (!slug || slug === skip || (only && slug !== only)) continue;
    const r = a.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (hit && a.contains(hit)) return { slug, x, y };
  }
  return null;
}, [not, want]).catch(() => null);

await section('a pin opened is a choice on every device; a pin focused is not (C8, the map)', async () => {
  /* With the cards split into «lit» and «chosen», the map chose only where
     there is no hover: on a desktop a pin clicked opened its place and the
     handover job never heard of it — the strongest choice a visitor makes —
     and where there is no hover a pin FOCUSED (a tablet's keyboard, a screen
     reader moving the focus) still chose every pin it crossed (the review of
     2 December). A pin is a choice when it is clicked or tapped, on every
     device, and never when it is only focused. */
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
    const p = await ctx.newPage();
    p.setDefaultTimeout(10_000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**openstreetmap.org**', (r) => r.abort());
    await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
    await ask(p, 'مطعم');
    const cards = await answerCards(p);
    const pin = await pinOn(p, cards[0]?.slug);
    ok('desktop: control: a pin for another place is on the map, and reachable', !!pin, JSON.stringify(pin));
    if (pin) {
      await p.mouse.move(pin.x, pin.y, { steps: 4 });
      await p.mouse.click(pin.x, pin.y);
    }
    await p.waitForURL((u) => new URL(u).pathname.startsWith('/places/'), { timeout: 6000 }).catch(() => {});
    ok('desktop: control: the pin opened its place', !!pin && new URL(p.url()).pathname === `/places/${pin.slug}/`, p.url());
    const picked = await p.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('wain:job:v1') ?? 'null')?.picked ?? null; } catch { return null; } }).catch(() => null);
    ok('desktop: …and it is the pick the job carries', !!pin && picked === pin.slug, `${picked} vs ${pin?.slug}`);
    ok('desktop: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    const { ctx, p, errors } = await fresh('/salem/');
    await p.route('**openstreetmap.org**', (r) => r.abort());
    await ask(p, 'مطعم');
    const cards = await answerCards(p);
    const pin = await pinOn(p, cards[0]?.slug);
    ok('a phone: control: a pin for another place is on the map, and reachable', !!pin, JSON.stringify(pin));
    const rest = await choiceState(p);
    await p.evaluate((slug) => [...document.querySelectorAll('[data-salem-places]')].at(-1)
      ?.querySelector(`[data-map-frame] a[href^="/places/${slug}"]`)?.focus(), pin?.slug).catch(() => {});
    await p.waitForTimeout(300);
    const focusedOn = await p.evaluate(() => document.activeElement?.getAttribute('href') ?? null).catch(() => null);
    ok('a phone: control: the pin has the focus', !!pin && !!focusedOn?.startsWith(`/places/${pin.slug}`), String(focusedOn));
    let s = await choiceState(p);
    ok('a phone: a pin focused chooses nothing: the share panel stays', !!rest?.pressed && s?.pressed === rest.pressed, `${s?.pressed} vs ${rest?.pressed}`);
    ok('a phone: …and the job is not told it was picked', s?.picked === rest?.picked, `${s?.picked} vs ${rest?.picked}`);
    await p.evaluate(() => document.activeElement?.blur()).catch(() => {});
    await p.waitForTimeout(200);
    // Measured again: the focus may have moved the transcript under it.
    const at = pin && (await pinOn(p, cards[0]?.slug, pin.slug));
    if (at) await p.touchscreen.tap(at.x, at.y).catch(() => {});
    await p.waitForTimeout(400);
    s = await choiceState(p);
    const name = cards.find((c) => c.slug === pin?.slug)?.name;
    ok('a phone: a pin tapped chooses its place, and stays on the page', !!name && s?.pressed === name && new URL(p.url()).pathname === '/salem/',
      `${s?.pressed} vs ${name} at ${p.url()}`);
    ok('a phone: …and is the pick the job carries', !!pin && s?.picked === pin.slug, `${s?.picked} vs ${pin?.slug}`);
    ok('a phone: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
});

await section('a choice in the share panel moves the rail sideways, not the transcript (C8)', async () => {
  /* The choice brought its card into view with scrollIntoView, which scrolls
     every box above it too: on a phone the transcript went back up from the
     share panel just pressed to the rail, and on /callcenter the page itself
     moved. */
  const { ctx, p, errors } = await fresh('/salem/', { width: 320, height: 568 });
  await ask(p, 'مطعم');
  await p.waitForTimeout(1700);
  const chips = await placeChips(p);
  await p.waitForTimeout(300);
  const set = await p.evaluate(() => {
    const log = document.querySelector('[role="log"]');
    const block = [...document.querySelectorAll('[data-salem-places]')].at(-1);
    const fieldset = [...(block?.querySelectorAll('fieldset') ?? [])].find((f) => f.querySelector('legend')?.textContent.includes('أي مكان'));
    if (!log || !fieldset) return null;
    log.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    log.scrollTop += fieldset.getBoundingClientRect().top - log.getBoundingClientRect().top - 40;
    return true;
  }).catch(() => null);
  await p.waitForTimeout(400);
  const before = await p.evaluate(() => {
    const log = document.querySelector('[role="log"]');
    const rail = [...document.querySelectorAll('[data-salem-places] ul')].at(-1);
    return { top: log.scrollTop, railAbove: rail.getBoundingClientRect().bottom <= log.getBoundingClientRect().top + 1 };
  }).catch(() => null);
  ok('control: the share panel is in view and the rail is above it', !!set && !!before?.railAbove, JSON.stringify(before));
  const last = await chips.last().textContent({ timeout: 2000 }).then((t) => t?.trim(), () => null);
  await chips.last().click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(900);
  const after = await p.evaluate((name) => {
    const log = document.querySelector('[role="log"]');
    const rail = [...document.querySelectorAll('[data-salem-places] ul')].at(-1);
    const li = [...rail.querySelectorAll('li[data-slug]')].find((x) => x.querySelector('h2')?.textContent.trim() === name);
    const r = rail.getBoundingClientRect(), c = li?.getBoundingClientRect();
    return { top: log.scrollTop, inRail: !!c && c.left >= r.left - 1 && c.right <= r.right + 1 };
  }, last).catch(() => null);
  ok('control: the chip chosen is a place in the rail', !!last && after !== null, String(last));
  ok('the transcript did not move', !!before && !!after && Math.abs(after.top - before.top) <= 2, JSON.stringify({ before, after }));
  ok('…and its card is in the rail\'s own view', !!after?.inRail, JSON.stringify(after));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

/**
 * What a screen reader is handed: the text added INSIDE a live log that was
 * already on the page. A log inserted with its content in it is not counted
 * (a region's first content is not announced), nor is anything under an
 * aria-live="off" below the log, or hidden. Counting starts once the parser
 * is done. The same recorder as callcenter.test.mjs.
 */
const LIVE_RECORDER = () => {
  window.__announced = [];
  const spoken = (node) => {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 || node.getAttribute('aria-live') === 'off' || node.hidden || node.getAttribute('aria-hidden') === 'true') return '';
    let s = '';
    for (const c of node.childNodes) s += spoken(c);
    return s;
  };
  new MutationObserver((records) => {
    for (const r of records) {
      const target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      const log = target?.closest('[role="log"]');
      if (!log || log.getAttribute('aria-live') === 'off') continue;
      const off = target.closest('[aria-live="off"]');
      if (off && off !== log && log.contains(off)) continue;
      // Added under something hidden (the share panel's closed chips): not read.
      const unseen = target.closest('[hidden], [aria-hidden="true"]');
      if (unseen && log.contains(unseen)) continue;
      for (const n of r.addedNodes) {
        const t = spoken(n).trim();
        if (t) window.__announced.push(t);
      }
    }
  }).observe(document, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => { window.__announced = []; });
};
async function recorded(path, viewport = { width: 390, height: 844 }, init) {
  const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await ctx.addInitScript(LIVE_RECORDER);
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.setDefaultTimeout(10_000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  return { ctx, p, errors };
}
const announced = (p) => p.evaluate(() => window.__announced.join(' ¶ ')).catch(() => null);

await section('a place reply is read out as his sentence, not as every card and button (C12)', async () => {
  /* One «قهوة» queued 550–900 characters in the polite log: the whole rail of
     cards, the map's buttons and the follow-up chips, after his one line
     (2 December's scan, C12). The cards stay in the log to be read at will;
     only his words, and the share panel's outcome, are spoken as they come. */
  const { ctx, p, errors } = await recorded('/salem/', { width: 390, height: 844 }, () => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    window.open = () => null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
  });
  await p.evaluate(() => { window.__announced = []; });
  await ask(p, 'قهوة');
  const said = await lastSaid(p);
  const cards = await answerCards(p);
  const heard = (await announced(p)) ?? '';
  ok('control: the answer has cards', cards.length >= 2, JSON.stringify(cards.map((c) => c.slug)));
  ok('his sentence is read out', !!said && heard.includes(said.trim()), heard.slice(0, 200));
  // A card read whole: its name, area, rating and price in one run. The names
  // alone are not the test — the share panel names its place, and is read.
  ok('the cards are not read out as they arrive', cards.length > 0 && cards.every((c) => !heard.includes(c.text)),
    cards.filter((c) => heard.includes(c.text)).map((c) => c.slug).join(', ') || heard.slice(0, 200));
  ok('nor the map\'s link', !heard.includes('شوف الكل بالبحث'), heard.slice(0, 300));
  const row = await p.locator('[data-followups]').last().textContent({ timeout: 2000 }).catch(() => null);
  ok('nor the follow-up chips', !!row && !heard.includes(row), String(row));
  await p.evaluate(() => { window.__announced = []; });
  await p.locator('[role="log"]').getByRole('button', { name: 'رسّلها' }).first().click().catch(() => {});
  await p.waitForTimeout(500);
  ok('the share panel\'s outcome is still read out', ((await announced(p)) ?? '').includes('انتسخت'), String(await announced(p)));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('a kept conversation is not read out again when the chat comes back (C18)', async () => {
  /* The kept transcript was added to the live log after the chat mounted, so
     every return to /salem re-read the whole old conversation — about twenty
     additions and a thousand characters (2 December's scan, C18). */
  const { ctx, p, errors } = await recorded('/salem/');
  await ask(p, 'بحر');
  await ask(p, 'شكراً');
  await p.reload({ waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(1200);
  ok('control: reloaded, the conversation is back', (await p.locator('[role="log"] p', { hasText: /^بحر$/ }).count()) === 1);
  ok('…and none of it is read out again', (await announced(p)) === '', String(await announced(p)).slice(0, 200));
  await ask(p, 'مطعم');
  const said = await lastSaid(p);
  ok('…while his next reply still is', !!said && ((await announced(p)) ?? '').includes(said.trim()), String(await announced(p)).slice(0, 200));

  await p.locator('[role="log"] a[href^="/places/"]').first().click({ timeout: 3000 }).catch(() => {});
  await p.waitForURL((u) => new URL(u).pathname.startsWith('/places/'), { timeout: 6000 }).catch(() => {});
  ok('control: a card opened its place', new URL(p.url()).pathname.startsWith('/places/'), p.url());
  await p.evaluate(() => { window.__announced = []; }).catch(() => {});
  await p.goBack().catch(() => {});
  await p.waitForURL((u) => new URL(u).pathname === '/salem/', { timeout: 6000 }).catch(() => {});
  await p.locator('[role="log"] p', { hasText: /^مطعم$/ }).first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(1000);
  ok('control: Back from the place, the conversation is back', (await p.locator('[role="log"] p', { hasText: /^مطعم$/ }).count()) === 1);
  ok('…and none of it is read out again', (await announced(p)) === '', String(await announced(p)).slice(0, 200));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('a message is laid out in its own direction, and the empty box is right to left (C3)', async () => {
  /* dir="auto" (26 November, M11) takes the first strong letter: «KFC وين أقرب
     واحد؟» became a left-to-right line, read «وين أقرب واحد؟ KFC», and the empty
     box — no letter at all — was left to right with its placeholder against
     the send button (2 December's scan, C3). Latin alone stays left to right. */
  const { ctx, p, errors } = await fresh('/salem/');
  const box = p.locator('#salem-q');
  await box.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  ok('the empty box is right to left', await box.evaluate((el) => el.matches(':dir(rtl)')).catch(() => false));
  await box.fill('ok').catch(() => {});
  ok('control: Latin typed in it is left to right', await box.evaluate((el) => el.matches(':dir(ltr)')).catch(() => false));
  await box.fill('   ').catch(() => {});
  ok('…and spaces alone are right to left', await box.evaluate((el) => el.matches(':dir(rtl)')).catch(() => false));
  await box.fill('').catch(() => {});
  const glyphs = (text) => p.evaluate((t) => {
    const el = [...document.querySelectorAll('[role="log"] .justify-end p')].filter((e) => e.textContent === t).at(-1);
    const node = el?.firstChild;
    if (!node) return null;
    const left = (i) => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); return r.getBoundingClientRect().left; };
    const s = node.textContent;
    const all = [...s].map((ch, i) => (ch.trim() ? left(i) : Infinity));
    return { rtl: el.matches(':dir(rtl)'), min: Math.min(...all),
      K: s.includes('K') ? left(s.indexOf('K')) : null, waw: s.includes('و') ? left(s.indexOf('و')) : null,
      q: s.includes('؟') ? left(s.indexOf('؟')) : null,
      k: s.includes('k') ? left(s.indexOf('k')) : null, bang: s.includes('!') ? left(s.indexOf('!')) : null };
  }, text).catch(() => null);
  const mixed = 'KFC وين أقرب واحد؟';
  await ask(p, mixed);
  const m = await glyphs(mixed);
  ok('a message with Arabic in it is right to left, whatever it starts with', m?.rtl === true, JSON.stringify(m && { rtl: m.rtl }));
  ok('…so it reads «KFC وين…» from the right: the brand starts the line', !!m && m.K !== null && m.waw !== null && m.K > m.waw, JSON.stringify(m && { K: m.K, waw: m.waw }));
  ok('…and «؟» ends it, on the left', !!m && m.q !== null && m.q <= m.min + 0.5, JSON.stringify(m && { q: m.q, min: m.min }));
  const latin = 'ok thx!';
  await ask(p, latin);
  const l = await glyphs(latin);
  ok('control: Latin alone is still left to right, «!» after it on the right', !!l && !l.rtl && l.k !== null && l.bang !== null && l.bang > l.k, JSON.stringify(l && { rtl: l.rtl, k: l.k, bang: l.bang }));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

/** /salem's header against its frame: one row at the usual size, nothing pushed off at large text. */
const salemHeader = (p) => p.evaluate(() => {
  const head = document.querySelector('header');
  if (!head) return null;
  const frame = head.parentElement.getBoundingClientRect();
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top) }; };
  const pill = head.querySelector('[data-shouq-launcher]');
  const pb = pill.getBoundingClientRect();
  const hit = document.elementFromPoint(pb.left + pb.width / 2, pb.top + pb.height / 2);
  const name = head.querySelector('h1');
  return {
    frame: { l: Math.round(frame.left), r: Math.round(frame.right) },
    first: r(head.firstElementChild), pill: r(pill), read: r(head.querySelector('button[aria-pressed]')),
    name: { client: name.clientWidth, scroll: name.scrollWidth }, pillHit: !!hit && pill.contains(hit),
  };
}).catch(() => null);
const within = (box, frame) => !!box && box.l >= frame.l - 0.5 && box.r <= frame.r + 0.5;

await section('his header wraps at large text instead of pushing his call off (C17)', async () => {
  /* At 200% text, or a phone zoomed to 200% (195 CSS px), the header's row ran
     past the frame: «كلّم سالم» was clipped off whole and his name was 0px wide
     (2 December's scan, C17). The usual sizes stay one row. */
  for (const [width, height] of [[320, 568], [390, 844]]) {
    const { ctx, p } = await fresh('/salem/', { width, height });
    const m = await salemHeader(p);
    ok(`${width}: his header is one row: the call is level with the back button`, !!m && Math.abs(m.pill.t - m.first.t) <= 1, JSON.stringify(m));
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
    const p = await ctx.newPage();
    await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
    const m = await salemHeader(p);
    ok('1280: his header is one row', !!m && Math.abs(m.pill.t - m.first.t) <= 1, JSON.stringify(m));
    await ctx.close();
  }
  for (const [label, viewport, text] of [['390 at 200% text', { width: 390, height: 844 }, '200%'], ['195, a phone zoomed to 200%', { width: 195, height: 422 }, null]]) {
    const { ctx, p } = await fresh('/salem/', viewport);
    if (text) await p.evaluate((t) => { document.documentElement.style.fontSize = t; }, text).catch(() => {});
    await p.waitForTimeout(300);
    const m = await salemHeader(p);
    ok(`${label}: «كلّم سالم» is inside the frame`, !!m && within(m.pill, m.frame), JSON.stringify(m));
    ok(`${label}: …and a tap reaches it`, !!m?.pillHit, JSON.stringify(m));
    ok(`${label}: «اقرا لي الردود» is inside the frame`, !!m && within(m.read, m.frame), JSON.stringify(m));
    ok(`${label}: his name is shown whole`, !!m && m.name.client > 0 && m.name.scroll <= m.name.client + 1, JSON.stringify(m?.name));
    await ctx.close();
  }
});

await section('he answers what is said, not only what is searched', async () => {
  /* Read off the live site, 8 October: every message was a search. «السلام
     عليكم» answered «جرّب قصر السلام», «مين أنت؟» a bridge, «شكراً» and «هلا»
     «ما لقيت شي» — and that miss wiped the chat's memory, so «وين بالضبط؟»
     under four cafés was searched as words and answered with the Grand Mosque.
     The reader is unit-tested (salem-followup.test); this is the page wired to
     it: a social line is answered and not searched, the memory survives it,
     and a chip acts on the answer it was offered under. */
  const { ctx, p, errors } = await fresh('/salem/');
  const cards = () => p.locator('[role="log"] a[href^="/places/"]').count();

  await ask(p, 'السلام عليكم');
  let said = await lastSaid(p);
  ok('«السلام عليكم» is greeted back, not searched', said.includes('وعليكم السلام') && !said.includes('جرّب'), said);
  ok('…with no cards drawn for it', (await cards()) === 0);
  ok('…and the starters stay, since nothing has been asked yet',
    await p.getByRole('button', { name: 'قهوة هادية' }).isVisible().catch(() => false));

  await ask(p, 'مين أنت؟');
  said = await lastSaid(p);
  ok('«مين أنت؟» is answered by name', said.includes('أنا سالم'), said);

  await ask(p, 'غيره');
  said = await lastSaid(p);
  ok('«غيره» with nothing before it asks what about, rather than guessing', said.includes('عن شنو'), said);

  await ask(p, 'قريب مني');
  said = await lastSaid(p);
  ok('«قريب مني» asks for the area: the page does not know where you are', said.includes('ما أعرف وين أنت'), said);

  await ask(p, 'الجهراء');
  said = await lastSaid(p);
  ok('a part of Kuwait with nothing in it is named, not «ما لقيت شي»', said.includes('بالجهراء') && !said.includes('ما لقيت'), said);
  ok('…and still no cards', (await cards()) === 0);

  await ask(p, 'قهوة');
  const coffee = await p.locator('[data-salem-places]').last().locator('li[data-slug]')
    .evaluateAll((els) => els.map((e) => e.dataset.slug)).catch(() => []);
  ok('«قهوة» is an answer with places', coffee.length >= 2, coffee.join(','));

  await ask(p, 'شكراً');
  said = await lastSaid(p);
  ok('«شكراً» is thanked back, not searched', said.includes('العفو'), said);
  ok('…and the coffee answer keeps its chips', await p.locator('[data-followups] button', { hasText: 'وين بالضبط؟' }).count() === 1);

  // The chip under the coffee: where, for one of THOSE cafés. Each «where»
  // draws a map block with a «صفحته» link; the newest one is read only once
  // the count has grown, or an earlier block is read in its place.
  const pages = () => p.locator('[role="log"] a', { hasText: 'صفحته' }).count();
  const where = async (before) => {
    await p.waitForFunction(() => !document.querySelector('[role="log"] [data-typing]'), null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(300);
    if ((await pages()) !== before + 1) return null;
    const href = await p.locator('[role="log"] a', { hasText: 'صفحته' }).last().getAttribute('href', { timeout: 2000 }).catch(() => null);
    return href?.match(/^\/places\/([^/]+)\/$/)?.[1] ?? null;
  };
  let before = await pages();
  await p.locator('[data-followups] button', { hasText: 'وين بالضبط؟' }).click({ timeout: 3000 }).catch(() => {});
  const there = await where(before);
  ok('«وين بالضبط؟» after the thanks answers for the first café, not the words', there === coffee[0], `${there} vs ${coffee.join(',')}`);

  before = await pages();
  await ask(p, 'وين الثاني؟');
  const second = await where(before);
  ok('«وين الثاني؟» shows the second café on the map', second === coffee[1], `${second} vs ${coffee.join(',')}`);

  await ask(p, 'زززققق');
  ok('a word that matches nothing still says so', (await lastSaid(p)).includes('ما لقيت شي'));
  // A chip still on screen belongs to the answer it came with, and acts on
  // it — whatever the memory holds (a miss used to wipe it; it keeps it now).
  before = await pages();
  await p.locator('[data-followups] button', { hasText: 'وين بالضبط؟' }).click({ timeout: 3000 }).catch(() => {});
  const after = await where(before);
  ok('…and the coffee answer\'s chip still acts on the coffee, with a map of its own', coffee.includes(after ?? ''), `${after} vs ${coffee.join(',')}`);
  ok('no page errors in any of it', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('thanks, counts, «no» and a miss keep the answer (14 October)', async () => {
  /* Replayed against the free chat on 14 October, each of these was a search:
     «يعطيك الصحة» answered with a house, «كم مكان فيه؟» opened one place, «رقم
     ٩» under eight a stranger, «مو هذي» the same eight again, and a miss wiped
     the memory so the «غيره» typed after it asked «عن شنو؟». The reader is
     unit-tested; this is the page saying what the reader read. */
  const { ctx, p, errors } = await fresh('/salem/');
  const cards = () => p.locator('[role="log"] a[href^="/places/"]').count();

  await ask(p, '👍');
  let said = await lastSaid(p);
  ok('a thumbs-up with nothing on screen is a nod, not a hello', said.includes('تمام') && !said.includes('هلا'), said);
  await ask(p, 'كم مكان عندك؟');
  said = await lastSaid(p);
  ok('«كم مكان عندك؟» with nothing on screen counts the guide', said.includes('عندي') && said.includes('مكان بالكويت'), said);

  await ask(p, 'مطعم');
  const shown = await cards();
  ok('«مطعم» is an answer with more than one page of places', shown >= 8, String(shown));

  await ask(p, 'يعطيك الصحة');
  said = await lastSaid(p);
  ok('«يعطيك الصحة» is thanked back, not searched', said.includes('الله يعافيك'), said);
  ok('…with no cards drawn for it', (await cards()) === shown);

  await ask(p, 'كم مكان فيه؟');
  said = await lastSaid(p);
  ok('«كم مكان فيه؟» counts the answer on screen', said.includes('لقيت') && said.includes('«مطعم»') && said.includes('غيره'), said);
  ok('…and draws nothing', (await cards()) === shown);

  await ask(p, 'رقم ٩');
  said = await lastSaid(p);
  ok('«رقم ٩» under eight says there is no ninth', said.includes('ما عندي تاسع'), said);

  await ask(p, 'كم سعره؟');
  said = await lastSaid(p);
  ok('«كم سعره؟» says the guide has no price, only its band', said.includes('ما عندي أسعاره بالضبط'), said);

  const before = await cards();
  await ask(p, 'مو هذي');
  said = await lastSaid(p);
  ok('«مو هذي» is a «no» to the answer: he asks what instead', said.includes('ما عجبتك') && said.includes('بدالها'), said);
  ok('…and nothing is searched for it', (await cards()) === before);

  await ask(p, 'زززققق');
  said = await lastSaid(p);
  ok('a miss after an answer says the answer is still there', said.includes('ما لقيت شي') && said.includes('اللي قبل باقية'), said);
  await ask(p, 'غيره');
  said = await lastSaid(p);
  ok('…and «غيره» typed after it goes on with that answer, not «عن شنو؟»', said.includes('وهذي غيرها') && !said.includes('عن شنو'), said);
  ok('…with more cards', (await cards()) > before, `${before} → ${await cards()}`);
  ok('no page errors in any of it', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('with the browser\'s storage blocked, his buttons still work', async () => {
  /* «Block all cookies» in Safari, and some private modes: reading
     localStorage THROWS. The haptics read it unguarded, so every tap that
     buzzes threw: «رسّلها» stayed on «لحظة…» for good and the call button in
     his header did nothing (8 October). */
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await ctx.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, {
        configurable: true,
        get() { throw new DOMException('The operation is insecure.', 'SecurityError'); },
      });
    }
    // The share sheet answers at once, so what is read is the button's own label.
    // It counts its calls: a label at rest reads «رسّلها» whether or not the
    // click ever reached it, so the count is what shows the click happened.
    window.__shares = 0;
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { window.__shares++; } });
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => true });
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await ask(p, 'قهوة');
  ok('he answers with storage refused', await p.locator('[role="log"] a[href^="/places/"]').count() >= 1);
  const send = p.locator('[role="log"]').getByRole('button', { name: /^(رسّلها|لحظة…)$/ }).first();
  const clicked = await send.click({ timeout: 3000 }).then(() => true, () => false);
  await p.waitForTimeout(800);
  const shares = await p.evaluate(() => window.__shares).catch(() => -1);
  ok('the click on «رسّلها» reached the share sheet, once', clicked && shares === 1, `clicked ${clicked}, shares ${shares}`);
  const label = ((await send.textContent({ timeout: 2000 }).catch(() => '')) ?? '').trim();
  ok('«رسّلها» sends and comes back, instead of staying on «لحظة…»', label === 'رسّلها', label);
  await p.locator('header').getByRole('button', { name: 'كلّم سالم' }).click({ timeout: 3000 }).catch(() => {});
  const rang = await p.locator('#wain-ai-panel').waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false);
  ok('the call button in his header opens the call', rang);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await section('on a computer the chat keeps to one centred column', async () => {
  // 7 October: at 1280 the replies ran against one edge, the visitor's lines
  // against the other, and the input box was 1200px wide.
  const { ctx, p } = await fresh('/salem/', { width: 1280, height: 800 });
  const box = await p.locator('#salem-q').boundingBox();
  const log = await p.locator('[role="log"]').evaluate((el) => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return { inner: r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) };
  });
  ok('the input box is no wider than the column', (box?.width ?? 9999) <= 680, String(box?.width));
  ok('and centred under it', Math.abs(((box?.x ?? 0) + (box?.width ?? 0) / 2) - 640) < 40, String(box?.x));
  ok('the transcript is one 42rem column', log.inner <= 672.5, String(log.inner));
  await ctx.close();
});

await section('سالم and /search name the same place', async () => {
  /* The chat ordered its hits by reviews and /search did not, so «مطعم كويتي»
     could be one place in the chat and another on the page. Both go through
     answerOrder now (3 October). Checked at a pinned Kuwait clock, in winter
     and in a summer afternoon, because the season is part of the order. */
  const open = async (path, iso) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
    const p = await ctx.newPage();
    await p.clock.setFixedTime(new Date(iso));
    await p.route('**openstreetmap.org**', (r) => r.abort());
    await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
    return { ctx, p };
  };
  for (const iso of ['2026-01-15T11:00:00Z', '2026-08-15T11:00:00Z']) {
    for (const q of ['مطعم كويتي', 'قهوة', 'مطعم رخيص', 'وين أروح الحين']) {
      const chat = await open('/salem/', iso);
      await ask(chat.p, q);
      const card = await chat.p.locator('[role="log"] a[href^="/places/"]').first().getAttribute('href', { timeout: 2000 }).catch(() => null);
      await chat.ctx.close();
      const page = await open(`/search/?q=${encodeURIComponent(q)}`, iso);
      await page.p.waitForTimeout(400);
      const named = await page.p.locator('section[aria-label*="شوق"] a[href^="/places/"]').first().getAttribute('href', { timeout: 2000 }).catch(() => null);
      await page.ctx.close();
      ok(`«${q}» (${iso.slice(5, 7) === '08' ? 'August' : 'January'}): the chat's first card is the place /search names`,
        !!card && card === named, `${card} vs ${named}`);
    }
  }
});

await section('/privacy says the same thing', async () => {
  const { ctx, p } = await fresh('/privacy/');
  const section = p.locator('section#wain-ai');
  ok('the section says a call is not recorded or kept', await section.locator('text=المكالمة ما تنسجّل ولا تنحفظ').isVisible());
  ok('and that what is typed to سالم stays on the device', await section.locator('text=يبقى في جهازك').isVisible());
  ok('the free build names no voice provider on its privacy page', !(await p.locator('main').innerText()).includes('ElevenLabs'));
  await ctx.close();
});

await section('the card to write from, on her call centre, is سالم\'s', async () => {
  const { ctx, p } = await fresh('/find/');
  const card = p.locator('section[aria-label="اكتب"]');
  ok('its button leads to /salem', (await card.getByRole('link', { name: 'اكتب له' }).getAttribute('href', { timeout: 3000 }).catch(() => null)) === '/salem/');
  ok('and it names سالم', await card.filter({ hasText: 'سالم' }).isVisible());
  await ctx.close();
});

// The page is an exact height so the transcript scrolls inside itself; a
// minimum let it grow and pushed the box and the newest answer off screen
// (1 October). Same check as the sandbox suite, driven by real questions.
for (const [width, height, standalone] of [[390, 844, false], [320, 568, false], [390, 844, true]]) {
  await section(`a long chat scrolls inside itself, ${width}×${height}${standalone ? ', installed' : ''}`, async () => {
    const { ctx, p } = await fresh('/salem/', { width, height });
    if (standalone) await p.evaluate(() => { document.documentElement.dataset.standalone = 'true'; });
    for (const q of ['قهوة', 'بحر', 'مطعم', 'العيال', 'مول']) await ask(p, q);
    await p.waitForTimeout(900); // a smooth scroll settles
    const m = await p.evaluate(() => {
      const log = document.querySelector('[role="log"]');
      const input = (document.getElementById('salem-q')?.getBoundingClientRect() ?? { top: NaN, bottom: NaN, right: NaN });
      // What he SAID is the answer; the cards under it can run below the fold.
      const said = [...log.querySelectorAll('p.bg-white')].filter((e) => !e.hasAttribute('data-typing')).at(-1)?.getBoundingClientRect();
      const box = log.getBoundingClientRect();
      const bar = document.querySelector('nav.app-chrome');
      const floor = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight;
      return {
        floor: Math.round(floor), inputBottom: Math.round(input.bottom),
        saidTop: said ? Math.round(said.top) : null, logTop: Math.round(box.top),
        logScrolls: log.scrollHeight > log.clientHeight + 1,
        pageScroll: document.scrollingElement.scrollHeight - innerHeight,
      };
    });
    const tag = `${width}×${height}${standalone ? ', installed' : ''}`;
    ok(`${tag}: the transcript scrolls inside itself`, m.logScrolls, JSON.stringify(m));
    ok(`${tag}: the page itself does not grow past the screen`, m.pageScroll <= 1, JSON.stringify(m));
    ok(`${tag}: the box is on screen, above the tab bar when there is one`, m.inputBottom <= m.floor, JSON.stringify(m));
    ok(`${tag}: his newest sentence is in view, not above it or below it`,
      m.saidTop !== null && m.saidTop >= m.logTop - 1 && m.saidTop < m.floor - 40, JSON.stringify(m));
    await ctx.close();
  });
}

await section('a reply that cannot load is said, and the next one tries again', async () => {
  // The search engine is a chunk loaded at runtime. On a weak connection it
  // can fail or crawl; the chat used to remember a failure for the whole visit,
  // and to wait on a slow one with the box locked and the dots up for ever.
  for (const mode of ['fails', 'crawls']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
    // The engine's chunk is the one the page asks for later: not named in the
    // page's HTML, and carrying `buildIndex` (the page's own chunk calls it,
    // so the name alone would catch the page too).
    const html = await (await ctx.request.get(`${B}/salem/`)).text();
    const upfront = new Set([...html.matchAll(/_next\/static\/chunks\/[^"]+\.js/g)].map((m) => m[0]));
    let block = true;
    await ctx.route('**/_next/static/chunks/**', async (route) => {
      const res = await route.fetch();
      const body = await res.text();
      const path = new URL(route.request().url()).pathname.slice(1);
      if (!block || upfront.has(path) || !body.includes('buildIndex')) return route.fulfill({ response: res, body });
      if (mode === 'fails') return route.fulfill({ status: 404, body: 'nope' });
      await new Promise((r) => setTimeout(r, 15_000));
      return route.fulfill({ response: res, body });
    });
    const p = await ctx.newPage();
    await p.goto(`${B}/salem/`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(800);
    await p.locator('#salem-q').fill('قهوة', { timeout: 5000 }).catch(() => {});
    await p.locator('#salem-q').press('Enter', { timeout: 5000 }).catch(() => {});
    const said = await p.waitForFunction(
      () => document.querySelector('[role="log"]')?.textContent.includes('ما وصلنا رد'),
      null, { timeout: 12_000 }
    ).then(() => true, () => false);
    ok(`the search ${mode}: سالم says he got nothing, within ten seconds or so`, said);
    if (mode === 'fails') {
      block = false;
      await p.locator('#salem-q').fill('بحر', { timeout: 5000 }).catch(() => {});
      await p.locator('#salem-q').press('Enter', { timeout: 5000 }).catch(() => {});
      const answered = await p.waitForFunction(
        () => document.querySelectorAll('[role="log"] a[href^="/places/"]').length > 0,
        null, { timeout: 8000 }
      ).then(() => true, () => false);
      ok('…and the next question gets a real answer, not the same failure', answered);
    }
    await ctx.close();
  }
});

await section('before the page is ready, the box waits', async () => {
  const ctx = await browser.newContext();
  const html = await (await ctx.request.get(`${B}/salem/`)).text();
  const input = html.match(/<(?:input|textarea)[^>]*id="salem-q"[^>]*>/)?.[0] ?? '';
  ok('the box is disabled in the page as sent, until its script has run', /\sdisabled(=""|\s|>)/.test(input), input.slice(0, 160));
  await ctx.close();
});

await section('the chat fits the screen that is visible, keyboard and all', async () => {
  // An iPhone keyboard shrinks the VISUAL viewport and leaves the layout one
  // alone, so `100dvh` stays full height and the browser pans the page: the
  // header slid off and the page scrolled. Chromium has no keyboard to open,
  // so the visual viewport is played by a stand-in 400px tall.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await ctx.addInitScript(() => {
    const vv = new EventTarget();
    Object.assign(vv, { height: 400, width: 390, offsetTop: 0, offsetLeft: 0, scale: 1, pageTop: 0, pageLeft: 0 });
    window.__vv = vv;
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
  });
  const p = await ctx.newPage();
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  const m = await p.evaluate(() => {
    const input = (document.getElementById('salem-q')?.getBoundingClientRect() ?? { top: NaN, bottom: NaN, right: NaN });
    const header = document.querySelector('header').getBoundingClientRect();
    return { inputBottom: Math.round(input.bottom), headerTop: Math.round(header.top) };
  });
  ok('with a keyboard over half the screen, the box sits above it', m.inputBottom <= 400, JSON.stringify(m));
  ok('…and the header is still at the top', m.headerTop === 0, JSON.stringify(m));
  // Panned, not loaded: the page's own listener must move the frame with the
  // visual viewport's offset. A stand-in at 0 cannot tell the frame's `top`
  // from the page's default, so the part below pans it to 120 and reads again
  // (with `style.top` removed the header stayed at 0).
  await p.evaluate(() => { window.__vv.offsetTop = 120; window.__vv.dispatchEvent(new Event('scroll')); });
  await p.waitForTimeout(200);
  const panned = await p.evaluate(() => {
    const input = (document.getElementById('salem-q')?.getBoundingClientRect() ?? { top: NaN, bottom: NaN, right: NaN });
    const header = document.querySelector('header').getBoundingClientRect();
    return { inputBottom: Math.round(input.bottom), headerTop: Math.round(header.top) };
  });
  ok('panned down by the keyboard, the header moves with the visible top', panned.headerTop === 120, JSON.stringify(panned));
  ok('…and the box stays inside the visible 400px under it', panned.inputBottom <= 520, JSON.stringify(panned));
  await ctx.close();
});

await section('reading aloud, remembered from an earlier visit, speaks on an iPhone', async () => {
  // iOS lets speechSynthesis talk only once a speak() has run inside a tap,
  // and drops every other one without an error or an end (WebKit,
  // SpeechSynthesis.cpp). His reply is never inside the tap that asked — it
  // waits on the voice list, the search chunk, or the socket — so with «اقرا
  // لي» remembered from an earlier visit an iPhone read nothing until the
  // switch was flipped off and on again (8 October). The engine here is a
  // stand-in that keeps WebKit's rule: a tap is a trusted input event and the
  // task it runs in, and nothing speaks until one speak() has run inside one.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('wain-salem-read', '1'); } catch { /* the check below fails instead */ }
    let gesture = false;
    let unlocked = false;
    for (const t of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup', 'touchend', 'submit'])
      window.addEventListener(t, (e) => {
        if (!e.isTrusted) return;
        gesture = true;
        setTimeout(() => { gesture = false; }, 0);
      }, true);
    window.__spoken = [];
    window.__dropped = [];
    const synth = {
      speaking: false, pending: false, paused: false,
      getVoices: () => [], addEventListener() {}, removeEventListener() {},
      cancel() {}, pause() {}, resume() {},
      speak(u) {
        if (gesture) unlocked = true;
        if (!unlocked) { window.__dropped.push(u.text); return; }
        window.__spoken.push(u.text);
        setTimeout(() => u.onend?.(new Event('end')), 20);
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
  });
  const p = await ctx.newPage();
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await ask(p, 'قهوة');
  await p.waitForFunction(() => window.__spoken.some((t) => t.trim()) || window.__dropped.some((t) => t.trim()),
    null, { timeout: 6000 }).catch(() => {});
  const heard = await p.evaluate(() => ({
    spoken: window.__spoken.filter((t) => t.trim()),
    dropped: window.__dropped.filter((t) => t.trim()),
  }));
  ok(`his reply is read out (${heard.spoken.length} sentence(s))`, heard.spoken.length > 0, JSON.stringify(heard).slice(0, 200));
  ok(`and none of it is dropped for want of a tap (${heard.dropped.length})`, heard.dropped.length === 0, JSON.stringify(heard.dropped).slice(0, 200));
  await ctx.close();
});

await section('the job travels between them (14 October)', async () => {
  /**
   * «كمّل مع سالم» carried one string: the places she had put on screen, and
   * the one the visitor had picked, stayed behind (lib/agent-job.ts). The job
   * goes with the question now, in this tab only.
   */
  const job = (p) => p.evaluate(() => {
    try { return JSON.parse(sessionStorage.getItem('wain:job:v1') ?? 'null'); } catch { return null; }
  });
  const { ctx, p, errors } = await fresh('/search/?q=' + encodeURIComponent('قهوة'));
  const results = await p.locator('main a[href^="/places/"]').evaluateAll((as) =>
    [...new Set(as.map((a) => new URL(a.href).pathname.split('/')[2]).filter(Boolean))]);
  await p.getByRole('link', { name: 'كمّل مع سالم' }).first().click({ timeout: 4000 }).catch(() => {});
  await p.waitForURL((u) => new URL(u).pathname === '/salem/', { timeout: 6000 }).catch(() => {});
  const handed = await job(p);
  ok('«كمّل مع سالم» hands him her job: the question', handed?.by === 'shouq-answer' && handed?.asked === 'قهوة', JSON.stringify(handed));
  ok('and her places, in her order', !!handed && handed.shown.length > 0 && handed.shown[0] === results[0],
    `${JSON.stringify(handed?.shown?.slice(0, 3))} vs ${JSON.stringify(results.slice(0, 3))}`);
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  const mine = await job(p);
  ok('his answer becomes the job he holds', mine?.by === 'salem-chat' && mine?.asked === 'قهوة' && mine.shown.length > 0, JSON.stringify(mine));

  // Round three, review (#1): a question handed over from /search, and
  // answered here on this device because the chat is free, must not stay a
  // job an agent is told. The question must MISS: a hit writes its own job
  // (marked local by the list branch), which hid the defect. A miss writes no
  // job of its own, so the handed-over job is the only record of it.
  const MISS = 'زززقق';
  const solo = await fresh('/salem/');
  await solo.p.evaluate((q) => sessionStorage.setItem('wain:job:v1', JSON.stringify({
    v: 1, by: 'shouq-answer', asked: q, shown: [], ranked: [], picked: null, at: Date.now(),
  })), MISS);
  await solo.p.goto(`${B}/salem/?q=${encodeURIComponent(MISS)}&from=shouq`, { waitUntil: 'networkidle' });
  await solo.p.locator('[role="log"] p').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  await solo.p.waitForTimeout(800);
  const held = await job(solo.p);
  ok('a question handed over and answered on this device marks its job local', held?.local === true && held?.asked === MISS, JSON.stringify(held));
  await solo.ctx.close();

  // A job with a pick, handed over with its question: the line names the
  // place picked there, and «وينه؟» means it.
  const second = results[1];
  await p.goto(`${B}/search/?q=${encodeURIComponent('قهوة')}`, { waitUntil: 'networkidle' });
  await p.evaluate(([s, ranked]) => sessionStorage.setItem('wain:job:v1', JSON.stringify({
    v: 1, by: 'shouq-call', asked: 'قهوة', shown: ranked.slice(0, 8), ranked, picked: s, at: Date.now(),
  })), [second, results]);
  await p.goto(`${B}/salem/?q=${encodeURIComponent('قهوة')}&from=call`, { waitUntil: 'networkidle' });
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  // The newest line: the tab keeps the chat from before, with its own line.
  const line = (await p.locator('[role="log"] p[data-system]').last().textContent({ timeout: 3000 }).catch(() => '')) ?? '';
  ok('the line over the question names the place picked with her', line.includes('من مكالمتك مع شوق') && line.includes('واخترت'), line);
  await ask(p, 'وينه؟');
  const where = await lastSaid(p);
  const picked = await p.evaluate(async (s) => {
    const html = await (await fetch(`/places/${s}/`)).text();
    return html.match(/<h1[^>]*>([^<]+)</)?.[1] ?? '';
  }, second);
  ok('and «وينه؟» means that place, not his first', !!picked && where.includes(picked), `${where} — expected ${picked}`);
  ok('no page errors through it', errors.length === 0, errors.join(' | '));
  await ctx.close();
});
await section('the job travels between them (14 October) (part 2)', async () => {
  // The server's call-centre page hands a question over the same way.
  const { ctx, p } = await fresh(`/salem/?q=${encodeURIComponent('بحر')}&from=call-center`);
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  const line = (await p.locator('[role="log"] p[data-system]').first().textContent({ timeout: 3000 }).catch(() => '')) ?? '';
  ok('a question from the call centre says so', line.includes('من مركز الاتصال') && line.includes('بحر'), line);
  await ctx.close();
});

/*
 * /salem on phones, as measured on 15 October at five widths, sideways and
 * installed: each block below is one thing the shipped page got wrong, and
 * each was red against it. Soft throughout — a wait that times out is a red
 * line here, never the end of the file. The clock is pinned (Kuwait, 10 in the
 * morning) because the order of an answer, and so which pins sit where, moves
 * with the hour.
 */
const PINNED = '2026-10-15T07:00:00Z';
async function at(path, { viewport = { width: 390, height: 844 }, reduced = false, standalone = false, blockScripts = false } = {}) {
  const ctx = await browser.newContext({
    viewport, isMobile: true, hasTouch: true, locale: 'ar-KW',
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  if (blockScripts) await ctx.route('**/*.js', (r) => r.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(10_000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date(PINNED)).catch(() => {});
  // The tiles are refused by this sandbox; failing them at once keeps the
  // network idle wait short and changes nothing measured here.
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}${path}`, { waitUntil: blockScripts ? 'domcontentloaded' : 'networkidle' }).catch(() => {});
  if (standalone) await p.evaluate(() => { document.documentElement.dataset.standalone = 'true'; }).catch(() => {});
  return { ctx, p, errors };
}
/** The newest element matching `sel` against the transcript's box: whether it
 *  is all on screen, and where (px from the transcript's top). */
const inLog = (p, sel) => p.evaluate((sel) => {
  const log = document.querySelector('[role="log"]')?.getBoundingClientRect();
  const el = [...document.querySelectorAll(sel)].at(-1);
  if (!log || !el) return null;
  const r = el.getBoundingClientRect();
  return {
    top: Math.round(r.top - log.top), bottom: Math.round(r.bottom - log.top), log: Math.round(log.height),
    whole: r.top >= log.top - 1 && r.bottom <= log.bottom + 1,
  };
}, sel).catch(() => null);
/** Settle a smooth scroll. */
const settle = (p) => p.waitForTimeout(1000);

for (const [width, height, reduced] of [[320, 568, false], [390, 844, false], [320, 568, true]]) {
  await section(`on a phone: «وينه؟» lands with its map on screen, ${width}×${height}${reduced ? ', reduced motion' : ''}`, async () => {
    // The reply was scrolled to while its map was still 2px tall (the map is
    // fitted a commit later), so the scroll stopped at the old, shorter end and
    // 11–21% of the map it points to showed — «مكانه على الخريطة تحت», under
    // the fold, at every phone width.
    const { ctx, p } = await at('/salem/', { viewport: { width, height }, reduced });
    await ask(p, 'قهوة');
    await ask(p, 'وينه؟');
    await settle(p);
    const map = await inLog(p, '[role="log"] [data-map-frame]');
    ok(`${width}×${height}${reduced ? ', reduced motion' : ''}: the map «وينه؟» points to is all on screen`, !!map?.whole, JSON.stringify(map));
    // At the top, or as near it as the transcript goes: a short reply at the
    // end of a tall screen cannot be lifted further than the bottom.
    const said = await inLog(p, '[role="log"] div[data-line].justify-start');
    const end = await p.evaluate(() => {
      const log = document.querySelector('[role="log"]');
      return log.scrollHeight - log.scrollTop - log.clientHeight < 2;
    }).catch(() => false);
    ok(`${width}×${height}${reduced ? ', reduced motion' : ''}: …and the reply still starts at the top`,
      !!said?.whole && (said.top <= 24 || end), JSON.stringify({ ...said, end }));
    await ctx.close();
  });
}

await section('on a phone: a pasted link stays in its bubble', async () => {
  // 59 characters with no place to break: the bubble's text ran 186px off the
  // screen's left edge at 320, and the whole transcript slid sideways under a
  // finger by 196px.
  const link = 'https://maps.app.goo.gl/Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56Qr7';
  const lines = (p, sel) => p.evaluate((sel) => {
    const log = document.querySelector('[role="log"]');
    const el = [...log.querySelectorAll(sel)].at(-1);
    if (!el) return null;
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()];
    return {
      scroll: log.scrollWidth, client: log.clientWidth, w: innerWidth,
      own: el.scrollWidth, ownClient: el.clientWidth,
      left: Math.round(Math.min(...rects.map((r) => r.left))), right: Math.round(Math.max(...rects.map((r) => r.right))),
    };
  }, sel).catch(() => null);
  {
    const { ctx, p } = await at('/salem/', { viewport: { width: 320, height: 568 } });
    await ask(p, link);
    const m = await lines(p, '.justify-end p');
    ok('320: the transcript does not scroll sideways under a pasted link', !!m && m.scroll <= m.client, JSON.stringify(m));
    ok('320: …and every line of the visitor\'s bubble is on the screen', !!m && m.left >= 0 && m.right <= m.w, JSON.stringify(m));
    await ctx.close();
  }
  {
    const { ctx, p } = await at(`/salem/?q=${encodeURIComponent(link)}&from=call`, { viewport: { width: 320, height: 568 } });
    await p.locator('[role="log"] .justify-end p').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
    await settle(p);
    // The line's own box and its own text only: the transcript's sideways
    // scroll is the bubbles' to answer for (above), and the handed-over link's
    // own bubble overflowing it read here as the line's fault.
    const m = await lines(p, 'p[data-system]');
    ok('320: the line over a handed-over link stays on the screen too', !!m && m.own <= m.ownClient && m.left >= 0 && m.right <= m.w, JSON.stringify(m));
    await ctx.close();
  }
});

await section('on a phone: a tapped «إرسال» keeps the keyboard up', async () => {
  // A tap moved focus from the box to the button, which then disabled itself
  // on the empty draft: focus ended on <body> after 8 of 8 tapped sends, and
  // Android drops its keyboard when the box loses focus. Enter kept it.
  const { ctx, p } = await at('/salem/');
  await p.locator('#salem-q').fill('قهوة', { timeout: 3000 }).catch(() => {});
  await p.getByRole('button', { name: 'إرسال' }).tap({ timeout: 3000 }).catch(() => {});
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(300);
  ok('the tapped message went', (await p.locator('[role="log"] .justify-end p', { hasText: /^قهوة$/ }).count()) === 1);
  const focus = await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName).catch(() => null);
  ok('…and the box still has focus after it', focus === 'salem-q', String(focus));
  await ctx.close();
});

for (const [width, height] of [[320, 568], [390, 844]]) {
  await section(`arriving from a call, ${width}×${height}`, async () => {
    // «من مكالمتك مع شوق: «قهوة»» was scrolled above the transcript's top every
    // time (0px of it showed at 320–390): the reply was anchored at its own first
    // line, and the line saying where the question came from sits above it.
    const { ctx, p } = await at(`/salem/?q=${encodeURIComponent('قهوة')}&from=call`, { viewport: { width, height } });
    await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
    await settle(p);
    const line = await inLog(p, '[role="log"] p[data-system]');
    ok(`${width}×${height}: the «من مكالمتك» line is all on screen`, !!line?.whole, JSON.stringify(line));
    const said = await inLog(p, '[role="log"] div[data-line].justify-start');
    ok(`${width}×${height}: …and so is his answer's first sentence`, !!said?.whole, JSON.stringify(said));
    await ctx.close();
  });
}
await section('on a phone: arriving from a call, the line that says so is on screen (part 2)', async () => {
  // With a place picked with her, the line runs to two lines at 320 and the
  // line, the question, the sentence and the first card did not fit together,
  // so the reply's start won and the line — the one place that says what
  // «وينه؟» will answer about — sat 58px above the transcript, 0px on screen.
  const { ctx, p } = await at('/privacy/', { viewport: { width: 320, height: 568 } });
  await p.evaluate(() => sessionStorage.setItem('wain:job:v1', JSON.stringify({
    v: 1, by: 'shouq-call', asked: 'قهوة', shown: [], ranked: [], picked: 'hamad-al-mubarak-street', at: Date.now(),
  }))).catch(() => {});
  await p.goto(`${B}/salem/?q=${encodeURIComponent('قهوة')}&from=call`, { waitUntil: 'networkidle' }).catch(() => {});
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  await settle(p);
  const text = (await p.locator('[role="log"] p[data-system]').last().textContent({ timeout: 2000 }).catch(() => '')) ?? '';
  ok('320×568, a pick carried with her: the line names it', text.includes('واخترت'), text);
  const line = await inLog(p, '[role="log"] p[data-system]');
  ok('320×568, a pick carried with her: …and the line is all on screen', !!line?.whole, JSON.stringify(line));
  const said = await inLog(p, '[role="log"] div[data-line].justify-start');
  ok('320×568, a pick carried with her: …with his answer\'s first sentence under it', !!said?.whole, JSON.stringify(said));
  await ctx.close();
});
await section('on a phone: arriving from a call, the line that says so is on screen (part 3)', async () => {
  // Sideways the transcript is about 204px, and the line, the question and the
  // first card do not fit in it together: the reply keeps its start at the
  // top, as before, so its first card is on screen rather than cut to 40px.
  const { ctx, p } = await at(`/salem/?q=${encodeURIComponent('قهوة')}&from=call`, { viewport: { width: 844, height: 390 } });
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  await settle(p);
  const said = await inLog(p, '[role="log"] div[data-line].justify-start');
  ok('844×390, from a call: the reply still starts at the top of the transcript', !!said?.whole && said.top <= 16, JSON.stringify(said));
  await ctx.close();
});

await section('sideways with the keyboard up, the box is whole', async () => {
  // 844×200 is a phone on its side with the keyboard up: the frame's fixed
  // rows needed 218px and the box was clipped. The consent line steps aside
  // while the box has focus there, and only there (on request, 15 October).
  const read = (p) => p.evaluate(() => {
    const form = document.querySelector('form');
    const notice = form?.previousElementSibling;
    const input = (document.getElementById('salem-q')?.getBoundingClientRect() ?? { top: NaN, bottom: NaN, right: NaN });
    const frame = document.querySelector('header').parentElement.getBoundingClientRect();
    return {
      notice: !!notice && getComputedStyle(notice).display !== 'none' && notice.getBoundingClientRect().height > 0,
      top: Math.round(input.top), bottom: Math.round(form.getBoundingClientRect().bottom),
      floor: Math.round(Math.min(frame.bottom, innerHeight)), log: document.querySelector('[role="log"]').clientHeight,
    };
  }).catch(() => null);
  {
    const { ctx, p } = await at('/salem/', { viewport: { width: 844, height: 200 } });
    ok('844×200: before typing, the consent line is there', !!(await read(p))?.notice);
    await p.locator('#salem-q').focus({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(200);
    const typing = await read(p);
    ok('844×200: …and steps aside while the box has focus', typing?.notice === false, JSON.stringify(typing));
    // The form's own foot too: it was the row the frame clipped (218px of
    // fixed rows in 200), and the transcript was its own 32px of padding.
    ok('844×200: …so the box\'s row is whole on the screen', !!typing && typing.top >= 0 && typing.bottom <= typing.floor, JSON.stringify(typing));
    ok('844×200: …with room left for the conversation', (typing?.log ?? 0) > 40, JSON.stringify(typing));
    await p.evaluate(() => document.activeElement?.blur()).catch(() => {});
    await p.waitForTimeout(200);
    ok('844×200: …and comes back when the box is left', !!(await read(p))?.notice);
    await ctx.close();
  }
  {
    const { ctx, p } = await at('/salem/', { viewport: { width: 844, height: 390 } });
    await p.locator('#salem-q').focus({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(200);
    ok('844×390: with room for it, the consent line stays while typing', !!(await read(p))?.notice);
    await ctx.close();
  }
});

await section('on a phone: an answer\'s first card is on the answer\'s edge', async () => {
  // The rail snapped its first card to the scroller's own edge, which the
  // bleed puts on the screen's: the recommended place sat flush at 0px while
  // everything else in the answer was 16px in.
  const { ctx, p } = await at('/salem/');
  await ask(p, 'قهوة');
  await p.waitForTimeout(500);
  const m = await p.evaluate(() => {
    const ul = document.querySelector('[data-salem-places] ul');
    const li = ul?.querySelector('li');
    return li ? { scrollLeft: ul.scrollLeft, fromEdge: Math.round(innerWidth - li.getBoundingClientRect().right) } : null;
  }).catch(() => null);
  ok('the rail rests where it starts', !!m && Math.abs(m.scrollLeft) < 1, JSON.stringify(m));
  ok('…with its first card 16px in, like the rest of the answer', m?.fromEdge === 16, JSON.stringify(m));
  await ctx.close();
});

for (const [width, height] of [[390, 844], [320, 568]]) {
  await section(`installed: the chat meets the tab bar, ${width}×${height}`, async () => {
    // The frame leaves 4.25rem for the tab bar and the bar measured 64.94px, so
    // a 3px strip of white page showed between them on every visit.
    const { ctx, p } = await at('/salem/', { viewport: { width, height }, standalone: true });
    await p.waitForTimeout(200);
    // The page has no tab bar (AppTabBar returns null on /salem), so the chat
    // is full screen: the frame reaches the bottom edge and nothing is drawn under it.
    const m = await p.evaluate(() => {
      const frame = document.querySelector('header').parentElement.getBoundingClientRect();
      return { frameBottom: frame.bottom, viewport: innerHeight, navPresent: !!document.querySelector('nav.app-chrome') };
    }).catch(() => null);
    ok(`${width}×${height} installed: the chat is full screen, no tab bar`, !!m && !m.navPresent && Math.abs(m.frameBottom - m.viewport) < 0.5, JSON.stringify(m));
    await ctx.close();
  });
}

await section('on a narrow phone, two pins do not sit on each other', async () => {
  // Grouped by their TIPS, a surveyed pin and an approximate one stood 36.9px
  // apart at the tip and 23.8px at the head, so at 320 the Gulf Road cafés
  // covered half of سوق الصفافير's circle. The heads are what must not overlap
  // (MapPin); only the top result and the pointed-at pin are kept apart.
  const { ctx, p } = await at('/salem/', { viewport: { width: 320, height: 568 } });
  await ask(p, 'قهوة');
  await p.waitForTimeout(400);
  const m = await p.evaluate(() => {
    const block = [...document.querySelectorAll('[data-salem-places]')].at(-1);
    const top = block?.querySelector('li[data-slug]')?.dataset.slug;
    const pins = [...(block?.querySelectorAll('[data-map-frame] a[href^="/places/"]') ?? [])].map((a) => ({
      slug: a.getAttribute('href').split('/')[2], current: a.getAttribute('aria-current') === 'true', r: a.getBoundingClientRect(),
    }));
    const overlaps = [];
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        const [a, b] = [pins[i], pins[j]];
        if ([a, b].some((x) => x.slug === top || x.current)) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 0.5 && h > 0.5) overlaps.push(`${a.slug}~${b.slug} ${w.toFixed(1)}×${h.toFixed(1)}`);
      }
    }
    return { pins: pins.length, overlaps };
  }).catch(() => null);
  ok('320: the answer has its pins', (m?.pins ?? 0) >= 1, JSON.stringify(m));
  ok('320: no two of them overlap (bar the top result)', !!m && m.overlaps.length === 0, JSON.stringify(m));
  await ctx.close();
});

await section('sideways, an answer\'s map fits the chat window', async () => {
  // At 844×390 the transcript is about 204px tall and «بحر»'s map was 525px:
  // no scroll position showed all of its pins.
  const { ctx, p } = await at('/salem/', { viewport: { width: 844, height: 390 } });
  await ask(p, 'بحر');
  await p.waitForTimeout(400);
  const m = await p.evaluate(() => ({
    map: Math.round([...document.querySelectorAll('[data-salem-places] [data-map-frame]')].at(-1)?.getBoundingClientRect().height ?? -1),
    log: document.querySelector('[role="log"]').clientHeight,
  })).catch(() => null);
  ok('844×390: «بحر»\'s map is no taller than the chat window', !!m && m.map > 0 && m.map <= m.log, JSON.stringify(m));
  await ctx.close();
});
await section('sideways, an answer\'s map fits the chat window (part 2)', async () => {
  // The «وينه؟» map is the other map in the chat (SalemWhere), and it was
  // 630×420 in a 204px window — capped by the same `maxHeight`, and nothing
  // held it to that until now.
  const { ctx, p } = await at('/salem/', { viewport: { width: 844, height: 390 } });
  await ask(p, 'قهوة');
  await ask(p, 'وينه؟');
  await p.waitForTimeout(400);
  const m = await p.evaluate(() => ({
    map: Math.round([...document.querySelectorAll('[role="log"] [data-map-frame]')].at(-1)?.getBoundingClientRect().height ?? -1),
    log: document.querySelector('[role="log"]').clientHeight,
    // The newest map is the «وينه؟» one, not the answer's above it.
    where: (() => {
      const frame = [...document.querySelectorAll('[role="log"] [data-map-frame]')].at(-1);
      return !!frame && !frame.closest('[data-salem-places]');
    })(),
  })).catch(() => null);
  ok('844×390: «وينه؟»\'s map is no taller than the chat window either', !!m && m.where && m.map > 0 && m.map <= m.log, JSON.stringify(m));
  await ctx.close();
});

await section('installed, typing: the tab bar steps aside', async () => {
  // Android shrinks the layout for its keyboard and the tab bar rode up on top
  // of it, while the frame still left room for the bar: 79px of conversation
  // at 360×640 with the keyboard up, against 147 in a browser tab.
  const typing = async (standalone) => {
    const { ctx, p } = await at('/salem/', { viewport: { width: 360, height: 640 }, standalone });
    await p.locator('#salem-q').focus({ timeout: 3000 }).catch(() => {});
    await p.setViewportSize({ width: 360, height: 352 }).catch(() => {});
    await p.waitForTimeout(300);
    const nav = () => p.evaluate(() => {
      const el = document.querySelector('nav.app-chrome');
      return el ? getComputedStyle(el).display : 'none';
    }).catch(() => null);
    const log = await p.evaluate(() => document.querySelector('[role="log"]').clientHeight).catch(() => -1);
    return { ctx, p, nav, log, shown: await nav() };
  };
  const tab = await typing(false);
  await tab.ctx.close();
  const app = await typing(true);
  ok('installed: the tab bar is hidden on this page (with the box focused)', app.shown === 'none', String(app.shown));
  ok('installed: …and the conversation gets the room a browser tab has', Math.abs(app.log - tab.log) < 1, `${app.log} vs ${tab.log}`);
  await app.p.evaluate(() => document.activeElement?.blur()).catch(() => {});
  await app.p.waitForTimeout(200);
  const back = await app.nav();
  ok('installed: …and it stays hidden when the box is left', back === 'none', String(back));
  await app.ctx.close();
});
await section('installed, typing: the tab bar steps aside (part 2)', async () => {
  // Only where a keyboard comes up. Installed on a computer, a click on the
  // box hid the app's navigation and moved the box 68px from under the
  // pointer that had just pressed it, and nothing followed to use the room.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' }).catch(() => {});
  await p.evaluate(() => { document.documentElement.dataset.standalone = 'true'; }).catch(() => {});
  await p.waitForTimeout(200);
  const read = () => p.evaluate(() => ({
    nav: document.querySelector('nav.app-chrome') ? getComputedStyle(document.querySelector('nav.app-chrome')).display : 'none',
    top: Math.round((document.getElementById('salem-q')?.getBoundingClientRect() ?? { top: NaN, bottom: NaN, right: NaN }).top),
  })).catch(() => null);
  const before = await read();
  await p.locator('#salem-q').click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(200);
  const after = await read();
  ok('installed, with a mouse: the box took the click', await p.evaluate(() => document.activeElement?.id === 'salem-q').catch(() => false));
  ok('installed, with a mouse: …and there is still no tab bar', !!after && after.nav === 'none', JSON.stringify({ before, after }));
  ok('installed, with a mouse: …and the box stays where it was clicked', !!before && !!after && before.top === after.top, JSON.stringify({ before, after }));
  await ctx.close();
});

await section('a narrowing that keeps the first place says so', async () => {
  // «بحر» then «أرخص»: both replies said «جرّب شاطئ المسيلة. روح العصر لين
  // الغروب.», word for word — the top three were already the cheapest, so the
  // first screen did not change and the request read as ignored.
  //
  // `said` returns the first reply and only the replies the second message
  // drew. It used to read the last two lines of the log, so a narrowing that
  // drew no reply at all was checked against the first one and passed.
  const said = async (first, then) => {
    const { ctx, p } = await at('/salem/');
    const HIS = '[role="log"] div[data-line].justify-start > p';
    await ask(p, first);
    const before = await p.locator(HIS).allTextContents().catch(() => []);
    await ask(p, then);
    const after = await p.locator(HIS).allTextContents().catch(() => []);
    await ctx.close();
    return { first: before.at(-1) ?? '', added: after.slice(before.length) };
  };
  const tried = (r) => r.added.length === 1 && r.added[0].length > 0;
  // The place a reply recommends, with its area: «جرّب …» up to the full stop.
  const placeOf = (line) => line.match(/جرّب ([^.]+)\./)?.[1] ?? null;

  const cheaper = await said('بحر', 'أرخص');
  ok('«بحر» then «أرخص»: one new reply, not the first one again', tried(cheaper) && cheaper.added[0] !== cheaper.first, JSON.stringify(cheaper));
  ok('…it says these are the cheapest and the first is unchanged', (cheaper.added[0] ?? '').startsWith('هذي أرخصها — والأول ما تغيّر:'), JSON.stringify(cheaper));

  // «للعيال» after «مطعم» reorders the restaurants and keeps ميس الغانم on top.
  const narrowed = await said('مطعم', 'للعيال');
  ok('«مطعم» then «للعيال», a new order under the same first place: a narrowing line',
    tried(narrowed) && narrowed.added[0].startsWith('ضيّقتها لك — والأول ما تغيّر:'), JSON.stringify(narrowed));

  // «للعيال» after «قهوة» gives back the same four cafés in the same order:
  // «ضيّقتها لك» said a narrowing had happened that had not.
  const same = await said('قهوة', 'للعيال');
  ok('«قهوة» then «للعيال», nothing changed: a reply, with no narrowing claimed',
    tried(same) && same.added[0].startsWith('جرّب') && !same.added[0].includes('ضيّقتها'), JSON.stringify(same));

  const moved = await said('قهوة', 'داخلي');
  ok('«قهوة» then «داخلي», a new first place: one new reply, naming it, with no such line',
    tried(moved) && moved.added[0].startsWith('جرّب') && !moved.added[0].includes('ما تغيّر')
      && !!placeOf(moved.added[0]) && placeOf(moved.added[0]) !== placeOf(moved.first),
    JSON.stringify({ ...moved, was: placeOf(moved.first), now: placeOf(moved.added[0] ?? '') }));
});

await section('one edge for every row', async () => {
  // The header, the transcript and the notice sat 16px in and the box 12px,
  // so the input started 4px outside everything above it.
  const { ctx, p } = await at('/salem/');
  const m = await p.evaluate(() => {
    const form = getComputedStyle(document.querySelector('form'));
    return {
      form: [form.paddingLeft, form.paddingRight],
      input: Math.round(innerWidth - (document.getElementById('salem-q')?.getBoundingClientRect() ?? { top: NaN, bottom: NaN, right: NaN }).right),
    };
  }).catch(() => null);
  ok('the box sits on the same 16px edge as the rows above it', !!m && m.form.every((x) => x === '16px') && m.input === 16, JSON.stringify(m));
  await ctx.close();
});

await section('before its script runs, the header does not say «جاهز»', async () => {
  // The box is disabled until the page's script runs, and the header said
  // «جاهز» over it: 3–4 seconds on a slow phone in which a tap was lost.
  const { ctx, p } = await at('/salem/', { blockScripts: true });
  const m = await p.evaluate(() => ({
    status: document.querySelector('header p[aria-live]')?.textContent ?? null,
    disabled: document.getElementById('salem-q')?.disabled ?? null,
    placeholder: document.getElementById('salem-q')?.placeholder ?? null,
  })).catch(() => null);
  ok('with no script yet the box is disabled', m?.disabled === true, JSON.stringify(m));
  ok('…and the header says he is being reached, not ready', m?.status === 'نوصّل سالم…', JSON.stringify(m));
  ok('…and so does the box', m?.placeholder === 'نوصّل سالم…', JSON.stringify(m));
  await ctx.close();
});

await section('the share outcome is one line, not announced twice in the transcript', async () => {
  // No share sheet (a desktop browser), a blocked popup, and a clipboard that
  // takes the text: the outcome is «انتسخت». The transcript is a live log, so
  // a status region inside it is read a second time as an addition.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    window.open = () => null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10_000);
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await ask(p, 'قهوة');
  await p.locator('[role="log"]').getByRole('button', { name: 'رسّلها' }).first().click().catch(() => {});
  await p.waitForTimeout(500);
  ok('control: the copied line is on screen', await p.locator('[role="log"] p', { hasText: 'انتسخت' }).isVisible().catch(() => false));
  ok('and it is not a status region nested in the log', await p.locator('[role="log"] [role="status"]').count() === 0,
    `${await p.locator('[role="log"] [role="status"]').count().catch(() => -1)} nested`);
  await ctx.close();
});

await section('keyboard focus stays on a control that exists, or moves to the box', async () => {
  const { ctx, p, errors } = await fresh('/salem/', { width: 1280, height: 800 });
  const box = p.locator('#salem-q');
  const focusedId = () => p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName).catch(() => null);
  const keyboardFocused = (loc) => loc.evaluate((el) => el.matches(':focus-visible')).catch(() => false);

  // A starter, from the keyboard.
  const starter = p.getByRole('button', { name: 'قهوة هادية' });
  await starter.focus({ timeout: 3000 }).catch(() => {});
  ok('control: the starter has keyboard focus', await keyboardFocused(starter));
  await p.keyboard.press('Enter');
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  await p.waitForTimeout(300);
  ok('after a starter from the keyboard, focus is in the box', (await focusedId()) === 'salem-q', String(await focusedId()));

  // A follow-up chip, from the keyboard.
  const chip = p.locator('[data-followups] button').first();
  await chip.focus({ timeout: 3000 }).catch(() => {});
  ok('control: a follow-up chip has keyboard focus', await keyboardFocused(chip));
  await p.keyboard.press('Enter');
  await p.waitForTimeout(900);
  ok('after a chip from the keyboard, focus is in the box', (await focusedId()) === 'salem-q', String(await focusedId()));

  // Typed, then Tab and Enter on «إرسال».
  await box.focus({ timeout: 3000 }).catch(() => {});
  await p.keyboard.type('بحر', { delay: 20 });
  await p.keyboard.press('Tab');
  const send = p.getByRole('button', { name: 'إرسال' });
  ok('control: the send button has keyboard focus', await keyboardFocused(send));
  await p.keyboard.press('Enter');
  await p.waitForTimeout(900);
  ok('after «إرسال» from the keyboard, focus is in the box', (await focusedId()) === 'salem-q', String(await focusedId()));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // A tap is not a keyboard press: a tapped starter does not put the keyboard
  // up over the answer, so the box must not take focus.
  const t = await fresh('/salem/');
  await t.p.getByRole('button', { name: 'قهوة هادية' }).tap({ timeout: 3000 }).catch(() => {});
  await t.p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  await t.p.waitForTimeout(300);
  ok('control: the tapped starter was answered', (await t.p.locator('[role="log"] a[href^="/places/"]').count()) >= 1);
  ok('and a tapped starter does not take focus into the box', (await t.p.evaluate(() => document.activeElement?.id)) !== 'salem-q');
  await t.ctx.close();
});

await section('installed, the box keeps the home-bar inset on /salem, where no tab bar pads it', async () => {
  // AppTabBar returns null on /salem, so the form's `standalone:pb-3` (written
  // for the tab bar that pads the home bar on /callcenter) left the box on the
  // iPhone's home indicator in the installed app. env(safe-area-inset-bottom)
  // is 0 in a headless browser, so the computed padding cannot tell the two
  // apart: the class each page carries is what can be checked.
  const page = await fresh('/salem/');
  const own = await page.p.locator('form:has(#salem-q)').getAttribute('class').catch(() => '');
  ok('/salem: the box drops no inset when installed', !String(own).includes('standalone:pb-3'));
  ok('/salem: the box pads for the home bar', String(own).includes('env(safe-area-inset-bottom)'));
  await page.ctx.close();
  const cc = await fresh('/callcenter/');
  await cc.p.getByRole('tab', { name: 'سالم' }).click({ timeout: 3000 }).catch(() => {});
  await cc.p.locator('#salem-q').waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  const inl = await cc.p.locator('form:has(#salem-q)').getAttribute('class').catch(() => '');
  ok('/callcenter: inline, the tab bar pads the home bar, so the box does not', String(inl).includes('standalone:pb-3'));
  await cc.ctx.close();
});

/* ── سالم's typing help (lib/salem-suggest.ts), 9 December ───────────────── */

const box = (p) => p.locator('#salem-q');
const boxH = (p) => box(p).evaluate((el) => el.getBoundingClientRect().height).catch(() => 0);
const sugGroup = (p) => p.locator('form [role="group"]');
/** Focus the box (which loads the help module) and wait for it to be in. */
async function primed(p) {
  await box(p).focus({ timeout: 3000 }).catch(() => {});
  await p.getByRole('button', { name: 'قهوة هادية', exact: true }).waitFor({ timeout: 4000 }).catch(() => {});
}

await section('the box grows, clears, keeps the draft', async () => {
  const { ctx, p, errors } = await fresh('/salem/');
  ok('control: the box is a textarea', (await box(p).evaluate((el) => el.tagName).catch(() => '')) === 'TEXTAREA');
  ok('empty, it is one line (44px)', Math.abs((await boxH(p)) - 44) < 1, String(await boxH(p)));
  await box(p).fill('قهوة '.repeat(32), { timeout: 3000 }).catch(() => {});
  const h1 = await boxH(p);
  ok('a 160-character draft grows past one line, capped at three', h1 > 45 && h1 <= 93, String(h1));
  await box(p).fill('بحر '.repeat(150), { timeout: 3000 }).catch(() => {});
  const h2 = await boxH(p);
  const scrolls = await box(p).evaluate((el) => el.scrollHeight > el.clientHeight).catch(() => false);
  ok('a 600-character draft stays at most 93px and scrolls inside', h2 <= 93 && scrolls, String(h2));
  ok('× is offered with a draft', await p.getByRole('button', { name: 'امسح', exact: true }).isVisible().catch(() => false));
  await p.getByRole('button', { name: 'امسح', exact: true }).click({ timeout: 2000 }).catch(() => {});
  ok('× empties the box', (await box(p).inputValue().catch(() => 'x')) === '');
  ok('and goes away with the draft', (await p.getByRole('button', { name: 'امسح', exact: true }).count()) === 0);
  ok('and the focus stays in the box', (await p.evaluate(() => document.activeElement?.id)) === 'salem-q');
  await box(p).fill('قهوة', { timeout: 3000 }).catch(() => {});
  await p.keyboard.press('Tab');
  ok('Tab from the box goes to «إرسال», not ×', (await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'إرسال');
  await box(p).focus().catch(() => {});
  await p.keyboard.press('Escape');
  ok('Escape empties the box', (await box(p).inputValue().catch(() => 'x')) === '');
  await box(p).fill('بحر '.repeat(40), { timeout: 3000 }).catch(() => {});
  await box(p).press('Enter').catch(() => {});
  await p.waitForFunction(() => !document.querySelector('[role="log"] [data-typing]'), null, { timeout: 8000 }).catch(() => {});
  ok('after Enter the box is empty and one line again', (await box(p).inputValue().catch(() => 'x')) === '' && Math.abs((await boxH(p)) - 44) < 1, String(await boxH(p)));
  // A soft keyboard's return arrives as an input event of its own kind.
  const before = await p.locator('[role="log"] p.bg-sea-600').count();
  await box(p).fill('قهوة', { timeout: 3000 }).catch(() => {});
  // As a soft keyboard does it: an input of its own kind, announced before the break goes in.
  await box(p).evaluate((el) => {
    const go = el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertLineBreak', data: null }));
    if (go) {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, el.value + '\n');
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertLineBreak', data: null }));
    }
  }).catch(() => {});
  await p.waitForTimeout(600);
  const userLines = await p.locator('[role="log"] p.bg-sea-600').allTextContents();
  ok('a keyboard\'s line break sends once, with no break in it', userLines.length === before + 1 && !userLines.at(-1)?.includes('\n'), userLines.slice(before).join(' | '));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  const s = await fresh('/salem/', { width: 844, height: 200 });
  await box(s.p).fill('بحر '.repeat(150), { timeout: 3000 }).catch(() => {});
  const logH = await s.p.locator('[role="log"]').evaluate((el) => el.getBoundingClientRect().height).catch(() => 0);
  ok('at 844×200 a long draft keeps the box one line and the log above 40px', Math.abs((await boxH(s.p)) - 44) < 1 && logH > 40, `${await boxH(s.p)} / ${logH}`);
  await s.ctx.close();
});

await section('he says what he is looking for', async () => {
  const watch = (p) => p.evaluate(() => {
    window.__doing = [];
    const tick = () => {
      const t = document.querySelector('[data-typing]')?.textContent ?? '';
      if (t && !window.__doing.includes(t)) window.__doing.push(t);
      requestAnimationFrame(tick);
    };
    tick();
  });
  const { ctx, p } = await fresh('/salem/');
  await primed(p);
  await watch(p);
  await ask(p, 'هلا، أبي مطعم على البحر');
  let seen = await p.evaluate(() => window.__doing).catch(() => []);
  ok('«هلا، أبي مطعم على البحر» shows «يدوّر عن «مطعم على البحر»…»', seen.some((t) => t.includes('يدوّر عن «مطعم على البحر»…')), seen.join(' | '));
  ok('«يكتب…» is still in the bubble', seen.every((t) => t.includes('يكتب…')), seen.join(' | '));
  await ask(p, 'قهوة');
  await watch(p);
  await ask(p, 'أرخص');
  seen = await p.evaluate(() => window.__doing).catch(() => []);
  ok('«قهوة» then «أرخص» shows «يدوّر عن «قهوة أرخص»…»', seen.some((t) => t.includes('«قهوة أرخص»')), seen.join(' | '));
  await watch(p);
  const t0 = Date.now();
  await ask(p, 'الثاني');
  seen = await p.evaluate(() => window.__doing).catch(() => []);
  ok('«الثاني» shows no words', !seen.some((t) => t.includes('يدوّر')), seen.join(' | '));
  ok('and is not held (answered within the ask\'s own settle)', Date.now() - t0 < 1500, String(Date.now() - t0));
  await ctx.close();

  // A second message sent during the 0.4s wait was lost without a word
  // (review, 9 December): it is queued, drawn, and answered next.
  {
    const q = await fresh('/salem/');
    await primed(q.p);
    await box(q.p).fill('قهوة').catch(() => {});
    await box(q.p).press('Enter').catch(() => {});
    await q.p.waitForTimeout(100);
    await box(q.p).fill('بحر').catch(() => {});
    await box(q.p).press('Enter').catch(() => {});
    await q.p.waitForTimeout(2500);
    const mine = await q.p.locator('[role="log"] p').allTextContents().catch(() => []);
    ok('a message sent during the wait reaches the transcript', mine.some((t) => t.trim() === 'بحر'), mine.join(' | '));
    // Answered: something of his follows the queued line (a follow-up of
    // «قهوة», so its cards need not be beaches).
    const after = () => q.p.evaluate(() => {
      const ps = [...document.querySelectorAll('[role="log"] p')];
      const i = ps.findLastIndex((x) => x.textContent.trim() === 'بحر');
      const log = document.querySelector('[role="log"]');
      const mine = ps[i];
      if (!mine || !log) return 0;
      return [...log.querySelectorAll('*')].filter((el) => mine.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && !el.closest('[data-typing]') && (el.matches('a[href^="/places/"]') || el.textContent.trim())).length;
    }).catch(() => 0);
    await q.p.waitForTimeout(1500);
    ok('…and is answered', (await after()) > 0, String(await after()));
    await q.ctx.close();
  }

  const rctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', locale: 'ar-KW' });
  const r = await rctx.newPage();
  await r.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await primed(r);
  await watch(r);
  await ask(r, 'قهوة');
  seen = await r.evaluate(() => window.__doing).catch(() => []);
  ok('under reduced motion: no words', !seen.some((t) => t.includes('يدوّر')), seen.join(' | '));
  await rctx.close();
});

await section('suggestions while typing', async () => {
  const { ctx, p } = await fresh('/salem/');
  await primed(p);
  await box(p).fill('قه', { timeout: 3000 }).catch(() => {});
  await sugGroup(p).getByRole('button', { name: 'قهوة', exact: true }).waitFor({ timeout: 1500 }).catch(() => {});
  ok('«قه» offers «قهوة» in a group inside the form', await sugGroup(p).getByRole('button', { name: 'قهوة', exact: true }).isVisible().catch(() => false));
  const groups = await p.getByRole('group', { name: 'جرّب تسأل:' }).count();
  ok('one group named «جرّب تسأل:» at a time (the starters step aside)', groups === 1, String(groups));
  ok('the notice stays on screen while the row is up', await p.locator('text=اللي تكتبه يبقى بجهازك').isVisible().catch(() => false));
  for (const [d, want] of [['kahwa', 'قهوة'], ['ave', /أفنيوز/]]) {
    await box(p).fill(d).catch(() => {});
    await sugGroup(p).getByRole('button', { name: want }).first().waitFor({ timeout: 1500 }).catch(() => {});
    ok(`«${d}» offers ${want}`, await sugGroup(p).getByRole('button', { name: want }).first().isVisible().catch(() => false));
  }
  for (const lone of ['أبي', 'وين', 'شي']) {
    await box(p).fill(lone).catch(() => {});
    await p.waitForTimeout(400);
    ok(`«${lone}» offers nothing`, (await sugGroup(p).count()) === 0);
  }
  await box(p).fill('').catch(() => {});
  await p.waitForTimeout(400);
  ok('an empty box brings the starters back', await p.getByRole('button', { name: 'قهوة هادية', exact: true }).isVisible().catch(() => false));
  await box(p).fill('قه').catch(() => {});
  await sugGroup(p).getByRole('button', { name: 'قهوة', exact: true }).tap({ timeout: 2000 }).catch(() => {});
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  const users = await p.locator('[role="log"] p.bg-sea-600').allTextContents();
  ok('a tapped chip sends its words, once', users.length === 1 && users[0] === 'قهوة', users.join(' | '));
  const viaChip = await p.locator('[role="log"] a[href^="/places/"]').first().getAttribute('href').catch(() => null);
  ok('and the box is emptied', (await box(p).inputValue().catch(() => 'x')) === '');
  await p.waitForTimeout(300);
  await box(p).fill('ار').catch(() => {});
  await sugGroup(p).getByRole('button', { name: 'أرخص' }).waitFor({ timeout: 1500 }).catch(() => {});
  ok('after «قهوة», «ار» offers «أرخص»', await sugGroup(p).getByRole('button', { name: 'أرخص' }).isVisible().catch(() => false));
  await ctx.close();

  // The same words typed give the same first card.
  const t = await fresh('/salem/');
  await ask(t.p, 'قهوة');
  const typed = await t.p.locator('[role="log"] a[href^="/places/"]').first().getAttribute('href').catch(() => null);
  ok('a chip and the same words typed lead with the same place', !!typed && typed === viaChip, `${viaChip} / ${typed}`);
  await t.ctx.close();

  for (const [w, h] of [[844, 200], [390, 350]]) {
    const s = await fresh('/salem/', { width: w, height: h });
    await primed(s.p);
    await box(s.p).fill('قه').catch(() => {});
    await s.p.waitForTimeout(500);
    ok(`at ${w}×${h}: no row`, !(await sugGroup(s.p).isVisible().catch(() => false)));
    await s.ctx.close();
  }
  // A 320×568 phone with the keyboard up: the frame is sized to a 300px visual viewport.
  // The spec's 100px log floor was an estimate; measured, an empty box leaves
  // the log 95px here, before and after this change. What a draft must not do
  // is take any of it: the box stays one line at 300 tall.
  const k = await fresh('/salem/', { width: 320, height: 300 });
  await primed(k.p);
  const logOf = () => k.p.locator('[role="log"]').evaluate((el) => el.getBoundingClientRect().height).catch(() => 0);
  const emptyLog = await logOf();
  await box(k.p).fill('بحر '.repeat(150)).catch(() => {});
  await k.p.waitForTimeout(300);
  const logH = await logOf();
  ok('320 wide, 300 tall: a long draft keeps the box at one line and takes nothing from the log', (await boxH(k.p)) <= 45 && logH >= emptyLog - 1 && emptyLog > 0, `${await boxH(k.p)} / ${emptyLog} → ${logH}`);
  await k.ctx.close();
});

await section('a near miss offers what he meant', async () => {
  const { ctx, p } = await fresh('/salem/');
  await primed(p);
  // «سمج» was the case until the reader learnt the «ج» spelling of «سمچ»
  // (understanding fixes, 9 December): it is answered now, so it never
  // reaches a miss. «ترات» still finds nothing.
  await ask(p, 'ترات');
  ok('«ترات» says «ما لقيت «ترات». قصدك:»', (await lastSaid(p)).includes('ما لقيت «ترات». قصدك:'), await lastSaid(p));
  const offer = p.locator('[role="log"] div[data-line] > button');
  ok('with one button, «تراث»', (await offer.count()) === 1 && (await offer.first().textContent().catch(() => '')) === 'تراث');
  await offer.first().click({ timeout: 2000 }).catch(() => {});
  await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ state: 'attached', timeout: 9000 }).catch(() => {});
  ok('a tap sends «تراث» and draws cards', (await p.locator('[role="log"] p.bg-sea-600').last().textContent().catch(() => '')) === 'تراث' &&
    (await p.locator('[role="log"] a[href^="/places/"]').count()) >= 1);
  // With an answer on screen (cafés): the line is the near-miss line, and the cards stay.
  const c = await fresh('/salem/');
  await primed(c.p);
  await ask(c.p, 'قهوة');
  const cards = await c.p.locator('[role="log"] a[href^="/places/"]').count();
  // (The glued «وينالمباركية» split is held in tests/salem-suggest.test.mjs:
  // the page's own reader already answers it, so it never reaches a miss here.)
  await ask(c.p, 'ترات');
  ok('with cafés on screen, «ترات» says «ما لقيت «ترات». قصدك:»', (await lastSaid(c.p)).includes('ما لقيت «ترات». قصدك:'), await lastSaid(c.p));
  ok('and the cards before it stay', (await c.p.locator('[role="log"] a[href^="/places/"]').count()) === cards);
  await c.ctx.close();
  await ask(p, 'بوظة');
  ok('a miss with no near word keeps today\'s line, no button', (await lastSaid(p)).startsWith('ما لقيت شي يطابق هذا') &&
    !(await p.locator('[role="log"] div[data-line]').last().locator('button').count()));
  await ctx.close();
});

await section('the buttons change the list', async () => {
  const { ctx, p } = await fresh('/salem/');
  await primed(p);
  await ask(p, 'قهوة');
  const btns = await p.locator('[data-followups] button').allTextContents();
  ok('a winter evening offers no «داخلي»', !btns.includes('داخلي'), btns.join('، '));
  const first = await p.locator('[role="log"] a[href^="/places/"]').evaluateAll((a) => a.map((x) => x.getAttribute('href')).join());
  await ctx.close();
  let dead = 0;
  for (const b of btns.filter((x) => x !== 'غيره' && x !== 'وين بالضبط؟')) {
    const t = await fresh('/salem/');
    await primed(t.p);
    await ask(t.p, 'قهوة');
    const cardsBefore = await t.p.locator('[role="log"] a[href^="/places/"]').count();
    await t.p.locator('[data-followups] button', { hasText: b }).click({ timeout: 2000 }).catch(() => {});
    await t.p.waitForFunction((n) => document.querySelectorAll('[role="log"] a[href^="/places/"]').length > n, cardsBefore, { timeout: 8000 }).catch(() => {});
    const after = await t.p.locator('[role="log"] [data-line]').last().locator('xpath=following::a[starts-with(@href,"/places/")]').evaluateAll((a) => a.map((x) => x.getAttribute('href')).join()).catch(() => '');
    const said = await lastSaid(t.p);
    if (!after || (after === first && !/ضيّقت|أرخص/.test(said))) dead++;
    await t.ctx.close();
  }
  ok('every button changes the cards (or narrows them)', dead === 0, `${dead} of ${btns.length}`);
  const k = await fresh('/salem/');
  await primed(k.p);
  await ask(k.p, 'طلعة مع العيال');
  ok('«طلعة مع العيال» offers no «للعيال»', !(await k.p.locator('[data-followups] button').allTextContents()).includes('للعيال'));
  await k.ctx.close();
});

await section('starters fit the hour', async () => {
  const html = await (await (await browser.newContext()).request.get(`${B}/salem/`)).text();
  ok('the page as sent has no starter button', !html.includes('قهوة هادية'));
  const at = async (iso) => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-KW' });
    const p = await c.newPage();
    await p.clock.setFixedTime(new Date(iso));
    await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
    await p.getByRole('group', { name: 'جرّب تسأل:' }).locator('button').first().waitFor({ timeout: 5000 }).catch(() => {});
    const s = await p.locator('[role="log"] button').allTextContents();
    await c.close();
    return s;
  };
  const summer = await at('2027-07-15T10:00:00Z'); // 13:00 in Kuwait
  ok('a summer 13:00 offers «غدا» and not «عشا على البحر»', summer.includes('غدا') && !summer.includes('عشا على البحر'), summer.join('، '));
  const winter = await at('2027-01-15T16:00:00Z'); // 19:00 in Kuwait
  ok('a winter 19:00 gives today\'s four', winter.join() === 'قهوة هادية,عشا على البحر,طلعة مع العيال,شي رخيص', winter.join('، '));
});

await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nكل شي تمام');
console.log(`${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
