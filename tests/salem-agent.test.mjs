import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

/**
 * سالم's typed chat at /salem IN THE SANDBOX BUILD (agent mode — staging only
 * since 2 October; tests/salem.test.mjs covers the free build the live site
 * ships). Run by tests/run-shouq.mjs against its agent-mode export.
 *
 * Structure and client-side behaviour only.
 *
 * Since 14 October this page is سالم's own agent (his prompt, his first
 * message «هلا والله! أنا سالم من «وين»…», his voice, text_only). The header
 * and identity assertions below check that the page says his name and nothing
 * of hers; `lib/wain-ai.ts` (SALEM_AGENT_ID) says why he never shares her
 * agent. The earlier versions of this page's identity are in CLAUDE.md.
 *
 * What is asserted: the header names سالم, the greeting is not hand-written
 * (what he says comes off the wire), the input starts disabled (status begins
 * at "connecting", never "connected", before any network event fires), and
 * the page never throws.
 *
 * `show_places`/`open_place` are covered too, by stubbing `window.WebSocket`
 * itself rather than waiting for a real agent — see that section's own
 * comment for why a fake transport proves wain's own side of the wire just
 * as well as a real one would. Each result's own `ShareHangout` panel is
 * asserted alongside it — «integrate hangout», the reason it is there at all.
 */
const B = process.env.WAIN_URL || 'http://localhost:4190';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
// Every context at a winter evening, 19:00 in Kuwait: the starters follow the
// hour and the season (lib/salem-suggest.ts), and the parts below click the
// four this moment offers by name.
{
  const open = browser.newContext.bind(browser);
  browser.newContext = async (...a) => {
    const c = await open(...a);
    await c.clock.setFixedTime(new Date('2027-01-15T16:00:00Z'));
    return c;
  };
}
import { makeCheck, makeSection } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
// Each new part runs in its own section: a throw is one red line named after
// it, and the parts after it still run (tests/harness/check.mjs).
const section = makeSection(ok);

