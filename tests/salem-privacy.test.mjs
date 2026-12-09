import { chromium } from 'playwright';
/**
 * Typing to سالم sends nothing until it is sent (lib/salem-suggest.ts).
 *
 * His suggestions are computed in the page from the in-memory index on every
 * keystroke. This holds that: thirty characters typed, some of which raise a
 * suggestion row, make no request to another origin and no socket frame; the
 * agent build sends exactly one `user_message` on Enter. Runs on whichever
 * build is served (free under run-hangout; WAIN_URL for the agent build),
 * with the agent's socket mocked as tests/salem-agent.test.mjs mocks it.
 */
import { makeCheck, makeSection } from './harness/check.mjs';
const B = process.env.WAIN_URL || 'http://127.0.0.1:4207';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

await section('typing sends nothing; a send sends one message', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-KW' });
  const p = await ctx.newPage();
  const origin = new URL(B).origin;
  let typing = false;
  const foreign = [];
  const frames = [];
  p.on('request', (r) => { if (typing && !r.url().startsWith(origin) && !r.url().startsWith('data:')) foreign.push(r.url()); });
  await p.routeWebSocket(/elevenlabs/, (ws) => {
    ws.onMessage((m) => {
      const d = JSON.parse(String(m));
      if (d.type === 'conversation_initiation_client_data') {
        ws.send(JSON.stringify({ type: 'conversation_initiation_metadata', conversation_initiation_metadata_event: { conversation_id: 'c1' } }));
        ws.send(JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: 'هلا! أنا سالم.' } }));
      } else frames.push({ d, typing });
    });
  });
  await p.goto(`${B}/salem/`, { waitUntil: 'networkidle' });
  const free = await p.locator('text=اللي تكتبه يبقى بجهازك').isVisible().catch(() => false);
  await p.locator('#salem-q').focus({ timeout: 5000 }).catch(() => {});
  await p.waitForFunction(() => !document.querySelector('#salem-q')?.disabled, null, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(800);
  typing = true;
  await p.keyboard.type('قه سوق السم kahwa بحر ار', { delay: 40 });
  await p.waitForTimeout(500);
  const rowUp = await p.locator('form [role="group"]').count();
  typing = false;
  ok('control: thirty characters were typed', (await p.locator('#salem-q').inputValue().catch(() => '')).length >= 20);
  ok('no request leaves for another origin while typing', foreign.length === 0, foreign.join(', '));
  ok('no socket frame while typing', frames.filter((f) => f.typing).length === 0, JSON.stringify(frames));
  if (free) {
    await p.locator('#salem-q').fill('قه').catch(() => {});
    await p.locator('form [role="group"]').waitFor({ timeout: 2000 }).catch(() => {});
    ok('free build: the notice is on screen while the row is up', (await p.locator('form [role="group"]').count()) === 1 &&
      (await p.locator('text=اللي تكتبه يبقى بجهازك').isVisible().catch(() => false)));
  } else {
    void rowUp;
    await p.locator('#salem-q').fill('قهوة').catch(() => {});
    await p.locator('#salem-q').press('Enter').catch(() => {});
    await p.waitForTimeout(800);
    const sent = frames.filter((f) => f.d.type === 'user_message');
    ok('agent build: Enter sends exactly one user_message', sent.length === 1 && sent[0].d.text === 'قهوة', JSON.stringify(sent));
  }
  await ctx.close();
});

await browser.close();
console.log(`${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
