// ADMIN DIALOGS 1216 — the editors' own controls are reachable, once, in both themes.
//
// Run:  npm run test:admin-phone-dialogs      (needs the rig: bash scripts/sandbox.sh)
//
// WHAT THIS GUARDS, all of it found by the /backends scan of 2026-12-16
// (sporta-web/BACKENDS-SCAN-2026-12-16.md) and verified by a second reader:
//
//   1. phone-1. Every dialog on a phone was painted UNDER the sticky header and the fixed tab bar, so a tap on the
//      Orders drawer's Close X landed on the header's "Sign out" and the Save row of the Slides, Discounts and Brands
//      editors was covered by the tab bar. Two independent causes: `animation: … both` on each screen (a fill mode of
//      `both` keeps an opacity value applied for ever, and that makes the element a STACKING CONTEXT, trapping every
//      `fixed` dialog inside it), and two dialogs sitting at z-40, the tab bar's own level.
//   2. phone-2. In the dark theme the phone cards, header and tab bar kept their LIGHT background while the text
//      turned near-white: an order card measured #fff behind #eef2f5 writing, 1.13:1, i.e. a customer's name that is
//      not there to read.
//   3. desktop-2 / forms-1 / phone-8. The admin add-on mirrored each editor's Save into its own floating bar and drew
//      that bar on top of the editor's real footer, hiding Cancel.
//   4. desktop-3 / phone-7. The add-on added a second "Remove" to every brand card, beside the app's own.
//
// Each is checked on the real admin at 390px, and then the rule is cut in the browser and the same check must go red.
import { chromium } from 'playwright'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

// This suite signs in once per context and opens a dozen of them, so it clears the rig's own sign-in limiter first;
// without it a later sign-in is refused and the screen under test never renders.
const run = promisify(execFile)
const resetLimiter = () => run('mariadb', ['sporta', '-N', '-B', '-e',
  'delete from rate_limit; update admin_users set failed_attempts = 0, locked_until = null']).catch(() => {})
await resetLimiter()

const BASE = process.env.RIG_BASE || 'http://127.0.0.1:8096'
let pass = 0, fail = 0
const is = (cond, msg, detail = '') => {
  if (cond) { pass++; console.log('ok  ', msg) } else { fail++; console.log('FAIL', msg, detail ? `-- ${detail}` : '') }
}
const section = (t) => console.log(`\n=== ${t} `)

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function openAdmin({ theme = 'light', width = 390 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 }, isMobile: width < 768, hasTouch: width < 768, colorScheme: theme,
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await page.addInitScript((t) => { try { localStorage.setItem('sporta_theme', t) } catch { /* private window */ } }, theme)
  await page.goto(`${BASE}/backends?lang=en`, { waitUntil: 'networkidle' })
  await page.locator('#admin-email').fill('qa-admin@sporta.test')
  await page.locator('#admin-password').fill('correct-horse-battery-kw')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForTimeout(2200)
  return { ctx, page }
}

// Four screens are on the phone tab bar; the rest live behind Menu (the drawer, which is the desktop's sidebar).
//
// A SCREEN IS OPENED BY ITS ID, NOT BY ITS WORDS (ADMIN UX 1223, 2026-12-23). The menu item was found by its label
// (`^Orders$`). An item now carries an icon and, when something is waiting, a count ("Orders 3"), so on a rig that has
// orders to pack the Orders screen was never opened: the dark-card check below then failed for want of a card, and the
// check after it did not run at all. data-tab is the sidebar and the drawer, data-mtab the phone's bottom bar.
const SCREEN_ID = { Overview: 'overview', Orders: 'orders', Catalogue: 'catalog', Inventory: 'stock', Brands: 'brands', Slides: 'slides', Promotions: 'promos', Discounts: 'discounts', Settings: 'settings' }
async function openScreen(page, name) {
  const id = SCREEN_ID[name]
  if (!id) throw new Error(`this suite does not know a screen called ${name}`)
  try {
    const side = page.locator(`.admin-sidebar [data-tab="${id}"]`)
    const bar = page.locator(`.m-tabbar [data-mtab="${id}"]`)
    if (await side.isVisible()) await side.click()
    else if (await bar.isVisible()) await bar.click()
    else {
      await page.locator('.m-tabbar [data-mtab="more"]').click({ timeout: 5000 })
      await side.click({ timeout: 5000 })
    }
    await page.waitForFunction((want) => (new URLSearchParams(location.search).get('tab') ?? 'overview') === want, id, { timeout: 10000 })
    await page.waitForTimeout(1200)
    return true
  } catch {
    return false // every caller says FAIL for a screen that did not open (or, in a mutant, reads it as "not noticed")
  }
}