async function fresh(path) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW',
  });
  // A socket that stays CONNECTING, so these sections read the page as it is
  // before the line settles. The real one is refused here, and since 8 October
  // a refused line hands the chat to our own search — which these sections
  // would then be reading instead, at a moment that depends on the network.
  await ctx.addInitScript(() => {
    class Hanging {
      constructor() { this.readyState = 0; window.__salemSocket = this; }
      addEventListener() {}
      send() {}
      close() { this.readyState = 3; }
    }
    Hanging.CONNECTING = 0; Hanging.OPEN = 1; Hanging.CLOSING = 2; Hanging.CLOSED = 3;
    window.WebSocket = Hanging;
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
  return { ctx, p, errors };
}

console.log('\n── /salem names سالم again ──');
{
  const { ctx, p, errors } = await fresh('/salem/');
  ok('the header names سالم', await p.locator('header', { hasText: 'سالم' }).isVisible());
  // The heading itself, not the header: the call pill «كلّم سالم» and the
  // status line carry his name too, so the header's text could not tell a
  // heading that said شوق from one that said سالم.
  const heading = await p.locator('header h1').textContent({ timeout: 2000 }).catch(() => null);
  ok('and its heading is his name', heading?.trim() === 'سالم', String(heading));
  ok('still no hand-written greeting — the wire\'s own first line is what shows, not a scripted one', !(await p.locator('text=أنا سالم').count()));
  ok('no page errors', errors.length === 0);
  await ctx.close();
}

console.log('\n── the input starts disabled, since status never begins "connected" ──');
{
  const { ctx, p } = await fresh('/salem/');
  const input = p.locator('#salem-q');
  const send = p.getByRole('button', { name: 'إرسال' });
  ok('the box is present', await input.isVisible());
  ok('it is disabled before any network event can have arrived', await input.isDisabled());
  ok('so is the send button', await send.isDisabled());
  await ctx.close();
}

console.log('\n── the box says the conversation is kept, before anything is typed ──');
{
  // The agent records and keeps conversations with no expiry (read off its
  // settings on 1 October; WAIN_AI_RECORDING). A visitor has to be able to
  // read that BEFORE the first message, since the first message is kept too.
  const { ctx, p } = await fresh('/salem/');
  const notice = p.locator('p', { hasText: 'تنحفظ عند مزوّد خدمة الصوت' });
  ok('the notice is on screen with the box', await notice.isVisible());
  // The brand is off every visible surface but one sentence on /privacy, on
  // request (2 October).
  ok('and nothing on the page names the provider', !(await p.locator('body').innerText()).includes('ElevenLabs'));
  const box = await p.locator('#salem-q').boundingBox();
  const line = await notice.boundingBox({ timeout: 2000 }).catch(() => null);
  ok('it sits above the box, where it is read before typing', !!(box && line && line.y + line.height <= box.y + 1));
  // Soft: a missing notice must fail its own line, not throw and cancel
  // every section after it.
  const href = await notice.locator('a').getAttribute('href', { timeout: 2000 }).catch(() => null);
  ok('its link goes to the privacy section that says the rest', href === '/privacy/#wain-ai', `href=${href}`);
  await ctx.close();

  const priv = await fresh('/privacy/');
  const section = priv.p.locator('section#wain-ai');
  ok('/privacy has the section the link points at', await section.isVisible());
  ok('and it says there is no expiry, in so many words', await section.locator('text=ما لها مدة تنمسح بعدها').isVisible());
  ok('and it no longer says the only thing kept is our own log', !(await priv.p.locator('text=الشي الوحيد اللي نسجّله').count()));
  const named = ((await priv.p.locator('main').innerText()).match(/ElevenLabs/g) ?? []).length;
  ok('/privacy names the provider exactly once', named === 1, `named ${named} times`);
  // The fallback when the account is out of credits keeps two things on the
  // device, and the box's own notice points here while it runs (7 October).
  const said = await section.innerText().catch(() => '');
  ok('and it says what the fallback keeps: this tab\'s chat, and one time for a quarter hour',
    said.includes('Session') && said.includes('Local Storage') && said.includes('ربع ساعة'), said.slice(0, 120));
  await priv.ctx.close();
}

console.log('\n── the card to write from, on her call centre, is سالم\'s ──');
{
  const { ctx, p } = await fresh('/find/');
  const card = p.locator('section[aria-label="اكتب"]');
  ok('its button leads to /salem', (await card.getByRole('link', { name: 'اكتب له' }).getAttribute('href', { timeout: 3000 }).catch(() => null)) === '/salem/');
  // The section as a whole is what proves a reader can call this card his.
  ok('and it names سالم', await card.filter({ hasText: 'سالم' }).isVisible());
  await ctx.close();
}

console.log('\n── show_places/open_place render inline, without a live agent ──');
{
  // api.elevenlabs.io is refused by this sandbox's own egress gateway, the
  // same limitation every ElevenLabs feature in this repository carries — so
  // this stubs `window.WebSocket` itself, before any page script runs, the
  // same move shouq-agent.test.mjs makes for the widget's <script> tag one
  // layer up. Nothing here claims a real socket was exercised; what is under
  // test is wain's own side of the wire — the dispatch in salem-chat.ts and
  // the inline rendering in SalemChat.tsx — which a fake transport proves
  // exactly as well as a real one would.
  const sctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW',
  });
  await sctx.addInitScript(() => {
    class FakeSocket {
      constructor(url, protocols) {
        this.url = url;
        this.protocols = protocols;
        this.readyState = 0;
        this.sent = [];
        this.listeners = {};
        window.__salemSocket = this;
      }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 3; }
      emit(type, evt) { for (const fn of this.listeners[type] ?? []) fn(evt); }
    }
    FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
    window.WebSocket = FakeSocket;
  });
  const sp = await sctx.newPage();
  const sErrors = [];
  sp.on('pageerror', (e) => sErrors.push(e.message));
  await sp.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await sp.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 });

  await sp.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
  });
  ok('the handshake is sent on open', await sp.evaluate(() => window.__salemSocket.sent.length === 1));

  await sp.evaluate(() => {
    window.__salemSocket.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
  });
  const input = sp.locator('#salem-q');
  await sp.waitForFunction(() => !document.getElementById('salem-q')?.disabled, null, { timeout: 6000 });
  ok('the box enables once the fake handshake settles', await input.isEnabled());

  console.log('\n── she speaks first: waiting, starters, and the phone-call filler ──');
  // Until her first line lands the transcript is empty, which read as a page
  // that had not loaded. The dots say she is on her way.
  ok('before her greeting, the typing dots show — the chat is not just blank',
    await sp.locator('[role="log"] .sr-only', { hasText: 'يكتب' }).count() === 1);
  // How they move, not only that they are there. They were Tailwind's stock
  // pulse — one fade on one period — and read as three dots dimming together.
  const dots = await sp.locator('[data-typing] [aria-hidden] > span').evaluateAll((els) =>
    els.map((e) => ({ name: getComputedStyle(e).animationName, delay: getComputedStyle(e).animationDelay })));
  ok('the dots rise in a wave: three, one keyframe, three different starts',
    dots.length === 3 && dots.every((d) => d.name === 'typing-dot') && new Set(dots.map((d) => d.delay)).size === 3,
    JSON.stringify(dots));
  await sp.emulateMedia({ reducedMotion: 'reduce' });
  ok('and keep still for a visitor who asked for less motion',
    await sp.locator('[data-typing] [aria-hidden] > span').first().evaluate((e) =>
      parseFloat(getComputedStyle(e).animationDuration) < 0.001));
  await sp.emulateMedia({ reducedMotion: 'no-preference' });
  ok('and no starters yet — nothing has been said to answer',
    await sp.getByRole('button', { name: 'قهوة هادية' }).count() === 0);
  await sp.evaluate(() => window.__salemSocket.emit('message', {
    data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: 'هلا والله!' } }),
  }));
  // Soft: a throw here would cancel every section after it, the coverage-hole
  // shape this repo has met three times already.
  const starters = await sp.getByRole('button', { name: 'قهوة هادية' }).waitFor({ timeout: 4000 }).then(() => true, () => false);
  ok('once she has greeted, the starters appear', starters);
  if (!starters) await sp.evaluate(() => { window.__salemStartersMissing = true; });
  ok('and the dots are gone', await sp.locator('[role="log"] .sr-only', { hasText: 'يكتب' }).count() === 0);
  ok('her reply slides in where they were, in her bubble with its tail',
    await sp.locator('[role="log"] p', { hasText: 'هلا والله' }).evaluate((e) => {
      const c = getComputedStyle(e);
      return c.animationName === 'bubble-in' && c.backgroundColor === 'rgb(255, 255, 255)';
    }).catch(() => false));
  if (starters) await sp.getByRole('button', { name: 'قهوة هادية' }).click();
  else await sp.locator('#salem-q').fill('قهوة هادية').then(() => sp.getByRole('button', { name: 'إرسال' }).click());
  ok('a starter sends its words as the visitor\'s own message', await sp.evaluate(() => {
    const m = JSON.parse(window.__salemSocket.sent.at(-1));
    return m.type === 'user_message' && m.text === 'قهوة هادية';
  }));
  ok('and is drawn as their bubble', await sp.locator('p', { hasText: 'قهوة هادية' }).count() === 1);
  ok('the starters leave once the conversation has begun', await sp.getByRole('button', { name: 'طلعة مع العيال' }).count() === 0);
  await sp.evaluate(() => window.__salemSocket.emit('message', {
    data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: 'ثانية وحدة…' } }),
  }));
  ok('a filler meant for a phone line draws no bubble',
    await sp.locator('p', { hasText: 'ثانية وحدة' }).count() === 0);
  ok('and the dots stay — she is still working',
    await sp.locator('[role="log"] .sr-only', { hasText: 'يكتب' }).count() === 1);
  await sp.evaluate(() => window.__salemSocket.emit('message', {
    data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: 'أبشر، مقاهي المباركية.' } }),
  }));
  await sp.waitForSelector('p:has-text("مقاهي المباركية")', { timeout: 4000 });
  ok('then the real answer replaces them', await sp.locator('[role="log"] .sr-only', { hasText: 'يكتب' }).count() === 0);

  await sp.evaluate(() => {
    window.__salemSocket.emit('message', {
      data: JSON.stringify({
        type: 'client_tool_call',
        client_tool_call: { tool_call_id: 'c1', tool_name: 'show_places', parameters: { query: 'أبراج' } },
      }),
    });
  });
  await sp.waitForSelector('a[href="/places/kuwait-towers/"]', { timeout: 8000 });
  ok('show_places renders a card linking to the real place', true);
  ok('and answers the agent back over the socket', await sp.evaluate(() => {
    const last = JSON.parse(window.__salemSocket.sent.at(-1));
    return last.tool_call_id === 'c1' && last.is_error === false && last.result.includes('أبراج');
  }));
  // ShareHangout, «integrate hangout»: a شوق CALL already reaches this panel
  // for free (show_places navigates to /search, which mounts SearchPlan's
  // own copy) — a typed chat never leaves this page, so nothing reused it
  // until it was wired in here directly. See SalemChat.tsx's own comment.
  // Behind a button since 23 December: open under every answer, it alone was
  // 200px of a phone's screen.
  const sends = sp.locator('[role="log"] [data-share-toggle]');
  await sends.first().waitFor({ timeout: 6000 }).catch(() => {});
  ok('a show_places answer has «رسّلها للربع», and no panel until it is pressed',
    await sends.count() === 1 && await sp.locator('[data-share-panel]').count() === 0,
    `${await sends.count()} buttons, ${await sp.locator('[data-share-panel]').count()} panels`);
  // The tool and her answer after it are still her turn: the dots stay and
  // the box waits, until the answer arrives. They used to end with the
  // sentence she said before the tool, and a second question typed there
  // crossed the first answer.
  ok('the dots stay through the tool turn', await sp.locator('[role="log"] .sr-only', { hasText: 'يكتب' }).count() === 1);
  const sayAfterTool = (text) => sp.evaluate((t) => window.__salemSocket.emit('message', {
    data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: t } }),
  }), text);
  await sayAfterTool('هذي أبراج الكويت قدامك.');
  await sp.waitForSelector('p:has-text("هذي أبراج الكويت قدامك")', { timeout: 4000 });
  ok('and go when her answer after it arrives', await sp.locator('[role="log"] .sr-only', { hasText: 'يكتب' }).count() === 0);

  await sp.evaluate(() => {
    window.__salemSocket.emit('message', {
      data: JSON.stringify({
        type: 'client_tool_call',
        client_tool_call: { tool_call_id: 'c2', tool_name: 'open_place', parameters: { slug: 'kuwait-towers' } },
      }),
    });
  });
  await sp.waitForFunction(
    () => document.querySelector('a[href="/places/kuwait-towers/"]')?.textContent.includes('أبراج الكويت'),
    null, { timeout: 8000 }
  );
  ok('open_place renders the fuller card with the place\'s own name', true);
  // Two turns, two buttons — each show_places/open_place result carries its
  // own panel, not one shared across the whole transcript.
  await sp.waitForFunction(() => document.querySelectorAll('[role="log"] [data-share-toggle]').length === 2,
    null, { timeout: 4000 }).catch(() => {});
  ok('open_place\'s answer has its own «رسّلها للربع»', await sends.count() === 2, `${await sends.count()} buttons`);
  await sends.last().click({ timeout: 4000 }).catch(() => {});
  await sp.locator('[data-share-panel]').waitFor({ timeout: 6000 }).catch(() => {});
  const panels = await sp.evaluate(() => [...document.querySelectorAll('[data-share-panel]')]
    .map((el) => (el.closest('[data-salem-place]') ? 'place' : 'places')));
  ok('…whose panel opens under it, and nowhere else', panels.join() === 'place', panels.join() || 'no panel');
  await sends.last().click({ timeout: 4000 }).catch(() => {});
  await sayAfterTool('فتحت لك بطاقتها.');
  await sp.waitForSelector('p:has-text("فتحت لك بطاقتها")', { timeout: 4000 });

  console.log('\n── typing, replies, corrections and a dropped line ──');
  ok('the transcript is a live log, so a screen reader hears her replies',
    await sp.locator('[role="log"][aria-live="polite"]').count() === 1);

  await input.fill('وين أروح؟');
  await sp.getByRole('button', { name: 'إرسال' }).click();
  ok('the visitor\'s own bubble is drawn once the message left', await sp.locator('p', { hasText: 'وين أروح؟' }).count() === 1);
  ok('and a typing indicator shows while she answers', await sp.locator('[role="log"] .sr-only', { hasText: 'يكتب' }).count() === 1);
  // A slow answer must not look like a dead one: after 10s the dots say so.
  // Soft: thrown, it ended the run here and every section after it went
  // unmeasured (it did, against a build that still said «وترد»).
  const slowSaid = await sp.waitForSelector('text=ثواني ويرد عليك', { timeout: 14000 }).then(() => true, () => false);
  ok('a reply taking long says so under the dots', slowSaid);
  await input.fill('ثاني');
  ok('the send button is held back until her reply, so two questions do not cross',
    await sp.getByRole('button', { name: 'إرسال' }).isDisabled());

  await sp.evaluate(() => window.__salemSocket.emit('message', {
    data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: 'أحلى وقت العصر' } }),
  }));
  await sp.waitForSelector('p:has-text("أحلى وقت العصر")', { timeout: 4000 });
  ok('her reply replaces the indicator', await sp.locator('[role="log"] .sr-only', { hasText: 'يكتب' }).count() === 0);
  ok('and frees the button', await sp.getByRole('button', { name: 'إرسال' }).isEnabled());

  await sp.evaluate(() => window.__salemSocket.emit('message', {
    data: JSON.stringify({ type: 'agent_response_correction', agent_response_correction_event: {
      original_agent_response: 'أحلى وقت العصر', corrected_agent_response: 'أحلى وقت عقب المغرب', event_id: 2 } }),
  }));
  await sp.waitForSelector('p:has-text("عقب المغرب")', { timeout: 4000 });
  ok('a correction replaces her bubble instead of adding a second', await sp.locator('p:has-text("أحلى وقت")').count() === 1);
  ok('and the old wording is gone', await sp.locator('p:has-text("أحلى وقت العصر")').count() === 0);

  // A socket that is no longer open must not produce a message that never left.
  await sp.evaluate(() => { window.__salemSocket.readyState = 3; });
  await input.fill('ما راح توصل');
  await sp.getByRole('button', { name: 'إرسال' }).click();
  ok('a message that could not be sent says so', await sp.locator('text=ما انرسلت رسالتك').count() === 1);
  ok('and no bubble is drawn for it', await sp.locator('p', { hasText: 'ما راح توصل' }).count() === 0);

  await sp.evaluate(() => { window.__salemSocket.readyState = 1; });
  await sp.evaluate(() => { window.__firstSocket = window.__salemSocket; });
  await sp.evaluate(() => { window.__salemSocket.readyState = 3; window.__salemSocket.emit('close', { code: 1006 }); });
  // `[data-failure]`: the failure line used to carry role="alert" and sat
  // inside the transcript's own live log, so it was read out twice.
  // Soft: a missing line fails the checks below, not the run.
  await sp.waitForSelector('p[data-failure]', { timeout: 4000 }).catch(() => {});
  const alertText = await sp.locator('p[data-failure]').textContent({ timeout: 2000 }).catch(() => '');
  ok('a line that dies mid-chat says it dropped, not that it never connected', alertText.includes('انقطع الاتصال'), alertText);
  ok('and the failure is not a second live region nested in the transcript',
    await sp.locator('[role="log"] [role="alert"]').count() === 0 && await sp.locator('[role="log"] [data-failure]').count() === 1);
  ok('and the header just says it is offline, not the same sentence twice',
    (await sp.locator('header').textContent()).includes('مو متصل') && !(await sp.locator('header').textContent()).includes('انقطع'));
  await sp.getByRole('button', { name: 'ابدأ من جديد' }).click();
  await sp.waitForFunction(() => window.__salemSocket !== window.__firstSocket, null, { timeout: 4000 });
  ok('starting again opens a new socket', true);
  ok('and marks the break, so a fresh greeting is not the old chat\'s next line',
    await sp.locator('[role="log"] >> text=محادثة جديدة').count() === 1);

  ok('no page errors from any of it', sErrors.length === 0, sErrors.join('; '));
  await sctx.close();
}

