import { chromium } from 'playwright';

/**
 * One edge system — the owner's border picks, 7 October.
 *
 * Measured before: nine buttons and fields carried the cards' own line
 * (1.42:1 on white) while 53 others carried line-control (3.30:1),
 * so /explore's search box and chips had no edge you could find while /search's
 * had one; and three controls were outlined by a 1px RING — a box-shadow,
 * which layout never sees — where every other box has a border.
 *
 * Read off computed styles. The hover half is static and lives in
 * audit:theme («── edges ──»), which reads every class string.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck } from './harness/check.mjs';
import { token } from './harness/token.mjs';
const { ok, fails, counts } = makeCheck();

/** --color-line-control, read off the first page. */
let CONTROL = 'not read yet';

/** The edge of the first match, or null — never throws. */
const edge = (loc) =>
  loc.first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return { width: cs.borderTopWidth, color: cs.borderTopColor, shadow: cs.boxShadow };
  }, null, { timeout: 5000 }).catch(() => null);

const open = async (ctx, path) => {
  const p = await ctx.newPage();
  await p.route(/openstreetmap/, (r) => r.abort());
  await p.goto(B + path);
  await p.waitForTimeout(400);
  return p;
};

/** A ring is a box-shadow with a zero blur and a spread; an elevation is not. */
const hasRing = (s) => /\b0px 0px 0px [1-9]/.test(s ?? '');

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });

console.log('\n── /explore: the box and the chips ──');
{
  const p = await open(ctx, '/explore/');
  CONTROL = await token(p, 'line-control');
  const box = await edge(p.locator('main input[type="search"], main input').first());
  ok('the search box has the control edge, like /search\'s', box?.color === CONTROL, JSON.stringify(box));
  const chip = await edge(p.locator('main button[aria-pressed="false"]'));
  ok('an unchosen category chip has the control edge', chip?.color === CONTROL && chip?.width === '1px', JSON.stringify(chip));
  await p.close();
}

console.log('\n── the home page ──');
{
  // The way to a place by its name: a pill under the picture, or the box itself
  // where the app opens on it (23 December).
  const p = await open(ctx, '/');
  const way = await edge(p.locator('main a:has-text("دوّر باسم المكان"), main input[type="search"]'));
  ok('the way to a place by its name is outlined by a border, not a ring', way?.width === '1px' && !hasRing(way?.shadow), JSON.stringify(way));
  ok('and the border is the control edge', way?.color === CONTROL, JSON.stringify(way));
  await p.close();
}

console.log('\n── a place page ──');
{
  const p = await open(ctx, '/places/marina-beach/');
  const move = await edge(p.getByRole('button', { name: /حرّك الخريطة/ }));
  ok('«حرّك الخريطة» over the map has the control edge', move?.color === CONTROL, JSON.stringify(move));
  await p.getByRole('button', { name: 'غيّر' }).first().click({ timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(300);
  const when = await edge(p.locator('fieldset:has(legend:text-is("متى؟")) button[aria-pressed="false"]'));
  ok('an unchosen time chip is outlined by a border, not a ring', when?.width === '1px' && !hasRing(when?.shadow), JSON.stringify(when));
  ok('and the border is the control edge', when?.color === CONTROL, JSON.stringify(when));
  await p.close();
}

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
