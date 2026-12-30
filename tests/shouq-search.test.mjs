import { chromium } from 'playwright';

/**
 * شوق, on the search page rather than beside it.
 *
 * `answerParts` builds a real reply to every search — the place to try and
 * where it is, then when to go, or the Kuwaiti summer's warning instead where
 * the place is open to it. The page computed that and did exactly one thing
 * with it: `speak()`.
 *
 * صوت وين is off unless you turn it on, so for almost everyone the answer was
 * built and thrown away. Her call hands you here — «the search page's own
 * summary is the reply» — and the summary was inaudible and invisible at the
 * same time. A typed search met a list of cards with no sign that anybody had
 * been asked anything.
 *
 * And the mic went one way. Her call owned the only microphone on the site, so
 * the page she sends you to could be REACHED by voice and then only used by
 * typing.
 *
 * These are the two claims that must not quietly come apart again: she answers
 * in writing whether or not the voice is on, and the box listens.
 */
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
import { makeCheck, makeSection } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();
// The parts added on 2 December run inside one: a step that throws is a red
// in its own part, and the parts after it still run (harness/check.mjs).
const section = makeSection(ok);

const ANSWER = 'section[aria-label*="شوق"]';

const read = (p) =>
  p.evaluate((sel) => {
    const sec = document.querySelector(sel);
    // Her live region: the section itself until 2 December, a wrapper inside
    // it since (C13). Read wherever it is, so the checks below say which.
    const region = sec ? (sec.matches('[aria-live]') ? sec : sec.querySelector('[aria-live]')) : null;
    return {
      found: !!sec,
      live: region?.getAttribute('aria-live') ?? null,
      atomic: region?.getAttribute('aria-atomic') ?? null,
      regionText: region ? region.textContent.replace(/\s+/g, ' ').trim() : '',
      // The controls under her answer: «جوابها كامل», «اسمعها», «رسّلها للربع»
      // and «كمّل مع سالم». Inside an atomic region, each change to one of
      // them re-queues the whole card.
      regionControls: region ? region.querySelectorAll('button, details, summary').length : 0,
      regionHasSalem: !!region && region.textContent.includes('كمّل مع سالم'),
      text: sec ? sec.textContent.replace(/\s+/g, ' ').trim() : '',
      // The place links only: the card also carries «كمّل مع سالم», which is a
      // way on from the answer and not a place she names (3 October).
      links: sec ? [...sec.querySelectorAll('a[href^="/places/"]')].map((a) => a.getAttribute('href')) : [],
      liveRegions: document.querySelectorAll('[aria-live]').length,
      // The first result the SEARCH ranked, to compare against what she says.
      topResult: document.querySelector('[role="option"]')?.getAttribute('href') ?? null,
    };
  }, ANSWER);

console.log('\n── she answers in writing, with the voice switched off ──');
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'ar-KW', isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  // Her answer reads Kuwait's month and hour (3 October): January, two in the
  // afternoon, so the season cannot move what this section asserts.
  await p.clock.setFixedTime(new Date('2026-01-15T11:00:00Z'));
  await p.route('**openstreetmap.org**', (r) => r.abort());
  // «قهوة هادية» is a café's since 23 December (told.ts), and a café has no page.
  await p.goto(`${B}/search/?q=${encodeURIComponent('مكان هادي')}`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(600);

  const a = await read(p);
  ok('her answer is on the page at all', a.found, 'no section labelled شوق');
  ok('and صوت وين really is off — this is not the spoken path',
    await p.evaluate(() => !JSON.parse(localStorage.getItem('wain:voice') ?? 'false')));
  ok('she opens with «جرّب» and the place, not a result count',
    /^شوق ?جرّب /.test(a.text), a.text.slice(0, 80));
  // The header said «شوق — أقترح عليك:» until 3 October, the spoken intro
  // echoed on screen. The intro went from the answer and the header with it.
  ok('the header is her name alone',
    (await p.locator(`${ANSWER} h2`).textContent()) === 'شوق', await p.locator(`${ANSWER} h2`).textContent());
  ok('she says when to go, as «روح …»', a.text.includes('روح '), a.text);
  ok('and offers no second place — that is the next card in the list',
    !a.text.includes('وإذا تبي غيره'), a.text);

  /**
   * The one thing that makes this an answer rather than a caption: she must
   * recommend what the search actually ranked first. Two code paths, one
   * conclusion — if they ever disagree, the page argues with itself.
   */
  ok('the place she recommends is the one the search ranked first',
    !!a.topResult && a.links[0] === a.topResult, `${a.links[0]} vs ${a.topResult}`);

  ok('the one place she names is a link to it',
    a.links.length === 1 && a.links[0]?.startsWith('/places/'), a.links.join(' · '));

  console.log('\n── and the page announces one thing, not two ──');
  ok('exactly one live region on the page', a.liveRegions === 1, `${a.liveRegions} regions`);
  ok('and it is hers', a.live === 'polite' && a.atomic === 'true', `${a.live}/${a.atomic}`);
  // The region is her words, not the buttons under them (C13, 2 December).
  ok('it holds her name and the place she names', a.regionText.startsWith('شوق') && a.regionText.includes('جرّب '), a.regionText.slice(0, 80));
  ok('and none of the controls under the answer', a.regionControls === 0 && !a.regionHasSalem,
    `${a.regionControls} control(s)${a.regionHasSalem ? ', «كمّل مع سالم»' : ''}`);
  await ctx.close();
}