console.log('\n── a long chat scrolls inside itself; the box and her newest reply stay on screen ──');
// «didn't respond», reported 1 October. The page was `min-h-dvh`, so the
// transcript's `flex-1 overflow-y-auto` had no height to overflow: the page
// grew instead, the input and her newest reply slid below the fold, and the
// scroll-to-newest code scrolled a box that could not scroll. A reply that
// arrives where nobody is looking is a reply that did not come.
for (const [width, height, standalone] of [[390, 844, false], [320, 568, false], [390, 844, true]]) {
  const lctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await lctx.addInitScript(() => {
    class FakeSocket {
      constructor() { this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 3; }
      emit(type, evt) { for (const fn of this.listeners[type] ?? []) fn(evt); }
    }
    FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
    window.WebSocket = FakeSocket;
  });
  const lp = await lctx.newPage();
  await lp.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  if (standalone) await lp.evaluate(() => { document.documentElement.dataset.standalone = 'true'; });
  // Soft: a throw here would cancel the sizes after it.
  if (!(await lp.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).then(() => true, () => false))) {
    ok(`${width}×${height}: the chat opened a socket`, false);
    await lctx.close();
    continue;
  }
  await lp.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1; s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
    for (let i = 1; i <= 14; i++) {
      s.emit('message', { data: JSON.stringify({ type: 'agent_response', agent_response_event: {
        agent_response: `رد رقم ${i}: مقاهي المباركية في مدينة الكويت، چاي وقهوة عربية في حوش السوق، وأحلى وقت لها عقب المغرب. تبي شي ثاني؟` } }) });
    }
  });
  await lp.locator('[role="log"] >> text=رد رقم 14').waitFor({ timeout: 4000 }).catch(() => {});
  await lp.waitForTimeout(900);
  const m = await lp.evaluate(() => {
    const log = document.querySelector('[role="log"]');
    const input = document.getElementById('salem-q').getBoundingClientRect();
    const last = [...log.querySelectorAll('p')].filter((e) => e.textContent.includes('رد رقم 14')).pop()?.getBoundingClientRect();
    const bar = document.querySelector('nav.app-chrome');
    const floor = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight;
    return {
      floor: Math.round(floor), inputBottom: Math.round(input.bottom),
      lastTop: last ? Math.round(last.top) : null, lastBottom: last ? Math.round(last.bottom) : null,
      logScrolls: log.scrollHeight > log.clientHeight + 1,
      pageScroll: document.scrollingElement.scrollHeight - innerHeight,
    };
  });
  const tag = `${width}×${height}${standalone ? ', installed' : ''}`;
  ok(`${tag}: the transcript scrolls inside itself`, m.logScrolls, JSON.stringify(m));
  ok(`${tag}: the page itself does not grow past the screen`, m.pageScroll <= 1, JSON.stringify(m));
  ok(`${tag}: the box is on screen, above the tab bar when there is one`, m.inputBottom <= m.floor, JSON.stringify(m));
  ok(`${tag}: her newest reply is in view`, m.lastBottom !== null && m.lastBottom <= m.floor && m.lastTop >= 0, JSON.stringify(m));
  await lctx.close();
}

