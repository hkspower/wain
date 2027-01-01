import { chromium } from 'playwright';
import { makeCheck, makeSection } from './harness/check.mjs';

/**
 * The one-screen app when the visitor does not go straight there and back.
 *
 * one-app.test.mjs holds the ordinary way round it. These are the ways a review
 * broke it on the day it was built (23 December), each one a screen that went
 * dead, a page that was lost, or a visitor put out of the site:
 *
 *   1. × always leads to the list, however the place was reached;
 *   2. a place opened by a link, and reached again with Back;
 *   3. a slow line: what is closed stays closed;
 *   4. a script that does not arrive costs its own piece and not the page;
 *   5. a request that drops opens the page, never its raw data;
 *   6. emptying the box stays where the visitor is;
 *   7. a place found while typing closes onto what was typed;
 *   8. the bar at the top of a computer keeps the question;
 *   9. the keyboard inside a place;
 *  10. the name in the browser's tab;
 *  11. Back finds a place, and the list, where they were being read;
 *  12. Back does not take a newer question from سالم;
 *  13. with no signal, any address is the app;
 *  14. a closed place is never offered as an outing;
 *  15. the phone's search sheet is a step of its own, which Back closes;
 *  16. what is typed there is kept when the visitor looks away;
 *  17. on a computer, a letter is not a question, and Enter on the map opens nothing;
 *  18. the still map adds no step to the history;
 *  19. an area asked for has no row that leads back to the same results;
 *  20. the logo is the red one, and the box beside it still holds its hint.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

async function open(path, { width = 390, height = 844, wait = 'networkidle', before, from, streets = false, ...more } = {}) {
  const phone = width < 1024;
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: 'ar-KW', serviceWorkers: 'block', ...more });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  await p.route(/openstreetmap\.org/, (r) => (streets ? r.fulfill({ body: '<p>streets', contentType: 'text/html' }) : r.abort()));
  await before?.(p);
  if (from) await p.goto(from);
  await p.goto(`${B}${path}`, { waitUntil: wait });
  await p.waitForTimeout(250);
  return { ctx, p };
}
const SHEET = '[data-place-sheet] [role="dialog"]';
const BOX = 'input[type=search]';
const at = (p) => p.evaluate(() => decodeURIComponent(location.href.startsWith('http') ? location.pathname + location.search : location.href));
const y = (p) => p.evaluate(() => Math.round(scrollY));
/** A finger where the thing stands. Playwright's own tap() scrolls the page first, by hundreds of pixels for a bar that sticks. */
const press = async (l) => {
  const b = await l.boundingBox();
  await l.page().touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};
const tab = (p, name) => p.locator('nav[aria-label="تنقّل التطبيق"] a', { hasText: name });
const card = (p, n = 6) => p.locator('[data-list] a[href^="/places/"]:not([data-share])').nth(n);
const soft = (w) => w.then(() => true, () => false);
const sheetUp = (p, name) =>
  p.waitForFunction((n) => {
    const h = document.querySelector('[data-place-sheet] h1')?.textContent;
    return h && (n ? h !== n : true);
  }, name ?? null);
const openCard = async (p, n) => {
  await card(p, n).scrollIntoViewIfNeeded();
  await card(p, n).tap();
  await sheetUp(p);
  await p.waitForTimeout(300);
  return p.locator(`${SHEET} h1`).textContent();
};
const similar = async (p, name) => {
  const a = p.locator(`${SHEET} [data-similar] a`).first();
  await a.scrollIntoViewIfNeeded();
  await a.tap();
  await sheetUp(p, name);
  await p.waitForTimeout(300);
};
const close = (p) => p.locator(`${SHEET} button[aria-label="سكّر"]`).tap();
/** The list or the map, on the screen, alive, with no sheet over it. */
const alive = async (p) => {
  await soft(p.waitForSelector(SHEET, { state: 'detached', timeout: 2500 }));
  await p.waitForTimeout(150);
  return p.evaluate(() => {
    const app = document.querySelector('[data-app]');
    return { at: location.href.startsWith('http') ? location.pathname : location.href, sheet: !!document.querySelector('[data-place-sheet]'), live: !!app && !app.inert, cards: document.querySelectorAll('[data-list] a[href^="/places/"]:not([data-share]), [data-map-view] [data-card]').length };
  });
};
const good = (s, path = '/') => s.at === path && !s.sheet && s.live && s.cards > 20;
const ask = async (p, words) => {
  await press(p.locator(BOX));
  await p.waitForTimeout(150);
  await p.locator(BOX).evaluate((e) => e.select());
  await p.keyboard.type(words, { delay: 20 });
  await p.keyboard.press('Enter');
  await p.waitForTimeout(600);
};

