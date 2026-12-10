#!/usr/bin/env node
// PRODUCT MISSING VALUES: the warnings the Catalogue can show for a product that is missing something it does not need to be
// listed (dropin/php-store/product-listable.php store_product_missing_values). A warning never hides a product: the listing rule
// (store_product_hidden_reasons) is checked too, on the same rows. Rig-free: the real PHP functions, no database.
//   node scripts/product-missing-values-test.mjs
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const LISTABLE = join(ROOT, 'dropin/php-store/product-listable.php')
let fails = 0
const ok = (c, m, d = '') => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || !d ? '' : '  — ' + d)) }

const complete = {
  slug: 'sample-tee-navy', name_en: 'Sample Tee — Navy', name_ar: 'تيشيرت عينة — كحلي', desc_en: 'A tee.', desc_ar: 'تيشيرت.',
  price: '10.000', sale_price: null, sale_starts_at: null, sale_ends_at: null, category: 'men', brand_slug: 'vanquish',
  image: '/images/products/sample-tee-navy.jpg', images: '', active: 1,
}
const row = (over) => ({ ...complete, ...over })

const dir = mkdtempSync(join(tmpdir(), 'missing-values-'))
const script = join(dir, 'probe.php')
writeFileSync(script, `<?php
declare(strict_types=1);
require ${JSON.stringify(LISTABLE)};
$cases = json_decode(file_get_contents('php://stdin'), true);
$out = [];
foreach ($cases as $name => $r) {
    $out[$name] = [
        'missing' => store_product_missing_values($r),
        // the listing rule, with the photo known and the SKU known, so only the row decides
        'hidden' => store_product_hidden_reasons($r, [$r['slug'] => true], [$r['slug'] => true]),
    ];
}
echo json_encode($out, JSON_UNESCAPED_UNICODE);
`)

const cases = {
  complete: complete,
  no_arabic_name: row({ name_ar: '' }),
  no_descriptions: row({ desc_en: '', desc_ar: '  ' }),
  no_brand: row({ brand_slug: '' }),
  no_category: row({ category: null }),
  sale_above_price: row({ sale_price: '12.000' }),
  sale_equal_price: row({ sale_price: '10.000' }),
  sale_below_price: row({ sale_price: '8.000' }),
  sale_zero: row({ sale_price: '0' }),
  sale_dates_reversed: row({ sale_price: '8.000', sale_starts_at: '2026-12-20 00:00:00', sale_ends_at: '2026-12-10 00:00:00' }),
  sale_dates_ok: row({ sale_price: '8.000', sale_starts_at: '2026-12-10 00:00:00', sale_ends_at: '2026-12-20 00:00:00' }),
  nothing_missing_but_price_zero: row({ price: '0' }),
}

const run = spawnSync('php', [script], { input: JSON.stringify(cases), encoding: 'utf8' })
rmSync(dir, { recursive: true, force: true })
let out = null
try { out = JSON.parse(run.stdout) } catch { out = null }
ok(run.status === 0 && out !== null, 'the probe runs against the real product-listable.php', (run.stderr || run.stdout || '').slice(0, 200))

if (out) {
  const m = (k) => JSON.stringify(out[k].missing)
  ok(m('complete') === '[]', 'a complete product has no warnings', m('complete'))
  ok(m('no_arabic_name') === '["name_ar"]', 'no Arabic name is a warning', m('no_arabic_name'))
  ok(m('no_descriptions') === '["desc_en","desc_ar"]', 'blank descriptions in both languages are two warnings', m('no_descriptions'))
  ok(m('no_brand') === '["brand"]', 'no brand is a warning', m('no_brand'))
  ok(m('no_category') === '["category"]', 'no category is a warning', m('no_category'))
  ok(m('sale_above_price') === '["sale"]', 'a sale price above the base price is a warning', m('sale_above_price'))
  ok(m('sale_equal_price') === '["sale"]', 'a sale price equal to the base price is a warning', m('sale_equal_price'))
  ok(m('sale_below_price') === '[]', 'a sale price below the base price is fine', m('sale_below_price'))
  ok(m('sale_zero') === '[]', 'a zero sale price is not a sale (the shop ignores it)', m('sale_zero'))
  ok(m('sale_dates_reversed') === '["sale_dates"]', 'a sale that ends before it starts is a warning', m('sale_dates_reversed'))
  ok(m('sale_dates_ok') === '[]', 'a sale with valid dates is fine', m('sale_dates_ok'))
  // the warnings never change the listing: every case with only warnings is still listed, and a product with no price is still hidden
  const warningOnly = Object.keys(cases).filter((k) => k !== 'nothing_missing_but_price_zero')
  ok(warningOnly.every((k) => JSON.stringify(out[k].hidden) === '[]'), 'no warning hides a product: every warning-only case is still listed', warningOnly.filter((k) => out[k].hidden.length).join(','))
  ok(JSON.stringify(out.nothing_missing_but_price_zero.hidden) === '["price"]', 'the listing rule still hides a product with no price (unchanged)', JSON.stringify(out.nothing_missing_but_price_zero.hidden))
}

console.log(fails === 0 ? '\nALL OK' : `\n${fails} FAILED`)
process.exit(fails === 0 ? 0 : 1)