console.log('\n── out of credits: he answers from وين\'s own search instead ──');
{
  // 2 October: every conversation ended at 0 s, «[quota_exceeded] You've run
  // out of credits», and this page answered «جرّب مرة ثانية» with a button that
  // could only meet the same refusal. That became an honest «مو متاح» — and on
  // 7 October the account ran dry again on the LIVE site, where «مو متاح» is a
  // dead end with a working search engine sitting in the same bundle. So a
  // refusal for credits now hands the chat to the free path, and the device
  // remembers it for a quarter of an hour (lib/agent-health.ts). The reason
  // arrives as the close reason.
  const qctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW',
  });
  await qctx.addInitScript(() => {
    window.__sockets = 0;
    class FakeSocket {
      constructor() { this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; window.__sockets++; }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 3; }
      // A listener that throws surfaces as a page error, as it would from a
      // real socket, instead of rejecting the test's evaluate.
      emit(type, evt) {
        for (const fn of this.listeners[type] ?? []) {
          try { fn(evt); } catch (e) { setTimeout(() => { throw e; }); }
        }
      }
    }
    FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
    window.WebSocket = FakeSocket;
  });
  const qp = await qctx.newPage();
  const qerr = [];
  qp.on('pageerror', (e) => qerr.push(e.message));
  await qp.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await qp.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
  await qp.evaluate(() => {
    const s = window.__salemSocket;
    if (!s) return;
    s.readyState = 1;
    s.emit('open', {});
    s.readyState = 3;
    s.emit('close', { code: 1008, reason: "[quota_exceeded] You've run out of credits. Add credits or upgrade your plan to start a new conversation." });
  }).catch(() => {});
  const log = qp.locator('[role="log"]');
  await log.getByText('دليل وين').first().waitFor({ timeout: 4000 }).catch(() => {});
  ok('the transcript says the service is out and he answers from the guide',
    await log.getByText('دليل وين').count() > 0);
  // A typed chat that spoke nothing was told «الخدمة الصوتية» was out
  // (2 December's scan, C26). The owner's wording names the service alone.
  const system = await log.locator('p[data-system]').allTextContents().catch(() => []);
  ok('…in the owner\'s words, which name no voice',
    system.includes('الخدمة مو متاحة الحين — أجاوبك من دليل وين.') && !system.some((t) => t.includes('الصوتية')), JSON.stringify(system));
  ok('no dead-end banner', await qp.locator('p[data-failure]').count() === 0);
  await qp.waitForFunction(() => !document.getElementById('salem-q')?.disabled, null, { timeout: 4000 }).catch(() => {});
  ok('the box is open', await qp.locator('#salem-q').isEnabled().catch(() => false));
  ok('and the notice under it says nothing leaves the device now',
    await qp.locator('form').locator('xpath=preceding-sibling::p[1]').textContent().then((t) => (t ?? '').includes('يبقى بجهازك')).catch(() => false));
  const sentBefore = await qp.evaluate(() => window.__salemSocket?.sent.length ?? 0);
  await qp.locator('#salem-q').fill('قهوة').catch(() => {});
  await qp.locator('#salem-q').press('Enter').catch(() => {});
  await log.locator('a[href^="/places/"]').first().waitFor({ timeout: 8000 }).catch(() => {});
  ok('a question gets places from our own search', await log.locator('a[href^="/places/"]').count() > 0);
  // The job that answer wrote is marked as answered here: no call is told it
  // (lib/agent-job.ts, jobToTell). 14 October's handover sweep, #1.
  ok('the job that answer wrote is marked as answered here',
    await qp.evaluate(() => JSON.parse(sessionStorage.getItem('wain:job:v1') ?? 'null')?.local === true));
  // What the visitor would see if the question went to the socket instead —
  // the count of sent frames alone could not fail (review of 7 October).
  ok('answered here, not sent down the dead socket',
    await log.getByText('ما انرسلت رسالتك').count() === 0 &&
    await qp.evaluate((n) => (window.__salemSocket?.sent.length ?? 0) === n, sentBefore));
  ok('the device remembers the refusal', await qp.evaluate(() => Number(localStorage.getItem('wain:agent-off')) > 0));

  // The next page in this quarter hour does not knock on the same door.
  const again = await qctx.newPage();
  again.on('pageerror', (e) => qerr.push(e.message));
  await again.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await again.waitForFunction(() => !document.getElementById('salem-q')?.disabled, null, { timeout: 4000 }).catch(() => {});
  ok('a fresh visit opens no socket', await again.evaluate(() => window.__sockets === 0));
  ok('and is ready to answer at once', await again.locator('#salem-q').isEnabled().catch(() => false));
  ok('with his own greeting', await again.locator('[role="log"]').getByText('أنا سالم').count() > 0);
  await again.close();

  // And after it, the agent is tried again.
  const later = await qctx.newPage();
  later.on('pageerror', (e) => qerr.push(e.message));
  await later.addInitScript(() => localStorage.setItem('wain:agent-off', String(Date.now() - 16 * 60_000)));
  await later.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await later.waitForFunction(() => window.__sockets > 0, null, { timeout: 4000 }).catch(() => {});
  ok('a quarter of an hour later the agent is tried again', await later.evaluate(() => window.__sockets > 0));
  ok('no page errors through the refusal', qerr.length === 0, qerr.join(' | '));
  await qctx.close();

  /* Review of 7 October, both reproduced on this component: a refusal that
     comes AFTER her greeting left the question just sent unanswered under a
     line promising an answer, and a refusal on a return visit wrote over the
     conversation kept in this tab. */
  const QUOTA = "[quota_exceeded] You've run out of credits. Add credits or upgrade your plan to start a new conversation.";
  async function socketPage(path, init) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
    if (init) await c.addInitScript(init);
    await c.addInitScript(() => {
      class FakeSocket {
        constructor() { this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; }
        addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
        send(data) { this.sent.push(data); }
        close() { this.readyState = 3; }
        emit(type, evt) {
          for (const fn of this.listeners[type] ?? []) {
            try { fn(evt); } catch (e) { setTimeout(() => { throw e; }); }
          }
        }
      }
      FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
      window.WebSocket = FakeSocket;
    });
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`${B}${path}`, { waitUntil: 'networkidle' });
    await p.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
    return { c, p, errs };
  }
  const greet = (p) => p.evaluate(() => {
    const s = window.__salemSocket;
    if (!s) return;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
    s.emit('message', { data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: 'هلا! شنو تبي اليوم؟' } }) });
  }).catch(() => {});
  const refuse = (p) => p.evaluate((reason) => {
    const s = window.__salemSocket;
    if (!s) return;
    s.readyState = 3;
    s.emit('close', { code: 3000, reason });
  }, QUOTA).catch(() => {});
  const sentText = (p) => p.evaluate(() => (window.__salemSocket?.sent ?? []).map((d) => JSON.parse(d)).filter((m) => m.type === 'user_message').map((m) => m.text)).catch(() => []);

  {
    const { c, p, errs } = await socketPage('/salem/');
    await greet(p);
    await p.waitForFunction(() => !document.getElementById('salem-q')?.disabled, null, { timeout: 4000 }).catch(() => {});
    await p.locator('#salem-q').fill('قهوة').catch(() => {});
    await p.locator('#salem-q').press('Enter').catch(() => {});
    await p.waitForFunction(() => (window.__salemSocket?.sent ?? []).some((d) => d.includes('user_message')), null, { timeout: 4000 }).catch(() => {});
    ok('mid-chat: the question went down the socket first', (await sentText(p)).includes('قهوة'));
    await refuse(p);
    const plog = p.locator('[role="log"]');
    await plog.locator('a[href^="/places/"]').first().waitFor({ timeout: 8000 }).catch(() => {});
    ok('mid-chat: the question asked just before the refusal is answered from the guide', await plog.locator('a[href^="/places/"]').count() > 0);
    // By its words, not its colour: the bubble has changed colour twice, and the
    // colour it was found by here was gone before this line was.
    const asked = plog.locator('[data-line] p', { hasText: /^قهوة$/ });
    ok('mid-chat: without drawing the question a second time', await asked.count() === 1, `${await asked.count()} bubbles`);
    ok('mid-chat: and says once that it switched', await plog.getByText('دليل وين').count() === 1);
    ok('mid-chat: no page errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }
  {
    const { c, p, errs } = await socketPage('/salem/?q=قهوة&from=shouq');
    await greet(p);
    await p.waitForFunction(() => (window.__salemSocket?.sent ?? []).some((d) => d.includes('user_message')), null, { timeout: 4000 }).catch(() => {});
    ok('a handover: the question went down the socket after her greeting', (await sentText(p)).includes('قهوة'));
    await refuse(p);
    const plog = p.locator('[role="log"]');
    await plog.locator('a[href^="/places/"]').first().waitFor({ timeout: 8000 }).catch(() => {});
    ok('a handover refused on its first turn is still answered', await plog.locator('a[href^="/places/"]').count() > 0);
    ok('a handover: no page errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }
  {
    // His own call's question, put to a chat connected to his agent: answered
    // on the device, and nothing sent down the socket. The free call said its
    // words would stay here (round three, handover #2).
    const { c, p, errs } = await socketPage('/salem/');
    await greet(p);
    await p.waitForFunction(() => !document.getElementById('salem-q')?.disabled, null, { timeout: 4000 }).catch(() => {});
    await p.evaluate(() => window.dispatchEvent(new CustomEvent('wain:salem-ask', { detail: { q: 'قهوة' } })));
    await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ timeout: 10000 }).catch(() => {});
    ok('his call\'s question on a connected chat is answered from the device', await p.locator('[role="log"] a[href^="/places/"]').count() > 0);
    ok('and it is not sent down his agent\'s socket', !(await sentText(p)).includes('قهوة'), JSON.stringify(await sentText(p)));
    ok('his call\'s question: no page errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }
  {
    // His free call's question, pushed to his chat after the visitor had left
    // /salem: the push carries own=1, so the question is answered here and is
    // not sent down his socket. Without the marker the chat read it as a
    // question for his agent (review of 14 November, salem-chat / SalemChat 1034).
    const { c, p, errs } = await socketPage(`/salem/?q=${encodeURIComponent('قهوة')}&own=1`);
    await greet(p);
    await p.locator('[role="log"] a[href^="/places/"]').first().waitFor({ timeout: 10000 }).catch(() => {});
    ok('a free call\'s question pushed to the chat is answered from the device', await p.locator('[role="log"] a[href^="/places/"]').count() > 0);
    ok('and the marked question is not sent down his socket', !(await sentText(p)).includes('قهوة'), JSON.stringify(await sentText(p)));
    ok('the marked question: no page errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }
  {
    // «الثاني» from his free call, after his agent had shown a list: the local
    // answer reads the list the agent wrote to the job, because this chat's own
    // memory holds none of it. Answered from the device, not sent (14 November,
    // the review's secondary regression of the own-question branch).
    const seeded = () => {
      if (sessionStorage.getItem('wain:salem-seeded')) return;
      sessionStorage.setItem('wain:salem-seeded', '1');
      sessionStorage.setItem('wain:job:v1', JSON.stringify({ v: 1, by: 'salem-chat', asked: 'قهوة', shown: ['mubarakiya-tea-houses', 'gulf-road-cafes'], ranked: ['mubarakiya-tea-houses', 'gulf-road-cafes'], picked: null, at: Date.now() }));
    };
    const { c, p, errs } = await socketPage(`/salem/?q=${encodeURIComponent('الثاني')}&own=1`, seeded);
    await greet(p);
    await p.locator('[role="log"] a[href="/places/gulf-road-cafes/"]').first().waitFor({ timeout: 10000 }).catch(() => {});
    ok('«الثاني» after his agent\'s list is answered from that list', await p.locator('[role="log"] a[href="/places/gulf-road-cafes/"]').count() > 0);
    ok('and it is not sent down his socket', !(await sentText(p)).includes('الثاني'), JSON.stringify(await sentText(p)));
    ok('the list follow-up: no page errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }
  {
    // A question handed over from /search, sent to his agent, refused before any
    // answer, and matching nothing here: it is said here, and the job it came
    // with is marked local, so a call opened later is not told it (round three,
    // handover #1-B). A question that matched would write a local job itself, so
    // the miss is what makes this check fail without the fix.
    const { c, p, errs } = await socketPage('/salem/?q=%D8%B2%D8%B2%D8%B2%D9%82%D9%82%D9%82&from=shouq', () => {
      sessionStorage.setItem('wain:job:v1', JSON.stringify({
        v: 1, by: 'shouq-answer', asked: 'زززققق', shown: [], ranked: [], picked: null, at: Date.now(),
      }));
    });
    await greet(p);
    await p.waitForFunction(() => (window.__salemSocket?.sent ?? []).some((d) => d.includes('user_message')), null, { timeout: 4000 }).catch(() => {});
    await refuse(p);
    await p.locator('[role="log"] p', { hasText: 'ما لقيت شي يطابق' }).first().waitFor({ timeout: 10000 }).catch(() => {});
    ok('a /search question refused mid-chat is said from the device', await p.locator('[role="log"] p', { hasText: 'ما لقيت شي يطابق' }).count() >= 1);
    const job = await p.evaluate(() => JSON.parse(sessionStorage.getItem('wain:job:v1') || 'null')).catch(() => null);
    ok('and its job is marked local once the answer is made here', job?.local === true, JSON.stringify(job));
    ok('the job still names the question it came from', job?.asked === 'زززققق', JSON.stringify(job));
    ok('a /search question refused mid-chat: no page errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }
  {
    // A chat kept in this tab from the fallback, and a flag that has run out:
    // the agent is tried, refuses again, and the chat must come back.
    const { c, p, errs } = await socketPage('/salem/', () => {
      sessionStorage.setItem('wain:salem:v1', JSON.stringify({
        messages: [
          { role: 'system', text: 'الخدمة مو متاحة الحين — أجاوبك من دليل وين.' },
          { role: 'user', text: 'أبي أبراج' },
          { role: 'agent', text: 'جرّب أبراج الكويت.' },
          { role: 'place', slug: 'kuwait-towers' },
        ],
        ctx: null,
      }));
      localStorage.setItem('wain:agent-off', String(Date.now() - 16 * 60_000));
    });
    ok('kept chat: the agent is tried once the quarter hour is over', await p.evaluate(() => !!window.__salemSocket));
    await p.evaluate(() => { const s = window.__salemSocket; if (s) { s.readyState = 1; s.emit('open', {}); } }).catch(() => {});
    await refuse(p);
    const plog = p.locator('[role="log"]');
    await plog.getByText('أبي أبراج').first().waitFor({ timeout: 4000 }).catch(() => {});
    ok('kept chat: refused again, the conversation comes back', await plog.getByText('أبي أبراج').count() === 1);
    ok('kept chat: with its card', await plog.locator('a[href^="/places/kuwait-towers"]').count() > 0);
    const kept = await p.evaluate(() => sessionStorage.getItem('wain:salem:v1') ?? '');
    ok('kept chat: and the tab still keeps it', kept.includes('أبي أبراج'), kept.slice(0, 160));
    ok('kept chat: no page errors', errs.length === 0, errs.join(' | '));
    await c.close();
  }
}

console.log('\n── a line that never opens: he answers from وين\'s own search ──');
{
  /* Refused at the door, or no answer from the server in time: the chat used
     to end on «ما قدرنا نوصله — جرّب مرة ثانية» over a locked box, and the
     retry met the same wall (8 October). For a visitor that is the credits
     case again — no agent to talk to, and a search engine already on the page.
     A line that drops mid-chat still offers to start again; the dropped-line
     check above holds that half. */
  const FAKE = () => {
    class FakeSocket {
      constructor() { this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 3; }
      emit(type, evt) {
        for (const fn of this.listeners[type] ?? []) {
          try { fn(evt); } catch (e) { setTimeout(() => { throw e; }); }
        }
      }
    }
    FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
    window.WebSocket = FakeSocket;
  };
  async function lineDies(label, init, drive, waitMs) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
    if (init) await c.addInitScript(init);
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
    if (drive) {
      await p.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
      await p.evaluate(drive).catch(() => {});
    }
    const log = p.locator('[role="log"]');
    await log.getByText('دليل وين').first().waitFor({ timeout: waitMs }).catch(() => {});
    ok(`${label}: the transcript says he answers from the guide, once`, await log.getByText('دليل وين').count() === 1);
    ok(`${label}: no dead-end banner`, await p.locator('p[data-failure]').count() === 0);
    ok(`${label}: no «start again» that would meet the same wall`,
      await p.getByRole('button', { name: 'ابدأ من جديد' }).count() === 0);
    await p.waitForFunction(() => !document.getElementById('salem-q')?.disabled, null, { timeout: 4000 }).catch(() => {});
    await p.locator('#salem-q').fill('قهوة').catch(() => {});
    await p.locator('#salem-q').press('Enter').catch(() => {});
    await log.locator('a[href^="/places/"]').first().waitFor({ timeout: 8000 }).catch(() => {});
    ok(`${label}: a question gets places`, await log.locator('a[href^="/places/"]').count() > 0);
    ok(`${label}: the device remembers, so the next page does not wait on the line again`,
      await p.evaluate(() => Number(localStorage.getItem('wain:salem-off')) > 0).catch(() => false));
    ok(`${label}: no page errors`, errs.length === 0, errs.join(' | '));
    await c.close();
  }
  await lineDies('refused at the door', FAKE, () => {
    const s = window.__salemSocket;
    s.emit('error', {});
    s.readyState = 3;
    s.emit('close', { code: 1006, reason: '' });
  }, 4000);
  // Opened, and then nothing: the connect timer is 12 seconds.
  await lineDies('no answer from the server in time', FAKE, () => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
  }, 16000);
  // And the real thing: this sandbox's gateway refuses api.elevenlabs.io, so
  // the browser's own failure events are what reach the chat here.
  await lineDies('the real line, refused by this sandbox', null, null, 16000);
}

console.log('\n── his tools answer from the live rows, not the snapshot they started with ──');
{
  // The socket opens once, at mount, and its tool handlers used to keep that
  // first render's places — the build-time snapshot — after usePlaces swapped
  // in the server's rows. So a place renamed in the admin was named the old
  // way to the agent while the card under it said the new one. The live rows
  // are a rename here, answered by the page's own back end.
  const rows = JSON.parse(readFileSync(new URL('../out/data/places.json', import.meta.url), 'utf8'));
  const renamed = rows.map((r) => (r.slug === 'kuwait-towers' ? { ...r, name_ar: 'أبراج الكويت الجديدة' } : r));
  const lctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await lctx.route('**/api/wain.php*', (route) =>
    new URL(route.request().url()).searchParams.get('a') === 'places'
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, places: renamed }) })
      : route.fulfill({ status: 404, body: '' }));
  await lctx.addInitScript(() => {
    class FakeSocket {
      constructor() { this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 3; }
      emit(type, evt) { for (const fn of this.listeners[type] ?? []) fn(evt); }
    }
    FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
    window.WebSocket = FakeSocket;
  });
  const lp = await lctx.newPage();
  await lp.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await lp.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
  await lp.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
    s.emit('message', { data: JSON.stringify({
      type: 'client_tool_call',
      client_tool_call: { tool_call_id: 'live1', tool_name: 'open_place', parameters: { slug: 'kuwait-towers' } },
    }) });
  }).catch(() => {});
  const reply = await lp.waitForFunction(() => {
    const m = (window.__salemSocket?.sent ?? []).map((d) => JSON.parse(d)).find((x) => x.tool_call_id === 'live1');
    return m ? m.result : null;
  }, null, { timeout: 6000 }).then((h) => h.jsonValue(), () => '');
  ok('open_place tells the agent the name the server has now', String(reply).includes('الجديدة'), String(reply).slice(0, 120));
  await lctx.close();
}

console.log('\n── a search of his that finds nothing quotes it inside its line ──');
{
  // The line under a `show_places` that found nothing quotes the query, and a
  // query can be a pasted link with no place to break: the bubbles above it
  // ran 186px off a 320 screen that way (15 October). Only his agent reaches
  // this line, so only this suite can.
  const nctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await nctx.addInitScript(() => {
    class FakeSocket {
      constructor() { this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 3; }
      emit(type, evt) { for (const fn of this.listeners[type] ?? []) fn(evt); }
    }
    FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
    window.WebSocket = FakeSocket;
  });
  const np = await nctx.newPage();
  await np.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await np.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
  // 60 characters with no place to break, that match no place: a link with a
  // word in it can match one (a maps link drew ميس الغانم's card here).
  const link = 'zqxj'.repeat(15);
  await np.evaluate((q) => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
    s.emit('message', { data: JSON.stringify({
      type: 'client_tool_call',
      client_tool_call: { tool_call_id: 'none1', tool_name: 'show_places', parameters: { query: q } },
    }) });
  }, link).catch(() => {});
  const line = np.locator('[role="log"] p', { hasText: 'ما لقينا شي لـ' }).last();
  await line.waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
  const m = await line.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()];
    return {
      w: innerWidth, own: el.scrollWidth, ownClient: el.clientWidth,
      left: Math.round(Math.min(...rects.map((r) => r.left))), right: Math.round(Math.max(...rects.map((r) => r.right))),
    };
  }).catch(() => null);
  ok('320: the «nothing found» line quotes a long unbroken query inside the screen', !!m && m.left >= 0 && m.right <= m.w && m.own <= m.ownClient, JSON.stringify(m));
  await nctx.close();
}

