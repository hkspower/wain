#!/usr/bin/env node
// SPORTA AI FEEDBACK: a shopper votes on an answer, an unhelpful question is kept with what identifies them removed, and
// the owner reads it in /backends -> Settings. Needs the rig (npm run sandbox). Cleans up what it writes.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const sql = (q) => execFileSync('mariadb', ['sporta', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim()
const row = () => JSON.parse(sql("select value from settings where name = 'assistant_feedback'").replace(/\\\\/g, '\\') || '{}')
const clean = () => sql("delete from settings where name = 'assistant_feedback'; delete from rate_limit; update admin_users set failed_attempts = 0, locked_until = null")
let ok = 0, fail = 0
const is = (c, name, detail = '') => { if (c) { ok++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail) } }
const post = (body, headers = {}) => fetch(`${BASE}/api/api.php?r=assistant_feedback`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })

clean()
const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe, args: ['--no-sandbox'] } : {})
try {
  is((await post({ helpful: true, question: 'how long is delivery', answer: 'x', lang: 'en' })).status === 200, 'a helpful vote is accepted')
  is(row().up === 1 && row().items.length === 0, 'and only counted', JSON.stringify(row()))
  await post({ helpful: false, question: 'my order SP1UYQXK2LHQ06N phone 99887766 mail a@b.com card 4111 1111 1111 1111 where', answer: 'call 22091914', lang: 'en' })
  const kept = row().items[0]?.q ?? ''
  is(row().down === 1 && kept.includes('where'), 'an unhelpful one keeps the question', kept)
  is(!/99887766|a@b\.com|4111|SP1UYQ/.test(kept), 'with phone, e-mail, card and order number removed', kept)
  // the masking itself, over the ways a shopper types a number
  const cleaned = JSON.parse(execFileSync('php', ['-r', `require 'dropin/php-store/store.php'; require 'dropin/php-store/assistant.php'; require 'dropin/php-store/assistant-feedback.php';
    echo json_encode(array_map('assistant_feedback_clean', ['9988.7766', '99/88/77/66', '9988 - 7766', '9988_7766', '(965) 9988  7766', 'sp1uyqxk2lhq06n', 'price 10.000 KWD or 8.500', '٩٩٨٨.٧٧٦٦']), JSON_UNESCAPED_UNICODE);`], { encoding: 'utf8' }))
  is(cleaned.slice(0, 5).every((s) => !/\d{2}/.test(s.replace('965', ''))) && !/[٠-٩]{2}/.test(cleaned[7]), 'spaced and punctuated numbers are removed', JSON.stringify(cleaned))
  is(cleaned[5] === '[order]', 'and a lower-case order number', cleaned[5])
  is(cleaned[6] === 'price 10.000 KWD or 8.500', 'a price stays', cleaned[6])
  is((await post({ helpful: 'yes', question: 'q' })).status === 400, 'a vote that is not true or false is refused')
  is((await post({ helpful: false, question: '' })).status === 400, 'an empty question is refused')
  is((await post({ helpful: true, question: 'q' }, { 'Sec-Fetch-Site': 'cross-site' })).status === 403, 'another site cannot vote')
  is((await post('helpful=1', { 'Content-Type': 'text/plain' })).status === 403, 'nor a plain-text body')
  // the cap, straight in PHP: the public route is rate limited
  execFileSync('php', ['-r', `require 'dropin/php-store/store.php'; require 'dropin/php-store/assistant.php'; require 'dropin/php-store/assistant-feedback.php';
    $db = store_db(); for ($i = 0; $i < 60; $i++) assistant_feedback_record($db, false, str_repeat('سؤال ', 60) . $i, str_repeat('جواب ', 60), 'ar');`])
  const size = Number(sql("select length(value) from settings where name = 'assistant_feedback'"))
  is(row().items.length <= 50 && size <= 60000, 'the list is capped and fits its column', `${row().items.length} items, ${size} bytes`)
  is(row().down === 61 && row().items[0].q.length > 0, 'every vote is still counted', String(row().down))
  sql("delete from settings where name = 'assistant_feedback'")
  is((await fetch(`${BASE}/api/admin.php?r=assistant_feedback`, { headers: { 'X-Sporta-Admin': '1' } })).status === 401, 'the list needs a signed-in admin')

  const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await p.goto(`${BASE}/ai?lang=en`, { waitUntil: 'networkidle' })
  is(await p.locator('[data-ai-rate]').count() === 0, 'no vote buttons before a question')
  await p.locator('textarea').fill('do you sell kites')
  await p.locator('textarea').press('Enter')
  const no = p.getByRole('button', { name: 'Not helpful' })
  await no.waitFor({ timeout: 20000 })
  is(await p.locator('[data-ai-rate]').count() === 1, 'the vote row is under the answer')
  const box = await no.boundingBox()
  is(box && box.width >= 44 && box.height >= 44, 'the buttons are at least 44 px', JSON.stringify(box))
  await no.click()
  is(await p.locator('[data-ai-rate]').getByText('Sorry about that.').isVisible(), 'a thumbs-down is thanked')
  is(await p.locator('[data-ai-rate] a[href^="https://wa.me/"]').count() === 1, 'and offered a person')
  await p.waitForTimeout(800)
  is((row().items[0]?.q ?? '') === 'do you sell kites', 'the question reached the shop', JSON.stringify(row().items[0]))
  is(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, 'no sideways scroll')

  const a = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await a.goto(`${BASE}/backends?lang=en`, { waitUntil: 'networkidle' })
  await a.fill('#admin-email', 'qa-admin@sporta.test')
  await a.fill('input[type=password]', 'correct-horse-battery-kw')
  await a.press('input[type=password]', 'Enter')
  await a.locator('[data-tab="settings"]').first().click()
  const card = a.locator('section[aria-labelledby="ai-feedback-heading"]')
  await card.getByText('do you sell kites').waitFor({ timeout: 10000 }).catch(() => {})
  is(await card.getByText('do you sell kites').isVisible(), 'the owner reads the question in Settings')
  is((await card.innerText()).includes('Not helpful: 1'), 'with the counts', await card.innerText())
} finally {
  clean()
  await browser.close()
}
console.log(`${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
