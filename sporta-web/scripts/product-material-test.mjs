#!/usr/bin/env node
// PRODUCT MATERIAL: the /backends product editor saves what a product is made of, and the product page shows it.
// Needs the rig (npm run sandbox) and its test admin. It clears the materials it wrote before and after.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const SLUG = 'cagliari-calcio-backpack-navy'
const sql = (q) => execFileSync('mariadb', ['sporta', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim()
const stored = () => sql(`select ifnull(fabric, 'NULL') from products where slug = '${SLUG}'`)
let ok = 0, fail = 0
const is = (c, name, detail = '') => { if (c) { ok++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail) } }

const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const browser = await chromium.launch(existsSync(exe) ? { executablePath: exe, args: ['--no-sandbox'] } : {})
try {
  sql(`update products set fabric = null where slug = '${SLUG}'`)
  const admin = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await admin.goto(`${BASE}/backends?lang=en`, { waitUntil: 'networkidle' })
  await admin.fill('#admin-email', 'qa-admin@sporta.test')
  await admin.fill('input[type=password]', 'correct-horse-battery-kw')
  await admin.press('input[type=password]', 'Enter')
  await admin.locator('[data-tab="catalog"]').first().click()
  const open = async () => {
    await admin.locator(`tr:has-text("${SLUG}") button:has-text("Edit")`).first().click()
    await admin.getByRole('button', { name: '+ Add material' }).waitFor()
  }
  const save = () => admin.getByRole('button', { name: 'Save product' }).click()
  const pick = async (n, material, percent) => {
    await admin.getByRole('button', { name: '+ Add material' }).click()
    await admin.getByRole('combobox', { name: `Material ${n}`, exact: true }).selectOption(material)
    if (percent !== undefined) await admin.getByRole('textbox', { name: `Material ${n} percentage` }).fill(percent)
  }

  await open()
  await pick(1, 'cotton', '80')
  await pick(2, 'elastane')
  await save()
  is(await admin.getByText('Give a percentage for every material, or for none.').isVisible(), 'a half-filled list is refused with a sentence')
  is(stored() === 'NULL', 'and nothing is saved', stored())
  await admin.getByRole('textbox', { name: 'Material 2 percentage' }).fill('10')
  await save()
  is(await admin.getByText('adding up to 100').isVisible(), 'percentages that do not reach 100 are refused')
  await admin.getByRole('textbox', { name: 'Material 2 percentage' }).fill('٢٠')
  await save()
  await admin.getByRole('button', { name: 'Save product' }).waitFor({ state: 'detached' })
  is(stored() === 'cotton:80,elastane:20', 'a full list is saved, Arabic digits included', stored())

  await open()
  is(await admin.getByRole('textbox', { name: 'Material 1 percentage' }).inputValue() === '80', 'the editor shows the saved materials again')
  await admin.getByRole('button', { name: 'Close' }).click()

  for (const [lang, want, w] of [['en', 'Cotton 80%, Elastane 20%', 390], ['ar', 'قطن ٨٠٪، إيلاستين ٢٠٪', 390], ['en', 'Cotton 80%, Elastane 20%', 1280]]) {
    const p = await browser.newPage({ viewport: { width: w, height: 900 } })
    await p.goto(`${BASE}/product/${SLUG}?lang=${lang}`, { waitUntil: 'networkidle' })
    const dd = p.locator('dd', { hasText: want })
    await dd.waitFor({ timeout: 8000 }).catch(() => {})
    is(await dd.isVisible(), `the product page shows the material (${lang}, ${w}px)`)
    is(await p.locator('dt', { hasText: lang === 'ar' ? 'الخامة' : 'Material' }).count() === 1, `once, labelled (${lang}, ${w}px)`)
    const side = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    is(side <= 0, `no sideways scroll (${lang}, ${w}px)`, String(side))
    await p.close()
  }

  await open()
  await admin.getByRole('button', { name: 'Remove material 2' }).click()
  await admin.getByRole('button', { name: 'Remove material 1' }).click()
  await save()
  await admin.getByRole('button', { name: 'Save product' }).waitFor({ state: 'detached' })
  is(stored() === 'NULL', 'removing every material clears it', stored())
  const p = await browser.newPage()
  await p.goto(`${BASE}/product/${SLUG}?lang=en`, { waitUntil: 'networkidle' })
  is(await p.locator('dt', { hasText: 'Material' }).count() === 0, 'and the page shows no empty material line')
} finally {
  sql(`update products set fabric = null where slug = '${SLUG}'`)
  await browser.close()
}
console.log(`${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
