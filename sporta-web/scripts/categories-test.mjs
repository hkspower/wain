// CATEGORIES-1202, SERVER SIDE (owner, 2026-12-02: "make catogories setup at backends"; contract: CATEGORIES-1202.md) against the real PHP and a
// real MariaDB, no mocks. It builds its OWN stack (scripts/lib/race-rig.mjs: a private MariaDB, PHP workers and a staged copy of dropin/), so no row
// of the shared rig is read or written and no port another suite uses is taken; everything it starts is removed at the end.
//
//   npm run test:categories     (skips with exit 0 when mariadbd, mariadb or php is missing; exits 1 when an installed rig did not come up)
//
// Asserted, each in its own section:
//   ACCESS      the three admin routes refuse a request with no session, one without the X-Sporta-Admin header and a save that is not JSON; nothing is
//               written by a refused request; a GET of a POST route is not a save;
//   DEFAULTS    with no settings row the public list (?r=content `categories`) is exactly the build's four (women, men, outerwear, accessories with
//               their names, none hidden); the admin read lists them first (set_up, builtin), then the categories products carry that are not set
//               up, by slug, named by their slug; every count (total / switched on / listed by the shop's own rule) and every spelling matches the
//               database and the public products list; the keys are the contract's and nothing else (no product name, price or SKU);
//   SAVE        a valid list is stored exactly (trimmed names, only the four keys, extra keys ignored) and is what ?r=content answers, in the owner's
//               order; 30 entries, 40-character names and a 40-character slug pass; every refusal of the contract (invalid_categories,
//               too_many_categories, invalid_category_slug, reserved_category, duplicate_category, invalid_category_name, 409 category_builtin, 409
//               category_in_use) answers its token and changes NOTHING (also when only the last entry is wrong) and leaves no activity row; a
//               custom category with no products can be removed;
//   READ        a damaged stored row degrades entry by entry: not JSON / no list / an empty list = the defaults; a bad, reserved or duplicate entry is
//               dropped; a built-in the row lost comes back with its default names; a junk `hidden` reads as shown; at most 30, built-ins kept;
//   MOVE        every product whose category FOLDS to `from` (any spelling, "other" for none, an underscore spelling) gets the `to` slug, others are
//               untouched; `to` must be set up (404 unknown_category), `from` == `to` is 400 same_category, a bad slug is 400 invalid_category_slug;
//               a refused move changes nothing; one activity row per move;
//   MAPPING     product_save stores a set-up category typed by its slug or either name (trimmed, any case) as the SLUG, the four built-ins also with no
//               row, an unknown text as typed; discount_save settles the set-up category to the spelling the products carry (its match is exact)
//               and still refuses a category no product carries;
//   CATALOGUE   with no row the catalogue keeps its own order (men first) and names; once the owner saves, its default order is the owner's order
//               (the catalogue's own categories_order still leads) and its names are the owner's;
//   LLMS        /llms.txt headings keep the file's own wording until the owner saves, then the owner's names in the owner's order;
//   APACHE      a real Apache 2.4 with dropin/php-store/.htaccess answers 403 for /api/categories.php (skipped when apache2 is missing);
//   MUTATIONS   each rule above is cut from a copy of the staged PHP (or of the .htaccess) and its check goes red, green again when put back.
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRig, freePort, have, sleep } from './lib/race-rig.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const STORE = join(ROOT, 'dropin', 'php-store')
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 66 - t.length))}`)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const done = (code) => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(code) }

const rig = await startRig({ workers: 4 })
if (rig.skip) {
  console.log(`${rig.broken ? 'NOT RUN' : 'SKIP'} categories: ${rig.skip}. Nothing was tested.`)
  if (rig.broken) fail++
  done(rig.broken ? 1 : 0)
}

// ------------------------------------------------------------------------------------------------------------------------------- helpers
const API = `${rig.SITE}/api`
const PHOTOS = join(rig.STAGE, 'images', 'products')
mkdirSync(PHOTOS, { recursive: true })
const q = (s) => (s === null ? 'null' : `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`)
// The fold the contract names (store_catalogue_category_slug): lower case, any run outside [a-z0-9_-] to "-", "-" trimmed, "other" for nothing, 40 max.
const fold = (c) => {
  const s = String(c ?? '').replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  return s === '' ? 'other' : s.slice(0, 40)
}
const product = async (slug, category, { active = 1, photo = true, sku = true } = {}) => {
  await rig.sql(`insert into products (slug, name_en, name_ar, price, active, category) values (${q(slug)}, ${q('Name ' + slug)}, ${q('اسم ' + slug)}, 5.000, ${active}, ${q(category)})`)
  if (sku) await rig.sql(`insert into product_variants (sku, slug, size, stock) values (${q(slug.toUpperCase() + '-M')}, ${q(slug)}, 'M', 3)`)
  if (photo) writeFileSync(join(PHOTOS, `${slug}.jpg`), 'x')
}
const get = async (path) => {
  const res = await fetch(`${API}/${path}`, { headers: { 'X-Forwarded-For': rig.freshIp() } }).catch(() => null)
  if (!res) return { status: 0, body: null, text: '' }
  const text = await res.text()
  let body = null
  try { body = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, body, text, headers: res.headers }
}
const pub = async () => (await get('api.php?r=content')).body?.categories
const read = () => rig.admin('categories')
const save = (list) => rig.admin('categories_save', { method: 'POST', body: { list } })
const move = (from, to) => rig.admin('categories_move', { method: 'POST', body: { from, to } })
const row = () => rig.one("select value from settings where name = 'categories'")
const resetRow = () => rig.sql("delete from settings where name = 'categories'")
const writeRow = (text) => rig.sql(`insert into settings (name, value) values ('categories', ${q(text)}) on duplicate key update value = values(value)`)
const acts = (key) => rig.num(`select count(*) from admin_activity_log where action_key = ${q(key)}`)
const catOf = (slug) => rig.one(`select ifnull(category, '<null>') from products where slug = ${q(slug)}`)
const catalogue = async () => (await get('api.php?r=catalogue')).body
const llms = async () => (await get('llms.php')).text
const headings = (text) => [...String(text).matchAll(/^### (.+)$/gm)].map((m) => m[1])

const DEFAULTS = [
  { slug: 'women', name_en: 'Women', name_ar: 'نساء', hidden: false },
  { slug: 'men', name_en: 'Men', name_ar: 'رجال', hidden: false },
  { slug: 'outerwear', name_en: 'Hoodies & Jackets', name_ar: 'هوديز وجواكيت', hidden: false },
  { slug: 'accessories', name_en: 'Accessories', name_ar: 'إكسسوارات', hidden: false },
]
const OWNER = [
  { slug: 'men', name_en: 'Men', name_ar: 'رجال', hidden: false },
  { slug: 'women', name_en: 'Ladies', name_ar: 'سيدات', hidden: false },
  { slug: 'ct-kids', name_en: 'Kids', name_ar: 'أطفال', hidden: false },
  { slug: 'ct-caps', name_en: 'Caps', name_ar: 'قبعات', hidden: false },
  { slug: 'ct-empty', name_en: 'Empty Shelf', name_ar: 'رف فارغ', hidden: false },
  { slug: 'outerwear', name_en: 'Hoodies & Jackets', name_ar: 'هوديز وجواكيت', hidden: false },
  { slug: 'accessories', name_en: 'Accessories', name_ar: 'إكسسوارات', hidden: true },
]
const putOwner = () => writeRow(JSON.stringify({ list: OWNER }))
const clone = (x) => JSON.parse(JSON.stringify(x))

// ------------------------------------------------------------------------------------------------------------------------------- data
// The staged media folder holds a photo for each product below and nothing else, so the shop's photo rule (AUTO-HIDE) is applied for real: the
// install's own seed products have no file here and are not listed.
await product('ct-w1', 'women')
await product('ct-m1', 'men')
await product('ct-h1', 'outerwear')
await product('ct-a1', 'accessories')
await product('ct-k1', 'ct-kids')
await product('ct-k2', 'CT Kids')
await product('ct-k3', 'ct-kids', { active: 0 })
await product('ct-k4', 'ct-kids', { photo: false })   // switched on, no photo: not listed
await product('ct-c1', 'CT-CAPS')
await product('ct-o1', 'CT Old')
await product('ct-o2', 'ct-old')
await product('ct-u1', 'ct_under')
await product('ct-n1', null)
await product('ct-9', '2024')
const restoreMoved = () => rig.sql("update products set category = 'CT Old' where slug = 'ct-o1'; update products set category = 'ct-old' where slug = 'ct-o2'; update products set category = 'ct_under' where slug = 'ct-u1'")

// The truth the admin read must match, worked out here from the database and the shop's own public products list (not from categories.php).
const truth = async () => {
  const lines = (await rig.sql("select slug, ifnull(category, ''), active from products")).split('\n').filter(Boolean).map((l) => l.split('\t'))
  const prod = await get('api.php?r=products')
  const listed = new Set((Array.isArray(prod.body) ? prod.body : prod.body?.products ?? []).map((p) => p.slug))
  const map = {}
  for (const [slug, category, active] of lines) {
    const f = fold(category)
    map[f] ??= { total: 0, active: 0, listed: 0, spell: {} }
    map[f].total++
    if (active === '1') map[f].active++
    if (active === '1' && listed.has(slug)) map[f].listed++
    if (category.trim() !== '') map[f].spell[category] = (map[f].spell[category] ?? 0) + 1
  }
  for (const v of Object.values(map)) v.spellings = Object.keys(v.spell).sort((a, b) => v.spell[b] - v.spell[a] || (a < b ? -1 : a > b ? 1 : 0))
  return map
}

// The probes: each is self-contained (it sets what it needs and puts it back) and answers true when the rule holds. The sections call them, and
// the MUTATIONS section calls them again with one rule cut.
const P = {
  async contentKey() { await putOwner(); return same(await pub(), OWNER) },
  async readReadd() {
    await writeRow(JSON.stringify({ list: OWNER.filter((c) => c.slug !== 'men') }))
    const p = await pub(); await putOwner()
    return Array.isArray(p) && same(p.at(-1), DEFAULTS[1]) && p.length === OWNER.length && p[0].slug === 'women'
  },
  async readBadSlug() {
    await writeRow(JSON.stringify({ list: [...OWNER, { slug: 'BAD Slug', name_en: 'Bad', name_ar: 'سيء', hidden: false }] }))
    const p = await pub(); await putOwner()
    return same(p, OWNER)
  },
  async readHiddenJunk() {
    await writeRow(JSON.stringify({ list: [{ slug: 'women', name_en: 'Ladies', name_ar: 'سيدات', hidden: 'yes' }, { slug: 'men', name_en: 'Men', name_ar: 'رجال', hidden: 1 }] }))
    const p = await pub(); await putOwner()
    return p?.[0]?.hidden === false && p?.[1]?.hidden === true
  },
  async readCap() {
    const many = Array.from({ length: 35 }, (_, i) => ({ slug: `ct-many-${i}`, name_en: `Many ${i}`, name_ar: `كثير ${i}`, hidden: false }))
    await writeRow(JSON.stringify({ list: many }))
    const p = await pub(); await putOwner()
    return p?.length === 30 && same(p.slice(26), DEFAULTS) && same(p.slice(0, 26).map((c) => c.slug), many.slice(0, 26).map((c) => c.slug))
  },
  async reserved() {
    await putOwner(); const before = await row()
    const r = await save([...OWNER, { slug: 'all', name_en: 'All', name_ar: 'الكل', hidden: false }])
    const ok = r.status === 400 && r.body?.error === 'reserved_category' && (await row()) === before
    await putOwner(); return ok
  },
  async duplicate() {
    await putOwner(); const before = await row()
    const r = await save([...OWNER, { ...OWNER[2], name_en: 'Kids Again' }])
    const ok = r.status === 400 && r.body?.error === 'duplicate_category' && (await row()) === before
    await putOwner(); return ok
  },
  async nameLength() {
    await putOwner(); const before = await row()
    const list = clone(OWNER); list[2].name_en = 'K'.repeat(41)
    const r = await save(list)
    const ok = r.status === 400 && r.body?.error === 'invalid_category_name' && (await row()) === before
    await putOwner(); return ok
  },
  async controlChar() {
    await putOwner(); const before = await row()
    const list = clone(OWNER); list[2].name_ar = 'أطفال\u0007'
    const r = await save(list)
    const ok = r.status === 400 && r.body?.error === 'invalid_category_name' && (await row()) === before
    await putOwner(); return ok
  },
  async tooMany() {
    await putOwner(); const before = await row()
    const list = [...DEFAULTS, ...Array.from({ length: 27 }, (_, i) => ({ slug: `ct-x-${i}`, name_en: `X ${i}`, name_ar: `س ${i}`, hidden: false }))]
    const r = await save(list)
    const ok = list.length === 31 && r.status === 400 && r.body?.error === 'too_many_categories' && (await row()) === before
    await putOwner(); return ok
  },
  async builtinLeftOut() {
    await putOwner(); const before = await row()
    const r = await save(OWNER.filter((c) => c.slug !== 'accessories'))
    const ok = r.status === 409 && r.body?.error === 'category_builtin' && (await row()) === before
    await putOwner(); return ok
  },
  async inUse() {
    await putOwner(); const before = await row()
    const r = await save(OWNER.filter((c) => c.slug !== 'ct-kids'))
    const ok = r.status === 409 && r.body?.error === 'category_in_use' && r.body?.slug === 'ct-kids' && (await row()) === before
    await putOwner(); return ok
  },
  async allOrNothing() {
    await putOwner(); const before = await row()
    const list = clone(OWNER); list[0].name_en = 'Gents'; list.push({ slug: 'ct-last', name_en: '', name_ar: 'أخير', hidden: false })
    const r = await save(list)
    const ok = r.status === 400 && r.body?.error === 'invalid_category_name' && (await row()) === before
    await putOwner(); return ok
  },
  async cleanKeys() {
    await putOwner()
    const list = clone(OWNER); list[2] = { ...list[2], name_en: '  Kids  ', extra: 'x', set_up: true, products: { total: 9 } }
    const r = await save(list)
    let stored = null
    try { stored = JSON.parse(await row()) } catch { /* not json */ }
    await putOwner()
    return r.status === 200 && same(stored, { list: OWNER })
  },
  async activitySave() {
    await putOwner(); const a = await acts('categories_save')
    const r = await save(OWNER)
    return r.status === 200 && (await acts('categories_save')) === a + 1
  },
  async activityMove() {
    await putOwner(); const a = await acts('categories_move')
    const r = await move('nothing-here', 'ct-kids')
    return r.status === 200 && r.body?.moved === 0 && (await acts('categories_move')) === a + 1
  },
  async moveFold() {
    await putOwner(); await restoreMoved()
    const r = await move('ct-old', 'ct-kids')
    const ok = r.status === 200 && r.body?.moved === 2 && (await catOf('ct-o1')) === 'ct-kids' && (await catOf('ct-o2')) === 'ct-kids'
      && (await catOf('ct-k2')) === 'CT Kids' && (await catOf('ct-m1')) === 'men'
    await restoreMoved(); return ok
  },
  async moveUnknown() {
    await putOwner(); await restoreMoved()
    const r = await move('ct-old', 'ct-under-new')
    const ok = r.status === 404 && r.body?.error === 'unknown_category' && (await catOf('ct-o1')) === 'CT Old' && (await catOf('ct-o2')) === 'ct-old'
    await restoreMoved(); return ok
  },
  async moveToUnderscore() {
    await putOwner()
    const r = await move('ct-old', 'ct_kids')
    return r.status === 400 && r.body?.error === 'invalid_category_slug' && (await catOf('ct-o1')) === 'CT Old'
  },
  async productSlug() {
    await putOwner()
    await rig.sql("delete from product_variants where slug like 'ct-ps-%'; delete from products where slug like 'ct-ps-%'")
    const r = await rig.admin('product_save', { method: 'POST', body: { id: 0, slug: 'ct-ps-1', name_en: 'PS 1', name_ar: 'ب ١', price: 4.5, category: 'Ladies', active: false } })
    const ok = r.status === 200 && (await catOf('ct-ps-1')) === 'women'
    await rig.sql("delete from products where slug like 'ct-ps-%'")
    return ok
  },
  async productSlugNotSpelling() {
    // the products of ct-caps carry "CT-CAPS": a product typed by the category's name stores the SLUG, not that spelling
    await putOwner()
    await rig.sql("delete from products where slug like 'ct-ps-%'")
    const r = await rig.admin('product_save', { method: 'POST', body: { id: 0, slug: 'ct-ps-2', name_en: 'PS 2', name_ar: 'ب ٢', price: 4.5, category: 'caps', active: false } })
    const ok = r.status === 200 && (await catOf('ct-ps-2')) === 'ct-caps'
    await rig.sql("delete from products where slug like 'ct-ps-%'")
    return ok
  },
  async discountSpelling() {
    await putOwner()
    await rig.sql("delete from discounts where label like 'CT rule%'")
    const r = await rig.admin('discount_save', { method: 'POST', body: { kind: 'auto', label: 'CT rule caps', type: 'percent', value: 10, category: 'Caps', active: false } })
    const stored = await rig.one("select category from discounts where label = 'CT rule caps' order by id desc limit 1")
    await rig.sql("delete from discounts where label like 'CT rule%'")
    return r.status === 200 && stored === 'CT-CAPS'
  },
  async catalogueNames() {
    await putOwner()
    const c = await catalogue()
    const w = c?.categories?.find((x) => x.slug === 'women'), k = c?.categories?.find((x) => x.slug === 'ct-kids')
    return w?.name_en === 'Ladies' && w?.name_ar === 'سيدات' && k?.name_en === 'Kids' && k?.name_ar === 'أطفال'
  },
  async catalogueOrder() {
    await putOwner()
    const c = await catalogue()
    return same(c?.categories?.map((x) => x.slug), ['men', 'women', 'ct-kids', 'ct-caps', 'outerwear', 'accessories', '2024', 'ct-old', 'ct_under', 'other'])
  },
  async catalogueNoRow() {
    await resetRow()
    const c = await catalogue(); await putOwner()
    return same(c?.categories?.map((x) => x.slug), ['men', 'women', 'outerwear', 'accessories', '2024', 'ct-caps', 'ct-kids', 'ct-old', 'ct_under', 'other'])
  },
  async llmsOwner() {
    await putOwner()
    return same(headings(await llms()).slice(0, 5), ['Men / رجال', 'Ladies / سيدات', 'Kids / أطفال', 'Caps / قبعات', 'Hoodies & Jackets / هوديز وجواكيت'])
  },
  async llmsNoRow() {
    await resetRow()
    const h = headings(await llms()); await putOwner()
    return same(h.slice(0, 4), ['Men / رجالي', 'Women / نسائي', 'Hoodies & Jackets / هوديز وجاكيتات', 'Accessories / إكسسوارات'])
  },
  async listedRule() {
    await putOwner()
    const k = (await read()).body?.categories?.find((c) => c.slug === 'ct-kids')
    return same(k?.products, { total: 4, active: 3, listed: 2 })
  },
  async spellings() {
    await putOwner()
    const k = (await read()).body?.categories?.find((c) => c.slug === 'ct-kids')
    return same(k?.spellings, ['ct-kids', 'CT Kids'])
  },
  async notSetUp() {
    await putOwner()
    const o = (await read()).body?.categories?.find((c) => c.slug === 'ct-old')
    return same(o, { slug: 'ct-old', name_en: 'ct-old', name_ar: 'ct-old', hidden: false, set_up: false, builtin: false, products: { total: 2, active: 2, listed: 2 }, spellings: ['CT Old', 'ct-old'] })
  },
}

let apache = null
const changedFileErrors = () => rig.phpErrors().split('\n').filter((l) => /PHP (Fatal|Warning|Parse|Deprecated|Notice)/.test(l) && /categories\.php|catalogue\.php|llms\.php/.test(l))
try {
  if (!(await rig.adminSignIn())) { is(false, 'the rig admin signs in'); throw new Error('no admin session') }
  const [cookie] = await rig.adminSessions(1)

  // ============================================================================================================================ ACCESS
  head('ACCESS: admin only, JSON only')
  {
    await resetRow()
    const bare = await fetch(`${API}/admin.php?r=categories`, { headers: { 'X-Sporta-Admin': '1', 'X-Forwarded-For': rig.freshIp() } })
    is(bare.status === 401 || bare.status === 403, 'GET categories without a session is refused', String(bare.status))
    const bareSave = await fetch(`${API}/admin.php?r=categories_save`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sporta-Admin': '1', 'X-Forwarded-For': rig.freshIp() }, body: JSON.stringify({ list: OWNER }) })
    is(bareSave.status === 401 || bareSave.status === 403, 'POST categories_save without a session is refused', String(bareSave.status))
    const bareMove = await fetch(`${API}/admin.php?r=categories_move`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sporta-Admin': '1', 'X-Forwarded-For': rig.freshIp() }, body: JSON.stringify({ from: 'ct-old', to: 'men' }) })
    is(bareMove.status === 401 || bareMove.status === 403, 'POST categories_move without a session is refused', String(bareMove.status))
    const noHeader = await fetch(`${API}/admin.php?r=categories_save`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Forwarded-For': rig.freshIp() }, body: JSON.stringify({ list: OWNER }) })
    is(noHeader.status === 400 || noHeader.status === 403, 'a session without the X-Sporta-Admin header is refused', String(noHeader.status))
    const plain = await fetch(`${API}/admin.php?r=categories_save`, { method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'X-Sporta-Admin': '1', Cookie: cookie, 'X-Forwarded-For': rig.freshIp() }, body: JSON.stringify({ list: OWNER }) })
    is(plain.status === 403, 'a save that is not sent as JSON is refused (403)', String(plain.status))
    const plainMove = await fetch(`${API}/admin.php?r=categories_move`, { method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'X-Sporta-Admin': '1', Cookie: cookie, 'X-Forwarded-For': rig.freshIp() }, body: JSON.stringify({ from: 'ct-old', to: 'men' }) })
    is(plainMove.status === 403, 'a move that is not sent as JSON is refused (403)', String(plainMove.status))
    const getSave = await rig.admin('categories_save')
    is(getSave.status === 404, 'a GET of categories_save is not a save (404)', String(getSave.status))
    is((await row()) === '' && (await catOf('ct-o1')) === 'CT Old', 'and none of the refused requests wrote the row or moved a product')
  }

  // ============================================================================================================================ DEFAULTS
  head('DEFAULTS: no row = the build\'s four')
  {
    await resetRow()
    is(same(await pub(), DEFAULTS), '?r=content `categories` with no row is exactly women, men, outerwear, accessories with the build\'s names, none hidden', JSON.stringify(await pub()))
    const r = await read()
    is(r.status === 200, 'GET categories answers 200', String(r.status))
    const cats = r.body?.categories ?? []
    is(same(Object.keys(r.body ?? {}), ['categories', 'limits']) && same(r.body?.limits, { max: 30, name: 40, slug: 40 }), 'the read carries categories and limits {max 30, name 40, slug 40}', JSON.stringify(r.body?.limits))
    is(same(cats.slice(0, 4).map(({ slug, name_en, name_ar, hidden }) => ({ slug, name_en, name_ar, hidden })), DEFAULTS), 'the four defaults come first, in the build\'s order')
    is(cats.slice(0, 4).every((c) => c.set_up === true && c.builtin === true), 'each of them is set up and built in')
    const keys = ['slug', 'name_en', 'name_ar', 'hidden', 'set_up', 'builtin', 'products', 'spellings']
    is(cats.every((c) => same(Object.keys(c), keys) && same(Object.keys(c.products), ['total', 'active', 'listed']) && Array.isArray(c.spellings) && c.spellings.every((s) => typeof s === 'string')),
      'every row has exactly the contract\'s keys (no product name, price, SKU or quantity)')
    const rest = cats.slice(4)
    is(rest.length > 0 && rest.every((c) => c.set_up === false && c.builtin === false && c.hidden === false && c.name_en === c.slug && c.name_ar === c.slug),
      'the categories products carry that are not set up follow, named by their slug, not set up, not built in', rest.map((c) => c.slug).join())
    is(same(rest.map((c) => c.slug), [...rest.map((c) => c.slug)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))), 'and they are in slug order')
    is(cats.every((c) => typeof c.slug === 'string') && rest.some((c) => c.slug === '2024'), 'a numeric category ("2024") is a string slug', rest.map((c) => typeof c.slug).join())
    const t = await truth()
    const slugsRead = cats.map((c) => c.slug)
    is(same([...slugsRead].sort(), [...new Set([...DEFAULTS.map((c) => c.slug), ...Object.keys(t)])].sort()), 'every category a product carries is in the read, and the four defaults even without products')
    const bad = cats.filter((c) => { const x = t[c.slug] ?? { total: 0, active: 0, listed: 0, spellings: [] }; return !same(c.products, { total: x.total, active: x.active, listed: x.listed }) || !same(c.spellings, x.spellings) })
    is(bad.length === 0, 'every count (total, switched on, listed by the shop\'s own rule) and every spelling list matches the database and ?r=products', bad.map((c) => `${c.slug} ${JSON.stringify(c.products)} ${JSON.stringify(c.spellings)}`).join(' | '))
    is(await P.listedRule(), 'ct-kids: 4 products, 3 switched on, 2 listed (the one with no photo is not)')
    await resetRow()
    is(await P.spellings(), 'spellings: the stored texts that fold to the slug, the most used first ("ct-kids" x3, "CT Kids")')
    await resetRow()
    is(await P.notSetUp(), 'a category nobody set up ("CT Old" + "ct-old") reads as one row, slug ct-old, both spellings')
    const u = cats.find((c) => c.slug === 'ct_under'), o = cats.find((c) => c.slug === 'other')
    is(u?.products?.total === 1 && o?.products?.total >= 1, 'an underscore spelling keeps its own row (ct_under), a product with no category reads as "other"', `${JSON.stringify(u?.products)} ${JSON.stringify(o?.products)}`)
    is(await P.catalogueNoRow(), 'with no row the catalogue keeps its own order: men, women, outerwear, accessories, then the rest by slug')
    await resetRow()
    const c0 = await catalogue()
    is(same(c0?.categories?.slice(0, 4).map((x) => [x.slug, x.name_en, x.name_ar]), [['men', 'Men', 'رجال'], ['women', 'Women', 'نساء'], ['outerwear', 'Hoodies & Jackets', 'هوديز وجواكيت'], ['accessories', 'Accessories', 'إكسسوارات']]),
      'and its own names')
    is(await P.llmsNoRow(), 'with no row /llms.txt keeps its own headings (Men / رجالي, Women / نسائي, ...)')
  }

  // ============================================================================================================================ SAVE
  head('SAVE: the whole list, all or nothing')
  {
    await resetRow()
    const a = await acts('categories_save')
    const r = await save(OWNER)
    is(r.status === 200, 'a valid list is saved (200)', `${r.status} ${r.text?.slice(0, 200)}`)
    is(same(r.body?.categories?.slice(0, OWNER.length).map(({ slug, name_en, name_ar, hidden }) => ({ slug, name_en, name_ar, hidden })), OWNER), 'the answer is the admin read, set-up categories first in the owner\'s order')
    is(r.body?.categories?.slice(0, OWNER.length).every((c) => c.set_up === true) && r.body.categories.find((c) => c.slug === 'ct-kids')?.builtin === false
      && r.body.categories.find((c) => c.slug === 'women')?.builtin === true, 'custom categories are set up and not built in; the four are built in')
    is(!r.body?.categories?.slice(OWNER.length).some((c) => OWNER.some((o) => o.slug === c.slug)), 'a set-up category is not listed again among the not-set-up ones')
    let stored = null
    try { stored = JSON.parse(await row()) } catch { /* not json */ }
    is(same(stored, { list: OWNER }), 'the stored row is {"list": [...]} with exactly slug, name_en, name_ar, hidden', JSON.stringify(stored))
    is(same(await pub(), OWNER), '?r=content `categories` is the saved list, in the owner\'s order, hidden flags included')
    is((await acts('categories_save')) === a + 1, 'one activity row for the save')
    is(await P.cleanKeys(), 'names are trimmed (also of a no-break space), keys the read added (set_up, products, ...) are ignored and never stored')

    // accepted edges
    await putOwner()
    const fit = [...OWNER, ...Array.from({ length: 30 - OWNER.length }, (_, i) => ({ slug: `ct-y-${i}`, name_en: `Y ${i}`, name_ar: `ص ${i}`, hidden: false }))]
    const rFit = await save(fit)
    is(fit.length === 30 && rFit.status === 200 && (await pub()).length === 30, 'exactly 30 entries are accepted', `${rFit.status} ${rFit.body?.error}`)
    await putOwner()
    const long = clone(OWNER); long[2].name_en = 'K'.repeat(40); long[2].name_ar = 'ط'.repeat(40); long.push({ slug: 'a' + '1'.repeat(39), name_en: 'Forty', name_ar: 'أربعون', hidden: false })
    const rLong = await save(long)
    is(rLong.status === 200 && (await pub()).some((c) => c.name_ar === 'ط'.repeat(40)), '40-character names (counted in characters, Arabic too) and a 40-character slug are accepted', `${rLong.status} ${rLong.body?.error}`)
    await putOwner()
    const hid = clone(OWNER).map((c, i) => (i === 0 ? { slug: c.slug, name_en: c.name_en, name_ar: c.name_ar } : i === 1 ? { ...c, hidden: 1 } : c))
    const rHid = await save(hid)
    const pHid = await pub()
    is(rHid.status === 200 && pHid[0].hidden === false && pHid[1].hidden === true, 'hidden may be left out (shown) or sent as 1 / 0', `${rHid.status} ${rHid.body?.error}`)
    await putOwner()
    const rDrop = await save(OWNER.filter((c) => c.slug !== 'ct-empty'))
    is(rDrop.status === 200 && !(await pub()).some((c) => c.slug === 'ct-empty'), 'a custom category with no products can be removed')
    await putOwner()

    // refusals: each answers its token, writes nothing and logs nothing
    const ent = (over) => [...clone(OWNER), { slug: 'ct-new', name_en: 'New', name_ar: 'جديد', hidden: false, ...over }]
    const REFUSE = [
      ['a body with no list', {}, 400, 'invalid_categories'],
      ['a list that is an object', { list: { a: { slug: 'men' } } }, 400, 'invalid_categories'],
      ['a list that is a string', { list: 'men,women' }, 400, 'invalid_categories'],
      ['an entry that is a string', { list: [...clone(OWNER), 'ct-new'] }, 400, 'invalid_categories'],
      ['an entry that is a list', { list: [...clone(OWNER), ['ct-new', 'New']] }, 400, 'invalid_categories'],
      ['31 entries', { list: [...clone(OWNER), ...Array.from({ length: 24 }, (_, i) => ({ slug: `ct-z-${i}`, name_en: `Z ${i}`, name_ar: `ز ${i}`, hidden: false }))] }, 400, 'too_many_categories'],
      ['a slug in capitals', { list: ent({ slug: 'Kids' }) }, 400, 'invalid_category_slug'],
      ['a slug with an underscore', { list: ent({ slug: 'ct_new' }) }, 400, 'invalid_category_slug'],
      ['a slug of 41 characters', { list: ent({ slug: 'a'.repeat(41) }) }, 400, 'invalid_category_slug'],
      ['a slug starting with a dash', { list: ent({ slug: '-new' }) }, 400, 'invalid_category_slug'],
      ['a slug with a space', { list: ent({ slug: 'ct new' }) }, 400, 'invalid_category_slug'],
      ['a slug that is a number', { list: ent({ slug: 5 }) }, 400, 'invalid_category_slug'],
      ['an entry with no slug', { list: [...clone(OWNER), { name_en: 'New', name_ar: 'جديد' }] }, 400, 'invalid_category_slug'],
      ['the reserved slug "all"', { list: ent({ slug: 'all' }) }, 400, 'reserved_category'],
      ['a slug twice', { list: ent({ slug: 'ct-kids' }) }, 400, 'duplicate_category'],
      ['an empty English name', { list: ent({ name_en: '' }) }, 400, 'invalid_category_name'],
      ['an Arabic name of spaces only', { list: ent({ name_ar: '   ' }) }, 400, 'invalid_category_name'],
      ['a name of 41 characters', { list: ent({ name_en: 'N'.repeat(41) }) }, 400, 'invalid_category_name'],
      ['an Arabic name of 41 characters', { list: ent({ name_ar: 'ن'.repeat(41) }) }, 400, 'invalid_category_name'],
      ['a name with a control character', { list: ent({ name_en: 'New\u0007' }) }, 400, 'invalid_category_name'],
      ['a name with a line break inside', { list: ent({ name_en: 'Ne\nw' }) }, 400, 'invalid_category_name'],
      ['a name with a line separator inside', { list: ent({ name_ar: 'جد يد' }) }, 400, 'invalid_category_name'],
      ['a name that is a number', { list: ent({ name_en: 5 }) }, 400, 'invalid_category_name'],
      ['an entry with no Arabic name', { list: [...clone(OWNER), { slug: 'ct-new', name_en: 'New', hidden: false }] }, 400, 'invalid_category_name'],
      ['hidden "yes"', { list: ent({ hidden: 'yes' }) }, 400, 'invalid_categories'],
      ['a built-in left out', { list: clone(OWNER).filter((c) => c.slug !== 'men') }, 409, 'category_builtin'],
      ['a set-up category with products left out', { list: clone(OWNER).filter((c) => c.slug !== 'ct-caps') }, 409, 'category_in_use'],
      ['only the LAST entry wrong (the others changed)', { list: (() => { const l = clone(OWNER); l[1].name_en = 'Womenswear'; l.push({ slug: 'ct-new', name_en: 'New', name_ar: '' }); return l })() }, 400, 'invalid_category_name'],
    ]
    const before = await row(), a2 = await acts('categories_save')
    for (const [label, body, status, token] of REFUSE) {
      const res = await rig.admin('categories_save', { method: 'POST', body })
      is(res.status === status && res.body?.error === token && (await row()) === before, `refused: ${label} -> ${status} ${token}, the row unchanged`, `${res.status} ${res.body?.error}`)
    }
    is((await acts('categories_save')) === a2, 'no refused save left an activity row')
    const bl = await rig.admin('categories_save', { method: 'POST', body: { list: clone(OWNER).filter((c) => c.slug !== 'men') } })
    is(bl.body?.slug === 'men', 'the 409 category_builtin names the built-in left out', JSON.stringify(bl.body))
    const big = await fetch(`${API}/admin.php?r=categories_save`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sporta-Admin': '1', Cookie: cookie, 'X-Forwarded-For': rig.freshIp() }, body: JSON.stringify({ list: OWNER, pad: 'x'.repeat(70000) }) })
    is(big.status === 413 && (await row()) === before, 'a body over 64 KB is refused (413) and writes nothing', String(big.status))
    for (const [label, probe] of [['reserved', P.reserved], ['duplicate', P.duplicate], ['nameLength', P.nameLength], ['controlChar', P.controlChar], ['tooMany', P.tooMany],
      ['builtinLeftOut', P.builtinLeftOut], ['inUse', P.inUse], ['allOrNothing', P.allOrNothing], ['activitySave', P.activitySave]]) is(await probe(), `probe ${label}`)
  }

  // ============================================================================================================================ READ
  head('READ: a damaged row degrades entry by entry')
  {
    for (const [label, text] of [['not JSON', 'not json at all'], ['no list', '{"other": 1}'], ['a list that is a string', '{"list": "women"}'], ['an empty list', '{"list": []}'],
      ['a list of junk', '{"list": [1, "x", null, {"slug": "all", "name_en": "All", "name_ar": "الكل"}]}']]) {
      await writeRow(text)
      is(same(await pub(), DEFAULTS), `${label}: reads as the defaults`)
    }
    const r = await read()
    is(r.status === 200 && same(r.body?.categories?.slice(0, 4).map((c) => c.slug), DEFAULTS.map((c) => c.slug)), 'and the admin read still answers (the defaults first)')
    is(await P.readBadSlug(), 'a stored entry with a bad slug is dropped, the rest kept')
    await writeRow(JSON.stringify({ list: [OWNER[1], { ...OWNER[1], name_en: 'Second' }, { slug: 'ct-kids', name_en: '', name_ar: 'أطفال' }, OWNER[0]] }))
    const p = await pub()
    is(same(p, [OWNER[1], OWNER[0], DEFAULTS[2], DEFAULTS[3]]), 'a duplicate keeps the first, an entry with an empty name is dropped, the built-ins it lost come back', JSON.stringify(p?.map((c) => c.slug)))
    is(await P.readReadd(), 'a built-in the row lost comes back at the end with its default names')
    is(await P.readHiddenJunk(), 'a junk hidden ("yes") reads as shown, hidden 1 as hidden')
    is(await P.readCap(), '35 custom entries and no built-in: the first 26 and the four built-ins (30 in all)')
    await putOwner()
  }

  // ============================================================================================================================ MOVE
  head('MOVE: every product that folds to `from` gets `to`')
  {
    await putOwner(); await restoreMoved()
    const a = await acts('categories_move')
    const r = await move('ct-old', 'ct-kids')
    is(r.status === 200 && r.body?.moved === 2, 'moving ct-old to ct-kids moves both spellings ("CT Old", "ct-old"): moved 2', `${r.status} ${JSON.stringify(r.body?.moved ?? r.body)}`)
    is((await catOf('ct-o1')) === 'ct-kids' && (await catOf('ct-o2')) === 'ct-kids', 'both are stored as the slug "ct-kids"')
    is((await catOf('ct-k2')) === 'CT Kids' && (await catOf('ct-m1')) === 'men' && (await catOf('ct-u1')) === 'ct_under', 'no other product changed (not even another spelling of the target)')
    is(same(Object.keys(r.body ?? {}), ['moved', 'categories', 'limits']) && !r.body.categories.some((c) => c.slug === 'ct-old')
      && same(r.body.categories.find((c) => c.slug === 'ct-kids')?.products, { total: 6, active: 5, listed: 4 }), 'the answer is {moved} + the admin read: ct-old is gone, ct-kids has 6 products')
    is((await acts('categories_move')) === a + 1, 'one activity row for the move')
    await restoreMoved()
    const ru = await move('ct_under', 'ct-kids')
    is(ru.status === 200 && ru.body?.moved === 1 && (await catOf('ct-u1')) === 'ct-kids', 'an underscore spelling (ct_under) can be moved')
    await restoreMoved()
    const nulls = (await rig.sql("select slug, if(category is null, 1, 0), ifnull(category, '') from products")).split('\n').filter(Boolean).map((l) => l.split('\t')).filter(([, , c]) => fold(c) === 'other')
    const ro = await move('other', 'ct-kids')
    is(ro.status === 200 && ro.body?.moved === nulls.length && nulls.length >= 1 && (await catOf('ct-n1')) === 'ct-kids', `products with no category ("other") can be given one: moved ${nulls.length}`, `${ro.status} ${ro.body?.moved}`)
    for (const [slug, isNull, c] of nulls) await rig.sql(`update products set category = ${isNull === '1' ? 'null' : q(c)} where slug = ${q(slug)}`)
    is((await catOf('ct-n1')) === '<null>', '(put back)')
    is(await P.moveFold(), 'probe moveFold')
    is(await P.activityMove(), 'a move of nothing answers moved 0 and is still logged')
    const before = (await rig.sql("select slug, ifnull(category, '') from products order by slug"))
    const a2 = await acts('categories_move')
    for (const [label, from, to, status, token] of [
      ['to a category that is not set up', 'ct-old', 'ct-not-set-up', 404, 'unknown_category'],
      ['to a category with products that is not set up', 'ct-kids', 'ct-old', 404, 'unknown_category'],
      ['from and to the same', 'ct-kids', 'ct-kids', 400, 'same_category'],
      ['from a spelling, not a slug', 'CT Old', 'ct-kids', 400, 'invalid_category_slug'],
      ['from a slug starting with a dash', '-old', 'ct-kids', 400, 'invalid_category_slug'],
      ['from nothing', '', 'ct-kids', 400, 'invalid_category_slug'],
      ['from a number', 5, 'ct-kids', 400, 'invalid_category_slug'],
      ['to an underscore slug', 'ct-old', 'ct_kids', 400, 'invalid_category_slug'],
      ['to nothing', 'ct-old', null, 400, 'invalid_category_slug'],
    ]) {
      const res = await move(from, to)
      is(res.status === status && res.body?.error === token, `refused: ${label} -> ${status} ${token}`, `${res.status} ${res.body?.error}`)
    }
    is((await rig.sql("select slug, ifnull(category, '') from products order by slug")) === before && (await acts('categories_move')) === a2, 'no refused move changed a product or left an activity row')
    is(await P.moveUnknown(), 'probe moveUnknown')
    is(await P.moveToUnderscore(), 'probe moveToUnderscore')
  }

  // ============================================================================================================================ MAPPING
  head('MAPPING: what product_save and discount_save store')
  {
    await putOwner()
    await rig.sql("delete from products where slug like 'ct-ps-%'")
    const typed = [['Ladies', 'women'], ['سيدات', 'women'], ['  KIDS  ', 'ct-kids'], ['CT-KIDS', 'ct-kids'], ['قبعات', 'ct-caps'], ['empty shelf', 'ct-empty'],
      ['Hoodies & Jackets', 'outerwear'], ['Brand New Line', 'Brand New Line'], ['ct-old', 'ct-old']]
    let n = 0
    for (const [t, want] of typed) {
      n++
      const r = await rig.admin('product_save', { method: 'POST', body: { id: 0, slug: `ct-ps-${n}`, name_en: `PS ${n}`, name_ar: `ب ${n}`, price: 4.5, category: t, active: false } })
      is(r.status === 200 && (await catOf(`ct-ps-${n}`)) === want, `product_save with category ${JSON.stringify(t)} stores ${JSON.stringify(want)}`, `${r.status} ${r.body?.error ?? ''} ${await catOf(`ct-ps-${n}`)}`)
    }
    await rig.sql("delete from products where slug like 'ct-ps-%'")
    is(await P.productSlug(), 'probe productSlug (the owner\'s English name of women -> "women")')
    is(await P.productSlugNotSpelling(), 'a set-up category is stored as its SLUG even where the products spell it otherwise ("CT-CAPS" -> "ct-caps")')
    await resetRow()
    const r0 = await rig.admin('product_save', { method: 'POST', body: { id: 0, slug: 'ct-ps-0', name_en: 'PS 0', name_ar: 'ب ٠', price: 4.5, category: 'هوديز وجواكيت', active: false } })
    is(r0.status === 200 && (await catOf('ct-ps-0')) === 'outerwear', 'with no row, the build\'s names are set up too: "هوديز وجواكيت" -> "outerwear"')
    await rig.sql("delete from products where slug like 'ct-ps-%'")
    await putOwner()
    is(await P.discountSpelling(), 'discount_save with the owner\'s name "Caps" stores the spelling the products carry ("CT-CAPS"): its match is exact')
    await rig.sql("delete from discounts where label like 'CT rule%'")
    const dw = await rig.admin('discount_save', { method: 'POST', body: { kind: 'auto', label: 'CT rule w', type: 'percent', value: 10, category: 'سيدات', active: false } })
    is(dw.status === 200 && (await rig.one("select category from discounts where label = 'CT rule w'")) === 'women', 'discount_save with the Arabic name of women stores "women"')
    const de = await rig.admin('discount_save', { method: 'POST', body: { kind: 'auto', label: 'CT rule e', type: 'percent', value: 10, category: 'Empty Shelf', active: false } })
    is(de.status === 400 && de.body?.error === 'unknown_category', 'a set-up category no product carries is still refused for a discount (unknown_category)', `${de.status} ${de.body?.error}`)
    await rig.sql("delete from discounts where label like 'CT rule%'")
  }

  // ============================================================================================================================ CATALOGUE + LLMS
  head('CATALOGUE and LLMS: the owner\'s names and order once saved')
  {
    is(await P.catalogueNames(), 'the catalogue names the categories with the owner\'s names (Ladies / سيدات, Kids / أطفال)')
    is(await P.catalogueOrder(), 'the catalogue\'s default order is the owner\'s order (an empty set-up category is skipped), then the rest by slug')
    const cs = await rig.admin('catalogue_settings_save', { method: 'POST', body: { categories_order: ['outerwear'] } })
    const c = await catalogue()
    is(cs.status === 200 && same(c?.categories?.map((x) => x.slug).slice(0, 4), ['outerwear', 'men', 'women', 'ct-kids']), 'the catalogue\'s own categories_order still leads, the owner\'s order follows', `${cs.status} ${c?.categories?.map((x) => x.slug).join()}`)
    await rig.sql("delete from settings where name = 'catalogue'")
    const ca = await rig.admin('catalogue_settings')
    is(ca.status === 200 && ca.body?.categories?.find((x) => x.slug === 'women')?.name_en === 'Ladies' && same(ca.body.categories.map((x) => x.slug).slice(0, 4), ['men', 'women', 'ct-kids', 'ct-caps']),
      'the catalogue\'s admin read uses the owner\'s names and order too')
    const cp = await catalogue()
    is(cp?.categories?.some((x) => x.slug === 'accessories'), 'a category the owner hides from the shop\'s filters stays in the catalogue (its own hidden list is the one that hides)')
    is(await P.llmsOwner(), '/llms.txt headings: the owner\'s names in the owner\'s order')
    is(/^### Accessories \/ إكسسوارات$/m.test(await llms()), 'and a hidden category keeps its heading (its products stay listed)')
  }

  // ============================================================================================================================ APACHE
  head('APACHE: categories.php is not an endpoint')
  const APACHE = spawnSync('sh', ['-c', 'command -v apache2 || command -v httpd'], { encoding: 'utf8' }).stdout.trim().split('\n')[0] || ''
  if (!APACHE) {
    console.log('SKIP apache2/httpd is not installed: the .htaccess deny rule is not executed here (npm run test:htaccess-rules covers the folder)')
  } else {
    const base = mkdtempSync(join(tmpdir(), 'categories-apache-'))
    const www = join(base, 'www'), api = join(www, 'api')
    mkdirSync(api, { recursive: true })
    for (const f of ['.htaccess', 'categories.php', 'catalogue.php']) cpSync(join(STORE, f), join(api, f))
    writeFileSync(join(www, 'ok.txt'), 'ok')
    for (const d of [base, www, api]) chmodSync(d, 0o755)
    const port = await freePort(38900)
    const MODS = process.env.HTRULES_MODULES || '/usr/lib/apache2/modules'
    const builtin = spawnSync(APACHE, ['-l'], { encoding: 'utf8' }).stdout
    const load = ['mpm_event', 'authz_core', 'mime', 'headers', 'dir', 'log_config']
      .filter((m) => !new RegExp(`^\\s*mod_${m}\\.c\\s*$`, 'm').test(builtin)).map((m) => `LoadModule ${m}_module ${MODS}/mod_${m}.so`).join('\n')
    const user = process.getuid?.() === 0 ? 'User www-data\nGroup www-data\n' : ''
    writeFileSync(join(base, 'httpd.conf'), `ServerName localhost\nListen 127.0.0.1:${port}\nPidFile ${base}/httpd.pid\nErrorLog ${base}/error.log\nDefaultRuntimeDir ${base}\nMutex file:${base}\n${user}${load}\nTypesConfig /etc/mime.types\nDocumentRoot ${www}\n<Directory />\n  AllowOverride None\n  Require all denied\n</Directory>\n<Directory ${www}>\n  AllowOverride All\n  Require all granted\n</Directory>\n`)
    const t = spawnSync(APACHE, ['-f', join(base, 'httpd.conf'), '-t'], { encoding: 'utf8' })
    if (t.status !== 0) {
      is(false, 'a private Apache accepts its configuration', (t.stdout + t.stderr).slice(0, 300))
    } else {
      const proc = spawn(APACHE, ['-f', join(base, 'httpd.conf'), '-DFOREGROUND'], { stdio: 'ignore' })
      apache = { proc, base, api, port }
      let up = false
      for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(`http://127.0.0.1:${port}/ok.txt`)).status === 200 } catch { await sleep(100) } }
      is(up, 'a private Apache 2.4 serves the folder')
      const st = async (p) => { try { return (await fetch(`http://127.0.0.1:${port}${p}`)).status } catch { return 0 } }
      is((await st('/api/categories.php')) === 403, 'GET /api/categories.php answers 403 (denied by name in dropin/php-store/.htaccess)', String(await st('/api/categories.php')))
      is((await st('/api/catalogue.php')) === 403, '(control: catalogue.php is denied the same way)')
      P.apacheDeny = async () => (await st('/api/categories.php')) === 403
    }
  }

  // ============================================================================================================================ MUTATIONS
  // the mutants below break the PHP on purpose, so the error log is judged here, before them. (An uncaught exception is answered 500 by the
  // store's own handler and never logged: every probe above checks its status, so this line is about warnings and notices.)
  const errs = changedFileErrors()
  is(errs.length === 0, 'no PHP warning, notice or deprecation from categories.php, catalogue.php or llms.php during the run', errs.slice(0, 3).join(' | '))

  head('MUTATIONS: cut a rule from a copy and its check goes red')
  {
    const MUTANTS = [
      ['the categories include', 'store.php', "require_once __DIR__ . '/categories.php';", '', 'contentKey'],
      ['?r=content carries the list', 'api.php', "'categories' => store_categories_public($db)]);", ']);', 'contentKey'],
      ['a lost built-in comes back', 'categories.php', "        if (isset($seen[$d['slug']])) continue;\n        $seen[$d['slug']] = true;\n        $out[] = $d;", '        continue;', 'readReadd'],
      ['a stored entry\'s slug is checked', 'categories.php', "if (!is_string($slug) || preg_match(STORE_CATEGORIES_SLUG_RE, $slug) !== 1 || $slug === STORE_CATEGORIES_RESERVED) return null;", 'if (!is_string($slug)) return null;', 'readBadSlug'],
      ['a junk hidden reads as shown', 'categories.php', "'hidden' => $hidden === true || $hidden === 1];", "'hidden' => (bool)$hidden];", 'readHiddenJunk'],
      ['the read keeps at most 30', 'categories.php', "if (!store_categories_is_builtin($out[$i]['slug'])) array_splice($out, $i, 1);", '', 'readCap'],
      ['reserved slug "all"', 'categories.php', "if ($slug === STORE_CATEGORIES_RESERVED) store_categories_refuse('reserved_category', 400, $i, $slug);", '', 'reserved'],
      ['duplicate slug', 'categories.php', "if (isset($seen[$slug])) store_categories_refuse('duplicate_category', 400, $i, $slug);", '', 'duplicate'],
      ['name length', 'categories.php', "if (mb_strlen($v, 'UTF-8') > STORE_CATEGORIES_NAME_MAX) return null;", '', 'nameLength'],
      ['control characters in a name', 'categories.php', "if ($v === '' || preg_match('/[\\p{Cc}\\x{2028}\\x{2029}]/u', $v) === 1) return null;", "if ($v === '') return null;", 'controlChar'],
      ['at most 30 entries', 'categories.php', "if (count($list) > STORE_CATEGORIES_MAX) store_categories_refuse('too_many_categories');", '', 'tooMany'],
      ['a built-in cannot be left out', 'categories.php', "if (!isset($slugs[$b])) store_categories_refuse('category_builtin', 409, null, $b);", '', 'builtinLeftOut'],
      ['a category with products cannot be left out', 'categories.php', "if (($stats[$c['slug']]['total'] ?? 0) > 0) store_categories_refuse('category_in_use', 409, null, $c['slug']);", '', 'inUse'],
      ['validate before writing', 'categories.php', "    $list = store_categories_validate($body['list'] ?? null);", "    store_setting_save($db, 'categories', ['list' => $body['list'] ?? []]); $list = store_categories_validate($body['list'] ?? null);", 'allOrNothing'],
      ['only the clean entry is stored', 'categories.php', "$out[] = ['slug' => $slug, 'name_en' => $en, 'name_ar' => $ar, 'hidden' => (bool)$hidden];", '$out[] = $e;', 'cleanKeys'],
      ['the move folds the spelling', 'categories.php', "if (store_catalogue_category_slug($r['category'] ?? '') !== $from) continue;", "if (($r['category'] ?? '') !== $from) continue;", 'moveFold'],
      ['the move target must be set up', 'categories.php', "if (!in_array($to, array_column(store_categories($db), 'slug'), true)) store_categories_refuse('unknown_category', 404, null, $to);", '', 'moveUnknown'],
      ['the move target is a settable slug', 'categories.php', "if (!is_string($to) || preg_match(STORE_CATEGORIES_SLUG_RE, $to) !== 1)", "if (!is_string($to) || preg_match(STORE_CATEGORIES_FOLD_RE, $to) !== 1)", 'moveToUnderscore'],
      ['listed = the shop\'s listing rule', 'categories.php', 'store_filter_listable($db, $on)', '$on', 'listedRule'],
      ['spellings are collected', 'categories.php', "if (is_string($text) && trim($text) !== '') $spell[$slug][$text] = ($spell[$slug][$text] ?? 0) + 1;", '', 'spellings'],
      ['not-set-up categories are listed', 'categories.php', "foreach (array_keys($stats) as $slug) if (!isset($setUp[(string)$slug])) $rest[] = (string)$slug;", '', 'notSetUp'],
      ['the owner\'s order waits for a saved row', 'categories.php', "if (!store_categories_saved($db)) return ['saved' => false, 'order' => [], 'names' => []];", '', 'catalogueNoRow'],
      ['the activity row of a save', 'admin.php', "'categories_save', 'categories_move',", "'categories_move',", 'activitySave'],
      ['the activity row of a move', 'admin.php', "'categories_save', 'categories_move',", "'categories_save',", 'activityMove'],
      ['product_save maps a set-up name', 'admin.php', '    $setUp = store_categories_match($db, $t);', '    $setUp = null;', 'productSlug'],
      ['a product stores the slug, not the products\' spelling', 'admin.php', '    if ($setUp !== null && !$mustExist) return $setUp;', '', 'productSlugNotSpelling'],
      ['a discount settles the slug to the products\' spelling', 'admin.php', "    if ($setUp !== null && !$mustExist) return $setUp;\n    if ($setUp !== null) $t = $setUp;", '    if ($setUp !== null) return $setUp;', 'discountSpelling'],
      ['the catalogue uses the owner\'s names', 'catalogue.php', "$n = store_catalogue_category_names($slug, $owner['names']);", '$n = store_catalogue_category_names($slug);', 'catalogueNames'],
      ['a numeric category does not break the catalogue', 'catalogue.php', "array_filter(array_map('strval', array_keys($order)),", 'array_filter(array_keys($order),', 'catalogueNoRow'],
      ['the catalogue uses the owner\'s order', 'catalogue.php', "if ($ownerOrder !== []) array_splice($lead, count($settings['categories_order']), 0, $ownerOrder);", '', 'catalogueOrder'],
      ['llms.txt uses the owner\'s names', 'llms.php', "$names = isset($ownerNames[$slug]) ? [sporta_llms_text($ownerNames[$slug]['en'] ?? ''), sporta_llms_text($ownerNames[$slug]['ar'] ?? '')] : (SPORTA_LLMS_CATEGORY[$slug] ?? null);", "$names = SPORTA_LLMS_CATEGORY[$slug] ?? null;", 'llmsOwner'],
      ['llms.txt uses the owner\'s order', 'llms.php', 'foreach (array_merge($ownerOrder, STORE_CATALOGUE_DEFAULT_ORDER,', 'foreach (array_merge(STORE_CATALOGUE_DEFAULT_ORDER,', 'llmsOwner'],
    ]
    for (const [label, file, from, to, probe] of MUTANTS) {
      const path = join(rig.STAGE, 'api', file), orig = readFileSync(path, 'utf8')
      const n = orig.split(from).length - 1
      if (n !== 1) { is(false, `mutant "${label}": the source text to cut occurs exactly once in ${file}`, `${n} times`); continue }
      const green = await P[probe]().catch(() => false)
      writeFileSync(path, orig.replace(from, () => to))
      let red
      try { red = !(await P[probe]().catch(() => false)) } finally { writeFileSync(path, orig) }
      const again = await P[probe]().catch(() => false)
      is(green && red && again, `mutant "${label}": green, RED with the rule cut, green again when restored`, `${green}/${red}/${again}`)
    }
    if (apache) {
      const ht = join(apache.api, '.htaccess'), orig = readFileSync(ht, 'utf8')
      const from = '|categories|'
      const n = orig.split(from).length - 1
      const green = await P.apacheDeny()
      writeFileSync(ht, orig.replace(from, () => '|'))
      const red = !(await P.apacheDeny())
      writeFileSync(ht, orig)
      const again = await P.apacheDeny()
      is(n === 1 && green && red && again, 'mutant ".htaccess names categories.php": 403, served (200) with the name cut, 403 again', `${n} ${green}/${red}/${again}`)
    }
  }
} catch (e) {
  is(false, 'the suite ran to the end', String(e?.stack ?? e).slice(0, 400))
} finally {
  try { if (apache) { apache.proc.kill('SIGTERM'); await sleep(300); rmSync(apache.base, { recursive: true, force: true }) } } catch { /* gone */ }
  await rig.stop()
}
done(fail ? 1 : 0)
