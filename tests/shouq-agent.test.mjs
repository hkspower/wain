import { chromium } from 'playwright';
import { existsSync } from 'node:fs';

/**
 * Agent mode — the path that runs once NEXT_PUBLIC_ELEVENLABS_AGENT_ID is set
 * (شوق's own agent). سالم has his own agent, NEXT_PUBLIC_ELEVENLABS_SALEM_AGENT_ID,
 * and the last section below checks that his call reaches it and hers never does.
 *
 * The ElevenLabs widget itself cannot run here: the agent id is fake and unpkg
 * is unreachable from this box. So the widget bundle is stubbed with a script
 * that defines the custom element and fires the same config event the real one
 * does. That exercises everything on wain's side of the contract — the mode
 * switch, the pinned URL, the element and its agent-id, and the two client
 * tools the agent drives the interface with — without pretending the third
 * party ran.
 *
 * THE STUB MUST BEHAVE LIKE THE WIDGET, NOT LIKE A CONVENIENCE. It used to
 * fire `elevenlabs-convai:call` from connectedCallback — at MOUNT — because
 * that was the quickest way to hand the page a config object. The real widget
 * (read out of the published 0.18.1 bundle) dispatches it from `startSession`,
 * after the visitor has pressed its own «بدء مكالمة» and cleared its terms
 * gate. So the stub made «mounted» and «call started» the same instant, the
 * page treated them as the same instant, and a caller who obeyed «متصل» spoke
 * to a widget that was not listening and got no word back. The suite pinned
 * that bug in place. The stub now renders an open-shadow Start button and
 * stays silent until it is clicked.
 *
 * And a call event is not the line opening. The real widget dispatches the
 * event and only then asks the SDK for a session; the SDK hands the page the
 * conversation (onConversationCreated) and says the line is open (onConnect)
 * once the server has answered — two callbacks the widget leaves to the page.
 * The stub called neither, so the sheet's «متصل» at the call event was the
 * only «متصل» this suite could see, and it pinned that one too. It calls both
 * now, after the event; a refusal for credits is a line that never opens, so
 * that path calls neither; and a test can hold the line closed (`__holdLine`)
 * and open it itself (`__openLine`). `__noConfig` is the real widget whose
 * config request failed: an open root with nothing drawn in it.
 */
const B = process.env.WAIN_URL || 'http://localhost:4190';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck, makeSection } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
// Every part of this file runs inside one: a step that throws is a red in
// its own part, and the parts after it still run (harness/check.mjs).
const section = makeSection(ok);


/* The widget is served from this origin with an SRI integrity on its tag
   (vendor-widget.mjs), and a stub's bytes can never match it — the browser
   would refuse the stub and every section here would test a refusal. So a
   stub context records the integrity the page asked for instead of applying
   it; the REAL bytes are checked against it in test:widget-csp and by
   audit:shouq-call. */
const RECORD_INTEGRITY = () => {
  Object.defineProperty(HTMLScriptElement.prototype, 'integrity', {
    configurable: true,
    get() { return ''; },
    set(v) { window.__widgetIntegrity = v; },
  });
};
const WIDGET = '**/_next/static/media/convai-*';

/** One browser context wired the way a phone with the widget would be.
 *  `micError` is the DOMException name getUserMedia should reject with, or
 *  null for a working microphone. */
