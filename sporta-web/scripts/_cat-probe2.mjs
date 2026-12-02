import { readFileSync } from 'node:fs'
const src = readFileSync('scripts/categories-storefront-test.mjs', 'utf8')
const cut = src.slice(0, src.indexOf("head('as the build draws it')"))
const code = cut + `
for (const o of [{ content: 'absent' }, { kept: WITH, listed: { 'socks-pack': 3 } }, { kept: { ...WITH, categories: CATS.filter(c => c.slug !== 'socks-pack') }, content: { ...WITH, categories: CATS.filter(c => c.slug !== 'socks-pack') } }]) {
  const { ctx, page } = await open('/shop', { ...o, wait: 3000 })
  const s = await page.evaluate(() => [window.__rowStates, localStorage.getItem("sporta_content_v1")?.slice(-200), !!window.__sportaCategories])
  console.log(JSON.stringify(s))
  await ctx.close()
}
await browser.close(); await srv.close(); process.exit(0)
`
import { writeFileSync } from 'node:fs'
writeFileSync('scripts/_cat-probe3.mjs', code)
