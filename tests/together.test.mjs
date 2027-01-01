import { chromium } from 'playwright';
import { readFileSync, readdirSync } from 'node:fs';

// Whether this export reads answers through صوت وين's bridge at all (the URL
// is in the bundle only when NEXT_PUBLIC_WAIN_TTS_URL names one — off by
// default since 15 October). The same reading map-layout.test.mjs makes.
const chunkDir = new URL('../out/_next/static/chunks/', import.meta.url);
const BRIDGED = readdirSync(chunkDir, { recursive: true })
  .filter((f) => String(f).endsWith('.js'))
  .some((f) => readFileSync(new URL(String(f), chunkDir), 'utf8').includes('api/tts.php'));

/**
 * سالم, شوق, the hangout and the map as one thing — 3 October, on request
 * («improve full integrate salem with shoug for hangouts and map and all»).
 *
 *  1. سالم's chat has a map under each reply, and the pin, the card and the
 *     share panel point at one place together.
 *  2. He remembers his last answer: «أرخص», «غيره», «الثاني», «وين بالضبط؟».
 *  3. The chat survives a visit to a place page.
 *  4. The handoffs: /search → «كمّل مع سالم», /salem?q=.
 *  5. His replies read aloud, in his voice, when asked.
 *  6. The shortlist: «خلّهم يختارون» on the share panel, and /pick where the
 *     group votes.
 *  7. شوق's answer on /search sends the place she named; an invitation leads
 *     to سالم and to the map.
 *  4b. Switching: سالم starts from her answer whatever the tab remembers, says
 *     where it came from, and calls her from his header.
 *
 * Every read is soft: a wait that times out fails its assertion and the run
 * goes on — an uncaught throw here once cancelled a whole file's sections.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
const soft = async (f, fallback = null) => { try { return await f(); } catch { return fallback; } };

async function fresh(path, { viewport = { width: 390, height: 844 }, ctx: given } = {}) {
  const ctx = given ?? (await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: 'ar-KW' }));
  if (!given) {
    // The share sheet, captured: what would have gone to WhatsApp is the
    // thing under test. And the device voice, counted.
    await ctx.addInitScript(() => {
      window.__shared = [];
      navigator.share = async (d) => { window.__shared.push(d); };
      window.__spoken = [];
      // Only utterances with words: unlocking audio inside a tap speaks an
      // empty one, and that is not a reply being read.
      if (window.speechSynthesis) {
        window.speechSynthesis.speak = (u) => { if (u.text?.trim()) window.__spoken.push(u.text); };
      }
    });
  }
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await soft(() => p.goto(`${B}${path}`, { waitUntil: 'networkidle' }));
  return { ctx, p, errors };
}

/** Send a message in سالم's chat and wait for the reply (soft). */
async function ask(p, q) {
  const before = await soft(() => p.locator('[role="log"] [data-line]').count(), 0);
  await soft(async () => {
    await p.locator('#salem-q').fill(q, { timeout: 3000 });
    await p.locator('#salem-q').press('Enter', { timeout: 3000 });
  });
  await soft(() => p.waitForFunction((n) => document.querySelectorAll('[role="log"] [data-line]').length >= n + 2, before, { timeout: 8000 }));
  await p.waitForTimeout(400);
}
const lastPlaces = (p) => p.locator('[data-salem-places]').last();
const slugsOf = (loc) => soft(() => loc.locator('li[data-slug]').evaluateAll((els) => els.map((e) => e.dataset.slug)), []);

