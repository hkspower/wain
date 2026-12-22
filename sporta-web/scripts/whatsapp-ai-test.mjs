#!/usr/bin/env node
// SPORTA AI ON WHATSAPP, end to end on the rig's database: signed webhooks in, answers out to a stand-in for Meta.
// Nothing reaches Meta. Needs the rig (npm run sandbox). Its own PHP server, its own config file; cleans up its rows.
import { spawn, execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'

const RIG = process.env.BASE || 'http://127.0.0.1:8096'
const STORE = resolve('dropin/php-store')
const tmp = mkdtempSync(join(tmpdir(), 'wa-ai-'))
const PHONE_ID = '111222333444', TOKEN = 'test-token-abcdefghijklmnop', SECRET = 'a'.repeat(32)
let ok = 0, fail = 0
const is = (c, name, detail = '') => { if (c) { ok++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail) } }
const sql = (q) => execFileSync('mariadb', ['sporta', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim()
const clean = () => sql("delete from settings where name = 'whatsapp_ai'; delete from rate_limit; update admin_users set failed_attempts = 0, locked_until = null")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Meta: records what it is sent
const sent = []
let refuse = false
const meta = createServer((req, res) => {
  let b = ''
  req.on('data', (c) => { b += c }).on('end', () => {
    res.setHeader('Content-Type', 'application/json')
    if (req.headers.authorization !== 'Bearer ' + TOKEN) { res.statusCode = 401; return res.end('{"error":{"message":"Invalid OAuth access token.","code":190}}') }
    if (req.method === 'GET') return res.end(JSON.stringify({ display_phone_number: '+965 2209 1914', verified_name: 'Sporta' }))
    if (refuse) { res.statusCode = 400; return res.end('{"error":{"message":"no","code":131026}}') }
    sent.push({ path: req.url, ...JSON.parse(b) })
    res.end('{"messages":[{"id":"wamid.out"}]}')
  })
}).listen(0, '127.0.0.1')
await new Promise((r) => meta.once('listening', r))

const MAIL = join(tmp, 'mail'); mkdirSync(MAIL)
writeFileSync(join(tmp, 'config.php'), `<?php $c = require ${JSON.stringify(join(STORE, 'config.php'))};
  return array_merge($c, ['whatsapp_ai_api_base' => 'http://127.0.0.1:${meta.address().port}', 'mail_from' => 'rig@sporta.com.kw', 'mail_reply_to' => 'rig@sporta.com.kw', 'n8n_webhook' => '', 'ai_key' => '']);`)
const servers = []
async function serve(dir) {
  const port = 8600 + Math.floor(Math.random() * 300)
  const p = spawn('php', ['-d', `sendmail_path=sh ${resolve('scripts/fake-mta.sh')} ${MAIL}`, '-S', `127.0.0.1:${port}`, '-t', dir],
    { env: { ...process.env, SPORTA_API_CONFIG_FILE: join(tmp, 'config.php') }, stdio: 'ignore' })
  servers.push(p)
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${port}/api.php?r=brands`); break } catch { await sleep(100) } }
  return `http://127.0.0.1:${port}/whatsapp-webhook.php`
}
// async: the stand-in for Meta lives in this process and must be free to answer
const php = async (code) => (await promisify(execFile)('php', ['-r', `require '${STORE}/store.php'; require '${STORE}/whatsapp-ai.php'; $db = store_db(); $cfg = store_config(); ${code}`],
  { encoding: 'utf8', env: { ...process.env, SPORTA_API_CONFIG_FILE: join(tmp, 'config.php') } })).stdout

let n = 0
const msg = (text, o = {}) => ({ from: '96599887766', id: 'wamid.' + ++n, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text }, ...o })
const hook = (value) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: PHONE_ID }, ...value } }] }] })
const sign = (raw, key = SECRET) => 'sha256=' + createHmac('sha256', key).update(raw).digest('hex')
let URL_ = ''
const post = (raw, sig = sign(raw), url = URL_) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(sig ? { 'X-Hub-Signature-256': sig } : {}) }, body: raw }).then(async (r) => { await r.text(); return r.status })
/** Sends messages and waits for the answer (or for silence). */
async function say(m, want = 1, url = URL_) {
  const before = sent.length
  await post(hook({ messages: [m] }), undefined, url)
  for (let i = 0; i < 40 && sent.length < before + want; i++) await sleep(50)
  if (want === 0) await sleep(400)
  return sent.slice(before).map((x) => x.text.body)
}
const mails = () => readdirSync(MAIL).map((f) => readFileSync(join(MAIL, f), 'utf8'))