console.log('\n── the job from the agent before is told to his line when it opens (14 October) ──');
for (const [by, expected] of [['shouq-call', true], ['salem-chat', false]]) {
  const jctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await jctx.addInitScript((who) => {
    if (!sessionStorage.getItem('__seeded')) {
      sessionStorage.setItem('__seeded', '1');
      sessionStorage.setItem('wain:job:v1', JSON.stringify({ v: 1, by: who, asked: 'قهوة هادية',
        shown: ['mubarakiya-tea-houses'], ranked: ['mubarakiya-tea-houses'], picked: null, at: Date.now() }));
    }
    class FakeSocket {
      constructor() { this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 3; }
      emit(type, evt) { for (const fn of this.listeners[type] ?? []) fn(evt); }
    }
    FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
    window.WebSocket = FakeSocket;
  }, by);
  const jp = await jctx.newPage();
  await jp.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await jp.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
  await jp.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
  }).catch(() => {});
  await jp.waitForTimeout(300);
  // Each absence below needs a line that opened: with no socket the reads
  // fall back to [] and «nothing was told» passes on its own.
  const opened = await jp.evaluate(() => (window.__salemSocket?.sent ?? []).map((d) => JSON.parse(d))
    .some((m) => m.type === 'conversation_initiation_client_data')).catch(() => false);
  ok(`control (${by}): his line opened and sent its start`, opened);
  const told = await jp.evaluate(() => (window.__salemSocket?.sent ?? []).map((d) => JSON.parse(d))
    .filter((m) => m.type === 'contextual_update').map((m) => m.text)).catch(() => []);
  if (expected) {
    ok('her job is told to his agent once his line is open', told.length === 1, JSON.stringify(told));
    ok('naming her call and what was asked', /شوق/.test(told[0] ?? '') && /قهوة هادية/.test(told[0] ?? ''), told[0] ?? '');
  } else {
    ok('his own last job is not handed back to him', told.length === 0, JSON.stringify(told));
  }
  await jctx.close();
}