console.log('\n── 1. a map under each reply, pointing with the cards and the panel ──');
{
  const { ctx, p, errors } = await fresh('/salem/');
  await ask(p, 'مطعم');
  const block = lastPlaces(p);
  ok('the reply carries a map', (await soft(() => block.locator('[data-map-frame]').count(), 0)) === 1);
  const slugs = await slugsOf(block);
  // Every place of the answer is on it, as a pin or as a dot (map-marks.ts).
  const marked = await soft(() => block.locator('[data-map-frame] [data-mark]').evaluateAll((els) => els.map((e) => e.dataset.slug)), []);
  ok('with every one of its places on it', slugs.length > 0 && slugs.every((s) => marked.includes(s)), `${marked} vs ${slugs}`);
  ok('and «شوف الكل» to the same question on /search',
    (await soft(() => block.getByRole('link', { name: 'شوف الكل', exact: true }).getAttribute('href'))) === `/search/?q=${encodeURIComponent('مطعم')}`);

  // The place picked on the map: always one, the first until another is chosen.
  const onMap = () => soft(() => block.locator('[data-map-frame] [data-on]').getAttribute('data-slug', { timeout: 3000 }));
  ok('at rest the map picks the first place', (await onMap()) === slugs[0], `${await onMap()} vs ${slugs[0]}`);
  // Choose the second place from the share panel: its card is ringed, and
  // the map's pin for it is the current one. The panel is behind «رسّلها للربع»
  // since 23 December.
  await soft(() => block.getByRole('button', { name: 'رسّلها للربع' }).click({ timeout: 3000 }));
  await soft(() => block.getByRole('button', { name: 'غيّر' }).click({ timeout: 6000 }));
  const second = await soft(() => block.locator('fieldset button[aria-pressed]').nth(1).textContent({ timeout: 3000 }), '');
  await soft(() => block.locator('fieldset button[aria-pressed]').nth(1).click());
  await p.waitForTimeout(300);
  const ringed = await soft(() => block.locator('li[data-slug][class*="ring-coral-200"]').getAttribute('data-slug', { timeout: 3000 }));
  ok('choosing a place in the panel rings its card', ringed === slugs[1], `${ringed} vs ${slugs[1]} (${second})`);
  ok('and picks its pin', (await onMap()) === slugs[1], `${await onMap()} vs ${slugs[1]}`);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

console.log('\n── 2. he remembers his last answer ──');
{
  const { ctx, p } = await fresh('/salem/');
  await ask(p, 'مطعم');
  const first = await slugsOf(lastPlaces(p));
  const chips = await soft(() => p.locator('[data-followups] button').allTextContents(), []);
  ok('follow-up chips under the reply', chips.length >= 2, chips.join(' | '));
  ok('«غيره» is one of them (the answer has more)', chips.includes('غيره'));
  ok('there is one chip row, under the newest answer only', (await soft(() => p.locator('[data-followups]').count(), 0)) === 1);

  await soft(() => p.locator('[data-followups] button', { hasText: 'غيره' }).click());
  await soft(() => p.waitForFunction(() => document.querySelectorAll('[data-salem-places]').length >= 2, null, { timeout: 8000 }));
  await p.waitForTimeout(300);
  const more = await slugsOf(lastPlaces(p));
  ok('«غيره» shows new places', more.length > 0 && more.every((s) => !first.includes(s)), `${first} → ${more}`);
  ok('and still one chip row', (await soft(() => p.locator('[data-followups]').count(), 0)) === 1);

  const onScreen = await slugsOf(lastPlaces(p));
  await ask(p, 'الثاني');
  const card = await soft(() => p.locator('[role="log"] a[href^="/places/"]').last().getAttribute('href'), '');
  ok('«الثاني» answers with the second place on screen', card === `/places/${onScreen[1]}/`, `${card} vs ${onScreen[1]}`);

  await ask(p, 'وين بالضبط؟');
  const directions = await soft(() => p.getByRole('link', { name: 'الاتجاهات' }).last().getAttribute('href', { timeout: 3000 }), '');
  ok('«وين بالضبط؟» gives the way there', /google\.com\/maps\/dir/.test(directions ?? ''), directions);
  ok('on a map of its own', (await soft(() => p.locator('[role="log"] [data-map-frame]').count(), 0)) >= 3);

  await ask(p, 'قهوة');
  await ask(p, 'أرخص');
  const asked = await soft(() => lastPlaces(p).getByRole('link', { name: 'شوف الكل', exact: true }).getAttribute('href', { timeout: 3000 }), '');
  ok('«أرخص» after «قهوة» narrows «قهوة» rather than searching for «أرخص» alone',
    decodeURIComponent((asked ?? '').replace('/search/?q=', '')) === 'قهوة أرخص', asked);
  await ctx.close();
}

console.log('\n── 3. the chat survives a visit to a place page ──');
{
  const { ctx, p } = await fresh('/salem/');
  await ask(p, 'بحر');
  const before = await soft(() => p.locator('[role="log"] [data-line]').count(), 0);
  await soft(() => lastPlaces(p).locator('li[data-slug] a').first().click());
  await soft(() => p.waitForURL(/\/places\//, { timeout: 5000 }));
  await soft(() => p.goBack({ waitUntil: 'networkidle' }));
  await soft(() => p.waitForSelector('[data-salem-places]', { timeout: 5000 }));
  const after = await soft(() => p.locator('[role="log"] [data-line]').count(), 0);
  ok('back from a place, the conversation is still there', after >= before && before > 0, `${before} → ${after}`);
  ok('and so is its map', (await soft(() => p.locator('[data-salem-places] [data-map-frame]').count(), 0)) >= 1);
  await ctx.close();
}

console.log('\n── 4. the handoffs ──');
{
  const { ctx, p } = await fresh(`/salem/?q=${encodeURIComponent('قهوة')}`);
  await soft(() => p.waitForSelector('[data-salem-places]', { timeout: 8000 }));
  ok('/salem?q= asks the question as the visitor\'s own line',
    (await soft(() => p.locator('[role="log"] p', { hasText: /^قهوة$/ }).count(), 0)) === 1);
  ok('and answers it', (await soft(() => p.locator('[data-salem-places]').count(), 0)) === 1);
  ok('the question leaves the address bar, so a reload does not ask it twice', !p.url().includes('q='), p.url());
  await ctx.close();

  const s = await fresh(`/search/?q=${encodeURIComponent('قهوة')}`);
  const carry = await soft(() => s.p.getByRole('link', { name: 'كمّل مع سالم' }).getAttribute('href'));
  const cu = carry ? new URL(carry, B) : null;
  ok('/search: شوق\'s answer offers «كمّل مع سالم» with the same question',
    cu?.pathname === '/salem/' && cu.searchParams.get('q') === 'قهوة', carry);
  ok('…and says it is her answer, not a call', cu?.searchParams.get('from') === 'shouq', carry);
  await s.ctx.close();
}

console.log('\n── 4b. switching between them (7 October) ──');
{
  // The place شوق names first on /search, read off her answer card.
  const herFirst = async (q) => {
    const s = await fresh(`/search/?q=${encodeURIComponent(q)}`);
    const href = await soft(() => s.p.locator('section[aria-label^="شوق"] a[href^="/places/"]').first().getAttribute('href', { timeout: 5000 }));
    await s.ctx.close();
    return href;
  };
  // …and the first card in سالم's newest answer.
  const hisFirst = (p) => soft(() => p.locator('[data-salem-places]').last()
    .locator('a[href^="/places/"]:not([data-share])').first().getAttribute('href', { timeout: 8000 }));

  // «كمّل مع سالم»: he starts from the place she named.
  const want = await herFirst('رخيص');
  const { ctx, p } = await fresh(`/salem/?q=${encodeURIComponent('رخيص')}&from=shouq`);
  await soft(() => p.waitForSelector('[data-salem-places]', { timeout: 8000 }));
  ok('he opens on the place she named first', !!want && (await hisFirst(p)) === want, `${want} / ${await hisFirst(p)}`);
  ok('and says where the question came from',
    (await soft(() => p.locator('[role="log"] p[data-system]', { hasText: 'من جواب شوق: «رخيص»' }).count(), 0)) === 1);
  ok('the hand-over leaves the address bar', !p.url().includes('q=') && !p.url().includes('from='), p.url());

  // The same hand-over in a tab that already chatted with him about something
  // else. «رخيص» is a word his memory reads as narrowing the last answer, so
  // without a fresh start it became «قهوة رخيص» and her place was not first.
  const narrowed = await herFirst('قهوة رخيص');
  ok('(the test can tell the two apart: «قهوة رخيص» leads with another place)', !!narrowed && narrowed !== want, `${narrowed} / ${want}`);
  const t = await fresh('/salem/');
  await ask(t.p, 'قهوة');
  await soft(() => t.p.goto(`${B}/salem/?q=${encodeURIComponent('رخيص')}&from=call`, { waitUntil: 'networkidle' }));
  await soft(() => t.p.waitForFunction(() => document.querySelectorAll('[data-salem-places]').length >= 2, null, { timeout: 8000 }));
  ok('after an older chat, the hand-over is still asked as a new question', (await hisFirst(t.p)) === want, `${await hisFirst(t.p)} / ${want}`);
  ok('and a question from her call says so',
    (await soft(() => t.p.locator('[role="log"] p[data-system]', { hasText: 'من مكالمتك مع شوق: «رخيص»' }).count(), 0)) === 1);
  ok('the older chat is still there above it', (await soft(() => t.p.locator('[role="log"] p', { hasText: /^قهوة$/ }).count(), 0)) === 1);
  await t.ctx.close();

  // And back the other way: her call from his header, in one tap.
  const call = p.locator('header button[data-shouq-launcher]');
  ok('his header carries the real call button', (await soft(() => call.count(), 0)) === 1);
  const box = await soft(() => call.boundingBox(), null);
  // 44px is the pill's own size (ShouqCallButton: min-h-11 min-w-11), not the
  // touch floor. The floor is 40px: --spacing-tap under pointer: coarse
  // (globals.css), MIN_TARGET_PX in scripts/audit-mobile.mjs. Do not lower this
  // to 40 to match it; the header call is meant to be bigger than the floor.
  ok('…a finger-sized target', !!box && box.width >= 44 && box.height >= 44, JSON.stringify(box));
  ok('…named by its words', (await soft(() => call.getAttribute('aria-label'))) === 'كلّم سالم');
  // Green, as /find's call button is: a red handset reads as «hang up».
  const bg = await soft(() => call.evaluate((el) => getComputedStyle(el).backgroundColor), '');
  const rgb = (bg.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  ok('…green, not the red of a hang-up', rgb.length >= 3 && rgb[1] > rgb[0] && rgb[1] > rgb[2], bg);
  ok('there is no detour to /find left in the header', (await soft(() => p.locator('header a[href="/find/"]').count(), 0)) === 0);
  await soft(() => call.click({ timeout: 3000 }));
  // isVisible() does not wait, and the call is a chunk away: wait for it.
  ok('one tap and her call is up',
    await soft(() => p.locator('#wain-ai-panel').waitFor({ state: 'visible', timeout: 5000 }).then(() => true), false));
  await ctx.close();
}

console.log('\n── 5. his replies, read aloud in his voice ──');
{
  const { ctx, p } = await fresh('/salem/');
  // The bridge answers with a real MP3, so the page takes the voice path and
  // the persona it asks for is on the wire to be read — with the bridge off,
  // «in his voice» would pass on zero requests.
  const tts = [];
  const mp3 = readFileSync(new URL('./fixtures/voice/shouq/hello.mp3', import.meta.url));
  await p.route('**/api/tts.php', (route) => {
    tts.push(route.request().postData() ?? '');
    return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: mp3 });
  });
  const toggle = p.getByRole('button', { name: 'اقرا لي الردود' });
  ok('off until asked', (await soft(() => toggle.getAttribute('aria-pressed'))) === 'false');
  await ask(p, 'قهوة');
  ok('so a reply is not read', tts.length === 0 && (await p.evaluate(() => window.__spoken.length)) === 0);
  await soft(() => toggle.click());
  ok('pressed, it says so', (await soft(() => toggle.getAttribute('aria-pressed'))) === 'true');
  await ask(p, 'بحر');
  await p.waitForTimeout(1200);
  const asked = tts.map((b) => { try { return JSON.parse(b).persona; } catch { return null; } });
  const spoken = await p.evaluate(() => window.__spoken.length);
  if (BRIDGED) {
    ok('then a reply is read, through the bridge', tts.length > 0, `${tts.length} bridge, ${spoken} device`);
    ok('in سالم\'s voice, whatever /search is set to', tts.length > 0 && asked.every((x) => x === 'salem'), asked.join(','));
  } else {
    // The bridge is closed (15 October, lib/tts-bridge.ts): the reply is read
    // by the device, and nothing knocks on the door that was taken away.
    ok('then a reply is read, by the device\'s own voice', spoken > 0, `${tts.length} bridge, ${spoken} device`);
    ok('and nothing is asked of the closed bridge', tts.length === 0, `${tts.length} requests`);
  }
  ok('and the choice is remembered', (await p.evaluate(() => localStorage.getItem('wain-salem-read'))) === '1');
  await ctx.close();
}

console.log('\n── 6. «خلّهم يختارون»: a shortlist, and /pick ──');
{
  const { ctx, p } = await fresh(`/search/?q=${encodeURIComponent('مطعم')}`);
  const panel = p.locator('#share-plan');
  await soft(() => panel.getByRole('button', { name: 'خلّهم يختارون' }).click());
  const chosen = await soft(() => panel.locator('fieldset').first().locator('button[aria-pressed="true"]').count(), 0);
  ok('the list starts with three places chosen', chosen === 3, `${chosen}`);
  const fourth = panel.locator('fieldset').first().locator('button[aria-pressed="false"]').first();
  ok('a fourth cannot be added', (await soft(() => fourth.isDisabled(), false)) === true);
  await soft(() => panel.getByRole('button', { name: 'رسّل القائمة' }).click());
  await p.waitForTimeout(300);
  const sent = await p.evaluate(() => window.__shared.at(-1)?.text ?? '');
  ok('the message asks the group to choose', sent.includes('اختاروا'), sent);
  ok('numbers the places', sent.includes('١.') && sent.includes('٢.') && sent.includes('٣.'));
  const link = /https?:\/\/\S+\/pick\/\?p=([a-z0-9,-]+)&when=([a-z0-9-]+)/.exec(sent);
  ok('and links to /pick with the three and the time', link && link[1].split(',').length === 3, sent);

  // Down to one: not a list.
  // The chips are behind «غيّر» since 7 October; the closed panel's own
  // «خلّهم يختارون» is what was tapped above.
  await soft(() => panel.getByRole('button', { name: 'غيّر' }).click());
  const on = panel.locator('fieldset').first().locator('button[aria-pressed="true"]');
  await soft(() => on.nth(2).click());
  await soft(() => on.nth(1).click());
  ok('with one place left, the list cannot be sent', await soft(() => panel.getByRole('button', { name: 'رسّل القائمة' }).isDisabled(), false));
  await ctx.close();

  if (link) {
    const v = await fresh(`/pick/?p=${link[1]}&when=tomorrow`);
    await soft(() => v.p.waitForSelector('ol li', { timeout: 5000 }));
    ok('/pick shows the three places, numbered', (await soft(() => v.p.locator('ol li').count(), 0)) === 3);
    ok('on a map', (await soft(() => v.p.locator('[data-map-frame]').count(), 0)) === 1);
    await soft(() => v.p.getByRole('button', { name: /^أنا مع ٢/ }).click());
    await v.p.waitForTimeout(300);
    const voted = await v.p.evaluate(() => window.__shared.at(-1)?.text ?? '');
    ok('a vote is one tap: «أنا مع ٢: …»', voted.startsWith('أنا مع ٢:') && voted.includes('باچر'), voted);
    ok('and none of the three leads to سالم', (await soft(() => v.p.getByRole('link', { name: 'اسأل سالم عن غيرها' }).getAttribute('href'), '')).startsWith('/salem/?q='));
    ok('a link with no poll shows no count', (await soft(() => v.p.locator('[data-tally]').count(), 0)) === 0);
    await v.ctx.close();
  }

  // 7 October: the votes are counted on wain's own server. The real
  // endpoint is proved in test:wain-api; here a stand-in answers the same
  // two actions, so what is under test is the page's half.
  const poll = /&v=([a-z0-9]{10,16})/.exec(sent)?.[1] ?? null;
  ok('the list\'s link carries a poll of its own', !!poll, sent);
  if (link) {
    const slugs = link[1].split(',');
    const votes = new Map([['friend-a', slugs[0]], ['friend-b', slugs[0]], ['friend-c', slugs[2]]]);
    const vctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
    await vctx.addInitScript(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d); }; });
    await vctx.route('**/api/wain.php*', async (route) => {
      const a = new URL(route.request().url()).searchParams.get('a');
      const body = route.request().postDataJSON?.() ?? {};
      if (a === 'vote_cast') votes.set(body.voter, body.place_slug);
      if (a !== 'vote_cast' && a !== 'votes_get') return route.fulfill({ status: 404, body: '' });
      const tally = Object.fromEntries(slugs.map((s) => [s, [...votes.values()].filter((x) => x === s).length]));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tally, total: votes.size }) });
    });
    const vp = await vctx.newPage();
    await vp.goto(`${B}/pick/?p=${link[1]}&when=tomorrow&v=abcdef123456`, { waitUntil: 'networkidle' });
    const first = await soft(() => vp.locator(`[data-tally="${slugs[0]}"]`).textContent({ timeout: 5000 }), '');
    ok('the count the group has cast is on the page', first === 'صوتين', first);
    const summary = await soft(() => vp.locator('[data-tally-summary]').textContent({ timeout: 3000 }), '');
    ok('with the total and who leads', summary.includes('٣ أصوات') && summary.includes('الأكثر'), summary);
    await soft(() => vp.getByRole('button', { name: /^أنا مع ٣/ }).click());
    await vp.waitForTimeout(500);
    const third = await soft(() => vp.locator(`[data-tally="${slugs[2]}"]`).textContent(), '');
    ok('a vote adds to its place at once', third === 'صوتين', third);
    ok('and the place says it holds this vote', (await soft(() => vp.getByRole('button', { name: /^أنا مع ٣/ }).getAttribute('aria-pressed'), '')) === 'true');
    const tie = await soft(() => vp.locator('[data-tally-summary]').textContent(), '');
    ok('two places level is said as a tie, not a winner', tie.includes('متعادلين'), tie);
    ok('the reply still goes to the chat', (await vp.evaluate(() => window.__shared.length)) === 1);
    // Back later: the device remembers its vote and moves it, never adds one.
    await vp.reload({ waitUntil: 'networkidle' });
    await soft(() => vp.getByRole('button', { name: /^أنا مع ١/ }).click());
    await vp.waitForTimeout(500);
    const total = await soft(() => vp.locator('[data-tally-summary]').textContent(), '');
    ok('changing your mind moves your vote — still four in all', total.includes('٤ أصوات'), total);
    await vctx.close();
  }
  const bad = await fresh('/pick/?p=not-a-place,also-not');
  ok('a link with no real places says so, with a way on',
    (await soft(() => bad.p.getByRole('heading', { name: 'ما لقينا الأماكن اللي بالرابط' }).isVisible(), false)) === true);
  await bad.ctx.close();
}

