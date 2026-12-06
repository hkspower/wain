// KNET-INPUT-1205 (owner, 2026-12-06: "fix all knet input"): the hint under each KNET field on /backends -> Payments.
//
//   npm run test:admin-knet-input   (rig-free: a page with the compiled Payments field names, the REAL add-on file, no API)
//
// What is asserted, for the Tranportal ID, the Tranportal password and the resource key, in the test and production sets:
//   - the example values of dropin/php-knet/config.example.php (YOUR_...) and the test config (TESTID001, testpass,
//     abcdef0123456789) are refused with a hint, in English and Arabic, whatever their letter case;
//   - a value with a space or a tab around it, or inside it, is refused;
//   - the resource key shows its byte count: 26 bytes is refused, 16 bytes is correct;
//   - a real-looking ID and password show nothing (no false alarm);
//   - nothing is written to the page's own fields, and the hint is a live region.
// MUTATION: with the KNET field rule cut, the Tranportal fields get no hint at all (the suite fails without the block).
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BRANDS_JS = readFileSync(join(ROOT, 'public/sporta-admin-brands.js'), 'utf8')
const ORIGIN = 'https://sporta.test'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

const FIELDS = ['test_tranportal_id', 'test_tranportal_password', 'test_resource_key', 'production_tranportal_id', 'production_tranportal_password', 'production_resource_key']
const page = (ar) => `<!doctype html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"></head><body><main>
  ${FIELDS.map((n) => `<label><span>${n}</span><input name="${n}" type="text" autocomplete="off"></label>`).join('\n')}
</main><script src="/sporta-admin-brands.js"></script></body></html>`

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
async function open({ ar = false, js = BRANDS_JS } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const pg = await ctx.newPage()
  const errors = []
  pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  await pg.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.origin !== ORIGIN) return route.abort()
    if (u.pathname === '/sporta-admin-brands.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: js })
    return route.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: page(ar) })
  })
  await pg.goto(`${ORIGIN}/backends`)
  await pg.waitForTimeout(200)
  return { ctx, pg, errors }
}
// type a value into a field and read the hint drawn under it
async function hintFor(pg, name, value) {
  const input = pg.locator(`input[name="${name}"]`)
  await input.fill(value)
  return input.evaluate((el) => { const n = el.nextElementSibling; return n && n.getAttribute('data-sporta-rk') === '1' ? n.textContent : '' })
}

head('the example values are refused, in English')
{
  const { ctx, pg, errors } = await open()
  is(/example value from the setup file/.test(await hintFor(pg, 'test_tranportal_id', 'YOUR_TRANPORTAL_ID')), 'the example ID YOUR_TRANPORTAL_ID is refused')
  is(/example value from the setup file/.test(await hintFor(pg, 'test_tranportal_id', 'TESTID001')), 'the test ID TESTID001 is refused')
  is(/example value from the setup file/.test(await hintFor(pg, 'production_tranportal_password', 'YOUR_TRANPORTAL_PASSWORD')), 'the example password is refused in the production set')
  is(/example value from the setup file/.test(await hintFor(pg, 'test_tranportal_password', 'testpass')), 'the test password testpass is refused')
  is(/example value from the setup file/.test(await hintFor(pg, 'test_resource_key', 'abcdef0123456789')), 'the example resource key is refused, although it is 16 bytes')
  is(/example value from the setup file/.test(await hintFor(pg, 'production_resource_key', 'YOUR_TERMINAL_RESOURCE_KEY')), 'the example resource key in its capitals form is refused in the production set')
  is(/example value from the setup file/.test(await hintFor(pg, 'test_tranportal_password', 'TESTPASS')), 'a case change of an example is still refused (TESTPASS)')
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await ctx.close()
}

head('spaces are refused in all three fields')
{
  const { ctx, pg } = await open()
  is(/Remove the spaces/.test(await hintFor(pg, 'test_tranportal_id', '12 34')), 'an ID with a space inside is refused')
  is(/Remove the spaces/.test(await hintFor(pg, 'test_tranportal_password', 'secret ')), 'a password with a space at the end is refused')
  is(/Remove the spaces/.test(await hintFor(pg, 'production_resource_key', '0123456789abcdef\t')), 'a resource key with a tab at the end is refused')
  await ctx.close()
}

head('the resource key counts its bytes')
{
  const { ctx, pg } = await open()
  is(/Now: 26 bytes/.test(await hintFor(pg, 'test_resource_key', 'abcdefghijklmnopqrstuvwxyz')), 'a 26-character key reads "Now: 26 bytes. It must be exactly 16."')
  is(/16 bytes: correct/.test(await hintFor(pg, 'test_resource_key', '0123456789abcdef')), 'a real 16-byte key reads "16 bytes: correct"')
  is(/Now: 17 bytes/.test(await hintFor(pg, 'production_resource_key', '0123456789abcdefg')), 'a 17-byte key is refused (the byte rule still holds)')
  await ctx.close()
}

head('a real-looking value gives no false alarm')
{
  const { ctx, pg } = await open()
  is((await hintFor(pg, 'test_tranportal_id', '12345678')) === '', 'a real-looking ID shows no hint')
  is((await hintFor(pg, 'production_tranportal_password', 'Kw-9x!pq7')) === '', 'a real-looking password shows no hint')
  is((await hintFor(pg, 'test_tranportal_password', '')) === '', 'an empty field shows no hint (Save reports that)')
  await ctx.close()
}

head('Arabic')
{
  const { ctx, pg, errors } = await open({ ar: true })
  is(/هذه قيمة المثال/.test(await hintFor(pg, 'test_tranportal_password', 'testpass')), 'the example warning is in Arabic on an Arabic page')
  is(/أزل المسافات/.test(await hintFor(pg, 'test_tranportal_id', '12 34')), 'the space warning is in Arabic')
  is(/الآن: 26 بايت/.test(await hintFor(pg, 'test_resource_key', 'abcdefghijklmnopqrstuvwxyz')), 'the byte count is in Arabic')
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await ctx.close()
}

head('the hint is a live region and the typed value is not changed')
{
  const { ctx, pg } = await open()
  const input = pg.locator('input[name="test_tranportal_id"]')
  await input.fill('YOUR_TRANPORTAL_ID')
  is(await input.inputValue() === 'YOUR_TRANPORTAL_ID', 'the typed value is left exactly as typed')
  is(await input.evaluate((el) => el.nextElementSibling.getAttribute('aria-live')) === 'polite', 'the hint is a polite live region')
  await ctx.close()
}

head('MUTATION: without the KNET field rule the Tranportal fields get no hint')
{
  const cut = BRANDS_JS.replace('var NAME = /(resource_key|tranportal_id|tranportal_password)$/i', 'var NAME = /resource_key$/i')
  is(cut !== BRANDS_JS, 'the mutant narrowed the field rule back to the resource key only')
  const { ctx, pg } = await open({ js: cut })
  is(await hintFor(pg, 'test_tranportal_id', 'YOUR_TRANPORTAL_ID') === '', 'the mutant draws no hint on the Tranportal ID (the suite would fail)')
  await ctx.close()
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