console.log('\n── the season and the hour are Kuwait\'s, and they change the answer ──');
{
  /* «قهوة» at two in an August afternoon led with a tea house in an open
     courtyard and then said «لا تروح إلا بعد المغرب» about it — after «أحلى
     وقت: العصر». Now the heat line replaces the best time, a place the sun
     ruins is not first by day, and at night neither applies. */
  const at = async (q, iso) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'ar-KW', isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    await p.clock.setFixedTime(new Date(iso));
    await p.route('**openstreetmap.org**', (r) => r.abort());
    await p.goto(`${B}/search/?q=${encodeURIComponent(q)}`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(500);
    const r = await read(p);
    await ctx.close();
    return r;
  };
  const AFTERNOON = '2026-08-15T11:00:00Z'; // 14:00 in Kuwait
  const NIGHT = '2026-08-15T18:00:00Z'; //     21:00 in Kuwait
  const sea = await at('بحر', AFTERNOON);
  ok('a beach at two in an August afternoon: the heat line', sea.text.includes('لا تروح إلا عقب المغرب'), sea.text);
  // A caution, so it is announced with the answer: moving the region onto the
  // heading's own block would have left it out (C13's review).
  ok('and the heat line is in her live region', sea.regionText.includes('لا تروح إلا عقب المغرب'), sea.regionText);
  ok('…instead of «go in the afternoon», not beside it', !/روح (من )?العصر/.test(sea.text), sea.text);
  const seaNight = await at('بحر', NIGHT);
  ok('the same beach at nine at night is not told to wait for sunset', !seaNight.text.includes('لا تروح إلا عقب المغرب'), seaNight.text);
  const coffee = await at('قهوة', AFTERNOON);
  ok('«قهوة» in an August afternoon does not lead with an open courtyard',
    !coffee.text.includes('مقاهي المباركية') && !coffee.text.includes('كافيهات شارع الخليج'), coffee.text);
  ok('and what she names is still the first result on the page', coffee.links[0] === coffee.topResult, `${coffee.links[0]} vs ${coffee.topResult}`);
  /* «وين أروح الحين» found nothing and she said «ما لقيت شي». */
  const now = await at('وين أروح الحين', AFTERNOON);
  ok('«وين أروح الحين» gets a place, not «ما لقيت شي»', now.links.length === 1 && !now.text.includes('ما لقيت'), now.text);
  ok('and the list leads with the same place', now.links[0] === now.topResult, `${now.links[0]} vs ${now.topResult}`);
}