console.log('\n── 7. شوق\'s answer sends the place she named; an invitation leads on ──');
{
  const { ctx, p } = await fresh(`/search/?q=${encodeURIComponent('بحر')}`);
  const named = await soft(() => p.locator('section[aria-label*="شوق"] a[href^="/places/"]').first().getAttribute('href'), '');
  await soft(() => p.getByRole('button', { name: 'رسّلها للربع' }).click());
  await p.waitForTimeout(600);
  const target = await soft(() => p.locator('#share-plan fieldset').first().locator('button[aria-pressed="true"]').textContent(), '');
  const inView = await soft(() => p.locator('#share-plan').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), false);
  ok('«رسّلها للربع» in her answer brings the share panel into view', inView);
  const name = await soft(() => p.locator(`a[href="${named}"]`).first().textContent(), '');
  ok('with the place she named chosen', !!target && (name ?? '').includes(target.trim()), `${target} / ${name}`);
  await ctx.close();

  const inv = await fresh('/places/marina-beach/?when=tonight-8');
  const askHref = await soft(() => inv.p.getByRole('link', { name: 'اسأل سالم' }).getAttribute('href'), '');
  ok('an invitation offers «اسأل سالم» about the same kind of place', (askHref ?? '').startsWith('/salem/?q='), askHref);
  ok('and «شوفه على الخريطة» lands on the map', (await soft(() => inv.p.locator('a[href="#map"]').count(), 0)) === 1 &&
    (await soft(() => inv.p.locator('#map').count(), 0)) === 1);
  await inv.ctx.close();
}