async function makeCtx(micError, seen, { userAgent = null } = {}) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW', ...(userAgent ? { userAgent } : {}) });
  await c.addInitScript(RECORD_INTEGRITY);
  await c.route(WIDGET, async (route) => {
    seen.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        class ConvaiStub extends HTMLElement {
          connectedCallback() {
            window.__convaiAgentId = this.getAttribute('agent-id');
            window.__convaiDefaultExpanded = this.getAttribute('default-expanded');
            if (this.shadowRoot) return;
            // Open shadow root and a Start button, like the real widget.
            // NOTHING is dispatched until it is pressed.
            const root = this.attachShadow({ mode: 'open' });
            // No config, nothing drawn: the real widget renders null without
            // one (read out of the 0.19.0 bundle, and measured on it).
            if (window.__noConfig) return;
            // A panel holding the conversation, as the real widget's does: its
            // lines — the caller's, hers, and a server error — land deep in
            // the tree, so an observer that stopped watching the subtree
            // would miss them here as it would on the live site.
            // Labelled the way the real Start is: the label is in aria-label
            // (read out of 0.19.0), and the sheet finds it by that.
            root.innerHTML = '<button id="stub-start" type="button" aria-label="بدء مكالمة">بدء مكالمة</button><div class="panel"><ul class="transcript"></ul></div>';
            const list = root.querySelector('.transcript');
            // The account out of credits: the real widget writes the server's
            // refusal into its error block (.text-base-error) and says nothing
            // to the page (read out of the 0.19.0 bundle). Exposed so a test
            // can refuse mid-call.
            // The server's reason is the test's to choose (__refusalText): it
            // has refused in more than one set of words.
            const refuse = () => {
              const li = document.createElement('li');
              li.innerHTML = '<div class="text-base-error"><p>حدث خطأ</p><p></p></div>';
              li.querySelector('p:last-child').textContent = window.__refusalText ??
                "[quota_exceeded] You've run out of credits. Add credits or upgrade your plan to start a new conversation.";
              list.appendChild(li);
            };
            window.__convaiList = list;
            window.__convaiRefuse = refuse;
            root.getElementById('stub-start').addEventListener('click', () => {
              // Pressed, the real Start goes: its consent sheet takes its place,
              // then the call. A focused Start went with it, and focus fell to
              // the page's body (2 December's call-centre scan, C14); a stub that kept
              // its button could never show that.
              root.getElementById('stub-start')?.remove();
              // Dispatched on the element and composed, as the real one does.
              const ev = new CustomEvent('elevenlabs-convai:call', { bubbles: true, composed: true, detail: { config: {} } });
              this.dispatchEvent(ev);
              const config = ev.detail.config;
              window.__convaiConfig = config;
              // Refused at connect, as the account out of credits is: that
              // line never opens, so the SDK's two callbacks never come.
              if (window.__quota) { setTimeout(refuse, 300); return; }
              // The line opening, as the SDK reports it: the conversation,
              // then onConnect — after the call event, never inside it.
              const open = () => {
                config.onConversationCreated?.({ endSession: async () => { window.__convaiEnded = (window.__convaiEnded ?? 0) + 1; } });
                config.onConnect?.({ conversationId: 'c_stub' });
              };
              if (window.__holdLine) window.__openLine = open;
              else setTimeout(open, 0);
            });
          }
        }
        customElements.define('elevenlabs-convai', ConvaiStub);
        window.__convaiLoaded = true;
      `,
    });
  });
  await c.addInitScript((err) => {
    window.__vibrations = [];
    navigator.vibrate = () => true;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, getVoices: () => [] } });
    window.__micRequests = 0;
    window.__micStopped = 0;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          window.__micRequests++;
          // Which event, if any, the request was made inside of. The call's
          // own comment said «inside the tap» for a fortnight over a probe
          // that ran from an effect — `window.event` is undefined there.
          window.__micEvent = window.event?.type ?? null;
          if (err) throw Object.assign(new Error(err), { name: err });
          return { getTracks: () => [{ stop() { window.__micStopped++; } }] };
        },
      },
    });
  }, micError);
  return c;
}
/**
 * Every call here is placed from /find — her call centre, the one place that
 * calls her — and the tap carries the caller on to /search, where her tools
 * put the answers. Soft: a tap that never lands is a red assertion, not a
 * throw that cancels every section after it.
 */
const onSearch = (u) => new URL(u).pathname.startsWith('/search');
const dial = async (page) => {
  await page.goto(B + '/find/', { waitUntil: 'networkidle' });
  await page.locator('button[data-shouq-launcher]').first().click();
  return page.waitForURL(onSearch, { timeout: 6000 }).then(() => true, () => false);
};

const requested = [];
const ctx = await makeCtx(null, requested);
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));

// Declared here and assigned inside the sections below: those sections were
// top-level code sharing one page, and the ones after them read these.
let fab, landed, panel, reachedReady, readyHeader, readyPanel, startBtn, nudged, tools, shown, none, opened, ghostBefore, ghost, refusedNote, before, bad, refused;

await section('with an agent configured, the call goes to her, not the recogniser', async () => {
  await p.goto(B + '/find/', { waitUntil: 'networkidle' });
  fab = p.locator('button[aria-label*="وين AI"]');
  await fab.click();
  // The wait's own answer. `ok(…, true)` after an unguarded wait could only
  // pass or take the file down with it.
  ok('one tap places the call', await p.waitForSelector('#wain-ai-panel', { timeout: 6000 }).then(() => true, () => false));
  landed = await p.waitForURL(onSearch, { timeout: 6000 }).then(() => true, () => false);
  ok('and carries the caller on to /search, where her tools put the answers', landed, p.url());
  // In agent mode the tap opens a conversation; it must NOT fall through to the
  // dictation flow, which would push a query. Every tap lands on /search, so
  // «did it reach /search» proves nothing — the absence of ?q= does.
  ok('it stays put rather than searching', !p.url().includes('q='), p.url());

  panel = await p.locator('#wain-ai-panel').textContent();
  // The sheet's header names the centre, not her (25 November): a call can be
  // handed to سالم mid-line, so the header cannot promise who is on the line.
  ok('the sheet names the centre, not her', panel.includes('مركز اتصال وين'));
  // Which of the two appears depends on whether the stubbed widget has finished
  // loading yet — the greeting carries the ringing seconds, the examples take
  // over once she is on the line. Either is her telling you what to say; which
  // one is a race this assertion has no business caring about.
  ok('she tells the visitor what to say — or what to press',
    panel.includes('قول لي وش تبي') || panel.includes('قهوة هادية') || panel.includes('بدء مكالمة'), panel.slice(0, 120));
  ok('the microphone note is shown', panel.includes('المايك'));
  ok('and the call can be hung up', panel.includes('إنهاء المكالمة'));
  // next.config sets trailingSlash, so the rendered href is "/privacy/".
  ok('the privacy page is one tap away', (await p.locator('#wain-ai-panel a[href^="/privacy"]').count()) === 1);
});

await section('the widget is loaded on demand, from a pinned URL', async () => {
  await p.waitForFunction(() => window.__convaiLoaded === true, null, { timeout: 8000 });
  ok('the bundle is fetched only after she is opened', requested.length === 1, requested.join(', '));
  /* This assertion used to be /convai-widget-embed@\d/ and it passed for months
     on `@elevenlabs/convai-widget-embed@1` — a semver RANGE, matching no
     published version of a package that has never had a 1.x. Every real call
     404'd at the CDN. The file is ours to serve now (2 October), so what is
     asserted is the shape that keeps that from coming back: this origin, a
     name carrying the exact version and the content's hash, and the integrity
     the build stamped on the tag. */
  ok('the widget comes from this origin, named for an exact version and its content',
    new URL(requested[0]).origin === new URL(B).origin &&
      /\/_next\/static\/media\/convai-\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?-[0-9a-f]{16}\.js$/.test(requested[0]),
    requested[0]);
  ok('and its tag carries the integrity the build stamped',
    /^sha384-[A-Za-z0-9+/]{64}$/.test(await p.evaluate(() => window.__widgetIntegrity ?? '')),
    await p.evaluate(() => window.__widgetIntegrity ?? '(none)'));
  await p.waitForFunction(() => !!window.__convaiAgentId, null, { timeout: 8000 });
  ok('the element is created with the configured agent', (await p.evaluate(() => window.__convaiAgentId)) === 'agent_test_0123456789');
});

await section('mounting the widget is NOT the call connecting', async () => {
  // Wait for the sheet to leave «يرن…»: the ring-back stops once the widget is
  // mounted, and what replaces it must not be «متصل».
  // A throw here would take the process down and cancel every section after it,
  // so a sheet that never reaches «جاهزة» is a red assertion, not a crash.
  reachedReady = await p.waitForFunction(
    () => document.querySelector('#wain-ai-panel header')?.textContent.includes('جاهزة'),
    null, { timeout: 8000 }
  ).then(() => true, () => false);
  ok('once the widget is mounted the sheet says READY, not connected', reachedReady);
  readyHeader = await p.locator('#wain-ai-panel header').textContent();
  readyPanel = await p.locator('#wain-ai-panel').textContent();
  ok('with the widget mounted and nobody having pressed Start, the status says she is READY',
    readyHeader.includes('جاهزة'), readyHeader);
  ok('and does not claim the call is connected', !readyHeader.includes('متصل'), readyHeader);
  ok('no clock is running over a call that has not started', !/[٠-٩]{2}:[٠-٩]{2}/.test(readyHeader), readyHeader);
  ok('the sheet tells the caller to press Start, in the widget\'s own words',
    readyPanel.includes('اضغط «بدء مكالمة»'), readyPanel.slice(0, 200));
  ok('it does not invite her to speak yet', !readyPanel.includes('قهوة هادية'), readyPanel.slice(0, 200));
  ok('and offers no voice switch on a call that has not begun', !readyPanel.includes('بصوت سالم'));
  // 14 October: the split. Her widget is given her agent and her voice, and
  // nothing that would let his voice speak her brain — the mid-call switch and
  // its override are gone, so the attribute must not be on the element at all.
  ok('the widget carries no voice override (her own voice, her own agent)',
    await p.evaluate(() => !document.querySelector('elevenlabs-convai')?.hasAttribute('override-voice-id')));
  // Measured against the REAL widget (0.18.1, the agent's own config): expanded
  // it covers the sheet and shrinks the call control to an unlabelled icon;
  // collapsed it is a labelled «بدء مكالمة» card under the sheet's own text.
  ok('the widget is left at its own collapsed default, not force-expanded over the sheet',
    (await p.evaluate(() => window.__convaiDefaultExpanded)) === null);
  // What the page decides for the widget, on the element (read out of 0.19.0,
  // and measured on the real bundle in test:widget-csp). The transport: an
  // attribute outranks the agent's dashboard, where a switch to WebRTC would
  // dial a host the policy refuses. And who is calling: with no id given, the
  // widget computes a device fingerprint and keeps it.
  const given = await p.evaluate(() => {
    const el = document.querySelector('elevenlabs-convai');
    return { rtc: el?.getAttribute('use-rtc') ?? null, user: el?.getAttribute('user-id') ?? null, text: el?.getAttribute('text-input') ?? null };
  });
  ok('the widget is pinned to the WebSocket, whatever the dashboard says', given.rtc === 'false', String(given.rtc));
  // Its «رسالة» opened a typed session the sheet reported as a live call and
  // never saw end (2 December's call-centre scan, C5). The attribute outranks the
  // agent's config; the real bundle's buttons are read in test:widget-csp.
  ok('and offers no typed chat of its own, which the sheet could not follow', given.text === 'false', String(given.text));
  ok('and is handed a random id for this call, so it never computes one for the device',
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(given.user ?? ''), String(given.user));
  ok('the microphone was asked for INSIDE the tap, once',
    (await p.evaluate(() => window.__micRequests)) === 1 && (await p.evaluate(() => window.__micEvent)) === 'click',
    `requests=${await p.evaluate(() => window.__micRequests)} event=${await p.evaluate(() => window.__micEvent)}`);
  ok('and released at once — it was a permission probe, not a capture',
    (await p.evaluate(() => window.__micStopped)) === 1);
  startBtn = p.locator('#wain-ai-panel elevenlabs-convai >> #stub-start');
  ok('the widget\'s Start button is visible inside the sheet', await startBtn.isVisible());

  // Nothing on the sheet can press the widget's Start (it sits behind its own
  // consent gate), so a caller who never sees it used to wait on «اضغط بدء
  // مكالمة» for ever. After 15 seconds the sheet points at it again.
  ok('the Start nudge is not shown straight away', !readyPanel.includes('للحين ما بدأت المكالمة'));
  nudged = await p
    .waitForFunction(() => document.querySelector('#wain-ai-panel')?.textContent.includes('للحين ما بدأت المكالمة'),
      null, { timeout: 20000 })
    .then(() => true, () => false);
  ok('after 15 seconds on the ready screen it points at Start again', nudged);

  await startBtn.click();
  ok('once the widget STARTS the call, the sheet reports it connected', await p.waitForFunction(
    () => document.querySelector('#wain-ai-panel')?.textContent.includes('متصل'),
    null, { timeout: 8000 }
  ).then(() => true, () => false));
  ok('and the ready wording is gone', !(await p.locator('#wain-ai-panel header').textContent()).includes('جاهزة'));
  ok('and the timer is running', await p.waitForFunction(
    () => /[٠-٩]{2}:[٠-٩]{2}/.test(document.querySelector('#wain-ai-panel header')?.textContent ?? ''),
    null, { timeout: 4000 }
  ).then(() => true, () => false));
  ok('and she now invites the caller to speak',
    (await p.locator('#wain-ai-panel').textContent()).includes('قهوة هادية'));
  // She speaks first — her greeting — so «قول وش تبي…» told the caller to talk
  // over her. The line says it is open, and asks for nothing.
  {
    const live = await p.locator('#wain-ai-panel').textContent();
    ok('without telling the caller to talk over her greeting', !live.includes('قول وش تبي'), live.slice(0, 160));
    ok('the line says it is open instead', live.includes('كلّمها عادي'), live.slice(0, 160));
    ok('and the Start nudge is gone once the call has started', !live.includes('للحين ما بدأت المكالمة'));
  }
});

await section('what the call TELLS you, and what it must not claim', async () => {
  /**
   * The status line is announced; the clock must not be.
   *
   * It used to read «متصل · ٠٠:٠٧» inside `aria-live="polite"`, so the region
   * changed once a second and a screen reader re-read it once a second, over
   * whatever شوق was saying. Measured before the fix on this build: **six
   * distinct values in five seconds** — a live region narrating a stopwatch.
   */
  const heard = await p.evaluate(
    () =>
      new Promise((res) => {
        const r = [...document.querySelectorAll('#wain-ai-panel [aria-live]')];
        const seen = r.map(() => new Set());
        const tick = () => r.forEach((el, i) => seen[i].add(el.textContent.trim()));
        tick();
        const iv = setInterval(tick, 100);
        setTimeout(() => { clearInterval(iv); res(seen.map((s) => [...s])); }, 3400);
      })
  );
  const chatty = heard.filter((v) => v.length > 1);
  ok('no live region changes while the call just sits there',
    chatty.length === 0, chatty.map((v) => v.join(' | ')).join('  //  '));
  ok('and the announced one says the call is connected',
    heard.some((v) => v.includes('متصل')), JSON.stringify(heard));
  // Not announced is not the same as not there: it stays on screen and in the
  // accessibility tree, reachable by navigating to it.
  ok('while the duration is still on screen',
    /[٠-٩]{2}:[٠-٩]{2}/.test(await p.locator('#wain-ai-panel header').textContent()));

  /**
   * And she must not be drawn speaking when nothing here knows that she is.
   *
   * `live` is the caller's turn, and in agent mode it is the whole call. The
   * widget keeps `isSpeaking` in its own state and dispatches only
   * `elevenlabs-convai:call` — read out of the published 0.18.1 bundle — so
   * there is no signal to animate from, and a mouth that moves for the whole
   * call is decoration wearing the clothes of a status light.
   */
  const talking = await p.evaluate(() =>
    [...document.querySelectorAll('.shouq')].filter((f) => f.classList.contains('shouq--talking')).length);
  ok('her mouth does not move on a call nobody here can hear', talking === 0, `${talking} faces talking`);
});

await section('she changes the screen, and now says so', async () => {
  /**
   * The call is full screen now — `fixed inset-0` — so the page she is
   * driving is ENTIRELY behind it, more so than when this was a 22rem card
   * over a 24.4rem viewport. `show_places` navigated and `open_place` opened
   * a profile, and the only account of either was شوق saying so out loud —
   * which a caller with the volume down, or who cannot hear her, never got.
   *
   * This is the one thing the call can report honestly, because it is our own
   * code doing it: the handler has the count and the name in hand.
   *
   * And the region it is announced in has to be there before she acts. It
   * used to be created already holding its line, which reaches a screen
   * reader as an insertion and not as a change, so the first thing she did on
   * a call was commonly not read out. This is her first tool of this call.
   */
  const waiting = await p.evaluate(() => {
    const r = document.querySelector('#wain-ai-panel [data-last-action]');
    return r ? { live: r.getAttribute('aria-live'), text: r.textContent.trim() } : null;
  }).catch(() => null);
  ok('the region her actions are announced in is there before she acts, and empty',
    waiting?.live === 'polite' && waiting.text === '', JSON.stringify(waiting));
  const said = await p.evaluate(async () => window.__convaiConfig.clientTools.show_places({ query: 'قهوة' }));
  // Caught, not left to throw. An uncaught waitForFunction timeout takes the
  // whole process with it, so one red assertion would silently cancel every
  // section after it — which is exactly what this did the first time it was
  // deliberately failed, and is the same hole CLAUDE.md records under the
  // shouq-flow correction and again in live-map.test.mjs.
  const note = await p
    .waitForFunction(
      () => [...document.querySelectorAll('#wain-ai-panel [aria-live]')]
        .map((e) => e.textContent.trim()).find((t) => t.includes('دوّرت')) ?? null,
      null, { timeout: 5000 }
    )
    .then((h) => h.jsonValue())
    .catch(() => '');
  ok('the caller is told what she just searched for', note.includes('قهوة'), note || 'nothing was announced');
  ok('and it arrives inside the region that was waiting for it',
    ((await p.locator('#wain-ai-panel [data-last-action]').textContent({ timeout: 2000 }).catch(() => '')) ?? '').includes('قهوة'));
  // countAr, not a hand-written «٤ مكان». place-kit records this exact
  // agreement rule being got wrong by hand three separate times, the last of
  // them on /search's own result count.
  ok('with the count in agreeing Arabic', /[٠-٩]+ أماكن|مكان واحد|مكانين|[٠-٩]+ مكان|ما فيه أماكن/.test(note), note);
// The two names she is about to read out, so the sheet and her voice agree.
ok('and the names she reads out', /: \S+/.test(note), note);
  // `note` was read out of an [aria-live] element above, so «is it announced»
  // is already carried. An `ok(…, true)` beside it was written here first and
  // deleted: it passed under a build with the whole feature removed, which is
  // the one thing an assertion must never do.
  ok('while she is still told the same thing in her own words', /الخريطة/.test(String(said)), String(said).slice(0, 80));
});

await section('the agent can drive the interface', async () => {
  tools = await p.evaluate(() => Object.keys(window.__convaiConfig?.clientTools ?? {}));
  ok('both client tools are registered before the widget loads', tools.includes('show_places') && tools.includes('open_place'), tools.join(', '));

  shown = await p.evaluate(() => window.__convaiConfig.clientTools.show_places({ query: 'قهوة هادية' }));
  // Waiting for «/search» returns instantly from /search, and the assertion
  // underneath then read the URL before the push had landed. Wait for the thing
  // the tool actually changes.
  await p.waitForURL((u) => decodeURIComponent(u.href).includes('قهوة هادية'), { timeout: 8000 });
  ok('show_places puts the results on screen', decodeURIComponent(p.url()).includes('قهوة هادية'));
  ok('show_places reports back to the agent', /قهوة هادية/.test(String(shown)), String(shown));
  // The result is the model's cue for its post-tool turn. A bare status left
  // that turn empty in every measured run — she had answered, the tool
  // "succeeded", and the caller heard the screen change and then silence. So
  // the result must say what is on the screen and tell her to hand the turn
  // back; both halves are what the next turn is for.
  ok('and tells her what the screen now shows', /على الخريطة/.test(String(shown)), String(shown));
  ok('and tells her to hand the turn back', /يرجّع له الدور/.test(String(shown)), String(shown));
  // One place, not the list: a live call on 7 October read out two beaches with
  // their descriptions, was talked over at the fourth second, and never reached
  // its closing question.
  ok('and asks her for one place, not a list', /مكان واحد بس/.test(String(shown)) && /لا تعدّدين/.test(String(shown)), String(shown));
  // And it tells her what is really there — the count the search page will
  // show and the first names — rather than «the matching places» whatever the
  // query. She used to confirm places on the map while the page said «ما لقينا
  // شي».
  ok('and tells her how many places matched, agreeing and in Arabic digits',
    /(مكان واحد مطابق|مكانين مطابقين|[٠-٩]+ أماكن مطابقة|[٠-٩]+ مكان مطابق)/.test(String(shown)), String(shown));
  ok('and never the hand-written plural («40 أماكن»)', !/\d+ (مكان|أماكن)/.test(String(shown)), String(shown));
  ok('and names the first of them', /أولها: \S+/.test(String(shown)), String(shown));
  // Results are client-rendered, so wait for them rather than checking the
  // instant the URL changes.
  await p.waitForSelector('a[href^="/places/"]', { timeout: 8000 }).catch(() => {});
  ok('the places really rendered', (await p.locator('a[href^="/places/"]').count()) > 0);

  // The empty case comes AFTER the rendering check, because it navigates to a
  // search that has nothing on it — asking «did places render» on that page is
  // asking the wrong page. «زقزقة» is the query shouq-answers proves has no hit
  // in the real index; a longer "nonsense" sentence is not nonsense to a fuzzy
  // search, since «كلمة ما تطابق أي مكان» matched twenty places on «مكان» alone.
  none = await p.evaluate(() => window.__convaiConfig.clientTools.show_places({ query: 'زقزقة' }));
  ok('a query that finds nothing says so, instead of claiming places are on the map',
    /ما لقيت ولا مكان/.test(String(none)) && !/الحين على الخريطة/.test(String(none)), String(none));
  ok('and tells her to try a wider word rather than go quiet', /كلمة أوسع/.test(String(none)) && /لا تسكتين/.test(String(none)), String(none));

  opened = await p.evaluate(() => window.__convaiConfig.clientTools.open_place({ slug: 'kuwait-towers' }));
  await p.waitForURL('**/places/kuwait-towers/**', { timeout: 8000 });
  ok('open_place opens the full profile', p.url().includes('/places/kuwait-towers/'));
  ok('open_place reports back to the agent', /kuwait-towers/.test(String(opened)));
  ok('and tells her the page is open and to hand the turn back',
    /مفتوحة/.test(String(opened)) && /يرجّع له الدور/.test(String(opened)), String(opened));
  ok('and names the place that opened, so she can say it', /أبراج الكويت/.test(String(opened)), String(opened));
  // A well-formed slug that is not in the catalogue used to navigate to a 404
  // and then tell her the page was open.
  ghostBefore = p.url();
  ghost = await p.evaluate(() => window.__convaiConfig.clientTools.open_place({ slug: 'no-such-place-zz' }));
  await p.waitForTimeout(600);
  ok('a slug that is not a place is refused, not opened',
    /ما تغيّر شي على الشاشة/.test(String(ghost)) && !/مفتوحة قدام/.test(String(ghost)), String(ghost));
  ok('and did not navigate', p.url() === ghostBefore, p.url());
  // The sheet must not contradict her «ما لقيت» with an old «فتحت لك صفحة …».
  refusedNote = await p
    .waitForFunction(
      () => [...document.querySelectorAll('#wain-ai-panel [aria-live]')]
        .map((e) => e.textContent.trim()).find((t) => t.includes('ما لقيت هالمكان')) ?? null,
      null, { timeout: 4000 }
    )
    .then((h) => h.jsonValue())
    .catch(() => '');
  ok('the sheet says the place was not found, instead of keeping the last page it opened', !!refusedNote, refusedNote);
});

await section('the tools refuse nonsense rather than acting on it', async () => {
  before = p.url();
  // The tools are async now (they load the search index), so the refusals are
  // promises and have to be awaited before String() — «[object Promise]» is
  // what a missing await looks like here.
  bad = await p.evaluate(() => Promise.all([
    window.__convaiConfig.clientTools.open_place({ slug: '../../etc/passwd' }),
    window.__convaiConfig.clientTools.open_place({ slug: 'Kuwait Towers' }),
    window.__convaiConfig.clientTools.open_place({}),
    window.__convaiConfig.clientTools.show_places({ query: '   ' }),
  ]).then((results) => results.map(String)));
  await p.waitForTimeout(600);
  // A refusal is also a tool result she speaks from, so it says the one thing
  // that matters to the caller — nothing on the screen changed — rather than a
  // status code in a language she does not answer in.
  refused = (s) => /ما تغيّر شي على الشاشة/.test(s) && !/الحين على الخريطة|مفتوحة قدام/.test(s);
  ok('a traversal slug is rejected', refused(bad[0]), bad[0]);
  ok('a slug with spaces and capitals is rejected', refused(bad[1]), bad[1]);
  ok('a missing slug is rejected', refused(bad[2]), bad[2]);
  ok('an empty query is rejected', refused(bad[3]), bad[3]);
  ok('none of them navigated anywhere', p.url() === before, p.url());
});

await section('hanging up hands the question to سالم', async () => {
  // 7 October, on request: switching from her call to his chat used to mean
  // starting over — the last screen offered the place and another call, and
  // سالم knew nothing. Nothing after this section uses the call.
  await p.evaluate(() => window.__convaiConfig.clientTools.show_places({ query: 'بحر' }));
  await p.waitForURL((u) => decodeURIComponent(u.href).includes('بحر'), { timeout: 8000 }).catch(() => {});
  await p.getByRole('button', { name: 'إنهاء المكالمة' }).first().click({ timeout: 4000 }).catch(() => {});
  // In the sheet: her answer card on the /search page behind it has a link
  // with the same words.
  const carry = await p.locator('#wain-ai-panel').getByRole('link', { name: 'كمّل مع سالم' })
    .getAttribute('href', { timeout: 4000 }).catch(() => null);
  const u = carry ? new URL(carry, B) : null;
  ok('the last screen offers «كمّل مع سالم»', !!carry, String(carry));
  ok('with the last thing she searched for', u?.pathname === '/salem/' && u.searchParams.get('q') === 'بحر', String(carry));
  ok('and says it came from her call', u?.searchParams.get('from') === 'call', String(carry));
});

/**
 * What happens BEFORE the tap, and what happens when the bundle never comes.
 *
 * Both are about the same seconds. The chain used to be strictly serial and to
 * start at the tap — chunk, mount, cold DNS+TLS to the CDN, 451KB, then a cold
 * DNS+TLS to ElevenLabs — with the caller listening to ring-back through all
 * of it. And when it failed there was no failure: the script's error was never
 * turned into one, so the sheet rang for the full twenty-second dial timeout
 * and then blamed the microphone.
 */
await section('the call is warmed before it is placed', async () => {
  const warmCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-KW' });
  await warmCtx.addInitScript(RECORD_INTEGRITY);
  const fetched = [];
  await warmCtx.route(WIDGET, async (route) => {
    fetched.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
  const w = await warmCtx.newPage();
  // /find: her call centre, where the button to warm from is.
  await w.goto(B + '/find/', { waitUntil: 'networkidle' });

  const links = () => w.evaluate(() => [...document.querySelectorAll('link[rel=preconnect]')]
    .map((l) => `${new URL(l.href).origin}${l.crossOrigin ? ' [cors]' : ''}`));
  ok('nothing is warmed for a visitor who never reaches for her',
    !(await links()).some((l) => /unpkg|elevenlabs/.test(l)) && fetched.length === 0,
    (await links()).join(', '));

  await w.locator('button[data-shouq-launcher]').first().hover();
  await w.waitForTimeout(200);
  const warm = await links();
  // The widget is on this origin since 2 October, so the page's own
  // connection carries it and there is no CDN left to warm. The API's fetches
  // are CORS, so its preconnect carries crossorigin.
  ok('a hover warms no CDN — the widget comes over the page\'s own connection', !warm.some((l) => /unpkg/.test(l)), warm.join(', '));
  // The host the widget dials, and no other. 0.19.0 maps its server-location to
  // a host and defaults to «us»; this asserted api.elevenlabs.io, its «global»
  // entry, which the widget never dials here — so the warm-up went to one host
  // and the config fetch at mount paid a cold DNS+TLS to another.
  ok('and the host her widget dials, with it — that one alone',
    warm.filter((l) => /elevenlabs/.test(l)).join(', ') === 'https://api.us.elevenlabs.io [cors]', warm.join(', '));
  ok('but a hover does not pull half a megabyte', fetched.length === 0, fetched.join(', '));

  await w.mouse.down();
  await w.waitForTimeout(400);
  ok('a finger already down does fetch it', fetched.length === 1, fetched.join(', '));
  await w.mouse.up();
  await warmCtx.close();
});

await section('a bundle that never arrives fails the call, quickly', async () => {
  // A working microphone, so the failure under test is the bundle's and not
  // the preflight's; the later-registered route wins over makeCtx's stub.
  const deadCtx = await makeCtx(null, []);
  // Dead until the line comes back below; then makeCtx's stub answers.
  let dead = true;
  await deadCtx.route(WIDGET, (route) => (dead ? route.abort('failed') : route.fallback()));
  const d = await deadCtx.newPage();
  await d.goto(B + '/find/', { waitUntil: 'networkidle' });
  const t0 = Date.now();
  await d.locator('button[data-shouq-launcher]').first().click();
  let took = -1;
  try {
    await d.waitForFunction(
      () => document.querySelector('#wain-ai-panel')?.textContent.includes('ما قدرنا نوصلك'),
      null, { timeout: 12000 }
    );
    took = Date.now() - t0;
  } catch { /* left at -1 */ }
  // DIAL_TIMEOUT_MS is 20s and is the LAST resort, for a call that hangs. A
  // load that has already errored must not wait for it.
  ok(`it says so in seconds, not at the 20s dial timeout (${took}ms)`, took >= 0 && took < 10000, String(took));
  const after = await d.locator('#wain-ai-panel').textContent();
  ok('and offers the call again', after.includes('اتصل مرة ثانية'), after.slice(0, 120));
  // A failed load is deliberately not remembered (loadWidget): the network can
  // be back by the next tap. Nothing pressed «اتصل مرة ثانية» here, so a load
  // that kept its rejection would have turned every later call into this line
  // with the suite green.
  dead = false;
  await d.locator('#wain-ai-panel').getByRole('button', { name: 'اتصل مرة ثانية' }).click({ timeout: 4000 }).catch(() => {});
  ok('the redial asks for the bundle again, and the widget mounts',
    await d.waitForSelector('#wain-ai-panel elevenlabs-convai', { state: 'attached', timeout: 8000 }).then(() => true, () => false));
  await deadCtx.close();
});

await section('a microphone that cannot be had is SAID, not swallowed', async () => {
  /* «She didn't hear my voice and nothing told me.» With the mic refused, absent
     or held by another app, the widget reports it (if at all) inside its own
     small UI — and the sheet, meanwhile, would sit there looking connected. The
     preflight turns each into the sentence the local path already uses. */
  for (const [name, want, label] of [
    ['NotAllowedError', 'إذن المايك', 'refused'],
    ['NotFoundError', 'ما لقينا مايك', 'absent'],
    ['NotReadableError', 'المايك مشغول', 'held by another app'],
  ]) {
    const mctx = await makeCtx(name, []);
    const m = await mctx.newPage();
    await dial(m);
    let text = '';
    try {
      await m.waitForFunction(
        (w) => document.querySelector('#wain-ai-panel [role="alert"]')?.textContent.includes(w),
        want, { timeout: 8000 }
      );
      text = await m.locator('#wain-ai-panel [role="alert"]').textContent();
    } catch { text = (await m.locator('#wain-ai-panel').textContent()).slice(0, 140); }
    ok(`a microphone ${label} says so (${name})`, text.includes(want), text);
    ok(`and does not offer to talk to a widget that cannot hear (${name})`,
      !(await m.locator('#wain-ai-panel').textContent()).includes('اضغط «بدء مكالمة»'));
    await mctx.close();
  }
  {
    // Inside WhatsApp's own browser the refusal is the host app's, not a switch
    // the caller can find — the free call already says so and offers typing to
    // سالم; the agent path said «allow the microphone» (14 October).
    const wctx = await makeCtx('NotAllowedError', [], { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36 WhatsApp/2.24' });
    const w = await wctx.newPage();
    await dial(w);
    await w.waitForSelector('#wain-ai-panel [role="alert"]', { timeout: 8000 }).catch(() => {});
    const wt = (await w.locator('#wain-ai-panel').textContent().catch(() => '')) ?? '';
    ok('inside an app\'s browser, a refused microphone is not blamed on the microphone',
      wt.includes('ما يقدر يسمعك') && !wt.includes('المايك مسموح'), wt.slice(0, 140));
    ok('and typing to سالم is offered instead', (await w.locator('#wain-ai-panel a[href="/salem/"]', { hasText: 'اكتب لسالم' }).count()) === 1);
    await wctx.close();
  }
});

await section('a widget that never arrives rings out as a line that could not be reached', async () => {
  // A bundle that hangs (not fails) runs into the 20-second dial timeout, and
  // that one used to say «check the microphone» — the free call's advice,
  // where the ring IS the microphone prompt. On an agent call the microphone
  // was probed and fine before the ring; it is the widget that never came.
  const hctx = await makeCtx(null, []);
  await hctx.route(WIDGET, () => new Promise(() => {}));
  const h = await hctx.newPage();
  await dial(h);
  const alerted = await h.waitForSelector('#wain-ai-panel [role="alert"]', { timeout: 26_000 }).then(() => true, () => false);
  const ht = (await h.locator('#wain-ai-panel').textContent().catch(() => '')) ?? '';
  ok('the ring-out is said', alerted, ht.slice(0, 140));
  // The sheet's standing note («يحتاج إذن المايك…») names the microphone
  // on every screen; what must be absent is the free call's blame.
  ok('as the line not reached, not as the microphone', ht.includes('ما قدرنا نوصلك') && !ht.includes('ما وصلنا صوتك') && !ht.includes('طوّلنا نرن'), ht.slice(0, 140));
  await hctx.close();
});

/* The phone's recogniser, for the calls that fall back to it. */
const REC_STUB = () => {
  window.__recStarts = 0;
  window.__recOutside = 0;
  class Rec {
    constructor() { this.lang = ''; }
    start() {
      window.__recStarts++;
      // WebKit's rule, as shouq-flow's stub has it: recognition starts only
      // inside a user gesture and is refused otherwise.
      const ev = window.event;
      if (!(ev && ev.isTrusted && /^(click|pointerup|mouseup|touchend|keydown|keyup)$/.test(ev.type))) {
        window.__recOutside++;
        setTimeout(() => { this.onerror?.({ error: 'not-allowed' }); this.onend?.(); }, 60);
        return;
      }
      setTimeout(() => this.onstart?.(), 10);
    }
    stop() { this.onend?.(); }
    abort() {}
  }
  window.SpeechRecognition = Rec;
  window.webkitSpeechRecognition = Rec;
};
const startWidget = async (page) => {
  const start = page.locator('#wain-ai-panel elevenlabs-convai >> #stub-start');
  await start.waitFor({ timeout: 8000 }).catch(() => {});
  await start.click().catch(() => {});
};
const refusalSaid = (page) => page.waitForFunction(
  () => [...document.querySelectorAll('#wain-ai-panel [role="alert"]')].some((e) => e.textContent.includes('دليل وين')),
  null, { timeout: 6000 }
).then(() => true, () => false);

await section('out of credits: the call says so, and the next one is ours', async () => {
  // 7 October: the account ran dry on the live site and every call met
  // «[quota_exceeded]» inside the widget — in English, inside its own panel —
  // while the sheet went on saying «على الخط». The refusal is read out of the
  // widget's shadow DOM, the sheet says it plainly, and the redial goes to the
  // free call (the phone's recogniser → /search), which needs no account.
  const qseen = [];
  const qctx = await makeCtx(null, qseen);
  await qctx.addInitScript(REC_STUB);
  await qctx.addInitScript(() => { window.__quota = true; });
  const q = await qctx.newPage();
  const qerr = [];
  q.on('pageerror', (e) => qerr.push(e.message));
  const manifestAsks = [];
  q.on('request', (r) => { if (r.url().includes('/voice/manifest.json')) manifestAsks.push(r.url()); });
  await dial(q);
  const start = q.locator('#wain-ai-panel elevenlabs-convai >> #stub-start');
  await start.waitFor({ timeout: 8000 }).catch(() => {});
  await start.click().catch(() => {});
  const said = await q.waitForFunction(
    () => [...document.querySelectorAll('#wain-ai-panel [role="alert"]')].some((e) => e.textContent.includes('دليل وين')),
    null, { timeout: 6000 }
  ).then(() => true, () => false);
  ok('the sheet says she is not available and what the next call does', said,
    (await q.locator('#wain-ai-panel').textContent().catch(() => '')).slice(0, 160));
  ok('the widget is gone from the sheet', await q.locator('#wain-ai-panel elevenlabs-convai').count() === 0);
  ok('the device remembers the refusal', await q.evaluate(() => Number(localStorage.getItem('wain:agent-off')) > 0));
  // Nothing listens before the redial: a recogniser started by the agent dial
  // would hold the microphone beside the widget, and would also make the
  // check below pass whatever the redial did (review of 7 October).
  ok('the agent call started no recogniser of its own', await q.evaluate(() => window.__recStarts === 0));
  const again = q.locator('#wain-ai-panel').getByRole('button', { name: 'اتصل مرة ثانية' });
  await again.click({ timeout: 4000 }).catch(() => {});
  await q.waitForFunction(() => window.__recStarts > 0, null, { timeout: 4000 }).catch(() => {});
  ok('the redial listens with the phone\'s own recogniser', await q.evaluate(() => window.__recStarts > 0));
  // Inside the tap, which is all WebKit allows — routed through an event and
  // an effect, every iPhone would answer `not-allowed` («ما وصلنا صوتك»).
  ok('and starts it inside the tap', await q.evaluate(() => window.__recStarts > 0 && window.__recOutside === 0));
  ok('and mounts no widget', await q.locator('#wain-ai-panel elevenlabs-convai').count() === 0);
  ok('no page errors through it', qerr.length === 0, qerr.join(' | '));
  // Every tap primes the voice, and that used to fetch the clip manifest — a
  // 404 on every call, since no build of the site has ever shipped clips.
  ok('two dials asked for no clip manifest the export does not carry',
    manifestAsks.length === 0 || existsSync(new URL('../out/voice/manifest.json', import.meta.url)), manifestAsks.join(', '));
  await qctx.close();
});

await section('«not available» at the door is the account too, and the next call is ours', async () => {
  // 2 December, about 11:22 UTC: two real sessions on the live site, her widget
  // (conv_1901m8v7vfcbfab91h815zr7dbfx) and his typed chat
  // (conv_3501m8v7tv82e269ky7yphxwacy6), were refused at start with code 3000
  // and «The AI agent you are trying to reach is not available.». The sheet did
  // not know those words: it said the line could not be reached, and the next
  // call rang the agent again.
  const nctx = await makeCtx(null, []);
  await nctx.addInitScript(REC_STUB);
  await nctx.addInitScript(() => {
    window.__quota = true;
    window.__refusalText = 'The AI agent you are trying to reach is not available.';
  });
  const n = await nctx.newPage();
  await dial(n);
  const start = n.locator('#wain-ai-panel elevenlabs-convai >> #stub-start');
  await start.waitFor({ timeout: 8000 }).catch(() => {});
  await start.click().catch(() => {});
  const alert = await n.waitForSelector('#wain-ai-panel [role="alert"]', { timeout: 6000 })
    .then((h) => h.textContent(), () => '');
  ok('the sheet says she is not available, and what the next call does', (alert ?? '').includes('الخدمة مو متاحة الحين'), alert ?? '');
  ok('the device remembers it, for both agents', await n.evaluate(() => Number(localStorage.getItem('wain:agent-off')) > 0).catch(() => false));
  const again = n.locator('#wain-ai-panel').getByRole('button', { name: 'اتصل مرة ثانية' });
  await again.click({ timeout: 4000 }).catch(() => {});
  await n.waitForFunction(() => window.__recStarts > 0, null, { timeout: 4000 }).catch(() => {});
  ok('the redial is the free call, with no widget', await n.evaluate(() => window.__recStarts > 0).catch(() => false) &&
    (await n.locator('#wain-ai-panel elevenlabs-convai').count()) === 0);
  await nctx.close();
});

await section('a bundle that arrives and does not run: she is not available HERE', async () => {
  // `load` fires for a script that threw part-way, and the widget defines its
  // element on its very last line — so a browser that cannot run the bundle
  // (an older Safari meeting syntax it does not know) mounted an element that
  // draws nothing, and the sheet asked the visitor to press «بدء مكالمة» on a
  // button that never appeared (8 October).
  const bseen = [];
  const bctx = await makeCtx(null, bseen);
  await bctx.addInitScript(REC_STUB);
  await bctx.route(WIDGET, async (route) => {
    bseen.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      // The real bundle's shape: an IIFE that would define the element at its
      // end, stopped before it by something this browser does not support.
      body: `(function(){ window.__widgetRan = true; throw new SyntaxError("Unexpected token '#'"); customElements.define('elevenlabs-convai', class extends HTMLElement {}); })();`,
    });
  });
  const b = await bctx.newPage();
  await dial(b);
  const said = await b.waitForFunction(
    () => [...document.querySelectorAll('#wain-ai-panel [role="alert"]')].some((e) => e.textContent.includes('دليل وين')),
    null, { timeout: 6000 }
  ).then(() => true, () => false);
  ok('the bundle did run, and threw', await b.evaluate(() => window.__widgetRan === true));
  ok('the sheet says she is not available and what the next call does', said,
    (await b.locator('#wain-ai-panel').textContent().catch(() => '')).slice(0, 160));
  ok('it never points at a Start button that is not there',
    !(await b.locator('#wain-ai-panel').textContent().catch(() => '')).includes('اضغط «بدء مكالمة»'));
  // About this browser, not the account: سالم's typed chat needs no widget, so
  // the quarter-hour flag that turns him to the guide stays off.
  ok('and the device does not switch her off for سالم as well', await b.evaluate(() => localStorage.getItem('wain:agent-off') === null));
  await b.locator('#wain-ai-panel').getByRole('button', { name: 'اتصل مرة ثانية' }).click({ timeout: 4000 }).catch(() => {});
  await b.waitForFunction(() => window.__recStarts > 0, null, { timeout: 4000 }).catch(() => {});
  const starts = await b.evaluate(() => window.__recStarts);
  const outside = await b.evaluate(() => window.__recOutside);
  const widget = await b.locator('#wain-ai-panel elevenlabs-convai').count();
  ok('the redial is the free call, started inside the tap, with no widget',
    starts > 0 && outside === 0 && widget === 0, `recStarts=${starts} outside=${outside} widget=${widget}`);
  ok('and does not fetch the bundle again', bseen.length === 1, bseen.join(', '));
  await bctx.close();
});

await section('a caller\'s own words about credits are not a refusal', async () => {
  // The check read the whole shadow root, the conversation included, so a
  // caller who typed this ended a healthy call and switched her off on the
  // device for a quarter hour.
  const tctx = await makeCtx(null, []);
  const t = await tctx.newPage();
  await dial(t);
  await startWidget(t);
  await t.evaluate(() => {
    const line = document.createElement('li');
    line.textContent = "I've run out of credits on my phone, where can I top up near Salmiya?";
    window.__convaiList?.appendChild(line);
  }).catch(() => {});
  await t.waitForTimeout(800);
  ok('the call goes on', await t.locator('#wain-ai-panel elevenlabs-convai').count() === 1);
  ok('no refusal is said', !(await t.locator('#wain-ai-panel').textContent().catch(() => '')).includes('دليل وين'));
  ok('and the device does not switch her off', await t.evaluate(() => localStorage.getItem('wain:agent-off') === null));
  await tctx.close();
});

await section('refused in the middle of a call, the ways on stay', async () => {
  // The error screen had only «اتصل مرة ثانية» and «رجوع»: the place she had
  // opened and «كمّل مع سالم» — the way on that still works — were gone.
  const mctx2 = await makeCtx(null, []);
  const m = await mctx2.newPage();
  await dial(m);
  await startWidget(m);
  await m.waitForFunction(() => !!window.__convaiConfig?.clientTools?.show_places, null, { timeout: 6000 }).catch(() => {});
  await m.evaluate(async () => {
    await window.__convaiConfig.clientTools.show_places({ query: 'بحر' });
    await window.__convaiConfig.clientTools.open_place({ slug: 'kuwait-towers' });
    window.__convaiRefuse();
  }).catch(() => {});
  ok('the refusal is said', await refusalSaid(m));
  const salemHref = await m.locator('#wain-ai-panel a', { hasText: 'كمّل مع سالم' }).getAttribute('href', { timeout: 2000 }).catch(() => null);
  ok('the error screen keeps «كمّل مع سالم», with her last search', !!salemHref && decodeURIComponent(salemHref).includes('بحر'), String(salemHref));
  const shareHref = await m.locator('#wain-ai-panel a', { hasText: 'رسّلها للربع' }).getAttribute('href', { timeout: 2000 }).catch(() => null);
  ok('and «رسّلها للربع» for the place she opened', !!shareHref && shareHref.includes('/places/kuwait-towers') && shareHref.includes('#share'), String(shareHref));
  await mctx2.close();
});

await section('the call goes the way the tap went', async () => {
  // The tap and the call each decided agent-or-local, an event, a render and a
  // chunk apart, and the quarter-hour flag could change in between: a
  // recogniser left holding the microphone, or one started outside the tap.
  for (const [label, flip, wantAgent] of [
    ['a refusal landed between the tap and the call', 'set', true],
    ['the quarter hour ran out between the tap and the call', 'clear', false],
  ]) {
    const rctx = await makeCtx(null, []);
    await rctx.addInitScript(REC_STUB);
    await rctx.addInitScript((f) => {
      if (f === 'clear') localStorage.setItem('wain:agent-off', String(Date.now()));
      window.addEventListener('wain-ai:call', () => {
        if (f === 'set') localStorage.setItem('wain:agent-off', String(Date.now()));
        else localStorage.removeItem('wain:agent-off');
      }, { once: true });
    }, flip);
    const r = await rctx.newPage();
    await dial(r);
    await r.waitForFunction(() => !!document.querySelector('#wain-ai-panel elevenlabs-convai') || window.__recStarts > 0, null, { timeout: 6000 }).catch(() => {});
    await r.waitForTimeout(500);
    const widget = await r.locator('#wain-ai-panel elevenlabs-convai').count();
    const starts = await r.evaluate(() => window.__recStarts);
    const outside = await r.evaluate(() => window.__recOutside);
    ok(`${label}: ${wantAgent ? 'her call, as the tap found' : 'the free call the tap started'}`,
      wantAgent ? widget === 1 && starts === 0 : widget === 0 && starts === 1 && outside === 0, `widget=${widget} recStarts=${starts} outside=${outside}`);
    await rctx.close();
  }
});

await section('storage that refuses the write still gets the free redial', async () => {
  // A refusal the device could not write down (a full origin, private mode):
  // «اتصل مرة ثانية» rang the agent again, every time.
  const sctx = await makeCtx(null, []);
  await sctx.addInitScript(REC_STUB);
  await sctx.addInitScript(() => {
    window.__quota = true;
    // Blocked for this key both ways, as «Block All Cookies» blocks storage.
    const set = Storage.prototype.setItem;
    const get = Storage.prototype.getItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === 'wain:agent-off') throw new DOMException('blocked', 'SecurityError');
      return set.call(this, k, v);
    };
    Storage.prototype.getItem = function (k) {
      if (k === 'wain:agent-off') throw new DOMException('blocked', 'SecurityError');
      return get.call(this, k);
    };
  });
  const s = await sctx.newPage();
  await dial(s);
  await startWidget(s);
  ok('the refusal is said', await refusalSaid(s));
  await s.locator('#wain-ai-panel').getByRole('button', { name: 'اتصل مرة ثانية' }).click({ timeout: 4000 }).catch(() => {});
  await s.waitForFunction(() => window.__recStarts > 0 || !!document.querySelector('#wain-ai-panel elevenlabs-convai'), null, { timeout: 4000 }).catch(() => {});
  const widget = await s.locator('#wain-ai-panel elevenlabs-convai').count();
  const starts = await s.evaluate(() => window.__recStarts);
  const outside = await s.evaluate(() => window.__recOutside);
  ok('the redial is the free call even so, started inside the tap', starts > 0 && outside === 0 && widget === 0,
    `widget=${widget} recStarts=${starts} outside=${outside}`);
  await sctx.close();
});

await section('her search on the screen behind the call is not read aloud over her', async () => {
  /**
   * show_places pushes /search mid-call, and /search reads its answer aloud
   * whenever read-aloud is on — which one free call switches on for good. So
   * the device voice read «جرّب مقاهي المباركية…» over her, into the widget's
   * open microphone (measured on an agent build: 2 utterances while the sheet
   * said «متصل»). The 8 October fix stopped the voice at the START of a call
   * only. This stub records what is spoken; the one above records nothing.
   */
  const vctx = await makeCtx(null, []);
  await vctx.addInitScript(() => {
    try { localStorage.setItem('wain-voice-enabled', '1'); } catch { /* no storage */ }
    window.__said = [];
    // Her recordings are heard here as well as the device voice: since
    // 22 December an answer she has recorded is played, and a list of
    // utterances alone would stay empty whatever was read over her.
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const file = (this.currentSrc || this.src || '').split('?')[0];
      if (/\/voice\/.*\.mp3$/.test(file)) window.__said.push(file.split('/').pop());
      return play.call(this);
    };
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      speak(u) { if (u.text) window.__said.push(u.text); setTimeout(() => u.onend?.(), 10); },
      cancel() {}, getVoices() { return [{ lang: 'ar-KW', name: 'stub' }]; } } });
  });
  const v = await vctx.newPage();
  await dial(v);
  await startWidget(v);
  ok('control: her call is on the line', await v.waitForFunction(
    () => document.querySelector('#wain-ai-panel header')?.textContent.includes('متصل'), null, { timeout: 8000 }
  ).then(() => true, () => false));
  await v.evaluate(() => window.__convaiConfig?.clientTools?.show_places?.({ query: 'قهوة' })).catch(() => {});
  // Both steps above are soft, so with the tool renamed or its push lost
  // nothing is searched, nothing can be spoken, and the silence below proved
  // nothing. The wait's own answer says the search did reach the page.
  const searched = await v.waitForURL((u) => decodeURIComponent(u.href).includes('قهوة'), { timeout: 8000 }).then(() => true, () => false);
  ok('control: her search reached the page behind the call', searched, decodeURIComponent(v.url()));
  // The page speaks 0.7s after a typed search settles, and the measured utterances
  // came about two seconds after the tool.
  await v.waitForTimeout(3000);
  const during = await v.evaluate(() => window.__said.slice()).catch(() => ['(unread)']);
  const header = (await v.locator('#wain-ai-panel header').textContent({ timeout: 2000 }).catch(() => '')) ?? '';
  ok('nothing is read aloud while she is on the line', during.length === 0 && header.includes('متصل'),
    `${during.length} utterance(s): ${during.join(' | ').slice(0, 120)} · header: ${header.slice(0, 40)}`);
  // Control: off the call, the same page does read its answer — so the
  // silence above was the call's, not a voice that was never on.
  await v.getByRole('button', { name: 'إنهاء المكالمة' }).first().click({ timeout: 4000 }).catch(() => {});
  await v.locator('#wain-ai-panel button[aria-label="إغلاق"]').click({ timeout: 4000 }).catch(() => {});
  // Read-aloud is opt-in (off until the visitor switches it on), so the control switches it on.
  await v.evaluate(() => localStorage.setItem('wain-voice-enabled', '1')).catch(() => {});
  // The preference is read when the page starts, so the page starts again with it.
  await v.reload({ waitUntil: 'networkidle' }).catch(() => {});
  await v.locator('input[type="search"]').first().fill('بحر', { timeout: 4000 }).catch(() => {});
  ok('control: off the call, the same page reads its answer aloud',
    await v.waitForFunction(() => window.__said.length > 0, null, { timeout: 6000 }).then(() => true, () => false));
  await vctx.close();
});

await section('«متصل» waits for the line to open, not for Start', async () => {
  // The sheet said «متصل», over a running clock, at the widget's call event —
  // which the widget dispatches before it asks for a session at all. On a slow
  // line that told a caller she was being heard seconds before anything
  // listened. The stub holds the line closed here, as a slow server does, and
  // opens it when asked. The real bundle and a slow socket are in
  // test:widget-csp.
  const lctx = await makeCtx(null, []);
  await lctx.addInitScript(() => { window.__holdLine = true; });
  const l = await lctx.newPage();
  await dial(l);
  await startWidget(l);
  const held = await l.waitForFunction(() => typeof window.__openLine === 'function', null, { timeout: 6000 }).then(() => true, () => false);
  ok('control: Start was pressed and the line is being held closed', held);
  await l.waitForTimeout(400);
  const during = ((await l.locator('#wain-ai-panel header').textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
  const duringPanel = (await l.locator('#wain-ai-panel').textContent().catch(() => '')) ?? '';
  ok('with the line still opening the header does not say «متصل»', !during.includes('متصل'), during);
  ok('it says she is being reached', during.includes('نوصّلك بشوق'), during);
  ok('no clock runs yet', !/[٠-٩]{2}:[٠-٩]{2}/.test(during), during);
  ok('and the caller is not invited to speak yet', !duringPanel.includes('كلّمها عادي') && !duringPanel.includes('قهوة هادية'), duringPanel.slice(0, 160));
  ok('though the «press Start» prompt is over', !during.includes('جاهزة') && !duringPanel.includes('اضغط «بدء مكالمة»'), duringPanel.slice(0, 160));
  await l.evaluate(() => window.__openLine?.()).catch(() => {});
  ok('once the line opens the header says «متصل»', await l.waitForFunction(
    () => document.querySelector('#wain-ai-panel header')?.textContent.includes('متصل'), null, { timeout: 6000 }
  ).then(() => true, () => false));
  ok('and the clock runs', await l.waitForFunction(
    () => /[٠-٩]{2}:[٠-٩]{2}/.test(document.querySelector('#wain-ai-panel header')?.textContent ?? ''), null, { timeout: 4000 }
  ).then(() => true, () => false));
  ok('and she is on the line', ((await l.locator('#wain-ai-panel').textContent().catch(() => '')) ?? '').includes('كلّمها عادي'));
  await lctx.close();
});

await section('a widget that mounts and draws nothing is a line not reached, not a button to wait for', async () => {
  // The real widget draws nothing when it cannot fetch its config — offline,
  // the provider unreachable, the agent removed: an open root and no «بدء
  // مكالمة» in it. The sheet said «جاهزة — اضغط «بدء مكالمة»» and, fifteen
  // seconds on, pointed at the button again, for ever. The other side — a
  // Start that IS drawn and not pressed is still only pointed at — is «after
  // 15 seconds on the ready screen it points at Start again», above.
  const nctx = await makeCtx(null, []);
  await nctx.addInitScript(() => { window.__noConfig = true; });
  const n = await nctx.newPage();
  await dial(n);
  // The ring-back stops once the element is on the sheet: what replaces «يرن…»
  // is what is read. It was «جاهزة», which waiting for it no longer can be.
  const mounted = await n.waitForFunction(
    () => !!document.querySelector('#wain-ai-panel elevenlabs-convai') &&
      !document.querySelector('#wain-ai-panel header')?.textContent.includes('يرن'),
    null, { timeout: 8000 }
  ).then(() => true, () => false);
  const drawn = await n.evaluate(() => document.querySelector('#wain-ai-panel elevenlabs-convai')?.shadowRoot?.querySelectorAll('button').length ?? -1).catch(() => -1);
  ok('control: the widget is on the sheet with nothing in it to press', mounted && drawn === 0, `mounted=${mounted} buttons=${drawn}`);
  // For those fifteen seconds the sheet said «جاهزة — اضغط «بدء مكالمة»» and
  // put a ring round an empty box, pointing at a button the widget never drew
  // (2 December's call-centre scan, C4). With nothing drawn she is still being
  // reached, in the words the ring already uses. The ring was coral and is the
  // sun's since 23 December: any ring is read, not one colour of it, which
  // after the change could not have failed.
  const nHeader = ((await n.locator('#wain-ai-panel header').textContent({ timeout: 2000 }).catch(() => '')) ?? '').replace(/\s+/g, ' ');
  const nPanel = (await n.locator('#wain-ai-panel').textContent({ timeout: 2000 }).catch(() => '')) ?? '';
  const nSlot = (await n.locator('#wain-ai-panel .wain-ai-slot').getAttribute('class', { timeout: 2000 }).catch(() => '')) ?? '';
  ok('while nothing is drawn the sheet says she is being reached', nHeader.includes('نوصّلك بشوق'), nHeader);
  ok('and tells the caller to press nothing', !nPanel.includes('اضغط'), nPanel.slice(0, 200));
  ok('and the empty box carries no ring pointing at it', nSlot !== '' && !/\bring-/.test(nSlot), nSlot);
  // Whichever comes: the failure, or the nudge at the button. The wait is the
  // sheet's own fifteen seconds.
  await n.waitForFunction(
    () => !!document.querySelector('#wain-ai-panel [role="alert"]') ||
      (document.querySelector('#wain-ai-panel')?.textContent ?? '').includes('للحين ما بدأت المكالمة'),
    null, { timeout: 20000 }
  ).catch(() => {});
  await n.waitForTimeout(500);
  const nt = (await n.locator('#wain-ai-panel').textContent().catch(() => '')) ?? '';
  const alert = (await n.locator('#wain-ai-panel [role="alert"]').textContent({ timeout: 1000 }).catch(() => '')) ?? '';
  ok('after the wait the sheet says the line could not be reached', alert.includes('ما قدرنا نوصلك بشوق'), alert || nt.slice(0, 160));
  ok('and does not point again at a button that is not there', !nt.includes('للحين ما بدأت المكالمة'), nt.slice(0, 200));
  ok('with «اتصل مرة ثانية» to try again', (await n.locator('#wain-ai-panel').getByRole('button', { name: 'اتصل مرة ثانية' }).count()) === 1);
  await nctx.close();
});

await section('a line that never opens fails the call, instead of «نوصّلك…» for ever', async () => {
  /**
   * Between Start and the line opening nothing timed out: the widget's SDK
   * waits on the server's first message or a close, with no timer of its own,
   * so a server that took the socket and never answered left the sheet on
   * «نوصّلك بشوق…» with no failure and no redial (2 December's call-centre scan, C9).
   * The stub holds the line closed and never opens it until asked.
   */
  const lctx = await makeCtx(null, []);
  await lctx.addInitScript(() => { window.__holdLine = true; });
  const l = await lctx.newPage();
  await dial(l);
  await startWidget(l);
  const held = await l.waitForFunction(() => typeof window.__openLine === 'function', null, { timeout: 6000 }).then(() => true, () => false);
  ok('control: Start was pressed and the line is being held closed', held);
  // A slow line is still a line: five seconds in, it is waited for.
  await l.waitForTimeout(5000);
  const early = ((await l.locator('#wain-ai-panel header').textContent({ timeout: 2000 }).catch(() => '')) ?? '').replace(/\s+/g, ' ');
  ok('five seconds in, she is still being reached, not given up on',
    early.includes('نوصّلك بشوق') && (await l.locator('#wain-ai-panel [role="alert"]').count()) === 0, early);
  const failed = await l.waitForSelector('#wain-ai-panel [role="alert"]', { timeout: 20000 }).then(() => true, () => false);
  const alert = (await l.locator('#wain-ai-panel [role="alert"]').textContent({ timeout: 1000 }).catch(() => '')) ?? '';
  ok('after its wait the sheet says the line could not be reached', failed && alert.includes('ما قدرنا نوصلك بشوق'), alert || early);
  ok('with «اتصل مرة ثانية» to try again', (await l.locator('#wain-ai-panel').getByRole('button', { name: 'اتصل مرة ثانية' }).count()) === 1);
  // The line opening after all is a session with nobody on it: it is ended.
  await l.evaluate(() => window.__openLine?.()).catch(() => {});
  await l.waitForTimeout(500);
  ok('and a line that opens after that is ended, not let back on the sheet',
    (await l.evaluate(() => window.__convaiEnded ?? 0).catch(() => 0)) >= 1 &&
      ((await l.locator('#wain-ai-panel [role="alert"]').textContent({ timeout: 1000 }).catch(() => '')) ?? '').includes('ما قدرنا نوصلك'),
    String(await l.evaluate(() => window.__convaiEnded ?? 0).catch(() => '(unread)')));
  await lctx.close();
});

await section("pressing the widget's Start from the keyboard leaves focus in the sheet", async () => {
  // The widget takes its Start away when it is pressed, and its «قبول» after
  // that, and the focused button went with each: focus fell to the page's body
  // behind the aria-modal dialog, at the moment the call starts (2 December's call-centre
  // scan, C14). The real widget, both steps, is in test:widget-csp.
  const fctx = await makeCtx(null, []);
  const f = await fctx.newPage();
  await dial(f);
  const start = f.locator('#wain-ai-panel elevenlabs-convai >> #stub-start');
  await start.waitFor({ timeout: 8000 }).catch(() => {});
  await start.focus({ timeout: 4000 }).catch(() => {});
  ok("control: the widget's Start has focus", await f.evaluate(() =>
    document.querySelector('elevenlabs-convai')?.shadowRoot?.activeElement?.id === 'stub-start').catch(() => false));
  await f.keyboard.press('Enter');
  await f.waitForTimeout(600);
  ok('control: Start was pressed, and the widget took it away', await f.evaluate(() =>
    !!window.__convaiConfig && !document.querySelector('elevenlabs-convai')?.shadowRoot?.getElementById('stub-start')).catch(() => false));
  const where = await f.evaluate(() => ({
    tag: document.activeElement?.tagName ?? null,
    inSheet: !!document.querySelector('#wain-ai-panel')?.contains(document.activeElement),
  })).catch(() => null);
  ok('focus stays in the sheet, not on the body behind the dialog', !!where?.inSheet, JSON.stringify(where));
  await fctx.close();
});

await section('the last screen recalls what she did, not a tool call that changed nothing', async () => {
  // The ended screen recaps what she last did to the page behind the sheet. A
  // failed open_place — which changed nothing — overwrote it: «ما لقيت هالمكان»
  // over a call that had opened a place, beside a «رسّلها للربع» for that very
  // place (2 December's call-centre scan, C38). On the call the failure is still said.
  const c = await makeCtx(null, []);
  const m = await c.newPage();
  await dial(m);
  await startWidget(m);
  await m.waitForFunction(() => !!window.__convaiConfig?.clientTools?.open_place, null, { timeout: 6000 }).catch(() => {});
  await m.evaluate(async () => {
    await window.__convaiConfig.clientTools.show_places({ query: 'بحر' });
    await window.__convaiConfig.clientTools.open_place({ slug: 'kuwait-towers' });
    await window.__convaiConfig.clientTools.open_place({ slug: 'no-such-place-zz' });
  }).catch(() => {});
  await m.waitForTimeout(300);
  const live = (await m.locator('#wain-ai-panel [data-last-action]').textContent({ timeout: 2000 }).catch(() => '')) ?? '';
  ok('control: on the call, the failed open is said as it happens', live.includes('ما لقيت هالمكان'), live);
  await m.getByRole('button', { name: 'إنهاء المكالمة' }).first().click({ timeout: 4000 }).catch(() => {});
  await m.waitForFunction(() => document.querySelector('#wain-ai-panel')?.textContent.includes('انتهت المكالمة'), null, { timeout: 4000 }).catch(() => {});
  const ended = (await m.locator('#wain-ai-panel').textContent({ timeout: 2000 }).catch(() => '')) ?? '';
  ok('the ended screen recalls the place she opened, not the open that failed',
    ended.includes('أبراج الكويت') && !ended.includes('ما لقيت هالمكان'), ended.slice(0, 200));
  const share = await m.locator('#wain-ai-panel a', { hasText: 'رسّلها للربع' }).getAttribute('href', { timeout: 2000 }).catch(() => null);
  ok('beside «رسّلها للربع» for that same place', !!share && share.includes('/places/kuwait-towers'), String(share));
  await c.close();
});

await section('her call centre says whether the tap reaches her, and keeps the call', async () => {
  /**
   * The chip on her card says what the tap would find (23 December): «متاحة
   * الحين» while her agent can be called, and the free call's own words while the
   * account is known to be out of credits. One that said «available» whatever
   * the case would be a promise the sheet breaks two seconds later.
   */
  const c = await makeCtx(null, []);
  const q = await c.newPage();
  const card = q.locator('section[aria-label="اتصال"]');
  const chip = () => card.textContent({ timeout: 2000 }).catch(() => '');
  const kept = () => q.evaluate(() => JSON.parse(localStorage.getItem('wain:calls:v1') ?? '[]').map((x) => `${x.who}:${x.q}`).join(' | ')).catch(() => 'unread');
  /** A call from her card, on the line, with nothing asked on it yet. */
  const onTheLine = async () => {
    await q.goto(B + '/callcenter/', { waitUntil: 'networkidle' });
    await card.locator('[data-shouq-launcher]').click({ timeout: 4000 }).catch(() => {});
    await startWidget(q);
    return q.waitForFunction(() => document.querySelector('#wain-ai-panel')?.textContent.includes('كلّمها عادي'), null, { timeout: 8000 }).then(() => true, () => false);
  };
  const hangUp = async () => {
    await q.getByRole('button', { name: 'إنهاء المكالمة' }).first().click({ timeout: 4000 }).catch(() => {});
    await q.waitForFunction(() => document.querySelector('#wain-ai-panel')?.textContent.includes('انتهت المكالمة'), null, { timeout: 4000 }).catch(() => {});
  };
  await q.goto(B + '/callcenter/', { waitUntil: 'networkidle' });
  ok('with her agent there to be called, her card says «متاحة الحين»',
    ((await chip()) ?? '').includes('متاحة الحين') && (await card.locator('[data-reachable]').count()) === 1, String(await chip()));

  ok('control: the call is on the line', await onTheLine());
  await q.evaluate(async () => {
    await window.__convaiConfig.clientTools.show_places({ query: 'قهوة' });
    await window.__convaiConfig.clientTools.show_places({ query: 'بحر' });
  }).catch(() => {});
  await hangUp();
  ok('a call is kept by the last thing she searched for on it', (await kept()) === 'shouq:بحر', await kept());
  await onTheLine();
  await q.evaluate(() => window.__convaiConfig.clientTools.open_place({ slug: 'kuwait-towers' })).catch(() => {});
  await hangUp();
  ok('…or by the place she opened, when she searched for nothing', (await kept()) === 'shouq:أبراج الكويت | shouq:بحر', await kept());
  await onTheLine();
  await hangUp();
  const three = 'shouq:null | shouq:أبراج الكويت | shouq:بحر';
  ok('…and one that asked for nothing is kept with no question', (await kept()) === three, await kept());

  await q.goto(B + '/callcenter/', { waitUntil: 'networkidle' });
  await q.evaluate(() => { window.__quota = true; });
  await card.locator('[data-shouq-launcher]').click({ timeout: 4000 }).catch(() => {});
  await startWidget(q);
  ok('control: refused for credits, and the sheet says so', await refusalSaid(q));
  ok('a call refused at the door was no call: the list is as it was', (await kept()) === three, await kept());
  await q.keyboard.press('Escape');
  await q.waitForFunction(() => !document.querySelector('#wain-ai-panel'), null, { timeout: 4000 }).catch(() => {});
  await q.waitForTimeout(200);
  ok('and her card, with no reload, says what the next tap gets instead',
    ((await chip()) ?? '').includes('ترد عليك من دليل وين') && !((await chip()) ?? '').includes('متاحة الحين'), String(await chip()));
  await c.close();
});

await section("سالم's call reaches HIS agent, and hers never reaches him", async () => {
  // A fresh page, placed from /salem's own header button — the only call
  // button on that page, persona "salem". The widget's agent-id must be his.
  const sc = await makeCtx(null, []);
  const sp = await sc.newPage();
  const sErrors = [];
  sp.on('pageerror', (e) => sErrors.push(e.message));
  await sp.goto(B + '/salem/', { waitUntil: 'networkidle' });
  await sp.locator('button[data-shouq-launcher]').first().click({ timeout: 6000 }).catch(() => {});
  await sp.waitForSelector('#wain-ai-panel', { timeout: 6000 }).catch(() => {});
  const got = await sp.waitForFunction(() => !!window.__convaiAgentId, null, { timeout: 8000 }).then(
    () => sp.evaluate(() => window.__convaiAgentId), () => null);
  ok("a call from /salem is placed to سالم's own agent", got === 'agent_test_salem_987654', String(got));
  ok("and never to شوق's", got !== 'agent_test_0123456789', String(got));
  const salemSheet = await sp.locator('#wain-ai-panel').textContent().catch(() => '');
  ok('the sheet names him, not her', salemSheet.includes('سالم') && !salemSheet.includes('شوق'), salemSheet.slice(0, 160));
  // His ready line in his grammar: «جاهز», not her «جاهزة» (14 October).
  await sp.waitForFunction(() => document.querySelector('#wain-ai-panel header')?.textContent.includes('جاهز'), null, { timeout: 8000 }).catch(() => {});
  const salemHeader = (await sp.locator('#wain-ai-panel header').textContent().catch(() => '')) ?? '';
  ok('and its ready line is in his grammar', salemHeader.includes('جاهز') && !salemHeader.includes('جاهزة'), salemHeader.slice(0, 120));
  ok('his badge is a handset, not her drawn face', (await sp.locator('#wain-ai-panel .shouq').count()) === 0);
  ok('no voice override is sent with his call either',
    await sp.evaluate(() => !document.querySelector('elevenlabs-convai')?.hasAttribute('override-voice-id')));
  // Press the widget's own Start, as the visitor would, so the call registers
  // its tools; then ask his registered tool for a query with no hit. What comes
  // back is what his agent reads, so it must be in his grammar.
  await startWidget(sp);
  await sp.waitForFunction(() => !!window.__convaiConfig?.clientTools?.show_places, null, { timeout: 8000 }).catch(() => {});
  const sNone = await sp.evaluate(() => window.__convaiConfig?.clientTools?.show_places?.({ query: 'زقزقة' }));
  ok('his tools answer in his grammar: «لا تسكت», never her «لا تسكتين»',
    /لا تسكت\.?\s*$/.test(String(sNone)) && !/تسكتين|قولي|ورشّحي/.test(String(sNone)), String(sNone));
  // His tool took the page to /search, so the last screen goes back to the chat
  // the call came from. A call from his card, below, came from no chat.
  const wayToHim = async (q) => {
    await q.getByRole('button', { name: 'إنهاء المكالمة' }).first().click({ timeout: 4000 }).catch(() => {});
    await q.waitForFunction(() => document.querySelector('#wain-ai-panel')?.textContent.includes('انتهت المكالمة'), null, { timeout: 4000 }).catch(() => {});
    return JSON.stringify(await q.locator('#wain-ai-panel a[href="/salem/"]').allTextContents().catch(() => []));
  };
  const back = await wayToHim(sp);
  ok('hung up on the page his tool opened, the way on is back to his chat', back === JSON.stringify(['رجوع لسالم']), back);
  ok('no page errors on /salem in agent mode', sErrors.length === 0, sErrors.join(' | '));
  // The same device, the other way round: his line has just failed here, so the
  // device remembers it for HIM only (agent-health, 14 October). Her call, placed
  // from her own page in this browser, still goes to her agent.
  const salemLineFailed = await sp.evaluate(() => Number(localStorage.getItem('wain:salem-off')) > 0).catch(() => false);
  ok('his typed line failed here, and the device remembers it for him', salemLineFailed);
  const hp = await sc.newPage();
  await hp.goto(B + '/find/', { waitUntil: 'networkidle' });
  await hp.locator('button[data-shouq-launcher]').first().click({ timeout: 6000 }).catch(() => {});
  const hers = await hp.waitForFunction(() => !!window.__convaiAgentId, null, { timeout: 8000 }).then(
    () => hp.evaluate(() => window.__convaiAgentId), () => null);
  ok('and her call still goes to her agent', hers === 'agent_test_0123456789', String(hers));
  await sc.close();

  // And from the page that has both buttons: his card's reaches him, not the
  // first agent on the page.
  const cc = await makeCtx(null, []);
  const cp = await cc.newPage();
  await cp.goto(B + '/callcenter/', { waitUntil: 'networkidle' });
  await cp.locator('section[aria-label="اكتب"] [data-shouq-launcher]').click({ timeout: 6000 }).catch(() => {});
  const his = await cp.waitForFunction(() => !!window.__convaiAgentId, null, { timeout: 8000 }).then(
    () => cp.evaluate(() => window.__convaiAgentId), () => null);
  ok('on her call centre, his card calls his agent', his === 'agent_test_salem_987654', String(his));
  const there = await wayToHim(cp);
  ok('…and that call goes on to his chat, not back to it', there === JSON.stringify(['اكتب لسالم']), there);
  await cc.close();
});

ok('no page errors anywhere in agent mode', errors.length === 0, errors.join(' | '));

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
await browser.close();
if (fails.length) { console.log('FAILED: ' + fails.join(' | ')); process.exit(1); }