/* ——— Each part below opens one fake line per visitor, the way the sections above do. ——— */
const LIVE_SOCKET = () => {
  class FakeSocket {
    constructor() { this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    send(data) { this.sent.push(data); }
    close() { this.readyState = 3; }
    emit(type, evt) {
      for (const fn of this.listeners[type] ?? []) {
        try { fn(evt); } catch (e) { setTimeout(() => { throw e; }); }
      }
    }
  }
  FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
  window.WebSocket = FakeSocket;
};
const emitMessage = (p, obj) => p.evaluate((o) => window.__salemSocket.emit('message', { data: JSON.stringify(o) }), obj);
const agentSays = (p, text) => emitMessage(p, { type: 'agent_response', agent_response_event: { agent_response: text } });
const toolCall = (p, id, name, parameters) => emitMessage(p, { type: 'client_tool_call', client_tool_call: { tool_call_id: id, tool_name: name, parameters } });
const visitorTypes = async (p, text) => { await p.locator('#salem-q').fill(text); await p.locator('#salem-q').press('Enter'); };
/** Where the last match of `sel` sits against the transcript's own box. */
const inLog = (p, sel) => p.evaluate((s) => {
  const log = document.querySelector('[role="log"]')?.getBoundingClientRect();
  const el = [...document.querySelectorAll(s)].at(-1)?.getBoundingClientRect();
  if (!log || !el) return null;
  return {
    top: Math.round(el.top), bottom: Math.round(el.bottom), logTop: Math.round(log.top), logBottom: Math.round(log.bottom),
    whole: el.top >= log.top - 1 && el.bottom <= log.bottom + 1,
  };
}, sel).catch(() => null);
/** One visitor on /salem with a line that has opened and, unless told, greeted. */
async function liveChat(width, height, { greeting = true } = {}) {
  const c = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await c.addInitScript(LIVE_SOCKET);
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
  await p.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
  });
  if (greeting) await agentSays(p, 'هلا والله! شنو تبي اليوم؟');
  await p.waitForFunction(() => !document.getElementById('salem-q')?.disabled, null, { timeout: 4000 }).catch(() => {});
  return { c, p, errs };
}

await section('his sentence after the cards is on screen, and so are the dots while he works', async () => {
  for (const [w, h] of [[390, 844], [320, 568]]) {
    for (const lineFirst of [false, true]) {
      const tag = `${w}×${h}, ${lineFirst ? 'a line, then the tool' : 'the tool first'}`;
      const { c, p, errs } = await liveChat(w, h);
      await visitorTypes(p, 'أبي أبراج');
      if (lineFirst) await agentSays(p, 'أبشر، عندي أبراج الكويت.');
      await toolCall(p, `t-${w}-${lineFirst ? 1 : 0}`, 'show_places', { query: 'أبراج' });
      await p.waitForSelector('a[href="/places/kuwait-towers/"]', { timeout: 8000 }).catch(() => {});
      await p.waitForTimeout(1200);
      const dots = await inLog(p, '[data-typing]');
      ok(`${tag}: the dots are whole on screen while the tool is pending`, !!dots?.whole, JSON.stringify(dots));
      await agentSays(p, 'هذي أبراج الكويت قدامك، تبي أرسلها للربع؟');
      await p.waitForSelector('p:has-text("تبي أرسلها للربع")', { timeout: 4000 }).catch(() => {});
      await p.waitForTimeout(1200);
      const closing = await inLog(p, '[role="log"] div[data-line].justify-start > p');
      ok(`${tag}: his closing sentence is whole on screen`, !!closing?.whole, JSON.stringify(closing));
      ok(`${tag}: no page errors`, errs.length === 0, errs.join(' | '));
      await c.close();
    }
  }
});

await section('a line that ends shows its failure and «ابدأ من جديد» on screen', async () => {
  for (const [w, h] of [[390, 844], [320, 568]]) {
    for (const [code, afterCards] of [[1011, false], [1000, true]]) {
      const tag = `${w}×${h}, closed ${code}${afterCards ? ' after a places reply' : ' after eight exchanges'}`;
      const { c, p, errs } = await liveChat(w, h);
      if (afterCards) {
        await visitorTypes(p, 'أبي أبراج');
        await toolCall(p, `t-end-${w}`, 'show_places', { query: 'أبراج' });
        await p.waitForSelector('a[href="/places/kuwait-towers/"]', { timeout: 8000 }).catch(() => {});
        await agentSays(p, 'هذي أبراج الكويت قدامك.');
      } else {
        for (let i = 1; i <= 8; i++) {
          await visitorTypes(p, `سؤال ${i}`);
          await agentSays(p, `جواب ${i}: مقاهي المباركية في مدينة الكويت، وأحلى وقت لها عقب المغرب.`);
          await p.waitForTimeout(150);
        }
      }
      await p.waitForTimeout(600);
      await p.evaluate((n) => { const s = window.__salemSocket; s.readyState = 3; s.emit('close', { code: n, reason: '' }); }, code);
      await p.waitForSelector('[role="log"] button:has-text("ابدأ من جديد")', { timeout: 4000 }).catch(() => {});
      await p.waitForTimeout(1200);
      const restart = await inLog(p, '[role="log"] button');
      ok(`${tag}: «ابدأ من جديد» is whole on screen`, !!restart?.whole, JSON.stringify(restart));
      if (code === 1011) {
        const failure = await inLog(p, '[data-failure]');
        ok(`${tag}: the failure line is whole on screen`, !!failure?.whole, JSON.stringify(failure));
      }
      ok(`${tag}: no page errors`, errs.length === 0, errs.join(' | '));
      await c.close();
    }
  }
});

await section('a new conversation: its divider and his greeting are on screen', async () => {
  const { c, p, errs } = await liveChat(390, 844);
  await visitorTypes(p, 'أبي قهوة هادية');
  await agentSays(p, 'أبشر، عندي مقاهي هادية.');
  await toolCall(p, 'c-new', 'show_places', { query: 'قهوة' });
  await p.waitForSelector('a[href^="/places/"]', { timeout: 8000 }).catch(() => {});
  await agentSays(p, 'هذي قدامك، تبي غيرها؟');
  await p.waitForTimeout(800);
  // The visitor is at the end when the line drops, and presses «ابدأ من جديد».
  await p.evaluate(() => {
    window.__firstSocket = window.__salemSocket;
    const s = window.__salemSocket;
    s.readyState = 3;
    s.emit('close', { code: 1000, reason: '' });
  });
  await p.evaluate(() => { const log = document.querySelector('[role="log"]'); log.scrollTop = log.scrollHeight; });
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'ابدأ من جديد' }).click();
  await p.waitForFunction(() => window.__salemSocket !== window.__firstSocket, null, { timeout: 4000 }).catch(() => {});
  await p.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
    s.emit('message', { data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: 'هلا والله! أنا سالم من «وين». وش تبي اليوم؟' } }) });
  });
  await p.waitForTimeout(1200);
  const divider = await inLog(p, '[role="log"] p[data-system]');
  const greeting = await inLog(p, '[role="log"] div[data-line].justify-start > p');
  ok('the divider of the new conversation is whole on screen', !!divider?.whole, JSON.stringify(divider));
  ok('and his greeting under it is whole on screen', !!greeting?.whole, JSON.stringify(greeting));
  ok('no page errors', errs.length === 0, errs.join(' | '));
  await c.close();
});

await section('a message typed before his greeting waits for it', async () => {
  const { c, p, errs } = await liveChat(390, 844, { greeting: false });
  await p.locator('#salem-q').fill('قهوة');
  // Checked with the draft still in the box: after Enter an empty draft already
  // disables the button, and that would pass whatever the page does.
  ok('the send button waits for the greeting too', await p.getByRole('button', { name: 'إرسال' }).isDisabled());
  await p.locator('#salem-q').press('Enter');
  await p.waitForTimeout(400);
  const early = await p.evaluate(() => (window.__salemSocket?.sent ?? []).filter((d) => d.includes('user_message')).length);
  ok('before his greeting nothing is sent', early === 0, `${early} sent`);
  ok('and the draft stays in the box', (await p.locator('#salem-q').inputValue()) === 'قهوة');
  await agentSays(p, 'هلا والله! أنا سالم من «وين». وش تبي اليوم؟');
  await p.waitForTimeout(400);
  ok('the send button is free once he has greeted', await p.getByRole('button', { name: 'إرسال' }).isEnabled());
  await p.locator('#salem-q').press('Enter');
  await p.waitForTimeout(400);
  const sent = await p.evaluate(() => (window.__salemSocket?.sent ?? []).map((d) => JSON.parse(d)).filter((m) => m.type === 'user_message').map((m) => m.text));
  // The test presses Enter again itself, once he has greeted: the draft goes
  // then, and not before (the lines above).
  ok('pressed again after his greeting, the draft goes', sent.length === 1 && sent[0] === 'قهوة', JSON.stringify(sent));
  const after = await p.evaluate(() => {
    const bubbles = [...document.querySelectorAll('[role="log"] p')];
    const greet = bubbles.find((b) => b.textContent.includes('أنا سالم'));
    const mine = bubbles.find((b) => b.textContent === 'قهوة' && b.closest('.justify-end'));
    return !!greet && !!mine && (greet.compareDocumentPosition(mine) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  ok('and its bubble comes after the greeting, not under it', after);
  ok('no page errors', errs.length === 0, errs.join(' | '));
  await c.close();
});

await section('a keyboard restart keeps the keyboard focus in the box', async () => {
  const { c, p, errs } = await liveChat(390, 844);
  await p.evaluate(() => { const s = window.__salemSocket; window.__firstSocket = s; s.readyState = 3; s.emit('close', { code: 1011, reason: '' }); });
  const restart = p.getByRole('button', { name: 'ابدأ من جديد' });
  await restart.waitFor({ timeout: 4000 }).catch(() => {});
  await restart.focus({ timeout: 2000 }).catch(() => {});
  ok('control: the restart button has keyboard focus', await restart.evaluate((el) => el.matches(':focus-visible')).catch(() => false));
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => window.__salemSocket !== window.__firstSocket, null, { timeout: 4000 }).catch(() => {});
  await p.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
  });
  await p.waitForTimeout(400);
  const focused = await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
  ok('after the new line opens, the keyboard is still in the box', focused === 'salem-q', String(focused));
  ok('no page errors', errs.length === 0, errs.join(' | '));
  await c.close();
});