// Is each of a dialog's own buttons the thing a finger would actually hit?
const dialogHits = (page) => page.evaluate(() => {
  const dlg = document.querySelector('[role="dialog"]') || document.querySelector('.fixed.inset-0 form')
  if (!dlg) return null
  return [...dlg.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => {
    const r = b.getBoundingClientRect()
    // Near the BOTTOM edge of the control, which is where a covering bar bites first.
    const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - Math.min(8, r.height / 2))
    return {
      label: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 20) || '(icon)',
      own: !!hit && (b === hit || b.contains(hit)),
      hit: hit ? (hit.textContent || hit.tagName).trim().slice(0, 20) : 'nothing',
    }
  })
})

const contrastOf = (page, sel, childSel) => page.evaluate(([s, c]) => {
  const el = document.querySelector(s)
  if (!el) return null
  const kid = (c && el.querySelector(c)) || el
  const px = (v) => { const m = String(v).match(/[\d.]+/g); return m ? m.slice(0, 3).map(Number) : [0, 0, 0] }
  const lum = (rgb) => {
    const a = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]
  }
  const bg = px(getComputedStyle(el).backgroundColor), fg = px(getComputedStyle(kid).color)
  const L1 = lum(bg), L2 = lum(fg)
  return {
    ratio: +(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toFixed(2)),
    bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(kid).color,
  }
}, [sel, childSel])

