// The Caps Lock warning on the /backends sign-in (block ADMIN LOGIN CAPS of public/sporta-admin-brands.js).
//
//   npm run test:admin-login-caps      (rig-free: Chromium and the captured live sign-in markup; no server, no database)
//
//   1. SHOWN      Caps Lock reported ON by a key pressed in the password box: one line under the box, role=status, polite, in the
//                 page's language (English; Arabic when the screen says lang=ar), last child of the field, brand dark orange.
//   2. GONE       Caps Lock off on the next key, blur, Escape: no line. Never two lines.
//   3. NOT THERE  the e-mail box and a page that is not /backends never get one; the typed value is never read (the box stays as typed).
//   4. NO SHIFT   the box, its wrap and everything above the new line keep their position (layout of the field above is unchanged).
//   5. MUTATION   the same checks with the block cut out of the script must FAIL.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOGIN } from './fixtures/admin-login/markup.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const JS = readFileSync(join(ROOT, 'public/sporta-admin-brands.js'), 'utf8')
const A = '/* ===== ADMIN LOGIN CAPS - begin', B = '/* ===== ADMIN LOGIN CAPS - end ============================================ */'
const JS_OFF = JS.slice(0, JS.indexOf(A)) + JS.slice(JS.indexOf(B) + B.length)

let ok = 0, bad = 0
const check = (cond, name) => { if (cond) ok++; else { bad++; console.log('FAIL ' + name) } }

async function run(script, label, expectShown) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const fails0 = bad
  try {
    for (const lang of ['en', 'ar']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(String(e)))
      const html = (path) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head><body>${LOGIN.replace('lang="en"', `lang="${lang}"`)}<script>${script.replace(/<\/script>/g, '<\\/script>')}</script></body></html>`
      await page.route('https://shop.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html(r.request().url()) }))
      page.setDefaultTimeout(4000)
      await page.goto('https://shop.test/backends')
      const pw = '#admin-password'
      const lines = () => page.locator('[data-sporta-caps]').count()
      const press = (target, caps, key = 'a') => page.evaluate(([sel, c, k]) => {
        const el = document.querySelector(sel); el.focus()
        el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, modifierCapsLock: c }))
        el.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, modifierCapsLock: c }))
      }, [target, caps, key])
      const before = await page.locator(pw).boundingBox()
      const above = await page.locator('#admin-email').boundingBox()

      await press(pw, true)
      const n = await lines()
      check((n === 1) === expectShown, `${label} ${lang}: one line with Caps Lock on (${n})`)
      if (expectShown) {
        const p = page.locator('[data-sporta-caps]')
        check(await p.getAttribute('role') === 'status' && await p.getAttribute('aria-live') === 'polite', `${lang}: role status, polite`)
        const txt = await p.textContent()
        check(lang === 'ar' ? /Caps Lock/.test(txt) && /[\u0600-\u06FF]/.test(txt) : txt === 'Caps Lock is on', `${lang}: words in the page's language (${txt})`)
        check(await page.evaluate(() => { const p = document.querySelector('[data-sporta-caps]'); return p.parentNode.lastElementChild === p && p.parentNode.classList.contains('admin-login__field') }), `${lang}: last child of the field`)
        check(await p.evaluate((e) => getComputedStyle(e).color) === 'rgb(179, 77, 0)', `${lang}: brand dark orange`)
        const after = await page.locator(pw).boundingBox(), above2 = await page.locator('#admin-email').boundingBox()
        check(Math.abs(after.y - before.y) < 1 && Math.abs(above2.y - above.y) < 1, `${lang}: the box and the field above do not move`)
        await press(pw, true)
        check(await lines() === 1, `${lang}: a second key adds no second line`)
        await press(pw, false)
        check(await lines() === 0, `${lang}: Caps Lock off removes it`)
        await press(pw, true)
        await press(pw, true, 'Escape')
        check(await lines() === 0, `${lang}: Escape removes it`)
        await press(pw, true)
        await page.evaluate(() => document.querySelector('#admin-email').focus())
        check(await lines() === 0, `${lang}: blur removes it`)
        await press('#admin-email', true)
        check(await lines() === 0, `${lang}: the e-mail box gets none`)
        check(await page.locator(pw).inputValue() === '', `${lang}: the typed value is never read or changed`)
      }
      check(errors.length === 0, `${label} ${lang}: no page error (${errors[0] || ''})`)
      await ctx.close()
    }
    // A page that is not /backends: the block does nothing.
    if (expectShown) {
      const ctx = await browser.newContext(); const page = await ctx.newPage()
      await page.route('https://shop.test/**', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en"><body>${LOGIN}<script>${script.replace(/<\/script>/g, '<\\/script>')}</script></body></html>` }))
      await page.goto('https://shop.test/shop')
      await page.evaluate(() => { const el = document.querySelector('#admin-password'); el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, modifierCapsLock: true })) })
      check(await page.locator('[data-sporta-caps]').count() === 0, 'outside /backends: nothing')
      await ctx.close()
    }
  } finally { await browser.close() }
  return bad - fails0
}

await run(JS, 'real', true)
const mutantFails = await (async () => { const b0 = bad, o0 = ok; try { await run(JS_OFF, 'MUTANT block cut', true) } catch (e) { bad++ } const f = bad - b0; bad = b0; ok = o0; return f })()
check(mutantFails > 0, `MUTANT with the block cut: ${mutantFails} checks fail`)
console.log(`admin-login-caps: ${ok} ok, ${bad} FAIL`)
process.exit(bad ? 1 : 0)