await section('1. × always leads to the list', async () => {
  const ways = {
    'after «رسّلها للربع» in its header': async (p) => {
      await openCard(p, 3);
      await p.locator(`${SHEET} a[href="#share"]`).first().tap();
      await p.waitForTimeout(700);
    },
    'after a similar place, the map and Back': async (p) => {
      await similar(p, await openCard(p, 3));
      await tab(p, 'الخريطة').tap();
      await p.waitForSelector('[data-map-view]');
      await p.waitForTimeout(400);
      await p.goBack();
      await sheetUp(p);
      await p.waitForTimeout(400);
    },
    'after a similar place, Back and Forward': async (p) => {
      const name = await openCard(p, 3);
      await similar(p, name);
      await p.goBack();
      await p.waitForFunction((n) => document.querySelector('[data-place-sheet] h1')?.textContent === n, name);
      await p.waitForTimeout(300);
      await p.goForward();
      await sheetUp(p, name);
      await p.waitForTimeout(300);
    },
  };
  for (const [name, go] of Object.entries(ways)) {
    const { ctx, p } = await open('/');
    await go(p);
    await close(p);
    const s = await alive(p);
    ok(name, good(s), JSON.stringify(s));
    await ctx.close();
  }
  {
    const { ctx, p } = await open('/', { width: 1280, height: 800 });
    await p.keyboard.press('Tab');
    ok('the first Tab is the way past the top', (await p.evaluate(() => document.activeElement?.getAttribute('href'))) === '#main-content');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    await card(p, 3).click();
    await sheetUp(p);
    await p.waitForTimeout(300);
    await p.keyboard.press('Escape');
    const s = await alive(p);
    ok('Esc, for a visitor who used the link past the top', good(s), JSON.stringify(s));
    await ctx.close();
  }
  {
    const { ctx, p } = await open('/', { reducedMotion: 'reduce' });
    const name = await openCard(p, 3);
    await p.locator(`${SHEET} a[href="#share"]`).first().tap();
    await p.waitForTimeout(300);
    await similar(p, name);
    await close(p);
    const s = await alive(p);
    ok('and with less motion asked for', good(s), JSON.stringify(s));
    await ctx.close();
  }
});

await section('2. a place from a link, met again with Back', async () => {
  for (const [name, from] of [['in a new tab', null], ['in a tab with another page behind', 'about:blank']]) {
    const { ctx, p } = await open('/places/kuwait-towers/', { from });
    await p.locator('[data-back-button]').tap();
    await p.waitForSelector('[data-list]');
    await p.waitForTimeout(400);
    await p.goBack();
    await sheetUp(p);
    await p.waitForTimeout(300);
    await close(p);
    const s = await alive(p);
    ok(`× shows the list, ${name}`, good(s), JSON.stringify(s));
    await ctx.close();
  }
  const { ctx, p } = await open('/about/', { from: 'about:blank' });
  await p.getByRole('link', { name: 'وين — الصفحة الرئيسية' }).tap();
  await p.waitForSelector('[data-list]');
  await p.waitForTimeout(400);
  await similar(p, await openCard(p, 3));
  await close(p);
  await alive(p);
  await p.goBack();
  await p.waitForFunction(() => location.pathname === '/about/');
  await p.waitForTimeout(400);
  await p.locator('[data-back-button]').tap();
  await soft(p.waitForSelector('[data-list]', { timeout: 3000 }));
  await p.waitForTimeout(300);
  ok('«رجوع» on the first page of the visit goes home, not out of the site', (await at(p)) === '/', await at(p));
  await ctx.close();
});

await section('3. a slow line', async () => {
  const slow = (p, ms) => p.route(/\/places\/[^/]+\/index\.txt/, async (r) => {
    await new Promise((t) => setTimeout(t, ms));
    await r.continue().catch(() => {});
  });
  {
    const { ctx, p } = await open('/map/', { before: (p) => slow(p, 1600) });
    await p.waitForSelector('[data-map-view] [data-card]');
    await p.waitForTimeout(400);
    await p.locator('[data-map-view] [data-card] a[href^="/places/"]').first().tap();
    await p.waitForSelector(SHEET);
    await p.waitForTimeout(250);
    await close(p);
    const s = await alive(p);
    await p.waitForTimeout(2200);
    const later = await alive(p);
    ok('a place closed before it came stays closed', good(s, '/map/') && good(later, '/map/'), JSON.stringify({ s, later }));
    await ctx.close();
  }
  {
    const { ctx, p } = await open('/');
    await openCard(p, 3);
    await slow(p, 2500);
    const a = p.locator(`${SHEET} [data-similar] a`).first();
    await a.scrollIntoViewIfNeeded();
    await a.tap();
    await p.waitForTimeout(400);
    await close(p);
    const s = await alive(p);
    ok('× on a similar one still coming goes straight to the list', good(s), JSON.stringify(s));
    await ctx.close();
  }
  {
    // 'load', not networkidle: with place payloads held for four seconds, the home
    // page reaches networkidle only after ~8.7s (measured 31 December), past this
    // helper's 6s limit. The page itself is ready at load (134ms, measured).
    const { ctx, p } = await open('/', { before: (p) => slow(p, 4000), wait: 'load' });
    await card(p, 3).scrollIntoViewIfNeeded();
    await card(p, 3).tap();
    await p.waitForSelector(SHEET);
    await p.waitForTimeout(250);
    await tab(p, 'الأماكن').tap();
    const s = await alive(p);
    ok('and a tab leaves it, with nothing left waiting', good(s), JSON.stringify(s));
    await ctx.close();
  }
});