clean()
let browser
try {
  URL_ = await serve(STORE)
  is(await post(hook({ messages: [msg('hi')] })) === 404, 'before it is set up the address does not exist')

  // the owner's form
  const saved = JSON.parse(await php(`echo json_encode(wa_ai_save($db, $cfg, ['enabled' => true, 'phone_id' => '${PHONE_ID}', 'token' => '${TOKEN}', 'secret' => '${SECRET}']));`))
  is(saved.enabled && saved.token_set && saved.secret_set && !JSON.stringify(saved).includes(TOKEN) && !JSON.stringify(saved).includes(SECRET), 'saving never sends the token or the secret back', JSON.stringify(saved))
  const again = JSON.parse(await php(`echo json_encode(wa_ai_save($db, $cfg, ['enabled' => true, 'phone_id' => '${PHONE_ID}', 'token' => '', 'secret' => '']));`))
  is(again.token_set && again.verify === saved.verify && /^[a-f0-9]{32}$/.test(saved.verify), 'empty boxes keep what is saved, and the verify token stays the same')
  is(/"ok":true.*2209 1914/.test(await php('echo json_encode(wa_ai_test($db, $cfg), JSON_UNESCAPED_SLASHES);')), 'the connection check names the number')

  // Meta's two requests
  const verify = (t, c = '12345') => fetch(`${URL_}?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=${c}`).then(async (r) => r.status + ' ' + (await r.text()))
  is(await verify(saved.verify) === '200 12345', 'Meta’s check gets its challenge back')
  is((await verify('wrong')).startsWith('403') && (await verify(saved.verify, '<b>x')).startsWith('403'), 'a wrong token or a challenge with markup does not')
  const raw = hook({ messages: [msg('hi')] })
  is(await post(raw, '') === 403 && await post(raw, sign(raw, 'b'.repeat(32))) === 403 && await post(raw + ' ', sign(raw)) === 403, 'an unsigned, wrongly signed or changed body is refused')
  is(sent.length === 0, 'and answered by nobody')

  // answers
  let a = await say(msg('how long is delivery?'))
  is(/24/.test(a[0]) && /automatic assistant/.test(a[0]) && sent.at(-1).to === '96599887766' && sent.at(-1).path === `/${PHONE_ID}/messages`, 'an English question is answered, and it says it is a machine', a[0])
  a = await say(msg('متى يوصل الطلب؟'))
  is(/\p{Script=Arabic}/u.test(a[0]) && !/المساعد الآلي/.test(a[0]), 'an Arabic one in Arabic; the notice comes once a day', a[0])
  a = await say(msg('wain talabi'))
  is(/\p{Script=Arabic}/u.test(a[0]), 'Arabic typed in Latin letters is answered in Arabic', a[0])
  a = await say(msg('do you have a hoodie or jacket?'))
  is(/\*[^*]+\*\nKWD \d+\.\d{3}/.test(a[0]) && /https:\/\/www\.sporta\.com\.kw\/product\/[\w-]+\?lang=en/.test(a[0]) && !a[0].includes('undefined'), 'products come as names, prices and links', a[0])
  const all = []
  for (const q of ['do you do wholesale?', 'عندكم جملة؟', 'my payment failed but money was taken']) { sql('delete from rate_limit'); all.push(...await say(msg(q))) }
  is(all.length === 3 && all.every((t) => /agent|موظف/.test(t)), 'an answer that needs a person says how to reach one here', all.join(' || '))
  // every sentence the assistant can send, for the words "WhatsApp us" that make no sense inside WhatsApp
  const left = JSON.parse(await php(`require '${STORE}/assistant.php'; $c = assistant_effective_config($db, $cfg); $o = [];
    foreach (assistant_canned_keys() as $k) foreach ([true, false] as $ar) { $r = wa_ai_wording((string) assistant_canned($c, $k, $ar)); if (preg_match('/(?:WhatsApp|واتساب).{0,20}965/u', $r)) $o[] = $r; } echo json_encode($o, JSON_UNESCAPED_UNICODE);`))
  is(left.length === 0, 'no fixed answer says "WhatsApp us" inside WhatsApp', left.slice(0, 2).join(' || '))

  // once, on time, ours
  const twice = msg('how can I pay?')
  a = await say(twice); const b = await say(twice, 0)
  is(a.length === 1 && b.length === 0, 'the same message delivered twice is answered once')
  is((await say(msg('hi', { timestamp: String(Math.floor(Date.now() / 1000) - 7200) }), 0)).length === 0, 'a two-hour-old message is not answered')
  let before = sent.length
  await post(hook({ metadata: { phone_number_id: '999' }, messages: [msg('hi')] })); await post(hook({ statuses: [{ id: 'x', status: 'read' }] })); await sleep(400)
  is(sent.length === before, 'another number’s messages and read receipts are ignored')
  is((await say(msg('👍'), 0)).length === 0 && (await say({ ...msg(''), type: 'reaction', reaction: { emoji: '❤️' } }, 0)).length === 0, 'a thumbs-up or a reaction gets no answer')
  a = await say({ ...msg(''), type: 'audio', audio: { id: '1' } })
  is(/typed messages/.test(a[0]) && /المكتوبة/.test(a[0]), 'a voice note is told, in both languages, that only text is read')
  await say(msg('hi', { from: undefined, from_user_id: 'KW.1234' }))
  is(sent.at(-1).recipient === 'KW.1234' && !('to' in sent.at(-1)), 'a customer with a hidden number is answered through Meta’s id')

  // a person
  a = await say(msg('Agent!', { from: '96555512345' }))
  is(/will contact you/.test(a[0]) && mails().length === 1 && /96555512345/.test(mails()[0]), '"agent" e-mails the shop with the number', a[0])
  is((await say(msg('my order is late, card 4111 1111 1111 1111', { from: '96555512345' }), 0)).length === 0, 'then the assistant is quiet')
  is(mails().length === 2 && !mails().join().includes('4111 1111'), 'and what the customer adds reaches the shop, without the card number')
  a = await say(msg('موظف، انخصم المبلغ مرتين', { from: '96555599999' }))
  is(/وصلت رسالتك/.test(a[0]) && mails().some((m) => m.includes('96555599999')), 'the word first and the details after it works too', a[0])
  is((await say(msg('how can I pay?', { from: '96566600000' }))).length === 1, 'other customers are still answered')
  a = await say(msg('bot', { from: '96555512345' }))
  is(/again/.test(a[0]) && (await say(msg('how can I pay?', { from: '96555512345' }))).length === 1, '"bot" brings the assistant back')
  await post(hook({ message_echoes: [{ from: '96522091914', to: '96566600000', id: 'e1', timestamp: '1', type: 'text', text: { body: 'hello from the shop' } }] })); await sleep(300)
  is((await say(msg('thanks, and delivery?', { from: '96566600000' }), 0)).length === 0, 'when the shop answers from its own app the assistant steps back')
  is((await say(msg('bot', { from: '96566600000' }), 0)).length === 0, 'and "bot" does not talk over that person')

  // limits and trouble
  sql('delete from rate_limit'); before = sent.length
  await post(hook({ messages: Array.from({ length: 25 }, () => msg('hi', { from: '96577700000' })) })); await sleep(2500)
  is(sent.length - before === 20, 'one customer gets at most 20 answers in ten minutes', String(sent.length - before))
  refuse = true; is(await post(hook({ messages: [msg('hi')] })) === 200, 'a refusal from Meta does not make Meta repeat the message'); refuse = false
  is(await post('[]') === 200 && await post('{"object":"whatsapp_business_account","entry":[{"changes":[{"value":{"metadata":{"phone_number_id":"' + PHONE_ID + '"},"messages":["x",{"id":7,"from":[]}]}}]}]}') === 200, 'odd bodies are swallowed')
  await php(`wa_ai_save($db, $cfg, ['enabled' => false, 'phone_id' => '${PHONE_ID}', 'token' => '', 'secret' => '']);`)
  is((await say(msg('hi'), 0)).length === 0, 'switched off, nobody is answered')
  const stored = sql("select concat(bucket_key) from rate_limit") + sql("select value from settings where name = 'whatsapp_ai'")
  is(!/9998877|555123/.test(stored), 'no customer number is kept')

  // each rule cut must be noticed
  await php(`wa_ai_save($db, $cfg, ['enabled' => true, 'phone_id' => '${PHONE_ID}', 'token' => '', 'secret' => '']);`)
  const mutant = async (file, from, to) => {
    const dir = mkdtempSync(join(tmp, 'mut-')); cpSync(STORE, dir, { recursive: true })
    const src = readFileSync(join(dir, file), 'utf8'); if (!src.includes(from)) throw new Error('mutant does not apply: ' + from)
    writeFileSync(join(dir, file), src.replace(from, to)); return serve(dir)
  }
  const [m1, m2] = await Promise.all([mutant('whatsapp-webhook.php', "if (!hash_equals('sha256='", "if (false && !hash_equals('sha256='"), mutant('whatsapp-ai.php', "if (!wa_ai_first_time(", "if (false && !wa_ai_first_time(")])
  sql('delete from rate_limit'); is(await post(hook({ messages: [msg('hi')] }), '', m1) === 200, 'MUTANT without the signature check a forged message gets in')
  const dup = msg('hi'); await say(dup, 1, m2); is((await say(dup, 1, m2)).length === 1, 'MUTANT without the once rule a repeat is answered twice')

  // the card in /backends
  clean()
  const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
  browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
  for (const [lang, width] of [['en', 1280], ['ar', 390]]) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await p.goto(`${RIG}/backends?lang=${lang}`, { waitUntil: 'networkidle' })
    await p.fill('#admin-email', 'qa-admin@sporta.test'); await p.fill('input[type=password]', 'correct-horse-battery-kw'); await p.press('input[type=password]', 'Enter')
    await p.locator('[data-tab="settings"]').first().click()
    await p.setViewportSize({ width, height: 900 })
    const card = p.locator('section[aria-labelledby="wa-ai-heading"]')
    await card.locator('#wa-phone-id').waitFor()
    if (lang === 'en') {
      await card.locator('input[type=checkbox]').check(); await card.getByRole('button', { name: 'Save' }).click()
      is(await card.getByRole('alert').getByText('first').isVisible().catch(() => false) || /first/.test(await card.getByRole('alert').innerText()), 'the card will not switch on half filled in')
      await card.locator('#wa-phone-id').fill(PHONE_ID); await card.locator('#wa-token').fill(TOKEN); await card.locator('#wa-secret').fill(SECRET)
      await card.getByRole('button', { name: 'Save' }).click(); await card.getByRole('status').waitFor()
      is(/answers on WhatsApp/.test(await card.getByRole('status').innerText()) && await card.locator('#wa-token').inputValue() === '' && /whatsapp-webhook\.php/.test(await card.innerText()), 'filled in, it saves, empties the secret boxes and shows Meta’s address')
    }
    is(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${lang} ${width}: no sideways scroll`)
    if (process.env.SHOT) await card.screenshot({ path: `${process.env.SHOT}/wa-card-${lang}.png` })
    await p.close()
  }
} catch (e) { fail++; console.log('FAIL', 'the run stopped:', e.message) } finally {
  clean(); await browser?.close(); servers.forEach((s) => s.kill()); meta.close(); rmSync(tmp, { recursive: true, force: true })
}
console.log(`\n${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