await section('a greeting that never comes is given up on after the wait, and says so', async () => {
  // The line opens and never greets. The dots stay for the wait, then the chat
  // says what a reply that never came says, and the box is free again. The
  // page clock is driven so the 45-second wait need not be sat through.
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await c.addInitScript(LIVE_SOCKET);
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install();
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
  await p.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
  });
  await p.waitForTimeout(300);
  ok('control: while the greeting is awaited, the dots are up', await p.locator('[data-typing]').count() === 1);
  await p.clock.fastForward(40_000);
  await p.waitForTimeout(200);
  ok('before the wait is over, the dots are still up', await p.locator('[data-typing]').count() === 1);
  await p.clock.fastForward(6_000);
  await p.waitForTimeout(300);
  ok('after it, the dots go', await p.locator('[data-typing]').count() === 0);
  ok('and the chat says a reply did not come, in its own words', await p.locator('[role="log"] p', { hasText: 'ما وصلنا رد' }).count() === 1);
  await p.locator('#salem-q').fill('قهوة').catch(() => {});
  ok('the box takes a message again', await p.getByRole('button', { name: 'إرسال' }).isEnabled({ timeout: 2000 }).catch(() => false));
  ok('no page errors', errs.length === 0, errs.join(' | '));
  await c.close();
});

await section('a visit clears what an earlier one left in this device, once it is stale', async () => {
  /**
   * A refusal stamp is good for a quarter hour, and a job for half an hour
   * (lib/agent-health.ts, lib/agent-job.ts). Both used to stay in storage for
   * ever, and were read only by the next agent or the next availability check —
   * a visitor who only browses kept them (14 October's handover sweep, #4 and
   * #5). Swept on every page load, from the root layout, so this runs on a page
   * that is neither his chat nor her call.
   */
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await c.addInitScript(() => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    const ago = (minutes) => String(Date.now() - minutes * 60_000);
    localStorage.setItem('wain:agent-off', ago(16));
    localStorage.setItem('wain:salem-off', ago(1));
    sessionStorage.setItem('wain:job:v1', JSON.stringify({ v: 1, by: 'shouq-call', asked: 'قهوة', shown: ['mubarakiya-tea-houses'], ranked: ['mubarakiya-tea-houses'], picked: null, at: Date.now() - 31 * 60_000 }));
  });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${B}/explore/`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(300);
  ok('a refusal from sixteen minutes ago is forgotten', await p.evaluate(() => localStorage.getItem('wain:agent-off') === null));
  ok('control: a refusal from a minute ago is kept', await p.evaluate(() => localStorage.getItem('wain:salem-off') !== null));
  ok('a job from thirty-one minutes ago is removed from the tab', await p.evaluate(() => sessionStorage.getItem('wain:job:v1') === null));
  ok('no page errors', errs.length === 0, errs.join(' | '));
  await c.close();
});

await section('a typed reply is not read aloud into a call that is on the line', async () => {
  /**
   * «اقرا لي الردود» is on, and his reply arrives while the caller has tapped
   * his call: the device voice read it over the caller and into the open
   * microphone. /search has always held its voice for a live call
   * (callListening, wain-ai-bus); his chat did not (14 October's handover
   * sweep, R14). The reply stays on the page, read by nobody.
   */
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await c.addInitScript(() => {
    localStorage.setItem('wain-salem-read', '1');
    window.__said = [];
    // The bus's phase, as the call publishes it (wain-ai-bus.ts PHASE).
    window.__phases = [];
    window.addEventListener('wain-ai:phase', (e) => window.__phases.push(e.detail));
    // Headless Chromium has no capture device: the call's microphone probe
    // rejects within milliseconds and the call is in its error phase before
    // the reply arrives, so the test would ask about a call that is not on the
    // line. A granted probe keeps it ringing for the length of this test (its
    // dial timeout is 20 s).
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [] });
    class Utt { constructor(t) { this.text = t; } }
    window.SpeechSynthesisUtterance = Utt;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      speak(u) { window.__said.push(u.text); setTimeout(() => u.onend?.(), 10); },
      cancel() {}, getVoices() { return [{ lang: 'ar-KW', name: 'stub' }]; } } });
    // His chat's socket is the one that is recorded and answered; the call's
    // own widget socket is accepted and left silent.
    class Socket {
      constructor(url) {
        this.readyState = 0; this.listeners = {};
        if (String(url).includes('agent_test_salem')) window.__salemSocket = this;
      }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send() {}
      close() { this.readyState = 3; }
      emit(type, evt) {
        for (const fn of this.listeners[type] ?? []) {
          try { fn(evt); } catch (e) { setTimeout(() => { throw e; }); }
        }
      }
    }
    Socket.CONNECTING = 0; Socket.OPEN = 1; Socket.CLOSING = 2; Socket.CLOSED = 3;
    window.WebSocket = Socket;
  });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
  await p.evaluate(() => {
    const s = window.__salemSocket;
    s.readyState = 1;
    s.emit('open', {});
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata', conversation_initiation_metadata_event: { conversation_id: 'c_test', agent_output_audio_format: 'pcm_16000', user_input_audio_format: 'pcm_16000' } }) });
  });
  const reply = (text) => p.evaluate((t) => window.__salemSocket.emit('message', { data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: t } }) }), text);
  await reply('ردّ قبل المكالمة');
  await p.waitForTimeout(300);
  ok('control: with no call, his reply is read aloud', await p.evaluate(() => window.__said.some((t) => t.includes('ردّ قبل المكالمة'))));
  // The launcher must not blink off between the tap and the call ringing. The
  // tap shows it open at once (ShouqCallButton sets ringing before the call
  // exists); the call's own mount used to report idle first, closing it for the
  // gap until the call's ringing arrived. Recorded from before the tap, so a
  // reset that lands in the wait cannot hide behind a true that was seen first.
  await p.evaluate(() => {
    window.__expanded = [];
    const read = () => { const b = [...document.querySelectorAll('button')].find((x) => (x.textContent ?? '').includes('كلّم سالم')); return b ? b.getAttribute('aria-expanded') : null; };
    window.__expanded.push(read());
    new MutationObserver(() => window.__expanded.push(read())).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
  });
  await p.getByRole('button', { name: 'كلّم سالم' }).click({ timeout: 4000 }).catch(() => {});
  // Wait for the launcher to say the call is open. Its aria-expanded follows the
  // phase the call publishes (publishPhase, which is what callListening reads),
  // and that publish is an effect after the sheet is drawn: a reply sent the
  // moment the sheet appears can land before the phase is known to the bus. The
  // call's own chunk is fetched on the tap, so the bound is generous (the dial
  // itself allows 20 s). The no-blink check below is what catches a reset.
  await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => (b.textContent ?? '').includes('كلّم سالم') && b.getAttribute('aria-expanded') === 'true'), null, { timeout: 15000 }).catch(() => {});
  const opened = await p.evaluate(() => [...document.querySelectorAll('button')].some((b) => (b.textContent ?? '').includes('كلّم سالم') && b.getAttribute('aria-expanded') === 'true'));
  ok('control: his call is on the sheet, and the bus has its phase', (await p.locator('#wain-ai-panel').count()) === 1 && opened);
  await p.waitForFunction(() => ['ringing', 'live'].includes(window.__phases.at(-1)), null, { timeout: 15000 }).catch(() => {});
  const onLine = await p.evaluate(() => window.__phases.at(-1) ?? null);
  ok('control: his call is on the line (the bus says ringing or live)', onLine === 'ringing' || onLine === 'live', String(onLine));
  const seen = await p.evaluate(() => window.__expanded.filter((v) => v !== null));
  const firstOpen = seen.indexOf('true');
  ok('the launcher stays open from the tap to the call ringing: it does not blink off',
    firstOpen >= 0 && !seen.slice(firstOpen).includes('false'), JSON.stringify(seen));
  await reply('ردّ أثناء المكالمة');
  await p.waitForTimeout(300);
  ok('a reply that comes while the call is on the line is not read into it', !(await p.evaluate(() => window.__said.some((t) => t.includes('ردّ أثناء المكالمة')))), JSON.stringify(await p.evaluate(() => window.__said)));
  ok('…but it is on the page', (await p.locator('[role="log"]').getByText('ردّ أثناء المكالمة').count()) > 0);
  ok('no page errors', errs.length === 0, errs.join(' | '));
  await c.close();
});

await section('/callcenter keeps his line across a tab switch (C1)', async () => {
  /**
   * The tabs rendered only the chosen panel, so leaving his tab unmounted his
   * chat: its socket closed, and each return opened a new conversation with a
   * new greeting — three tab openings, three sessions — and the visitor's
   * question, his answer and the half-typed message were gone (2 December's
   * scan, C1). His chat now opens on the first choice of his tab and stays.
   * Read aloud is on here, so the switch is also where a reply that arrives
   * behind شوق's tab is checked: it is kept, and not spoken over her tab.
   */
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' });
  await c.addInitScript(() => {
    localStorage.setItem('wain-salem-read', '1');
    window.__said = [];
    class Utt { constructor(t) { this.text = t; } }
    window.SpeechSynthesisUtterance = Utt;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      speak(u) { window.__said.push(u.text); setTimeout(() => u.onend?.(), 10); },
      cancel() {}, getVoices() { return [{ lang: 'ar-KW', name: 'stub' }]; } } });
    // Every line his chat opens, and whether the page closed it. Each opens on
    // its own, as a real one would, so a second line starts a second
    // conversation and is counted as one.
    window.__lines = [];
    class Socket {
      constructor(url) {
        this.url = String(url); this.readyState = 0; this.sent = []; this.listeners = {}; this.closedByPage = false;
        if (this.url.includes('agent_test_salem')) {
          window.__lines.push(this); window.__salemSocket = this;
          setTimeout(() => { if (this.readyState === 0) { this.readyState = 1; this.emit('open', {}); } }, 0);
        }
      }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(d) { this.sent.push(d); }
      close() { if (this.readyState !== 3) this.closedByPage = true; this.readyState = 3; }
      emit(type, evt) {
        for (const fn of this.listeners[type] ?? []) {
          try { fn(evt); } catch (e) { setTimeout(() => { throw e; }); }
        }
      }
    }
    Socket.CONNECTING = 0; Socket.OPEN = 1; Socket.CLOSING = 2; Socket.CLOSED = 3;
    window.WebSocket = Socket;
  });
  const p = await c.newPage();
  p.setDefaultTimeout(10_000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${B}/callcenter/`, { waitUntil: 'networkidle' });
  ok('a visitor who never opens his tab opens no line', await p.evaluate(() => window.__lines.length === 0));
  const choose = async (name) => {
    await p.getByRole('tab', { name, exact: true }).click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(200);
  };
  await choose('سالم');
  await p.waitForFunction(() => window.__salemSocket?.readyState === 1, null, { timeout: 6000 }).catch(() => {});
  await p.evaluate(() => {
    const s = window.__salemSocket;
    if (!s) return;
    s.emit('message', { data: JSON.stringify({ type: 'conversation_initiation_metadata' }) });
    s.emit('message', { data: JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: 'هلا والله! شنو تبي اليوم؟' } }) });
  }).catch(() => {});
  await p.waitForFunction(() => !document.getElementById('salem-q')?.disabled, null, { timeout: 4000 }).catch(() => {});
  await p.locator('#salem-q').fill('قهوة').catch(() => {});
  await p.locator('#salem-q').press('Enter').catch(() => {});
  await p.evaluate(() => window.__salemSocket?.emit('message', { data: JSON.stringify({
    type: 'agent_response', agent_response_event: { agent_response: 'أبشر، مقاهي المباركية.' } }) })).catch(() => {});
  await p.locator('[role="log"] p', { hasText: 'مقاهي المباركية' }).first().waitFor({ timeout: 4000 }).catch(() => {});
  ok('control: with his tab shown, his reply is read aloud', await p.evaluate(() => window.__said.some((t) => t.includes('مقاهي المباركية'))).catch(() => false));
  await p.locator('#salem-q').fill('وين أحس').catch(() => {});
  for (let i = 0; i < 2; i++) {
    await choose('شوق');
    await choose('سالم');
  }
  const lines = await p.evaluate(() => window.__lines.map((s) => ({
    closed: s.closedByPage,
    starts: s.sent.filter((d) => String(d).includes('conversation_initiation_client_data')).length,
  }))).catch(() => []);
  ok('two switches later, his chat has opened one line', lines.length === 1, JSON.stringify(lines));
  ok('…which the page has not closed', lines.length > 0 && lines.every((l) => !l.closed), JSON.stringify(lines));
  ok('…and one conversation was started on it', lines.reduce((n, l) => n + l.starts, 0) === 1, JSON.stringify(lines));
  const log = p.locator('[role="log"]');
  ok('the question and his answer are still there',
    (await log.locator('p', { hasText: /^قهوة$/ }).count()) === 1 && (await log.getByText('أبشر، مقاهي المباركية.').count()) === 1);
  ok('the half-typed message is still in the box', (await p.locator('#salem-q').inputValue().catch(() => null)) === 'وين أحس');

  /* And a reply that comes behind her tab is where a reply is read from when
     his tab comes back: at its start, at the top of the transcript. Hidden,
     the transcript has no size, so the page's own follow did nothing; shown
     again it stood where the question had left it, the reply starting at the
     transcript's foot (the review of 2 December). So the transcript is made
     taller than its box first, and the reply is long. */
  await p.evaluate(() => window.__salemSocket?.emit('message', { data: JSON.stringify({
    type: 'agent_response', agent_response_event: { agent_response: `تفاصيل: ${'كلام يطوّل الردّ '.repeat(40)}` } }) })).catch(() => {});
  await p.waitForTimeout(300);
  await p.locator('#salem-q').press('Enter').catch(() => {});
  await log.locator('p', { hasText: /^وين أحس$/ }).first().waitFor({ timeout: 4000 }).catch(() => {});
  await p.waitForTimeout(900);
  await choose('شوق');
  const behind = `ردّ وراء التبويب. ${'وهذا كلام طويل يملأ السطور '.repeat(25)}`;
  await p.evaluate((text) => window.__salemSocket?.emit('message', { data: JSON.stringify({
    type: 'agent_response', agent_response_event: { agent_response: text } }) }), behind).catch(() => {});
  await p.waitForTimeout(400);
  ok('a reply that comes while شوق\'s tab is shown is not read aloud over it',
    !(await p.evaluate(() => window.__said.some((t) => t.includes('ردّ وراء التبويب'))).catch(() => true)));
  await choose('سالم');
  ok('…and it is in his chat when his tab comes back', (await log.getByText('ردّ وراء التبويب').count()) === 1);
  await p.waitForTimeout(1200);
  const where = await p.evaluate(() => {
    const el = document.querySelector('[role="log"]');
    const reply = [...el.querySelectorAll('p')].find((x) => x.textContent.startsWith('ردّ وراء التبويب'));
    if (!reply) return null;
    const l = el.getBoundingClientRect(), r = reply.getBoundingClientRect();
    return { log: [Math.round(l.top), Math.round(l.bottom)], reply: [Math.round(r.top), Math.round(r.bottom)], tall: el.scrollHeight > el.clientHeight };
  }).catch(() => null);
  ok('control: the transcript is taller than its box', !!where?.tall, JSON.stringify(where));
  ok('…and the reply is read from its start: at the top of the transcript, on screen',
    !!where && where.reply[0] >= where.log[0] - 1 && where.reply[0] <= where.log[0] + 60, JSON.stringify(where));
  ok('no page errors', errs.length === 0, errs.join(' | '));
  await c.close();
});