// ---------------------------------------------------- 1. the dialogs are reachable
section('every editor dialog is reachable on a 390px phone, light and dark')
const EDITORS = [
  ['Brands', /Add a brand|New brand/i],
  ['Slides', /Add a slide|New slide/i],
  ['Discounts', /New discount|Add a discount/i],
]
for (const theme of ['light', 'dark']) {
  const { ctx, page } = await openAdmin({ theme })
  for (const [screen, opener] of EDITORS) {
    if (!(await openScreen(page, screen))) { is(false, `[${theme}] the ${screen} screen opens`); continue }
    const add = page.locator('button').filter({ hasText: opener }).first()
    if (!(await add.count())) { is(false, `[${theme}] ${screen}: the add button is there`); continue }
    await add.click(); await page.waitForTimeout(800)
    const hits = await dialogHits(page)
    if (!hits) { is(false, `[${theme}] ${screen}: the dialog opened`); continue }
    const covered = hits.filter((h) => !h.own)
    is(covered.length === 0, `[390 ${theme}] ${screen}: every control of the open dialog can be tapped`,
      covered.map((c) => `"${c.label}" hits ${c.hit}`).join('; '))
    // and its Save is the ONLY Save on the screen: the add-on must not mirror it
    const saves = await page.evaluate(() => [...document.querySelectorAll('button')]
      .filter((b) => b.getClientRects().length && /^(save|حفظ)/i.test((b.textContent || '').trim())).length)
    is(saves === 1, `[390 ${theme}] ${screen}: one Save button, not two`, `${saves} found`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    const stillOpen = await page.locator('[role="dialog"]').count()
    if (stillOpen) { // an editor that asks before discarding: accept the question
      page.once('dialog', (d) => d.accept())
      await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    }
  }
  await ctx.close()
}

// ------------------------------------------- 1b. a dialog behaves like a dialog
// aria-modal="true" is a promise about the keyboard as well as the screen reader, and three of the five editors did
// not keep it: Tab walked out into the page, and Escape threw away everything typed without asking. One shared hook
// (src/admin/useDialog.js) now does focus, the Tab trap, Escape and the question for all five.
section('a dialog keeps the keyboard inside it, and asks before throwing work away')
for (const [screen, open, firstField] of [
  // The first VISIBLE text box: the Slides editor's first input is its hidden file picker.
  ['Catalogue', /^Edit$/, '[role="dialog"] input[type="text"]:visible, [role="dialog"] input:not([type]):visible'],
  ['Slides', /Add a slide|New slide/i, '[role="dialog"] input[type="text"]:visible, [role="dialog"] input:not([type]):visible'],
  ['Discounts', /New discount|Add a discount/i, '[role="dialog"] input[type="text"]:visible, [role="dialog"] input:not([type]):visible'],
]) {
  const { ctx, page } = await openAdmin({ theme: 'light', width: 1280 })
  if (!(await openScreen(page, screen))) { is(false, `the ${screen} screen opens`); await ctx.close(); continue }
  const opener = page.locator('button', { hasText: open }).first()
  if (!(await opener.count())) { is(false, `${screen}: the control that opens the editor is there`); await ctx.close(); continue }
  await opener.click()
  await page.waitForTimeout(1200)
  if (!(await page.locator('[role="dialog"]').count())) { is(false, `${screen}: the editor opened`); await ctx.close(); continue }

  // Focus starts inside, and Tab keeps it there — 40 presses is more than any of these forms has controls.
  const startedInside = await page.evaluate(() => !!document.querySelector('[role="dialog"]')?.contains(document.activeElement))
  is(startedInside, `${screen}: focus starts inside the editor`)
  let escaped = false
  for (let i = 0; i < 40 && !escaped; i++) {
    await page.keyboard.press('Tab')
    escaped = !(await page.evaluate(() => !!document.querySelector('[role="dialog"]')?.contains(document.activeElement)))
  }
  is(!escaped, `${screen}: Tab never leaves the editor (40 presses)`)
  for (let i = 0; i < 6 && !escaped; i++) {
    await page.keyboard.press('Shift+Tab')
    escaped = !(await page.evaluate(() => !!document.querySelector('[role="dialog"]')?.contains(document.activeElement)))
  }
  is(!escaped, `${screen}: Shift+Tab never leaves it either`)

  // The other branch of the trap: focus can already be OUT in the page — a click on the backdrop, or a control the
  // browser focused — and the next Tab has to bring it back rather than walk further away.
  await page.evaluate(() => {
    const out = [...document.querySelectorAll('button')].find((b) => !document.querySelector('[role="dialog"]')?.contains(b) && b.getClientRects().length)
    out?.focus()
  })
  const wasOut = await page.evaluate(() => !document.querySelector('[role="dialog"]')?.contains(document.activeElement))
  await page.keyboard.press('Tab')
  const backInside = await page.evaluate(() => !!document.querySelector('[role="dialog"]')?.contains(document.activeElement))
  is(!wasOut || backInside, `${screen}: focus that escaped is pulled back on the next Tab`)

  // Typing then Escape: exactly one question, and saying no keeps the editor open.
  let asked = 0
  const onDialog = async (d) => { asked++; await d.dismiss() }
  page.on('dialog', onDialog)
  const field = page.locator(firstField).first()
  if (await field.count()) await field.fill('ZZ changed')
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(900)
  is(asked === 1, `${screen}: Escape with unsaved work asks ONCE, not never and not twice`, `${asked} question(s)`)
  is((await page.locator('[role="dialog"]').count()) === 1, `${screen}: and saying no keeps the editor open`)
  page.off('dialog', onDialog)

  // Saying yes closes it.
  page.once('dialog', (d) => d.accept())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(900)
  is((await page.locator('[role="dialog"]').count()) === 0, `${screen}: and saying yes closes it`)
  await ctx.close()
}

// Nothing typed: Escape closes straight away, with no question to dismiss.
{
  const { ctx, page } = await openAdmin({ theme: 'light', width: 1280 })
  await openScreen(page, 'Slides')
  const add = page.locator('button').filter({ hasText: /Add a slide|New slide/i }).first()
  if (await add.count()) {
    await add.click(); await page.waitForTimeout(1000)
    let asked = 0
    page.on('dialog', async (d) => { asked++; await d.accept() })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(800)
    is(asked === 0 && (await page.locator('[role="dialog"]').count()) === 0,
      'an editor with nothing typed closes on Escape without asking', `${asked} question(s)`)
  } else is(false, 'the Slides add button is there')
  await ctx.close()
}

// ---------------------------------------------------- 2. the dark theme is dark
section('the dark admin is dark on a phone, not white cards with white writing')
{
  const { ctx, page } = await openAdmin({ theme: 'dark' })
  await openScreen(page, 'Orders')
  await page.locator('.m-row').first().waitFor({ timeout: 20000 }).catch(() => {})
  const card = await contrastOf(page, '.m-row', '.m-row__title')
  is(card !== null, 'an order card is drawn as a phone card')
  if (card) is(card.ratio >= 4.5, "an order card's own title reads against it", `${card.ratio}:1 (${card.fg} on ${card.bg})`)
  const chrome = await page.evaluate(() => {
    const bg = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).backgroundColor : 'missing' }
    return { header: bg('.m-header'), tabbar: bg('.m-tabbar') }
  })
  is(chrome.header !== 'missing' && !/255,\s*255,\s*255/.test(chrome.header), 'the header is not white on a dark page', chrome.header)
  is(chrome.tabbar !== 'missing' && !/255,\s*255,\s*255/.test(chrome.tabbar), 'the tab bar is not white on a dark page', chrome.tabbar)
  await ctx.close()
}

