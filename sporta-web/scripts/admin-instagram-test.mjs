#!/usr/bin/env node
// THE INSTAGRAM SCREEN in /backends, on a private stack (scripts/lib/race-rig.mjs) with a fresh build of the admin and a stand-in for
// Meta: connect, add a post, approve it, see it go out. Arabic and English, phone and desktop.
//   npm run test:admin-instagram          SHOT=<folder> also saves pictures of the screen
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { startRig, WEB } from './lib/race-rig.mjs'

let ok = 0, fail = 0
const is = (c, name, detail = '') => { if (c) { ok++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, typeof detail === 'string' ? detail : JSON.stringify(detail)) } }
const head = (t) => console.log(`\n=== ${t}`)

const out = mkdtempSync(join(tmpdir(), 'ig-dist-'))
execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: WEB, stdio: 'inherit' })
const rig = await startRig({ workers: 6 })
if (rig.skip) { console.log(`${rig.broken ? 'NOT RUN' : 'SKIP'} admin-instagram: ${rig.skip}`); process.exit(rig.broken ? 1 : 0) }
cpSync(out, rig.STAGE, { recursive: true }); rmSync(out, { recursive: true, force: true })
const phpFile = join(rig.STAGE, 'api/instagram.php')
writeFileSync(phpFile, readFileSync(phpFile, 'utf8').replace('const IG_PAUSE = 3;', 'const IG_PAUSE = 0;'))

const KEY = 'IGQ' + 'k'.repeat(60), USER = '17841400000000001'
const sent = []
const meta = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c }).on('end', () => {
    const path = new URL(req.url, 'http://x').pathname, f = Object.fromEntries(new URLSearchParams(raw))
    const say = (o, code = 200) => { res.statusCode = code; res.end(JSON.stringify(o)) }
    if (req.headers.authorization !== `Bearer ${KEY}`) return say({ error: { code: 190, message: 'Invalid OAuth access token.' } }, 400)
    if (path === '/me') return say({ user_id: USER, username: 'sporta.sportwear' })
    if (path.endsWith('/media')) { sent.push(f); return say({ id: '18000000001' }) }
    if (path.endsWith('/media_publish')) return say({ id: '17900000001' })
    if (path === '/18000000001') return say({ status_code: 'FINISHED' })
    return say({ permalink: 'https://www.instagram.com/p/ABC123/' })
  })
}).listen(0, '127.0.0.1')
await new Promise((r) => meta.once('listening', r))
rig.rewriteApiConfig({ instagram_api_base: `http://127.0.0.1:${meta.address().port}`, instagram_media_base: `${rig.SITE}/api`, hide_products_without_photo: false })

const pic = (w, h, name, type = 'png') => { const f = join(rig.tmp, name); execFileSync('php', ['-r', `$i = imagecreatetruecolor(${w}, ${h}); for ($x = 0; $x < ${w}; $x += 20) imagefilledrectangle($i, $x, 0, $x + 9, ${h}, imagecolorallocate($i, $x % 255, 120, 60)); image${type}($i, '${f}');`]); return f }
const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {})
const errors = []
async function open(lang, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 700, hasTouch: width < 700, deviceScaleFactor: process.env.SHOT ? 2 : 1, serviceWorkers: 'block' })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (x) => x.accept())
  await p.goto(`${rig.SITE}/backends?lang=${lang}`, { waitUntil: 'networkidle' })
  await p.fill('#admin-email', 'race@sporta.test'); await p.fill('input[type=password]', 'race-admin-pass-1'); await p.press('input[type=password]', 'Enter')
  await p.locator('[data-tab="overview"]').first().waitFor({ state: 'attached' })
  if (width < 768) await p.locator('.m-header button').first().click()
  await p.locator('.admin-sidebar [data-tab="instagram"], [data-tab="instagram"]').locator('visible=true').first().click()
  await p.locator('h2#ig-times').waitFor()
  return p
}
const seen = (what) => what.first().waitFor({ timeout: 10000 }).then(() => true, () => false)
const shot = async (p, name) => { if (process.env.SHOT) await p.screenshot({ path: join(process.env.SHOT, `ig-${name}.png`), fullPage: true }) }
/** Sideways scroll, and controls a finger cannot hit. */
const layout = (p, root = 'main, .admin-content') => p.evaluate((sel) => {
  const least = innerWidth < 768 ? 43.5 : 39.5
  const box = document.querySelector('[role=dialog]') ?? document.querySelector(sel) ?? document.body
  const small = [...box.querySelectorAll('button, a, input:not([type=checkbox]):not([type=file]), select, textarea, label:has(input[type=checkbox])')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && !e.querySelector('img') && r.height < least }).map((e) => `${e.tagName} ${e.textContent.slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}`)
  const wide = [...box.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) && !e.closest('.overflow-x-auto') }).map((e) => e.tagName + '.' + String(e.className).slice(0, 40))
  return { sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, small, wide: wide.slice(0, 4) }
}, root)