await section('4. a script that does not arrive', async () => {
  const drop = (p) => p.route(/\/_next\/static\/chunks\//, (r) => r.abort());
  const back = (p) => p.unroute(/\/_next\/static\/chunks\//);
  const whole = async (p) => {
    const text = await p.evaluate(() => document.body.innerText);
    return !/Application error/.test(text) && (await tab(p, 'الأماكن').count()) === 1;
  };
  {
    const { ctx, p } = await open('/');
    await drop(p);
    await tab(p, 'الخريطة').tap();
    const box = await soft(p.waitForSelector('[data-app] [data-again]', { timeout: 4000 }));
    ok('the map’s: the page stays, and says so', box && (await whole(p)), (await p.evaluate(() => document.body.innerText)).slice(0, 120));
    await back(p);
    await p.locator('[data-app] [data-again]').tap();
    ok('and asks again when told', await soft(p.waitForSelector('[data-map-view] .leaflet-container', { timeout: 4000 })));
    await ctx.close();
  }
  {
    const { ctx, p } = await open('/');
    await drop(p);
    await p.locator(BOX).tap();
    await p.waitForTimeout(900);
    ok('the search sheet’s: the page stays, and so does the box', (await whole(p)) && (await p.locator(BOX).count()) === 1, (await p.evaluate(() => document.body.innerText)).slice(0, 120));
    await back(p);
    await p.getByRole('button', { name: 'إلغاء' }).tap();
    await p.waitForTimeout(300);
    await p.locator(BOX).tap();
    await p.locator(BOX).fill('قهوة');
    ok('and is whole the next time it opens', await soft(p.waitForSelector('[role="option"]', { timeout: 5000 })));
    await p.keyboard.press('Enter');
    ok('and answers', await soft(p.waitForSelector('[data-result-index]', { timeout: 5000 })));
    await ctx.close();
  }
  {
    const { ctx, p } = await open('/');
    // An answer with no place in it: the search has loaded, the share panel has not.
    await ask(p, 'بولينج');
    await drop(p);
    await ask(p, 'قهوة');
    await p.waitForSelector('[data-result-index]');
    await p.waitForTimeout(500);
    ok('the share panel’s: the results stand without it', (await whole(p)) && (await p.locator('[data-result-index]').count()) > 2 && (await p.locator('[data-share-loading]').count()) === 0);
    await ctx.close();
  }
  {
    const { ctx, p } = await open('/places/kuwait-towers/');
    await drop(p);
    await tab(p, 'الأماكن').tap();
    const box = await soft(p.waitForSelector('[data-again]', { timeout: 4000 }));
    ok('the app’s own, from a place: the bar stays, with a way to ask again', box && (await whole(p)), (await p.evaluate(() => document.body.innerText)).slice(0, 120));
    await back(p);
    await p.locator('[data-again]').first().tap();
    ok('and the list comes', await soft(p.waitForSelector('[data-list]', { timeout: 5000 })));
    await ctx.close();
  }
  {
    // Which script is the app's is read off what is in it.
    let mine = 0;
    const { ctx, p } = await open('/', {
      wait: 'load',
      before: (p) => p.route(/\/_next\/static\/chunks\//, async (r) => {
        const got = await r.fetch();
        const text = await got.text();
        if (!text.includes('"data-app-view"')) return r.fulfill({ response: got, body: text });
        mine++;
        await r.abort();
      }),
    });
    await p.waitForTimeout(1500);
    ok('and on the page itself: the bar stays, with a line in Arabic', mine > 0 && (await whole(p)) && (await p.locator('[data-again], [data-list]').count()) > 0, `${mine} · ${(await p.evaluate(() => document.body.innerText)).slice(0, 120)}`);
    await ctx.close();
  }
});

await section('5. a request that drops', async () => {
  let dropped = 0;
  const { ctx, p } = await open('/', {
    before: (p) => p.route(/\/places\/[^/]+\/index\.txt/, (r) => (dropped++ ? r.continue() : r.abort())),
  });
  const href = await card(p, 3).getAttribute('href');
  await card(p, 3).scrollIntoViewIfNeeded();
  await card(p, 3).tap();
  await soft(p.waitForFunction(() => document.querySelector('h1') && location.pathname.startsWith('/places/'), null, { timeout: 5000 }));
  await p.waitForTimeout(500);
  ok('the place opens as a page', dropped > 0 && (await at(p)) === href && !/Sreact|static\/chunks/.test(await p.evaluate(() => document.body.innerText)), `${dropped} ${await at(p)} ${(await p.evaluate(() => document.body.innerText)).slice(0, 80)}`);
  await ctx.close();
});

await section('6. emptying the box', async () => {
  const empty = async (p) => {
    await p.locator(BOX).tap();
    await p.locator(BOX).fill('');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(700);
  };
  {
    const { ctx, p } = await open('/');
    await ask(p, 'قهوة');
    await tab(p, 'الخريطة').tap();
    await p.waitForSelector('[data-map-view] [data-card]');
    await p.waitForTimeout(400);
    const few = await p.locator('[data-map-view] [data-card]').count();
    await empty(p);
    const n = await p.locator('[data-map-view] [data-card]').count();
    ok('on the map: it stays the map, with every place', (await at(p)) === '/map/' && n > 40 && few < 20 && (await p.locator(BOX).inputValue()) === '', `${await at(p)} ${few} → ${n}`);
    await ctx.close();
  }
  {
    const { ctx, p } = await open('/');
    await ask(p, 'قهوة');
    await tab(p, 'سالم').tap();
    await p.waitForFunction(() => location.pathname === '/salem/');
    await p.waitForTimeout(500);
    await tab(p, 'الأماكن').tap();
    await p.waitForSelector('[data-result-index]');
    await p.waitForTimeout(400);
    await empty(p);
    const s = await alive(p);
    ok('after سالم: it stays the list, with every place', !s.sheet && s.live && s.cards > 40 && s.at !== '/salem/', JSON.stringify(s));
    await ctx.close();
  }
});

await section('7. a place found while typing', async () => {
  const { ctx, p } = await open('/');
  await p.locator(BOX).tap();
  await p.locator(BOX).pressSequentially('قهوة', { delay: 40 });
  await p.waitForSelector('[role="option"][data-row="place"]');
  await p.waitForTimeout(350);
  await p.locator('[role="option"][data-row="place"]').first().tap();
  await sheetUp(p);
  await p.waitForTimeout(350);
  await close(p);
  await soft(p.waitForSelector(SHEET, { state: 'detached' }));
  await p.waitForTimeout(400);
  ok('× is back on what was typed', (await at(p)) === '/search/?q=قهوة' && (await p.locator('[data-result-index]').count()) > 2, await at(p));
  ok('with the cursor out of the box, and the tabs there', (await p.evaluate(() => document.activeElement?.tagName)) !== 'INPUT' && (await tab(p, 'الخريطة').isVisible()));
  await ctx.close();
});

await section('8. the bar at the top of a computer', async () => {
  const { ctx, p } = await open('/', { width: 1280, height: 800 });
  const top = (name) => p.locator('header nav a, [data-app-top] nav a, nav a', { hasText: name }).locator('visible=true').first();
  await p.locator(BOX).fill('قهوة');
  await p.keyboard.press('Enter');
  await p.waitForSelector('[data-result-index]');
  await p.waitForTimeout(500);
  await top('الخريطة').click();
  await p.waitForSelector('[data-map-view] [data-card]');
  await p.waitForTimeout(400);
  ok('«الخريطة» keeps the question', (await at(p)) === '/map/?q=قهوة' && (await p.locator(BOX).inputValue()) === 'قهوة', await at(p));
  await top('الأماكن').click();
  await p.waitForTimeout(500);
  ok('and «الأماكن» brings it back', (await at(p)) === '/search/?q=قهوة', await at(p));
  await p.locator('button[aria-label="مسح البحث"]').click();
  await p.waitForSelector('[data-search-panel]');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  await p.locator('[data-rail] button', { hasText: 'مطاعم' }).click();
  await p.waitForTimeout(400);
  const n = await p.locator('[data-list] a[href^="/places/"]:not([data-share])').count();
  await top('الخريطة').click();
  await p.waitForSelector('[data-map-view] [data-card]');
  await p.waitForTimeout(400);
  const m = await p.locator('[data-map-view] [data-card]').count();
  ok('a category goes with it too', (await at(p)) === '/map/?category=restaurants' && m > 0 && m <= n, `${await at(p)} ${n} → ${m}`);
  await ctx.close();
});

await section('9. the keyboard inside a place', async () => {
  const { ctx, p } = await open('/', { width: 1280, height: 800 });
  await card(p, 3).focus();
  await p.keyboard.press('Enter');
  await sheetUp(p);
  await p.waitForTimeout(350);
  const name = await p.locator(`${SHEET} h1`).textContent();
  const called = await p.getByRole('dialog', { name, exact: true }).count();
  ok('the sheet is called what the place is called', called === 1, `${name}: ${await p.locator(SHEET).getAttribute('aria-label')}`);
  await p.locator(`${SHEET} [data-similar] a`).first().focus();
  await p.keyboard.press('Enter');
  await sheetUp(p, name);
  await p.waitForTimeout(350);
  ok('a similar place takes the focus with it', await p.evaluate((s) => !!document.querySelector(s)?.contains(document.activeElement), SHEET), await p.evaluate(() => document.activeElement?.tagName));
  const last = p.locator(`${SHEET} :is(a[href], button)`).last();
  await last.focus();
  const seen = [];
  for (let i = 0; i < 6; i++) {
    await p.keyboard.press('Tab');
    seen.push(await p.evaluate((s) => {
      const el = document.activeElement;
      if (!el || el === document.body) return 'out';
      const r = el.getBoundingClientRect();
      const on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return document.querySelector(s)?.contains(el) || el.contains(on) || on?.contains(el) ? 'ok' : `under it: ${el.textContent.trim().slice(0, 20)}`;
    }, SHEET));
  }
  ok('Tab after its last button never lands on something under it', !seen.some((x) => x.startsWith('under')), seen.join(' · '));
  await ctx.close();
});

await section('10. the name in the tab', async () => {
  const { ctx, p } = await open('/');
  const name = await openCard(p, 3);
  const title = await p.title();
  await tab(p, 'الخريطة').tap();
  await p.waitForSelector('[data-map-view]');
  await p.waitForTimeout(400);
  const map = await p.title();
  await p.goBack();
  await sheetUp(p);
  await p.waitForTimeout(500);
  ok('Back to a place is its name again', title.startsWith(name) && map.startsWith('الخريطة') && (await p.title()) === title, `${title} → ${map} → ${await p.title()}`);
  await ctx.close();
});

await section('11. where it was being read', async () => {
  const { ctx, p } = await open('/');
  const name = await openCard(p, 3);
  await p.locator(`${SHEET} [data-similar] a`).first().scrollIntoViewIfNeeded();
  await p.waitForTimeout(150);
  const from = await p.locator('[data-sheet-body]').evaluate((e) => e.scrollTop);
  await similar(p, name);
  await p.goBack();
  await p.waitForFunction((n) => document.querySelector('[data-place-sheet] h1')?.textContent === n, name);
  await p.waitForTimeout(300);
  const to = await p.locator('[data-sheet-body]').evaluate((e) => e.scrollTop);
  ok('Back from a similar place finds the first one there', from > 300 && Math.abs(to - from) < 60, `${from} → ${to}`);
  await close(p);
  await alive(p);

  await p.evaluate(() => scrollTo({ top: 2600, behavior: 'instant' }));
  await p.waitForTimeout(400);
  const deep = await y(p);
  const top = () => p.evaluate(() => [...document.querySelectorAll('[data-list] a[href^="/places/"]:not([data-share])')].find((e) => e.getBoundingClientRect().top > 120)?.getAttribute('href'));
  const first = await top();
  await tab(p, 'الخريطة').tap();
  await p.waitForSelector('[data-map-view]');
  await p.waitForTimeout(400);
  // Read on the first frames after the tap: it travelled there for a second.
  await p.evaluate(() => {
    window.__ys = [];
    const t0 = performance.now();
    const read = () => {
      if (document.querySelector('[data-list]')?.getClientRects().length) window.__ys.push(Math.round(scrollY));
      if (performance.now() - t0 < 900) requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
  await tab(p, 'الأماكن').tap();
  await p.waitForTimeout(1100);
  const ys = await p.evaluate(() => window.__ys);
  ok('the list is there at once, not scrolled to', ys.length > 5 && ys.slice(1).every((v) => Math.abs(v - deep) < 60) && (await top()) === first, `${deep}: ${[...new Set(ys)].slice(0, 8).join(' ')} · ${first} → ${await top()}`);
  await press(p.locator('[data-rail] button', { hasText: 'مطاعم' }));
  await p.waitForTimeout(60);
  ok('a category starts at its top, at once', (await y(p)) === 0, String(await y(p)));
  await p.waitForTimeout(300);
  await p.goBack();
  await p.waitForTimeout(500);
  ok('and Back from it is where the list was', Math.abs((await y(p)) - deep) < 160, `${deep} → ${await y(p)}`);
  await ask(p, 'متحف');
  await p.waitForSelector('[data-result-index]');
  ok('an answer starts at its top', (await y(p)) === 0, String(await y(p)));
  await p.goBack();
  await p.waitForSelector('[data-list]');
  await p.waitForTimeout(500);
  ok('and Back from a question is where the list was too', Math.abs((await y(p)) - deep) < 160, `${deep} → ${await y(p)}`);
  await ctx.close();
});

await section('12. a question سالم is holding', async () => {
  const { ctx, p } = await open('/');
  await ask(p, 'ريوق');
  await tab(p, 'سالم').tap();
  await p.waitForFunction(() => location.pathname === '/salem/');
  const q = p.locator('#salem-q, textarea, input[type=text]').first();
  await q.waitFor();
  await p.waitForTimeout(600);
  await q.fill('متحف');
  await p.keyboard.press('Enter');
  await soft(p.waitForFunction(() => /متحف/.test(sessionStorage.getItem('wain:job:v1') ?? ''), null, { timeout: 5000 }));
  const job = () => p.evaluate(() => JSON.parse(sessionStorage.getItem('wain:job:v1') ?? 'null'));
  const held = await job();
  await p.goBack();
  await p.waitForFunction(() => location.pathname !== '/salem/');
  await p.waitForTimeout(600);
  const now = await job();
  ok('Back does not put an older one in its place', held?.asked === 'متحف' && now?.asked === 'متحف' && now.shown?.length === held.shown?.length, JSON.stringify({ held: held?.asked, now: now?.asked }));
  await ctx.close();
});

await section('13. no signal', async () => {
  // What the service worker does: the saved home page, whatever was asked for.
  const saved = await (await fetch(`${B}/`)).text();
  const { ctx, p } = await open('/places/hamad-al-mubarak-street/', {
    before: (p) => p.route((u) => /^\/places\/[^/]+\/(index\.txt)?$/.test(u.pathname), (r) => r.fulfill({ body: saved, contentType: 'text/html; charset=utf-8' })),
  });
  await p.waitForTimeout(600);
  const s = await alive(p);
  ok('a place that is not saved opens the list, not an empty page', s.live && s.cards > 40 && (await p.locator(BOX).count()) === 1, JSON.stringify(s));
  await tab(p, 'الخريطة').tap();
  ok('and the tabs work from there', await soft(p.waitForSelector('[data-map-view]', { timeout: 4000 })));
  await ctx.close();
});

await section('14. a place that has closed', async () => {
  const { ctx, p } = await open(`/search/?q=${encodeURIComponent('سوق شرق')}`);
  await p.waitForSelector('[data-result-index]');
  await p.waitForTimeout(700);
  const row = p.locator('[data-result-index][href^="/places/"]').first();
  const href = await row.getAttribute('href');
  const invites = await p.locator('a[href*="wa.me"], [data-share-panel], section[aria-label*="ربع"]').evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => e.textContent.trim().slice(0, 60)));
  ok('its search answers, and invites nobody to it', href === '/places/souq-sharq/' && !invites.some((t) => t.includes('سوق شرق')), `${href} · ${invites.join(' | ')}`);
  await row.tap();
  await sheetUp(p);
  await p.waitForTimeout(500);
  const page = await p.locator(SHEET).evaluate((e) => ({ dir: e.querySelectorAll('a[href*="google.com/maps/dir"]').length, share: e.querySelectorAll('#share').length, says: /سكّر|تسكّر|مسكّر|انهدم/.test(e.innerText), when: /أحسن وقت|شنو فيه؟/.test(e.innerText) }));
  ok('its page says so, with no way there, no invitation and no best time', page.dir === 0 && page.share === 0 && page.says && !page.when, JSON.stringify(page));
  await ctx.close();
  // سالم, asked for it by name, then where it is.
  const chat = await open('/salem/');
  const say = async (words) => {
    await chat.p.locator('#salem-q').fill(words);
    await chat.p.keyboard.press('Enter');
    await chat.p.waitForTimeout(1500);
  };
  await say('أكوا بارك');
  await say('وينه؟');
  const told = await chat.p.locator('[data-salem-place]').last().evaluate((e) => ({ dir: e.querySelectorAll('a[href*="google.com/maps/dir"]').length, share: e.querySelectorAll('[data-share-toggle]').length, page: e.querySelectorAll('a[href="/places/aqua-park/"]').length }));
  const said = await chat.p.locator('[role="log"]').innerText();
  ok('سالم says it has closed, and sends nobody there', !/جرّب أكوا بارك/.test(said) && /سكّر|انهد|تسكّر/.test(said) && told.dir === 0 && told.share === 0 && told.page > 0, `${JSON.stringify(told)} ${said.slice(0, 400)}`);
  await chat.ctx.close();
  // The database has no column for it, and its rows take the built-in ones' place.
  const live = await open('/', {
    before: async (p) => {
      const rows = await (await fetch(`${B}/data/places.json`)).json();
      await p.route(/\/api\/wain\.php/, (r) => r.fulfill({ json: { ok: true, places: rows.places ?? rows } }));
    },
  });
  await live.p.waitForTimeout(500);
  const offered = await live.p.locator('[data-list] a[href="/places/souq-sharq/"], [data-list] a[href="/places/entertainment-city/"]').count();
  const cards = await live.p.locator('[data-list] a[href^="/places/"]:not([data-share])').count();
  ok('nor is it offered once the live places arrive', offered === 0 && cards > 40 && cards < 50, `${offered} of ${cards}`);
  await live.ctx.close();
});

const PANEL = '[data-search-panel="sheet"]';
await section('15. Back and the search sheet', async () => {
  {
    const { ctx, p } = await open('/', { from: 'about:blank' });
    await p.locator(BOX).tap();
    await p.locator(BOX).pressSequentially('قهوة هاد', { delay: 30 });
    await p.waitForSelector(PANEL);
    ok('what is under it cannot be reached', await p.evaluate(() => !!document.querySelector('[data-rail]').closest('[inert]') && !!document.querySelector('[data-list]').closest('[inert]') && !!document.querySelector('.site-footer').inert));
    await p.goBack();
    await p.waitForTimeout(500);
    ok('Back closes it and nothing else', (await at(p)) === '/' && (await p.locator(PANEL).count()) === 0 && (await p.locator(BOX).inputValue()) === '', `${await at(p)} ${await p.locator(PANEL).count()}`);
    ok('with the page alive under it, and the tabs', (await p.evaluate(() => !document.querySelector('[data-list]').closest('[inert]'))) && (await tab(p, 'الخريطة').isVisible()));
    await ask(p, 'متحف');
    await p.waitForSelector('[data-result-index]');
    await p.goBack();
    await p.waitForTimeout(500);
    ok('a question asked from it is one step', (await at(p)) === '/' && (await p.locator('[data-list]').count()) === 1, await at(p));
    await ctx.close();
  }
  {
    const { ctx, p } = await open('/');
    await p.locator('[data-rail] button', { hasText: 'مطاعم' }).tap();
    await p.waitForTimeout(300);
    const here = await at(p);
    await p.locator(BOX).tap();
    await p.waitForSelector(PANEL);
    await p.getByRole('button', { name: 'إلغاء' }).tap();
    await p.waitForTimeout(400);
    ok('«إلغاء» leaves the page as it was', (await at(p)) === here && (await p.locator(PANEL).count()) === 0, await at(p));
    await p.goBack();
    await p.waitForTimeout(400);
    ok('and leaves no step behind', (await at(p)) === '/', await at(p));
    await p.evaluate(() => scrollTo({ top: 1900, behavior: 'instant' }));
    await p.waitForTimeout(300);
    const read = await y(p);
    await press(p.locator(BOX));
    await p.waitForSelector(PANEL);
    await p.keyboard.type('متحف كو', { delay: 40 });
    await p.waitForTimeout(500);
    await p.getByRole('button', { name: 'إلغاء' }).tap();
    await p.waitForTimeout(500);
    ok('nor moves the list that was being read', read > 1500 && Math.abs((await y(p)) - read) < 20, `${read} → ${await y(p)}`);
    await p.locator(BOX).tap();
    await p.waitForSelector(PANEL);
    await p.locator(BOX).evaluate((e) => e.blur());
    await p.waitForTimeout(200);
    await tab(p, 'الخريطة').tap();
    await p.waitForSelector('[data-map-view]');
    await p.waitForTimeout(300);
    ok('another tab closes it', (await at(p)) === '/map/' && (await p.locator(PANEL).count()) === 0);
    await p.goBack();
    await p.waitForTimeout(400);
    ok('and Back from there is the page before', (await at(p)) === '/' && (await p.locator(PANEL).count()) === 0, await at(p));
    await ctx.close();
  }
  {
    // The name of a place, tapped in the sheet: the place takes the sheet's step.
    const { ctx, p } = await open('/');
    await p.locator(BOX).tap();
    await p.locator(BOX).pressSequentially('الاف', { delay: 30 });
    await p.waitForSelector(`${PANEL} [data-row="place"]`);
    await p.waitForTimeout(350);
    await p.locator(`${PANEL} [data-row="place"]`).first().tap();
    await sheetUp(p);
    await p.waitForTimeout(400);
    await close(p);
    const s = await alive(p);
    ok('a place opened by its name closes onto the page', good(s), JSON.stringify(s));
    const steps = await p.evaluate(() => history.state?.wain);
    ok('with no step left over', steps?.i === 0 && !steps.sheet, JSON.stringify(steps));
    await ctx.close();
  }
});

await section('16. words still being typed', async () => {
  const { ctx, p } = await open('/');
  await p.locator(BOX).tap();
  await p.locator(BOX).pressSequentially('مطعم رخ', { delay: 30 });
  await p.waitForTimeout(300);
  const other = await ctx.newPage();
  await other.bringToFront();
  await other.waitForTimeout(300);
  await p.bringToFront();
  await p.waitForTimeout(400);
  ok('another app and back: the sheet and the words are as they were', (await p.locator(PANEL).count()) === 1 && (await p.locator(BOX).inputValue()) === 'مطعم رخ' && (await at(p)) === '/', `${await at(p)} ${await p.locator(PANEL).count()}`);
  await p.locator(BOX).fill('قهو');
  await p.waitForTimeout(350);
  await p.locator(`${PANEL} [data-row="place"]`).first().tap();
  await sheetUp(p);
  const kept = await p.evaluate(() => localStorage.getItem('wain:recent') ?? '');
  ok('and half a word is not kept as a question', !/"قهو"/.test(kept) && kept.includes('قهوة'), kept);
  await ctx.close();
});

await section('17. typing on a computer', async () => {
  const { ctx, p } = await open('/', { width: 1280, height: 800 });
  for (const [said, words] of [['one letter', 'ق'], ['«ال», the start of many names', 'ال']]) {
    await p.locator(BOX).fill('');
    await p.locator(BOX).pressSequentially(words, { delay: 40 });
    await p.waitForTimeout(700);
    ok(`${said} leaves the page as it is`, (await at(p)) === '/' && (await p.locator('[data-home-band]').count()) === 1 && (await p.locator('[data-list]').count()) === 1, await at(p));
  }
  await p.goto(`${B}/map/`, { waitUntil: 'networkidle' });
  await p.locator(BOX).fill('قهوة');
  await p.waitForFunction(() => location.search.includes('q='));
  await p.waitForTimeout(400);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(700);
  ok('Enter on the map opens no place', (await at(p)) === '/map/?q=قهوة' && (await p.locator('[data-place-sheet]').count()) === 0, await at(p));
  await ctx.close();
});

await section('18. the still map and Back', async () => {
  const { ctx, p } = await open('/', { width: 1280, height: 800, streets: true });
  await p.waitForSelector('[data-still-map]');
  await p.waitForTimeout(500);
  await p.locator('[data-rail] button', { hasText: 'قهوة' }).click();
  await p.waitForTimeout(900);
  // Not goBack(): it waits for the page to move, and here the map may move instead.
  await p.evaluate(() => history.back());
  await p.waitForTimeout(500);
  ok('one Back undoes a category', (await at(p)) === '/', await at(p));
  await p.locator(BOX).fill('بحر');
  await p.waitForFunction(() => location.search.includes('q='));
  await p.waitForTimeout(900);
  await p.locator(BOX).fill('');
  await p.waitForTimeout(900);
  ok('and an emptied box leaves no question in the address', (await at(p)) === '/', await at(p));
  await ctx.close();
});

await section('19. Back while the address is being written', async () => {
  const { ctx, p } = await open('/');
  await p.locator('[data-rail] button', { hasText: 'قهوة' }).evaluate((e) => {
    e.click();
    // The address is put in step with the page a quarter of a second after a tap.
    setTimeout(() => history.back(), 242);
  });
  await p.waitForTimeout(900);
  ok('the category stays undone', (await at(p)) === '/' && (await p.locator('[data-home-band]').count()) === 1, await at(p));
  await ctx.close();
});

await section('20. an area', async () => {
  const { ctx, p } = await open(`/search/?q=${encodeURIComponent('السالمية')}`);
  await p.waitForSelector('[data-result-index]');
  await p.waitForTimeout(300);
  const rows = await p.locator('[data-result-index]').evaluateAll((els) => els.map((e) => decodeURIComponent(e.getAttribute('href'))));
  ok('its places, and no row that leads back here', rows.length > 6 && !rows.some((h) => h.includes('?q=السالمية')), rows.join(' '));
  await ctx.close();
});

await section('20. the red logo, and the hint beside it', async () => {
  for (const [path, width] of [['/', 320], ['/', 390], ['/', 1280], ['/about/', 390]]) {
    const { ctx, p } = await open(path, { width });
    const logo = await p.$eval('a[aria-label="وين — الصفحة الرئيسية"] svg', (s) => {
      const tile = s.querySelector('rect');
      return { fill: tile && getComputedStyle(tile).fill, word: s.getBoundingClientRect().width * 974 / s.viewBox.baseVal.width };
    });
    ok(`${path} at ${width}: white on his red, and the word 56px or wider`, logo.fill === 'rgb(208, 18, 39)' && logo.word >= 56);
    if (path === '/' && width < 1024) {
      // The red tile is wider than the black word was, and cut the hint's end off at 320.
      const fits = await p.$eval(BOX, async (i) => {
        await document.fonts.ready;
        const s = getComputedStyle(i), c = document.createElement('canvas').getContext('2d');
        c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const around = ['borderLeftWidth', 'borderRightWidth', 'paddingLeft', 'paddingRight'].reduce((n, k) => n + parseFloat(s[k]), 0);
        return i.getBoundingClientRect().width - around >= c.measureText(i.placeholder).width;
      });
      ok(`${width}: the whole hint is in the box`, fits);
    }
    await ctx.close();
  }
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