console.log('\n── an empty box gets nothing; a failed search gets the most important turn ──');
/**
 * This used to assert the opposite of what it asserts now, and the old
 * assertion was the bug.
 *
 * «nothing to answer means nothing to say» sounds right and is wrong for the
 * one case that matters. `answerParts` has a no-results branch returning the
 * line written for exactly this moment — «ما لقيت شي بهالكلمة. قول لي الجو
 * اللي تبيه — قهوة، بحر، مطعم، ولا طلعة عيال.» — which names the four things
 * she is good at instead of telling somebody their word was too long. It is
 * also `search-empty` in the clip library, so the generator would have paid to
 * record a sentence that could never play: the page guarded on `hits.length`
 * both when computing her answer AND when rendering it.
 *
 * A service call never goes quiet on a failed lookup. An empty box is not a
 * failed lookup — nobody has asked anything yet — so that half stands.
 */
{
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}/search/`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(400);
  ok('an empty box gets no answer block', !(await read(p)).found);

  await p.goto(`${B}/search/?q=${encodeURIComponent('زقزقة')}`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(500);
  const none = await read(p);
  ok('a query with no results still gets an answer from her', none.found, JSON.stringify(none.text));
  ok('and it is the line that says what to try, not that the search failed',
    none.text.includes('قول لي الجو اللي تبيه'), none.text);
  ok('she names things she can actually find', ['قهوة', 'بحر', 'مطعم'].every((w) => none.text.includes(w)));
  ok('she recommends no place, having found none', none.links.length === 0, none.links.join(' '));
  ok('the empty-state card is still there to browse from',
    (await p.locator('.border-dashed a[href^="/explore/?category="]').count()) >= 6);
  // Its heading said the miss a second time, under hers, until 22 December.
  ok('and it does not say the miss again', (await p.locator('text=ما لقينا شي').count()) === 0);
  // The card's own advice line moved into hers — one «try this», not two.
  ok('and its advice is not repeated underneath her',
    (await p.locator('text=جرّب كلمة أقصر').count()) === 0);
  await ctx.close();
}

console.log('\n── the box carries no voice control; the call is one link away ──');
{
  /**
   * This block used to drive the query box's own microphone: stub the engine,
   * press the mic, feed interim results, watch them land in the field while
   * the search ran on them mid-sentence.
   *
   * That mic went first, for شوق's call button in its place. The call button
   * went next, 1 October: the owner asked for ONE way to call her, and that is
   * /find's. A call placed there still ends here — the sentence in the box and
   * the answer read back, measured end to end in shouq-flow.test.mjs.
   *
   * So the box carries no voice control at all, «كلّم شوق» under it is a link
   * to her call centre, and the button's own promises are asserted where it
   * now lives.
   */
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'ar-KW', isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}/search/`, { waitUntil: 'networkidle' });

  const shouq = (pg) => pg.locator('button[aria-label*="\u0648\u064a\u0646 AI"]');
  // Was «the box carries her call button»; it is the opposite since 1 October.
  ok('the box carries no call button', (await shouq(p).count()) === 0);
  ok('and names the call as a link to her call centre instead',
    await p.locator('[data-browse] a[href="/callcenter/"]', { hasText: 'كلّم شوق' }).isVisible());
  await p.locator('input[type="search"]').tap();
  await p.waitForSelector('[data-search-panel]').catch(() => {});
  ok('under the box as well, while it is being used',
    (await p.locator('[data-search-panel] a[href="/callcenter/"]', { hasText: 'كلّم شوق' }).count()) === 1 && (await p.locator('[data-search-panel] button[aria-controls="wain-ai-panel"]').count()) === 0);
  await p.getByRole('button', { name: 'إلغاء' }).tap().catch(() => {});

  ok('the old dictation mic is gone',
    (await p.locator('button[aria-label="\u0627\u0633\u0623\u0644 \u0634\u0648\u0642 \u0628\u0635\u0648\u062a\u0643"]').count()) === 0);
  ok('and no second voice button took its place',
    (await p.locator('button[aria-label*="\u0627\u0633\u062a\u0645\u0627\u0639"]').count()) === 0);

  // The two promises the box's button made, read off the one that is left.
  await p.goto(`${B}/find/`, { waitUntil: 'networkidle' });
  ok('/find carries her call button', (await shouq(p).count()) === 1);
  // evaluateAll: with no button a bare getAttribute waits 30s and throws,
  // cancelling the section after this one.
  const attr = (n) => shouq(p).evaluateAll((es, n) => es[0]?.getAttribute(n) ?? null, n);
  // Closed, it names no panel: the panel is not on the page to name.
  ok('it names no panel while closed', (await attr('aria-controls')) === null);
  ok('and reports itself closed until it is pressed', (await attr('aria-expanded')) === 'false');
  await ctx.close();
}