try {
  await rig.adminSignIn()
  await rig.sql(`insert into products (slug, name_en, name_ar, price, active) values ('ig-hood', 'Test hood — Navy', 'هودي تجريبي — كحلي', 10.000, 1);
    insert into product_variants (sku, slug, size, stock) values ('IGH-M', 'ig-hood', 'M', 3), ('IGH-L', 'ig-hood', 'L', 1)`)

  head('connecting')
  let p = await open('en', 1280)
  is(await p.getByRole('heading', { name: 'Connect the account' }).isVisible() && await p.getByText('Generate access tokens').isVisible(), 'not connected yet: the steps in Meta are on the screen')
  await shot(p, 'en-1280-start')
  await p.getByLabel('The key').fill('IGQ' + 'x'.repeat(40)); await p.getByRole('button', { name: 'Connect' }).click()
  await p.getByRole('alert').waitFor()
  is(/did not accept the key\. Invalid OAuth/.test(await p.getByRole('alert').innerText()), 'a wrong key: Instagram’s reason is shown')
  await p.getByLabel('The key').fill(KEY); await p.getByRole('button', { name: 'Connect' }).click()
  await p.getByText('@sporta.sportwear').waitFor()
  is(await p.getByLabel('The key').count() === 0 && !(await p.content()).includes(KEY), 'the right one connects, and the key is nowhere on the page')

  head('a new post')
  await p.getByRole('button', { name: 'New post' }).click()
  const box = p.getByRole('dialog')
  await box.getByLabel('Name (only you see it)').fill('First post')
  await box.getByRole('button', { name: 'Save' }).click()
  is(/Add a picture/.test(await box.getByRole('alert').innerText()), 'no picture, no post')
  await box.locator('input[type=file]').setInputFiles([pic(1600, 2400, 'tall.png'), pic(1200, 1200, 'square.jpg', 'jpeg')])
  await box.getByLabel('Describe the picture').nth(1).waitFor()
  const dims = await box.locator('li img').evaluateAll((l) => l.map((i) => [i.naturalWidth, i.naturalHeight, i.src.slice(0, 23)]))
  is(dims.length === 2 && dims.every(([w, h, s]) => w <= 1080 && Math.abs(w / h - 0.8) < 0.002 && s === 'data:image/jpeg;base64,') && await box.getByText('Cut to the shape').isVisible(), 'any picture becomes the JPEG and the shape Instagram takes, and the screen says it was cut', dims)
  is(await box.getByRole('button', { name: 'Story (24 hours)' }).isDisabled(), 'a post with pictures cannot turn into a story')
  await box.getByLabel('Describe the picture').first().fill('A navy hood')
  await box.getByLabel('Text under the post').fill('سطر أول\n\nسطر ثانٍ #سبورتا #الكويت')
  is(await box.getByText('2 of 30 hashtags').isVisible(), 'characters and hashtags are counted')
  await box.getByLabel('Add a product').selectOption('ig-hood')
  is(await box.getByLabel('Price on the picture, KWD').inputValue() === '10.000' && await box.getByLabel('M', { exact: true }).isChecked() && await box.getByLabel('L', { exact: true }).isChecked(), 'a product comes with today’s price and the sizes in stock')
  is((await layout(p)).small.length === 0, 'every control in the editor is easy to hit', (await layout(p)).small)
  const bar = await box.evaluate((e) => { const a = e.getBoundingClientRect(), b = e.querySelector('[data-sporta-nobar]').getBoundingClientRect(); return [a.left - b.left, b.right - a.right] })
  is(bar.every((x) => x <= 1), 'the bar with Save stays inside the editor', bar)
  await shot(p, 'en-1280-editor')
  await box.getByRole('button', { name: 'Save' }).click(); await box.waitFor({ state: 'detached' })
  is(await p.getByRole('heading', { name: /Waiting for your approval/ }).isVisible() && await p.getByText('2 pictures to swipe').isVisible() && sent.length === 0, 'saved, it waits for approval')
  const stored = await rig.num('select min(length(image)) from instagram_images')
  is(stored > 10000 && await p.locator('li img').first().evaluate((i) => i.complete && i.naturalWidth === 1080), 'its pictures come back from the shop')
  // an untouched JPEG goes up as it is
  await p.getByRole('button', { name: 'New post' }).click()
  const exact = pic(1080, 1350, 'exact.jpg', 'jpeg')
  await box.locator('input[type=file]').setInputFiles(exact); await box.getByLabel('Describe the picture').waitFor()
  is(await box.locator('li img').first().evaluate((i) => i.src) === 'data:image/jpeg;base64,' + readFileSync(exact).toString('base64'), 'a JPEG that already fits is sent byte for byte')
  await p.keyboard.press('Escape'); await box.waitFor({ state: 'detached' })

  head('approving')
  const post = p.locator('li', { hasText: 'First post' })
  is(/^Approve for (Sun|Tue|Thu)[a-z]* \d+ [A-Z][a-z]{2},? (at )?8:00\spm$/.test(await post.getByRole('button', { name: /^Approve for/ }).innerText()), 'the button says when it will go out', await post.getByRole('button', { name: /^Approve for/ }).innerText())
  await post.getByRole('button', { name: /^Approve for/ }).click(); await post.getByText(/^Goes out/).waitFor()
  is(/8:00\spm/.test(await post.getByText(/^Goes out/).innerText()) && await post.getByRole('status').innerText() === 'Approved.', 'approved, it has its time')
  await post.getByRole('button', { name: 'Another time' }).click()
  const day = new Date(Date.now() + 6 * 864e5).toISOString().slice(0, 10)
  await post.getByLabel('Day and time in Kuwait').fill(`${day}T13:05`); await post.getByRole('button', { name: 'Approve for this time' }).click()
  await post.getByText(/1:05/).waitFor()
  is(await rig.one('select post_at from instagram_posts limit 1') === `${day} 10:05:00`, 'another time is Kuwait time')
  await post.getByRole('button', { name: 'Take back approval' }).click(); await post.getByRole('button', { name: /^Approve for/ }).waitFor()
  is(await rig.one('select status from instagram_posts limit 1') === 'waiting', 'an approval can be taken back')
  await rig.sql(`update products set price = 12.000 where slug = 'ig-hood'`)
  await post.getByRole('button', { name: /^Approve for/ }).click(); await post.getByRole('alert').waitFor()
  is(/no longer true/.test(await post.getByRole('alert').innerText()), 'a price that changed a moment ago stops the approval')
  await p.locator('[data-tab="orders"]').first().click(); await p.locator('[data-tab="instagram"]').first().click()
  await p.reload({ waitUntil: 'networkidle' }); await p.locator('[data-tab="instagram"]').first().click()
  await post.getByText('costs KWD 12.000 now').waitFor()
  is(await post.getByRole('button', { name: /^Approve for/ }).isDisabled(), 'and the list says what is wrong before the button is pressed')
  await shot(p, 'en-1280-problem')
  await post.getByRole('button', { name: 'Edit' }).click(); await box.getByLabel('Price on the picture, KWD').fill('12'); await box.getByRole('button', { name: 'Save' }).click(); await box.waitFor({ state: 'detached' })
  is(!(await post.getByRole('button', { name: /^Approve for/ }).isDisabled()) && await post.locator('img').count() === 2, 'after a new price it can be approved, its pictures untouched')

  head('it goes out')
  await post.getByRole('button', { name: 'Another time' }).click(); await post.getByRole('button', { name: 'Post now' }).click()
  await post.getByText('Goes out within five minutes.').waitFor()
  const r = JSON.parse(await rig.phpCli('cron-instagram.php', ['--run']))
  is(r.result === 'posted' && sent.at(-1).caption === 'سطر أول\n\nسطر ثانٍ #سبورتا #الكويت' && sent[0].alt_text === 'A navy hood', 'the timer sends it', r)
  await p.getByRole('heading', { name: /^Posted/ }).waitFor({ timeout: 30000 })
  is(await post.getByRole('link', { name: 'Open on Instagram' }).getAttribute('href') === 'https://www.instagram.com/p/ABC123/', 'the screen finds out by itself and links to it')
  is(await post.getByRole('button', { name: 'Edit' }).count() === 0, 'a post that is out cannot be changed here')
  await post.getByRole('button', { name: 'Remove from the list' }).click(); await post.waitFor({ state: 'detached' })
  is(await rig.num('select count(*) from instagram_posts') === 0, 'it can be removed from the list')

  head('times and warnings')
  await p.getByRole('button', { name: 'Mon' }).click(); await p.getByLabel('Time in Kuwait').fill('18:30'); await p.getByRole('button', { name: 'Save the times' }).click()
  await p.getByText('Saved. Posts you approve').waitFor()
  is(/"days":\[0,1,2,4\],"time":"18:30"/.test(await rig.one(`select value from settings where name = 'instagram'`)), 'the days and the time are saved')
  await rig.sql(`update settings set value = json_set(value, '$.run_at', 1, '$.key_at', unix_timestamp() - 4000) where name = 'instagram'`)
  await p.reload({ waitUntil: 'networkidle' }); await p.locator('[data-tab="instagram"]').first().click()
  is(await seen(p.getByText('Posts are not going out')), 'a server timer that stopped is said out loud')
  await rig.sql(`update settings set value = json_set(value, '$.run_at', unix_timestamp(), '$.broken', true) where name = 'instagram'`)
  await p.reload({ waitUntil: 'networkidle' }); await p.locator('[data-tab="instagram"]').first().click()
  is(await seen(p.getByRole('heading', { name: 'Connect the account again' })), 'so is a key Instagram no longer accepts')
  await rig.sql(`update settings set value = json_set(value, '$.broken', false) where name = 'instagram'`)
  await p.close()

  head('Arabic and English, phone and desktop')
  const jpg = (n) => 'data:image/jpeg;base64,' + readFileSync(pic(1080, 1350, `s${n}.jpg`, 'jpeg')).toString('base64')
  const save = (o) => rig.admin('instagram_save', { method: 'POST', body: { kind: 'feed', title: '', caption: 'سطر أول.\n\nسطر ثانٍ طويل يحكي عن المنتج ومقاساته وسعره في متجر سبورتا.\n\nسطر ثالث\nسطر رابع\n#سبورتا #الكويت', checks: [], images: [{ image: jpg(1) }], ...o } }).then((x) => x.body.posts[0])
  await save({ title: 'منشور القصة', checks: [{ slug: 'ig-hood', price_fils: 9000, sizes: ['M', 'L'] }] })
  await save({ title: 'Carousel', images: [1, 2, 3, 4].map((n) => ({ image: jpg(n) })) })
  const a = await save({ title: 'معتمد' }); await rig.admin('instagram_approve', { method: 'POST', body: { id: a.id, version: a.version } })
  for (const [lang, width] of [['ar', 390], ['en', 320], ['ar', 1280]]) {
    p = await open(lang, width)
    await p.locator('li img').first().evaluate((i) => i.complete || new Promise((r2) => { i.onload = r2 }))
    let l = await layout(p)
    is(l.sideways <= 0 && l.wide.length === 0 && l.small.length === 0, `${lang} ${width}: fits, and every control is easy to hit`, l)
    if (lang === 'ar') is(!/[A-Za-z]{4,}/.test((await p.locator('h1, h2, li button, #ig-times ~ form').allInnerTexts()).join(' ')), `${lang} ${width}: no English left on it`, (await p.locator('h1, h2, li button').allInnerTexts()).join(' ').match(/[A-Za-z]{4,}/g))
    await shot(p, `${lang}-${width}`)
    await p.getByRole('button', { name: lang === 'ar' ? 'تعديل' : 'Edit' }).first().click(); await p.getByRole('dialog').waitFor()
    l = await layout(p)
    is(l.sideways <= 0 && l.wide.length === 0 && l.small.length === 0, `${lang} ${width}: the editor too`, l)
    await shot(p, `${lang}-${width}-editor`)
    await p.close()
  }
  is(errors.length === 0, 'no page error', errors.slice(0, 3))
} catch (e) { fail++; console.log('FAIL', 'the run stopped:', e.stack) } finally { await browser.close(); meta.close(); rig.stop() }
console.log(`\n${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