await section('the help module in the agent build: words, buttons, «قصدك:»', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-KW' });
  await ctx.addInitScript(() => {
    class FakeSocket {
      constructor(url) { this.url = url; this.readyState = 0; this.sent = []; this.listeners = {}; window.__salemSocket = this; }
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 3; }
      emit(type, evt) { for (const fn of this.listeners[type] ?? []) fn(evt); }
    }
    FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
    window.WebSocket = FakeSocket;
  });
  const p = await ctx.newPage();
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => !!window.__salemSocket, null, { timeout: 6000 }).catch(() => {});
  const emit = (d) => p.evaluate((d) => window.__salemSocket.emit('message', { data: JSON.stringify(d) }), d).catch(() => {});
  await p.evaluate(() => { const s = window.__salemSocket; s.readyState = 1; s.emit('open', {}); }).catch(() => {});
  await emit({ type: 'conversation_initiation_metadata' });
  await emit({ type: 'agent_response', agent_response_event: { agent_response: 'هلا والله!' } });
  await p.getByRole('button', { name: 'قهوة هادية', exact: true }).waitFor({ timeout: 5000 }).catch(() => {});
  await p.locator('#salem-q').fill('ابي قهوة').catch(() => {});
  await p.locator('#salem-q').press('Enter').catch(() => {});
  await emit({ type: 'client_tool_call', client_tool_call: { tool_call_id: 't1', tool_name: 'show_places', parameters: { query: 'قهوة' } } });
  await p.locator('[data-typing]', { hasText: 'يدوّر عن «قهوة»…' }).waitFor({ timeout: 3000 }).catch(() => {});
  ok('after show_places «قهوة», his bubble says «يدوّر عن «قهوة»…»', await p.locator('[data-typing]', { hasText: 'يدوّر عن «قهوة»…' }).isVisible().catch(() => false));
  const chips = await p.locator('[data-followups] button').allTextContents();
  await emit({ type: 'agent_response', agent_response_event: { agent_response: 'جرّب هذي.' } });
  await p.locator('[data-followups] button').first().waitFor({ timeout: 3000 }).catch(() => {});
  const after = await p.locator('[data-followups] button').allTextContents();
  ok('and a row of buttons comes with the cards', (chips.length || after.length) > 0, after.join('، '));
  const sentBefore = await p.evaluate(() => window.__salemSocket.sent.length).catch(() => 0);
  await p.locator('[data-followups] button').first().click({ timeout: 2000 }).catch(() => {});
  await p.waitForTimeout(300);
  const sent = await p.evaluate((n) => window.__salemSocket.sent.slice(n).map((x) => JSON.parse(x)), sentBefore).catch(() => []);
  ok('a tap sends exactly one user_message, its label', sent.length === 1 && sent[0].type === 'user_message' && sent[0].text === after[0], JSON.stringify(sent));
  await ctx.close();
});

await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nكل شي تمام');
console.log(`${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
