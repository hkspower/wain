import { chromium } from 'playwright';
/**
 * سالم asked what is not «where»: when a place opens, its number, which café,
 * and what is on in Kuwait (lib/told.ts, the answers شوق's page gives). He used
 * to say he had no hours and no numbers while the place's own page had both, and
 * «شنو صاير هالأسبوع؟» was searched for as a place (23 December).
 *
 * The clock is fixed: what is on is a list with dates in it.
 */
import { makeCheck, makeSection } from './harness/check.mjs';
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);
const errors = [];

const chat = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-KW', isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-23T16:00:00Z'));
  await p.route(/openstreetmap|api\/wain/, (r) => r.abort());
  await p.goto(`${B}/salem/`);
  await p.waitForSelector('#salem-q:not([disabled])', { timeout: 15000 });
  /** Asks, waits for the answer, and reads what it added. */
  const ask = async (words) => {
    await p.locator('#salem-q').fill(words);
    await p.keyboard.press('Enter');
    // The question's own bubble, and his words after it.
    const mine = '[data-line].justify-end';
    await p.waitForFunction(([words, mine]) => {
      const last = [...document.querySelectorAll(`[role="log"] ${mine}`)].at(-1);
      return last?.innerText.trim() === words && !!last.nextElementSibling?.matches('[data-line]') && !document.querySelector('[role="log"] [data-typing]');
    }, [words, mine], { timeout: 15000 });
    await p.waitForTimeout(700);
    return p.locator('[role="log"] > div > *').evaluateAll((els, mine) => {
      const now = els.slice(els.findLastIndex((e) => e.matches(mine)) + 1);
      const rows = now.find((e) => e.matches('[data-salem-told]'));
      return {
        said: now.filter((e) => e.matches('[data-line]')).map((e) => e.innerText.trim()).join(' '),
        cards: now.flatMap((e) => (e.matches('[data-salem-places], [data-salem-place]') ? [...e.querySelectorAll('a[href^="/places/"]')].map((a) => a.getAttribute('href')) : [])),
        cafes: rows ? [...rows.querySelectorAll('[data-cafe]')].map((e) => e.innerText.replace(/\s*\n\s*/g, ' · ')) : [],
        trends: rows ? [...rows.querySelectorAll('[data-trend]')].map((e) => e.innerText.replace(/\s*\n\s*/g, ' · ')) : [],
        links: rows ? [...rows.querySelectorAll('a')].map((a) => a.getAttribute('href')) : [],
      };
    }, mine);
  };
  return { ctx, p, ask };
};

await section('when a place opens, what it costs, and its number', async () => {
  const { ctx, ask } = await chat();
  const hours = await ask('متى يفتح المتحف الوطني؟');
  ok('its hours, by its name', /^المتحف الوطني الكويتي: .*[٠-٩]/.test(hours.said), hours.said);
  ok('with that place under them, and no other', new Set(hours.cards).size === 1 && hours.cards[0] === '/places/kuwait-national-museum/', hours.cards.join(' '));
  const cost = await ask('كم دخوله؟');
  ok('«كم دخوله؟» is about the same one', cost.said.includes('المتحف الوطني') && /دخول/.test(cost.said), cost.said);
  const number = await ask('وشنو رقم الأفنيوز؟');
  ok('a number is said', /رقم الأفنيوز: [٠-٩]{7,8}\./.test(number.said), number.said);
  ok('and can be pressed', number.links.some((h) => /^tel:/.test(h)), number.links.join(' '));
  const which = await ask('متى يفتح؟');
  ok('and the next «متى يفتح؟» is about the last one', which.said.startsWith('الأفنيوز'), which.said);
  await ctx.close();
  const alone = await chat();
  const none = await alone.ask('متى يفتح؟');
  ok('asked of nothing, he asks which place', /أي مكان|عن شنو|أي واحد/.test(none.said) && none.cards.length === 0, none.said);
  await alone.ctx.close();
});

await section('cafés', async () => {
  const { ctx, p, ask } = await chat();
  const matcha = await ask('ماتشا');
  ok('his words name one', /^جرّب .+\. .+/.test(matcha.said), matcha.said);
  ok('three of them are drawn, so the answer stays on one screen', matcha.cafes.length === 3, String(matcha.cafes.length));
  ok('the one he named first', matcha.cafes.length > 0 && matcha.said.includes(matcha.cafes[0].split(' · ')[0]), matcha.cafes[0]);
  ok('each opens a map', matcha.links.filter((h) => /google\.com\/maps/.test(h)).length === 3, matcha.links.join(' '));
  const more = p.locator('[data-salem-told] button', { hasText: 'شوف الباقي' });
  await more.tap();
  ok('and «شوف الباقي» shows the rest', (await p.locator('[data-salem-told] [data-cafe]').count()) > 3 && (await more.count()) === 0);
  const there = await ask('بالسالمية');
  ok('«بالسالمية» after them is their part of town', there.cafes.length > 0 && there.cafes.every((c) => c.includes('السالمية')), there.cafes.join(' | '));
  await ask('كافيه هادي بالمنصورية');
  const moved = await ask('بالسالمية');
  ok('and so is the next part of town, for a question that named one', moved.cafes.length > 0 && moved.cafes.every((c) => c.includes('السالمية')), `${moved.said} ${moved.cafes.join(' | ')}`);
  const other = await ask('قهوة');
  ok('and another word after that is a question of its own', other.cards.length > 0 && other.cafes.length === 0, `${other.said} ${other.cafes.join(' | ')}`);
  const plain = await ask('قهوة بالسالمية');
  ok('«قهوة بالسالمية» is a place of the guide, and the cafés there under it', plain.cards.length > 0 && plain.cafes.length > 0 && plain.cafes.every((c) => c.includes('السالمية')), `${plain.cards} ${plain.cafes.join(' | ')}`);
  const far = await ask('بالجهراء');
  ok('and «بالجهراء», where the guide has none, is cafés too', far.cafes.length > 0 && far.cafes.every((c) => c.includes('الجهراء')), `${far.said} ${far.cafes.join(' | ')}`);
  await ctx.close();
  const short = await chat();
  const coffee = await short.ask('قهوة');
  ok('«قهوة» alone stays one short answer', coffee.cards.length > 0 && coffee.cafes.length === 0, `${coffee.cards.length} ${coffee.cafes.length}`);
  await short.ctx.close();
});

await section('what is on', async () => {
  const { ctx, p, ask } = await chat();
  const on = await ask('شنو صاير هالأسبوع؟');
  ok('his words say what, when and where', /^.+: .+، .+\./.test(on.said), on.said);
  ok('and three things are drawn', on.trends.length === 3 && on.cards.length === 0, `${on.trends.length} ${on.cards.length}`);
  const next = await ask('غيره');
  ok('«غيره» after it brings no older list back', next.cards.length === 0, next.said);
  await p.reload();
  await p.waitForSelector('[data-salem-told] [data-trend]', { timeout: 15000 });
  ok('a page left and come back to still has them', (await p.locator('[data-salem-told] [data-trend]').count()) === 3);
  await ctx.close();
});

ok('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