console.log('\n── a question asked out loud is repeated back ──');
{
  /**
   * شوق's call hands the question over in session storage so she can echo what
   * she heard. That echo was audio-only too, so arriving from a spoken
   * question looked identical to typing one.
   */
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.addInitScript(() => {
    try { sessionStorage.setItem('wain:asked', 'قهوة هادية'); } catch { /* private mode */ }
  });
  await p.goto(`${B}/search/?q=${encodeURIComponent('قهوة هادية')}`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(700);
  const a = await read(p);
  ok('she repeats the question she was asked', a.text.includes('قهوة هادية؟'), a.text.slice(0, 90));
  await ctx.close();
}

/**
 * A device voice that speaks for a while and then ends, the way a real one
 * does: `speaking` stays true for 600ms per sentence, so «وقّف الصوت» is on
 * screen long enough to be seen.
 */
const deviceVoice = () => {
  class Utt { constructor(t) { this.text = t; } }
  window.SpeechSynthesisUtterance = Utt;
  const synth = {
    speaking: false, pending: false,
    speak(u) { synth.speaking = true; setTimeout(() => { synth.speaking = false; u.onend?.(); }, 600); },
    cancel() { synth.speaking = false; },
    getVoices() { return [{ lang: 'ar-KW', name: 'stub', voiceURI: 'stub', localService: true }]; },
    addEventListener() {}, removeEventListener() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
};

/**
 * A free call: the phone's recogniser, scripted, and the device voice above.
 * `stayOpen` connects and then only listens, so the call is still on the line
 * when the test acts on it; otherwise it hears `transcript`, answers, and
 * shrinks to the bar over the results.
 */
const freeCall = async (ctx, { transcript = 'قهوة هادية', stayOpen = false } = {}) => {
  await ctx.addInitScript(deviceVoice);
  await ctx.addInitScript(({ transcript, stayOpen }) => {
    class Rec {
      start() {
        setTimeout(() => this.onstart?.(), 120);
        if (stayOpen) return;
        setTimeout(() => this.onresult?.({ results: [[{ transcript }]] }), 320);
        setTimeout(() => this.onend?.(), 720);
      }
      stop() { this.onend?.(); }
      abort() { setTimeout(() => { this.onerror?.({ error: 'aborted' }); this.onend?.(); }, 30); }
    }
    window.SpeechRecognition = Rec;
  }, { transcript, stayOpen });
};

/**
 * With the voice on, what a search says and when. The element is a stand-in:
 * it notes each recording with its time, and takes `ms` to say it.
 */
const spokenSearch = async ({ ms = 40, touch = false } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, locale: 'ar-KW', isMobile: touch, hasTouch: touch,
  });
  await ctx.addInitScript(deviceVoice);
  await ctx.addInitScript((ms) => {
    localStorage.setItem('wain-voice-enabled', '1');
    window.__clips = [];
    window.__paused = 0;
    HTMLMediaElement.prototype.play = function () {
      const file = (this.src || '').split('/').pop();
      if (/\.mp3$/.test(file)) {
        window.__clips.push({ file, at: performance.now() });
        clearTimeout(this.__end);
        this.__end = setTimeout(() => this.onended?.(new Event('ended')), ms);
      }
      this.__on = true;
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () { this.__on = false; clearTimeout(this.__end); window.__paused++; };
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', { configurable: true, get() { return !this.__on; } });
  }, ms);
  const p = await ctx.newPage();
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}/search/`, { waitUntil: 'networkidle' });
  const box = p.locator('input[type="search"]').first();
  await box.click({ timeout: 4000 });
  const clips = () => p.evaluate(() => window.__clips);
  const until = (n) => p.waitForFunction((n) => window.__clips.length >= n, n, { timeout: 5000 }).then(() => true, () => false);
  return { ctx, p, box, clips, until };
};

await section('the second small talk is answered out loud too', async () => {
  /**
   * «Already said» was judged by the results, and a goodbye and a thank-you
   * have none, either of them: after «مع السلامة» was answered, «شكراً» got
   * silence (22 December).
   */
  const { ctx, p, box, clips, until } = await spokenSearch();
  await box.fill('مع السلامة');
  ok('control: the goodbye is answered', await until(1), JSON.stringify(await clips()));
  await p.waitForTimeout(500);
  const before = (await clips()).length;
  await box.fill('شكراً');
  ok('and so is the thank-you after it', await until(before + 1), JSON.stringify((await clips()).map((c) => c.file)));
  await ctx.close();
});

await section('typing again stops her, and the next answer is said whole', async () => {
  const { ctx, p, box, clips, until } = await spokenSearch({ ms: 3000 });
  await box.fill('قهوة');
  ok('control: she is in the middle of an answer', await until(1), JSON.stringify(await clips()));
  await p.waitForTimeout(200);
  const paused = await p.evaluate(() => window.__paused);
  await box.pressSequentially(' ه');
  await p.waitForTimeout(150);
  ok('the next letter stops her', (await p.evaluate(() => window.__paused)) > paused);
  const n = (await clips()).length;
  await p.waitForTimeout(400);
  ok('and she says nothing over the typing', (await clips()).length === n, JSON.stringify(await clips()));
  await box.fill('بحر');
  ok('then the new answer comes from its first sentence', await until(n + 1), JSON.stringify((await clips()).map((c) => c.file)));
  await ctx.close();

  // On a phone what is typed is a draft, and the page she is reading from does
  // not change under it: the letter has to stop her by itself.
  const phone = await spokenSearch({ touch: true, ms: 3000 });
  await phone.box.pressSequentially('قهوة', { delay: 40 });
  await phone.p.keyboard.press('Enter');
  ok('control: on a phone too she is answering', await phone.until(1), JSON.stringify(await phone.clips()));
  await phone.p.waitForTimeout(200);
  const quiet = await phone.p.evaluate(() => window.__paused);
  await phone.box.tap();
  await phone.box.pressSequentially('ب');
  await phone.p.waitForTimeout(150);
  ok('and a letter in the box stops her', (await phone.p.evaluate(() => window.__paused)) > quiet);
  await phone.ctx.close();
});

await section('a question sent with the keyboard\'s «بحث» is not waited on', async () => {
  /**
   * Typing is given time to go on (700ms). «بحث» says the question is finished,
   * and the wait was the same 900ms: a phone sat silent after its own search
   * key. It also ignored the key when it came right after the last letter.
   */
  const { ctx, p, box, clips, until } = await spokenSearch({ touch: true });
  await box.pressSequentially('قهوة', { delay: 60 });
  const t0 = await p.evaluate(() => performance.now());
  await p.keyboard.press('Enter');
  ok('control: she answers', await until(1), JSON.stringify(await clips()));
  const took = Math.round(((await clips())[0]?.at ?? 1e9) - t0);
  ok('soon after the key, not after the typing\'s wait', took < 600, `${took}ms`);
  ok('and the keyboard is put away', await p.evaluate(() => document.activeElement?.tagName !== 'INPUT'));
  await ctx.close();
});

await section('her answer is announced once, not again each time «اسمعها» flips', async () => {
  /**
   * The answer card was itself the live region, `aria-atomic`, and «اسمعها»
   * sat inside it. The button reads «وقّف الصوت» while she speaks and
   * «اسمعها» after, so every spoken answer changed the region twice more, and
   * each change asked a screen reader to read the whole card again — over the
   * device voice reading the same words (C13, 2 December).
   */
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-KW' });
  await ctx.addInitScript(deviceVoice);
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-01-15T11:00:00Z'));
  await p.route('**openstreetmap.org**', (r) => r.abort());
  await p.goto(`${B}/search/?q=${encodeURIComponent('قهوة')}`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(500);
  const watching = await p.evaluate((sel) => {
    const sec = document.querySelector(sel);
    const region = sec ? (sec.matches('[aria-live]') ? sec : sec.querySelector('[aria-live]')) : null;
    if (!region) return false;
    window.__region = region;
    window.__regionChanges = 0;
    // Additions and text, which is what a polite region announces by default.
    new MutationObserver((list) => {
      window.__regionChanges += list.filter((m) => m.type === 'childList' || m.type === 'characterData').length;
    }).observe(region, { childList: true, characterData: true, subtree: true });
    // And what the button said, from outside the region, as the control.
    window.__labels = [];
    const btn = [...sec.querySelectorAll('button')].find((b) => b.textContent.includes('اسمعها'));
    if (btn) new MutationObserver(() => window.__labels.push(btn.textContent.trim()))
      .observe(btn, { childList: true, characterData: true, subtree: true });
    return !!btn;
  }, ANSWER);
  ok('control: her region and «اسمعها» are on the page', watching);
  await p.getByRole('button', { name: 'اسمعها' }).click({ timeout: 4000 });
  await p.waitForFunction(() => window.__labels.some((l) => l.includes('وقّف الصوت')), null, { timeout: 4000 }).catch(() => {});
  await p.waitForFunction(() => window.__labels.at(-1)?.includes('اسمعها'), null, { timeout: 6000 }).catch(() => {});
  const labels = await p.evaluate(() => window.__labels);
  ok('control: the button said «وقّف الصوت» while she spoke, and «اسمعها» after',
    labels.some((l) => l.includes('وقّف الصوت')) && labels.at(-1)?.includes('اسمعها'), labels.join(' → '));
  const changes = await p.evaluate(() => window.__regionChanges);
  // An observer on a node that was swapped out watches nothing and counts 0,
  // so a region remounted between the two reads would pass without being
  // tested: the zero counts only on the node that is still her region.
  const same = await p.evaluate((sel) => {
    const sec = document.querySelector(sel);
    const now = sec ? (sec.matches('[aria-live]') ? sec : sec.querySelector('[aria-live]')) : null;
    return !!window.__region && window.__region.isConnected && now === window.__region;
  }, ANSWER).catch(() => false);
  ok('control: the region watched is still her region on the page', same);
  ok('and her live region did not change while it did', same && changes === 0,
    `${changes} change(s) in the region${same ? '' : ', on a node no longer on the page'}`);
  await ctx.close();
});

await section('with the call bar up, Tab never lands a control under it', async () => {
  /**
   * After a free call the call is a bar at the foot of the results, 61px,
   * above the tab bar where the tab bar is drawn. Keyboard focus scrolled a
   * result just to the viewport's foot, which is under the bar: a card 95%
   * hidden at 1280×800 and at 390×844, «رسّلها» wholly (C15, WCAG 2.4.11).
   * The page's scroll padding counted the tab bar alone.
   *
   * Reduced motion, so focus scrolls instantly: a smooth scroll ends in the
   * same place, and each stop can be read at once instead of waited out.
   * Stops in the bar itself and in the tab bar are where Tab leaves the page,
   * and they sit under the bar's top by definition.
   */
  const cases = [
    ['390×844', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, false],
    ['1280×800', { viewport: { width: 1280, height: 800 } }, false],
    // Installed on a tablet or a computer, the tab bar is drawn at every
    // width and the bar sits on it.
    ['1280×800 installed', { viewport: { width: 1280, height: 800 } }, true],
  ];
  for (const [label, opts, installed] of cases) {
    const ctx = await browser.newContext({ ...opts, locale: 'ar-KW', reducedMotion: 'reduce' });
    await freeCall(ctx, { transcript: 'الكويت' });
    const p = await ctx.newPage();
    await p.route('**openstreetmap.org**', (r) => r.abort());
    await p.goto(`${B}/find/`, { waitUntil: 'networkidle' });
    await p.locator('button[data-shouq-launcher]').first().click({ timeout: 4000 });
    const bar = p.locator('#wain-ai-bar');
    const up = await bar.waitFor({ state: 'visible', timeout: 9000 }).then(() => true, () => false);
    if (installed) await p.evaluate(() => { document.documentElement.dataset.standalone = 'true'; });
    await p.waitForTimeout(300);
    ok(`${label}: control: the call landed on /search as the bar`, up && new URL(p.url()).pathname === '/search/', p.url());
    // The height globals.css reserves for it: if the bar grows, the reserve
    // has to grow with it.
    const h = await bar.evaluate((e) => e.getBoundingClientRect().height).catch(() => null);
    ok(`${label}: the bar is 61px tall, as globals.css counts it`, h !== null && Math.abs(h - 61) < 0.5, String(h));
    // From a fixed point, the skip link at the top of the page, never from
    // wherever focus was. blur() leaves Chromium's sequential-navigation
    // start on the element it blurred, so once the bar takes the focus the
    // sheet had (C16), the first Tab went to the bar's × and the walk ended
    // with no stops, and nothing under the bar to fail on.
    const start = await p.evaluate(() => {
      window.scrollTo(0, 0);
      const skip = document.querySelector('a[href="#main-content"]');
      skip?.focus();
      return document.activeElement === skip && !!skip;
    }).catch(() => false);
    ok(`${label}: control: the walk starts at the skip link`, start);
    const covered = [];
    const stuck = [];
    let stops = 0;
    for (let i = 0; i < 200; i++) {
      await p.keyboard.press('Tab');
      await p.waitForTimeout(30);
      const r = await p.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const bar = document.getElementById('wain-ai-bar');
        if (!bar) return { gone: true };
        if (bar.contains(el) || el.closest('nav.app-chrome')) return { end: true };
        const b = bar.getBoundingClientRect();
        const e = el.getBoundingClientRect();
        const name = (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 30);
        const column = el.closest('aside');
        const sticky = !!column && getComputedStyle(column).position === 'sticky';
        return { name, top: e.top, bottom: e.bottom, barTop: b.top, sticky };
      });
      if (!r) continue;
      if (r.gone) { covered.push('the bar went away'); break; }
      if (r.end) break;
      stops++;
      // Its focus ring draws 4px outside it, and the ring has to clear the bar too.
      if (r.bottom + 4 <= r.barTop + 0.5) continue;
      const where = `«${r.name}» ${Math.round(r.top)}..${Math.round(r.bottom)} / bar ${Math.round(r.barTop)}`;
      // Installed, the bar stands on the tab bar, and the pins at the foot of
      // the desktop's sticky map are under the two of them. Scroll padding
      // cannot move them — the column does not scroll — and the map's height
      // is SearchMap's to fit (TALL_CHROME_PX counts neither bar). Open, and
      // counted apart so it cannot hide a result under the bar.
      if (installed && r.sticky) stuck.push(where);
      else covered.push(where);
    }
    ok(`${label}: control: Tab walked the results (${stops} stops)`, stops >= 30, `${stops} stops`);
    ok(`${label}: no stop, ring included, is under the bar`, covered.length === 0, `${covered.length}: ${covered.slice(0, 5).join(' · ')}`);
    if (stuck.length) console.log(`      (open: ${stuck.length} pin(s) in the sticky map under the bars: ${stuck.join(' · ')})`);
    await ctx.close();
  }
});

await section('closed from the keyboard, the call leaves no ring round the whole page', async () => {
  /**
   * Escape closes the sheet, and on /search nothing else can hold focus, so it
   * falls back to <main> (UX survey M15, 26 November). Focus that follows a
   * key is :focus-visible, and the browser drew its own outline round all of
   * <main>: a thin dark frame round the page (C37, 2 December). <main> is not
   * a control, so nothing about it is to be pressed.
   */
  for (const [label, opts] of [
    ['390×844', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
    ['1280×800', { viewport: { width: 1280, height: 800 } }],
  ]) {
    const ctx = await browser.newContext({ ...opts, locale: 'ar-KW' });
    await freeCall(ctx, { stayOpen: true });
    const p = await ctx.newPage();
    await p.route('**openstreetmap.org**', (r) => r.abort());
    await p.goto(`${B}/find/`, { waitUntil: 'networkidle' });
    await p.locator('button[data-shouq-launcher]').first().focus({ timeout: 4000 });
    await p.keyboard.press('Enter');
    const live = await p.waitForFunction(() => document.querySelector('#wain-ai-panel')?.textContent.includes('متصل'), null, { timeout: 6000 })
      .then(() => true, () => false);
    ok(`${label}: control: the call is on the line, on /search`, live && new URL(p.url()).pathname === '/search/', p.url());
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    const f = await p.evaluate(() => {
      const el = document.activeElement;
      const cs = getComputedStyle(el);
      return { tag: el.tagName, visible: el.matches(':focus-visible'), outline: `${cs.outlineStyle} ${cs.outlineWidth}`, shadow: cs.boxShadow };
    });
    ok(`${label}: control: focus fell back to <main>, from a key`, f.tag === 'MAIN' && f.visible, JSON.stringify(f));
    ok(`${label}: and no outline or ring is drawn round it`,
      (f.outline.startsWith('none') || f.outline.endsWith(' 0px')) && f.shadow === 'none', JSON.stringify(f));
    await ctx.close();
  }
});

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
await browser.close();
if (fails.length) { console.log('FAILED: ' + fails.join(' | ')); process.exit(1); }