console.log('\n── 8. a plan with its day on it, the calendar, and «رسّلها» on the cards ──');
/**
 * 3 October, later: the link carries the Kuwait day it was sent, so «باچر»
 * means one day to everybody and a plan from last week reads as gone; the
 * plan can go on the calendar; a vote carries the place's link; and the
 * explore cards and the home picks lead straight to the share panel.
 */
{
  const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  // Kuwait's calendar day, offset by days — the same arithmetic the site does.
  const day = (offset) => new Date(Date.now() + 3 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);

  const gone = await fresh(`/places/marina-beach/?when=tomorrow&d=${day(-3)}`);
  ok('a «باچر» sent three days ago has gone', (await soft(() => gone.p.getByText('هالدعوة راح وقتها').isVisible(), false)) === true);
  const old = (await soft(() => gone.p.locator('section[aria-label="دعوة"]').innerText(), '')) ?? '';
  ok('and no longer says «باچر»', old.length > 0 && !old.includes('باچر'), old.slice(0, 120));
  await soft(() => gone.p.getByRole('button', { name: 'اقترح وقت ثاني' }).click());
  await gone.p.waitForTimeout(900);
  const shareInView = await soft(() => gone.p.locator('#share').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), false);
  ok('and «اقترح وقت ثاني» brings the share panel into view', shareInView);
  ok('no calendar button for a plan that has gone', (await soft(() => gone.p.locator('[data-calendar]').count(), 0)) === 0);
  await gone.ctx.close();

  const live = await fresh(`/places/marina-beach/?when=tomorrow&d=${day(0)}`);
  const banner = live.p.locator('section[aria-label="دعوة"]');
  const line = await soft(() => banner.textContent(), '');
  ok('a «باچر» sent today is still ahead', (line ?? '').includes('ربعك عازمينك'), line);
  ok('and the banner says which day «باچر» is', WEEKDAYS.some((w) => (line ?? '').includes(`باچر ${w}`)), line);
  ok('with «حطّها بالتقويم» and its Google twin',
    (await soft(() => banner.locator('[data-calendar]').count(), 0)) === 1 &&
      /action=TEMPLATE/.test((await soft(() => banner.locator('[data-calendar-google]').getAttribute('href'), '')) ?? ''));
  await live.ctx.close();

  const undated = await fresh('/places/marina-beach/?when=tomorrow');
  ok('an old link with no day still invites, and offers no calendar',
    (await soft(() => undated.p.getByText('ربعك عازمينك هني').isVisible(), false)) === true &&
      (await soft(() => undated.p.locator('[data-calendar]').count(), 0)) === 0);
  await undated.ctx.close();

  const stale = await fresh(`/pick/?p=kuwait-towers,marina-beach&when=tonight-8&d=${day(-1)}`);
  ok('/pick for last night says the time has gone', (await soft(() => stale.p.getByRole('heading', { name: 'الوقت اللي اختاروه عدّى' }).isVisible(), false)) === true);
  ok('and its votes are closed', (await soft(() => stale.p.getByRole('button', { name: /^أنا مع ١/ }).isDisabled(), false)) === true);
  await stale.ctx.close();

  const pk = await fresh(`/pick/?p=kuwait-towers,marina-beach&when=tomorrow&d=${day(0)}`);
  await soft(() => pk.p.getByRole('button', { name: /^أنا مع ٢/ }).click());
  await pk.p.waitForTimeout(400);
  const voted = await pk.p.evaluate(() => window.__shared.at(-1)?.text ?? '');
  ok('a vote names the weekday and carries the place\'s own dated link',
    WEEKDAYS.some((w) => voted.includes(`باچر ${w}`)) && /\n\S+\/places\/marina-beach\/\?when=tomorrow&d=\d{4}-\d{2}-\d{2}$/.test(voted), voted);
  ok('and the voter can put the plan on the calendar', (await soft(() => pk.p.locator('[data-calendar]').count(), 0)) === 1);
  ok('/pick\'s cards carry no share button of their own — the vote is the share', (await soft(() => pk.p.locator('[data-share]').count(), 0)) === 0);
  await pk.ctx.close();

  const ex = await fresh('/explore/');
  const shares = ex.p.locator('main [data-share]');
  const n = await soft(() => shares.count(), 0);
  ok('every explore card has «رسّلها»', n >= 40, `${n}`);
  const href = await soft(() => shares.first().getAttribute('href'), '');
  ok('…leading to the place at its share panel', /^\/places\/[a-z0-9-]+\/#share$/.test(href ?? ''), href);
  const box = await soft(() => shares.first().boundingBox(), null);
  // 40px is the touch floor: --spacing-tap under pointer: coarse (globals.css),
  // the same number as MIN_TARGET_PX in scripts/audit-mobile.mjs.
  ok('…a finger-sized target', !!box && box.width >= 40 && box.height >= 40, JSON.stringify(box));
  await soft(() => shares.first().click());
  await soft(() => ex.p.waitForURL(/\/places\/[a-z0-9-]+\/#share$/, { timeout: 5000 }));
  await ex.p.waitForTimeout(900);
  // The address keeps its #share, and the place is scrolled TO the panel —
  // «on screen» alone passed while the route transition dropped the hash and
  // the place opened at its top, because a short place page shows the panel
  // anyway (8 October). It slides up over the list since 23 December, so what
  // scrolls is the sheet and not the page.
  ok('tapping it keeps #share in the address', /\/places\/[a-z0-9-]+\/#share$/.test(ex.p.url()), ex.p.url());
  const landed = await soft(() => ex.p.locator('#share').evaluate((e) => {
    const r = e.getBoundingClientRect();
    let box = e.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    return { top: Math.round(r.top), scrolled: Math.round(box?.scrollTop ?? scrollY) };
  }), null);
  ok('tapping it lands on the panel', !!landed && landed.scrolled > 0 && landed.top >= 0 && landed.top < 140, JSON.stringify(landed));
  await ex.ctx.close();

  const home = await fresh('/');
  ok('and so do the home picks', (await soft(() => home.p.locator('main [data-share]').count(), 0)) >= 4);
  await home.ctx.close();
}

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