// ---------------------------------------------------- 3. one Remove per brand card
section('each brand card has exactly one Remove')
{
  const { ctx, page } = await openAdmin({ theme: 'light', width: 1280 })
  await openScreen(page, 'Brands')
  const counts = await page.evaluate(() => [...document.querySelectorAll('li')]
    .filter((li) => li.querySelector('button[aria-label^="Remove"], [data-sporta-remove-btn]'))
    .map((li) => li.querySelectorAll('button[aria-label^="Remove"], [data-sporta-remove-btn]').length))
  is(counts.length > 0, 'the brand cards are on screen', `${counts.length} cards`)
  is(counts.every((n) => n === 1), 'every brand card offers Remove once', `counts: ${counts.join(',')}`)
  await ctx.close()
}

// ---------------------------------------------------- 4. mutations
section('mutation checks: with each rule cut, its own check goes red')
// A mutant counts only when the thing it breaks was really on screen: a screen that did not open, or a dialog that did
// not appear, is "not noticed". It used to read as noticed: on 2026-12-23 the dark-tokens mutant passed while the Orders
// screen behind it had never opened, and the two dialog mutants would have passed the same way had Brands not opened.
async function mutant(name, { theme = 'light', width = 390, screen, opener, patch, probe }) {
  const { ctx, page } = await openAdmin({ theme, width })
  if (screen && !(await openScreen(page, screen))) {
    is(false, `MUTANT ${name}: the check notices`, `the ${screen} screen did not open, so nothing was measured`)
    await ctx.close()
    return
  }
  await page.evaluate(patch)
  await page.waitForTimeout(200)
  if (opener) {
    const add = page.locator('button').filter({ hasText: opener }).first()
    if (await add.count()) { await add.click(); await page.waitForTimeout(800) }
  }
  const red = await probe(page)
  is(red, `MUTANT ${name}: the check notices`, red ? '' : 'the suite would NOT notice this change')
  await ctx.close()
}

await mutant('the screen fade keeps its `both` fill mode (the stacking-context trap)', {
  screen: 'Brands', opener: /Add a brand|New brand/i,
  patch: () => {
    const s = document.createElement('style')
    s.textContent = '@media (prefers-reduced-motion: no-preference){.admin-content > :not(.m-pull):not([role="alert"]){animation: m-screen-in 180ms ease-out both !important}}'
    document.head.appendChild(s)
  },
  probe: async (page) => {
    const hits = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]') || document.querySelector('.fixed.inset-0 form')
      if (!dlg) return null
      return [...dlg.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => {
        const r = b.getBoundingClientRect()
        const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - Math.min(8, r.height / 2))
        return !!hit && (b === hit || b.contains(hit))
      })
    })
    return !!hits && hits.length > 0 && hits.some((own) => !own)
  },
})

await mutant('the dialog drops back to the tab bar\'s own z-index', {
  screen: 'Brands', opener: /Add a brand|New brand/i,
  patch: () => {
    const s = document.createElement('style')
    s.textContent = '.fixed.inset-0.z-50{z-index:40 !important}'
    document.head.appendChild(s)
  },
  probe: async (page) => page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]') || document.querySelector('.fixed.inset-0 form')
    if (!dlg) return false // no dialog: nothing was measured
    const save = [...dlg.querySelectorAll('button')].find((b) => /save/i.test(b.textContent || ''))
    if (!save) return false
    const r = save.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - Math.min(8, r.height / 2))
    return !hit || !(save === hit || save.contains(hit))
  }),
})

await mutant('the dark tokens go back to their light values', {
  theme: 'dark', screen: 'Orders',
  patch: () => {
    const s = document.createElement('style')
    s.textContent = ':is(html.dark, html[data-theme="dark"]) .admin-shell{--admin-surface:#fff;--admin-text:#1e293b}'
    document.head.appendChild(s)
    // and the compiled dark rules still light the text, as they did before the fix
    const t = document.createElement('style')
    t.textContent = '.m-row__title{color:#eef2f5 !important}'
    document.head.appendChild(t)
  },
  probe: async (page) => {
    const c = await contrastOf(page, '.m-row', '.m-row__title')
    return !!c && c.ratio < 4.5
  },
})

await mutant('the add-on adds its second Remove to every brand card again', {
  width: 1280, screen: 'Brands',
  patch: () => {
    document.querySelectorAll('li').forEach((li) => {
      if (!li.querySelector('button[aria-label^="Remove"]')) return
      const b = document.createElement('button')
      b.setAttribute('data-sporta-remove-btn', '')
      b.textContent = 'Remove'
      li.appendChild(b)
    })
  },
  probe: async (page) => page.evaluate(() => [...document.querySelectorAll('li')]
    .filter((li) => li.querySelector('button[aria-label^="Remove"], [data-sporta-remove-btn]'))
    .some((li) => li.querySelectorAll('button[aria-label^="Remove"], [data-sporta-remove-btn]').length > 1)),
})

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
