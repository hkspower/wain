import { chromium } from 'playwright';
import { makeCheck, makeSection } from './harness/check.mjs';

/**
 * The 31 December UX review, round two: the six findings the owner approved
 * with "all", each at the option recommended on the sheet.
 *
 *   1  The sign on an explore card's bottom line is 3:1 or better on its card.
 *      It was a go-arrow in sand-400, 1.73:1 on white; since 1 January it is
 *      the send mark alone.
 *   2  The two map controls on a desktop search are bordered pills, one style.
 *      «كبّر الخريطة» was underlined text beside «حرّك الخريطة».
 *   3  Decided by the owner (31 December): keep the one row. The answer's
 *      read-aloud button stays an icon on a phone, as ux-pass requires, so
 *      there is no section for it here.
 *   4  The call centre's «ترد عليك من دليل وين» pill uses the chat-bubble icon
 *      the call centre already uses, not the search magnifier.
 *   5  The share button sits on the card's bottom line, not on the picture. It
 *      keeps a 40px target, and it covers no words.
 *   6  A trend card's «الحين» badge sits above its title as a pill, and the
 *      sub-line takes the card's full text width.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW', timezoneId: 'Asia/Kuwait' };
const DESKTOP = { viewport: { width: 1280, height: 800 }, locale: 'ar-KW', timezoneId: 'Asia/Kuwait' };

async function open(path, opts) {
  const ctx = await browser.newContext(opts);
  const p = await ctx.newPage();
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  return { ctx, p };
}

await section('finding 1: the sign on an explore card\'s bottom line can be seen', async () => {
  const { ctx, p } = await open('/explore/', PHONE);
  const ratio = await p.evaluate(() => {
    const mark = document.querySelector('[data-list] a[data-share] svg');
    if (!mark) return null;
    const parse = (c) => c.match(/[\d.]+/g).map(Number);
    const lum = (c) => {
      const [r, g, b] = parse(c).slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let bg = 'rgb(255, 255, 255)';
    for (let e = mark.closest('li, div').querySelector('a'); e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c !== 'rgba(0, 0, 0, 0)' && (parse(c)[3] ?? 1) > 0.5) { bg = c; break; }
    }
    const a = lum(getComputedStyle(mark).color), b = lum(bg);
    return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
  });
  ok('the send mark on the first explore card contrasts 3:1 or better with its card', ratio !== null && ratio >= 3, `ratio ${ratio}`);
  await ctx.close();
});

await section('finding 2: the two map controls on a desktop search are bordered pills', async () => {
  const { ctx, p } = await open(`/search/?q=${encodeURIComponent('قهوة')}`, DESKTOP);
  const s = await p.evaluate(() => {
    const pick = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { border: parseFloat(cs.borderTopWidth) || 0, radius: parseFloat(cs.borderTopLeftRadius) || 0, underline: cs.textDecorationLine };
    };
    const enlarge = [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'كبّر الخريطة');
    const move = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'حرّك الخريطة');
    return { enlarge: pick(enlarge), move: pick(move) };
  });
  ok('«كبّر الخريطة» is on the page', !!s.enlarge, JSON.stringify(s));
  ok('«حرّك الخريطة» is on the page', !!s.move, JSON.stringify(s));
  ok('«كبّر الخريطة» has a border, as «حرّك الخريطة» does', !!s.enlarge && !!s.move && s.enlarge.border >= 1 && s.enlarge.border === s.move.border, JSON.stringify(s));
  ok('…and the same pill shape', !!s.enlarge && !!s.move && s.enlarge.radius >= 999 && s.enlarge.radius === s.move.radius, JSON.stringify(s));
  ok('…and no underline', !!s.enlarge && !s.enlarge.underline.includes('underline'), JSON.stringify(s));
  await ctx.close();
});

await section('finding 4: the call centre\'s «ترد عليك من دليل وين» pill uses the chat-bubble icon', async () => {
  const { ctx, p } = await open('/callcenter/', PHONE);
  const s = await p.evaluate(() => {
    const pill = [...document.querySelectorAll('span')].find((x) => x.querySelector(':scope > svg') && x.textContent.includes('ترد عليك من دليل وين'));
    const icon = pill ? pill.querySelector(':scope > svg') : null;
    const chat = [...document.querySelectorAll('svg')].find((x) => (x.getAttribute('class') || '').includes('sm:block'));
    return { pill: !!pill, icon: icon ? icon.innerHTML : null, chat: chat ? chat.innerHTML : null };
  });
  ok('the pill is on the page, with an icon', s.pill && !!s.icon, JSON.stringify({ pill: s.pill, icon: !!s.icon }));
  ok('its icon is the chat bubble the call centre uses for «اكتب»', !!s.icon && !!s.chat && s.icon === s.chat, `pill icon ${String(s.icon).slice(0, 60)}`);
  await ctx.close();
});

await section('finding 5: the share button is on the card\'s bottom line, and covers no words', async () => {
  const { ctx, p } = await open('/explore/', PHONE);
  const s = await p.evaluate(() => {
    const share = document.querySelector('[data-list] a[data-share]');
    if (!share) return null;
    const card = share.parentElement.querySelector(':scope > a:not([data-share])');
    const cr = card.getBoundingClientRect();
    const sr = share.getBoundingClientRect();
    const disc = (share.firstElementChild || share).getBoundingClientRect();
    const hit = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    const texts = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      // A label for a screen reader is on the page and not on the screen.
      if (!n.textContent.trim() || n.parentElement.closest('.sr-only')) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const rr of rg.getClientRects()) if (rr.width > 0 && hit(rr, disc)) texts.push(n.textContent.trim().slice(0, 18));
    }
    return {
      w: Math.round(sr.width), h: Math.round(sr.height),
      lowerHalf: sr.top > cr.top + cr.height / 2,
      texts,
    };
  });
  ok('the share button is on the card\'s lower half, not its picture', !!s && s.lowerHalf, JSON.stringify(s));
  ok('…a 40px target, as a finger needs', !!s && s.w >= 40 && s.h >= 40, JSON.stringify(s));
  ok('…and it covers no words of the card', !!s && s.texts.length === 0, JSON.stringify(s));
  await ctx.close();
});

await section('finding 6: a trend card\'s «الحين» badge sits above its title, and its sub-line takes the full width', async () => {
  const { ctx, p } = await open('/', PHONE);
  const rows = await p.evaluate(() => [...document.querySelectorAll('[data-now] li > button')].map((b) => {
    const badge = b.firstElementChild;
    // The card's own child: a long hour beside the badge takes two lines as well.
    const title = b.querySelector(':scope > span.line-clamp-2');
    // Where it is, the card's last line. Its hour is beside the badge since 2 January.
    const sub = b.lastElementChild;
    if (!badge || !title || sub === title) return null;
    const cs = getComputedStyle(b);
    const avail = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return {
      above: badge.getBoundingClientRect().bottom <= title.getBoundingClientRect().top + 1,
      full: sub.getBoundingClientRect().width >= avail - 2,
    };
  }));
  const real = rows.filter(Boolean);
  ok('the trend rail has cards to check', real.length > 0 && real.length === rows.length, `${real.length} of ${rows.length}`);
  ok('every badge sits above its title', real.length > 0 && real.every((r) => r.above), `${real.filter((r) => r.above).length} of ${real.length} above`);
  ok('every sub-line takes the card\'s full text width', real.length > 0 && real.every((r) => r.full), `${real.filter((r) => r.full).length} of ${real.length} full`);
  await ctx.close();
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
