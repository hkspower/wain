#!/usr/bin/env node
// سبورتا AI: what it knows and what it remembers (dropin/php-store/assistant-know.php, assistant-mind.php, ahed-facts.php).
//
//   npm run test:assistant-mind       needs the rig's MariaDB (npm run sandbox); every question is asked inside a transaction
//                                     that is rolled back, and nothing leaves the machine
//
// The shop it asks is shaped like the live one: 32 pieces, four tagged brands, no fabric entered by the owner.
//
// WHAT IT HOLDS
//   1. ahed-facts.php says word for word what the product pages say (src/lib/ahed.js), and nothing they do not.
//   2. Brands, lines, materials, features, needs, sets, "what goes with", gifts: a table of questions, each with what the
//      answer must say and which pieces may stand under it, in Arabic and English.
//   3. NOTHING IS INVENTED: every percentage in every answer is one a page shows; a piece with nothing written is said to
//      have nothing written; the owner's own Material field wins as soon as it is filled in.
//   4. What only MENTIONS a sport, a gift or a feature is left to the rest of the assistant.
//   5. Conversations: short questions are read with the last answer; several questions in one message each get an answer.
//   6. The note the browser hands back is cleaned, and every question offered as a next one has an answer.
//   7. MUTANTS: the files are broken on purpose, in a copy; each must turn a check red.
import { execFile } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AHED_COLLECTIONS, AHED_PRODUCTS } from '../src/lib/ahed.js'

const ROOT = new URL('..', import.meta.url).pathname
const STORE = join(ROOT, 'dropin/php-store')
const QUIET = process.argv.includes('--quiet')

let ok = 0
let fails = 0
const is = (cond, name, detail = '') => {
  if (cond) { ok++; if (!QUIET) console.log(`ok   ${name}`) } else { fails++; console.log(`FAIL ${name}${detail ? `  — ${String(detail).replace(/\n/g, ' / ').slice(0, 420)}` : ''}`) }
}
const head = (t) => { if (!QUIET) console.log(`\n== ${t}`) }

// ------------------------------------------------------------------ the shop, and how it is asked
// The shop is a TEMPORARY copy of the products table with the same name: it hides the real one for that connection only, so nothing
// is locked (rows changed in a transaction made the suite's own processes wait for each other) and nothing can be left behind.
const LIVE = [
  'create temporary table shop as select * from products',
  "update shop set brand_slug='ahed' where slug regexp '^(cloudsoft|define|sculpt)-'",
  "update shop set brand_slug='eyesportwear' where slug in ('cagliari-calcio-sweatshirt-navy','sgomma-t-shirt-navy','tekno-shorts-black')",
  "update shop set brand_slug='vanquish' where slug='vanquish-tank-navy'",
  "update shop set brand_slug='nba' where slug='denver-nuggets-cap-navy'",
  'update shop set active=0 where brand_slug is null',
  'update shop set fabric=null',
  'create temporary table products as select * from shop',
]
const DRIVER = `
$in = json_decode(stream_get_contents(STDIN), true);
require $in['dir'] . '/store.php'; require $in['dir'] . '/assistant.php';
$db = store_db();
$db->beginTransaction();
try {
  foreach ($in['sql'] as $q) $db->exec($q);
  $cfg = assistant_effective_config($db, array_merge(store_config(), ['n8n_webhook' => '', 'n8n_secret' => '', 'ai_key' => '', 'ai_url' => '', 'tts_key' => '', 'tts_voice_id' => '']));
  $out = [];
  foreach ($in['talks'] as [$lang, $msgs, $about]) {
    $rows = [];
    foreach ($msgs as $m) {
      assistant_know_last(null, true);
      $a = assistant_answer($db, $cfg, $m, $lang, $about);
      $about = json_decode(json_encode($a['about'] ?? null), true);
      $rows[] = ['q' => $m, 'lang' => $lang, 'intent' => $a['intent'], 'kind' => assistant_know_last(), 'reply' => $a['reply'], 'items' => $a['data']['items'] ?? [], 'more' => $a['data']['more'] ?? 0,
                 'about' => $a['about'] ?? null, 'next' => $a['next'] ?? null, 'canned' => array_values(array_filter(['no_idea', 'greeting', 'contact'], fn ($k) => $a['reply'] === assistant_canned($cfg, $k, $lang === 'ar')))];
    }
    $out[] = $rows;
  }
  $rows = array_map(fn ($p) => ['slug' => $p['slug'], 'fils' => $p['_fils'], 'brand' => $p['brand_slug'], 'cat' => $p['category'], 'kind' => assistant_know_kind($p), 'colour' => array_keys($p['_colour']), 'sizes' => $p['_sizes'],
                                'base' => assistant_faq_base_name($p, false), 'line' => assistant_know_piece($p)['line'], 'tone' => assistant_faq_colour_name($p, false)], assistant_catalogue($db)['rows']);
} finally { $db->rollBack(); }
echo json_encode(['answers' => $out, 'rows' => $rows], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
`
const ar = (s) => /[؀-ۿ]/.test(s)
/** talks: each a string, or [messages…] of one conversation, or { say: [...], about } */
const ask = (talks, { dir = STORE, sql = [] } = {}) => new Promise((res, rej) => {
  const list = talks.map((x) => (typeof x === 'string' ? [ar(x) ? 'ar' : 'en', [x], null] : Array.isArray(x) ? [ar(x[0]) ? 'ar' : 'en', x, null] : [ar(x.say[0]) ? 'ar' : 'en', x.say, x.about ?? null]))
  const c = execFile('php', ['-d', 'memory_limit=512M', '-r', DRIVER], { maxBuffer: 64 << 20 }, (e, stdout, stderr) => {
    try { res(JSON.parse(stdout)) } catch { rej(new Error(`php: ${(stderr || stdout || String(e)).slice(0, 400)}`)) }
  })
  c.stdin.end(JSON.stringify({ dir, sql: [...LIVE, ...sql], talks: list }))
})

// ------------------------------------------------------------------ the questions
//
// [question or conversation, what the LAST answer must be]. In a rule: `kind` is assistant_know_last(); `has` and `not` are tried
// on the reply; `cards(items, rows)` on what stands under it. `rows` is the shop's own catalogue, by slug.
const slugs = (a) => a.items.map((p) => p.slug)
const every = (f) => (items, rows) => items.length > 0 && items.every((p) => f(rows[p.slug], p))
const kinds = (items, rows) => new Set(items.map((p) => rows[p.slug].kind))
const WOMEN = every((r) => r.cat === 'women' || r.cat === 'outerwear' || r.cat === 'accessories')
const MEN = every((r) => r.cat !== 'women' && r.brand !== 'ahed')

const ASKED = [
  // ---- brands and lines
  ['what brands do you have', { kind: 'brands', has: [/AHED: 27 pieces \(jackets, leggings and tops\)/, /Eyesportwear: 3 pieces/, /NBA: a cap/, /Vanquish: a tank/], cards: (i, r) => new Set(i.map((p) => r[p.slug].brand)).size === 4 }],
  ['شنو البراندات اللي عندكم', { kind: 'brands', has: [/عهد: ٢٧ قطعة/, /فانكويش/], cards: (i) => i.length === 4 }],
  ['which brand is best', { kind: 'brands', has: [/^I cannot call one better/] }],
  ['do you have gymshark', { kind: 'brands', has: [/^We have nothing from Gymshark right now/, /AHED: 27 pieces/] }],
  ['عندكم جيم شارك', { kind: 'brands', has: [/^ما عندنا قطع من Gymshark/], not: [/للجيم/] }],
  ['tell me about AHED', { kind: 'brand', has: [/27 pieces from AHED/, /4\.200 to 10 KWD/, /Cloudsoft: 78% nylon, 22% spandex/, /Define: 82\.5% polyester/, /Sculpt: 90% nylon/], cards: every((r) => r.brand === 'ahed') }],
  ['كلمني عن عهد', { kind: 'brand', has: [/٢٧ قطعة/, /كلاودسوفت/, /سكالبت/], cards: every((r) => r.brand === 'ahed') }],
  ['what is vanquish', { kind: 'brand', has: [/one piece from Vanquish right now: the Vanquish Tank in navy, 9 KWD/], cards: every((r) => r.slug === 'vanquish-tank-navy') }],
  ['عندكم فانكوش؟', { kind: 'brand', has: [/تانك فانكويش/] }],
  ['is ahed a kuwaiti brand', { kind: 'brand', has: [/not written on our site/], not: [/Dubai|Emirates|Kuwaiti brand/i] }],
  ['what is cloudsoft', { kind: 'brand', has: [/^A line by AHED\. Cloudsoft: 78% nylon, 22% spandex/], cards: every((r) => r.line === 'cloudsoft') }],
  ['difference between cloudsoft and sculpt', { kind: 'brand', has: [/• Cloudsoft: 78%/, /• Sculpt: 90%/], not: [/Define/] }],
  ['شنو الفرق بين كلاودسوفت وسكالبت', { kind: 'brand', has: [/• كلاودسوفت: ٧٨٪/, /• سكالبت: ٩٠٪/] }],
  ['tell me about the sculpt jacket', { kind: 'brand', has: [/^Sculpt Jacket: 90% nylon/, /Thumbhole cuffs/, /Colours: black, grey, navy, taupe brown/, /cold machine wash/], cards: every((r) => r.base === 'Sculpt Jacket') }],
  ['vanquish leggings', { kind: 'not_of', has: [/no Vanquish leggings/, /we have a tank/], cards: every((r) => r.kind === 'legging') }],
  ['cloudsoft shorts', { kind: 'not_of', has: [/no Cloudsoft shorts/], cards: every((r) => r.kind === 'short') }],
  ['do you have bags', { kind: 'none_of', has: [/We have no bags right now\. What we have: /] }],
  ['عندكم شنط؟', { kind: 'none_of', has: [/ما عندنا شنط الحين/] }],
  // ---- materials
  ['cotton or polyester?', { kind: 'material', has: [/Cotton is soft/, /Polyester is light/, /For training: polyester or nylon/, /Define: 82\.5% polyester/, /None of our pieces has cotton written/], cards: (i) => i.length === 0 }],
  ['قطن ولا بوليستر', { kind: 'material', has: [/القطن ناعم/, /البوليستر خفيف/, /للتمرين/] }],
  ['what is spandex', { kind: 'material', has: [/also called spandex or Lycra/, /Sculpt: 90% nylon, 10% spandex/] }],
  ['شنو السباندكس', { kind: 'material', has: [/يعطي القماش مرونته/] }],
  ['does cotton shrink', { kind: 'material', has: [/can shrink in hot water/], not: [/Our pieces/] }],
  ['does polyester smell', { kind: 'material', has: [/hold the smell of sweat/] }],
  ['is polyester hot in summer', { kind: 'material', has: [/fine in the heat; a thick one feels warm/] }],
  ['what material is best for the gym', { kind: 'material', has: [/For training: polyester or nylon with some elastane/, /Cloudsoft: 78%/], cards: (i, r) => kinds(i, r).size >= 3 }],
  ['شنو أحسن خامة للحر', { kind: 'material', has: [/للحر والعرق/] }],
  ['is the sculpt jacket cotton?', { kind: 'material', has: [/^No, the Sculpt Jacket is not cotton: 90% nylon, 10% spandex/] }],
  ['are the cloudsoft leggings nylon?', { kind: 'material', has: [/^Yes, the Cloudsoft Leggings: 78% nylon/] }],
  ['do you have cotton t-shirts', { kind: 'material', has: [/Sgomma T-Shirt is not written on its page yet/, /WhatsApp/], not: [/Yes|100%/], cards: every((r) => r.kind === 'tshirt') }],
  ['what is the jacket made of', { kind: 'material', has: [/Cloudsoft Jacket: 78%/, /Define Jacket: 82\.5%/, /Sculpt Jacket: 90%/] }],
  ['how do I wash the sculpt leggings', { kind: 'care', has: [/cold machine wash, do not tumble dry, do not iron/] }],
  // ---- what a piece has
  ['high waist leggings', { kind: 'feature:waist', has: [/Sculpt Leggings have it on their page: high waist/], cards: every((r) => r.base === 'Sculpt Leggings') }],
  ['ليقنز خصر عالي', { kind: 'feature:waist', has: [/ليقنز سكالبت/], cards: every((r) => r.base === 'Sculpt Leggings') }],
  ['does the jacket have a zip', { kind: 'feature:zip', has: [/^Yes\. The page of the Define Jacket says: full-length zip/], cards: every((r) => r.base === 'Define Jacket') }],
  ['do the leggings have pockets', { kind: 'feature:pockets', has: [/None of their pages mentions pockets/, /WhatsApp/], not: [/^Yes/] }],
  ['ليقنز بجيوب', { kind: 'feature:pockets', has: [/ما فيه صفحة من صفحاتها تذكر جيوب/] }],
  ['breathable shirt for summer', { kind: 'feature:breath', has: [/does not mention breathable fabric/, /These do: Cloudsoft Leggings/], cards: every((r) => r.kind === 'tshirt') }],
  ['anything breathable', { kind: 'feature:breath', has: [/Cloudsoft Leggings/, /Define Jacket/] }],
  ['are the leggings see through?', { kind: 'feature:sheer', has: [/I cannot promise it/, /Dark colours/] }],
  ['waterproof jacket', { kind: 'feature:water', has: [/None of their pages mentions waterproof fabric/] }],
  ['top with removable pads', { kind: 'feature:pads', cards: every((r) => r.kind === 'top') }],
  // ---- what it is for
  ['something for hot weather', { kind: 'need:heat', has: [/^For the heat, go light/], cards: (i, r) => kinds(i, r).size >= 3 && !kinds(i, r).has('jacket') && !kinds(i, r).has('sweat') }],
  ['ابي شي خفيف للصيف', { kind: 'need:heat', has: [/للحر/] }],
  ['شي للبرد', { kind: 'need:cold', has: [/الليالي الباردة|لليالي الباردة/], cards: (i, r) => r[i[0].slug].kind === 'sweat' && kinds(i, r).has('jacket') && !kinds(i, r).has('short') }],
  ['something warm for winter', { kind: 'need:cold' }],
  ['للبر', { kind: 'need:cold' }],
  ['something for the gym', { kind: 'need:gym', cards: (i, r) => kinds(i, r).size === 4 }],
  ['شنو البس للجيم', { kind: 'need:gym', cards: (i, r) => kinds(i, r).size === 4 }],
  ['gym clothes for men', { kind: 'need:gym', has: [/Here: shorts, a T-shirt and a tank/], cards: MEN }],
  ['شي للجيم حق بنات', { kind: 'need:gym', cards: WOMEN }],
  ['AHED for the gym', { kind: 'need:gym', cards: every((r) => r.brand === 'ahed') }],
  ['something for the gym under 5 kd', { kind: 'need:gym', cards: every((r) => r.fils <= 4999) }],
  ['something for the gym in black', { kind: 'need:gym', cards: every((r) => r.colour.includes('black')) }],
  ['i need something for running', { kind: 'need:run', has: [/Sculpt Leggings: sweat-wicking fabric/] }],
  ['تنفع للجري؟', { kind: 'need:run' }],
  ['something for yoga', { kind: 'need:yoga', has: [/buttery-soft/] }],
  ['pilates', { kind: 'need:yoga' }],
  ['padel clothes', { kind: 'need:ball', has: [/We do not sell kit or shoes for one sport/] }],
  ['ملابس بادل', { kind: 'need:ball' }],
  ['for walking', { kind: 'need:walk' }],
  ['cycling', { kind: 'need:cycle', has: [/We do not have padded cycling shorts/] }],
  ['swimming', { kind: 'need:swim', has: [/We do not sell swimwear/] }],
  ['عندكم مايوه', { kind: 'need:swim', has: [/ما عندنا ملابس سباحة/] }],
  ['something for travel', { kind: 'need:travel' }],
  ['ابي شي مريح للبيت', { kind: 'need:home' }],
  ['something under my abaya', { kind: 'need:abaya', has: [/We do not sell abayas/] }],
  ['modest sportswear', { kind: 'need:modest', cards: (i, r) => !kinds(i, r).has('short') && !kinds(i, r).has('tank') }],
  ['something that hides sweat', { kind: 'need:sweat', cards: every((r) => r.colour.includes('black') || r.colour.includes('navy')) }],
  ['what do you recommend for a beginner', { kind: 'need:start' }],
  ['gift for my husband', { kind: 'gift', has: [/the Denver Nuggets Cap is one size/, /exchange the piece within 2 days/], cards: MEN }],
  ['هديه لزوجي', { kind: 'gift', has: [/خلال يومين/], cards: MEN }],
  ['gift for my wife', { kind: 'gift', cards: WOMEN }],
  // ---- sets, and what goes with it
  ['do you have matching sets', { kind: 'set', has: [/Sculpt, navy: top, leggings and jacket, 20\.200 KWD together/, /Each piece is sold on its own/] }],
  ['عندكم أطقم؟', { kind: 'set', has: [/سكالبت، كحلي: توب وليقنز وجاكيت/] }],
  ['matching top and leggings in grey', { kind: 'set', cards: every((r) => r.colour.includes('grey')) }],
  ['sets under 15 kd in grey', { kind: 'set', has: [/Cloudsoft, grey/], not: [/Sculpt/] }],
  ['what goes with black leggings', { kind: 'with', has: [/^With black leggings: a top or a jacket/], cards: every((r) => r.kind !== 'legging') }],
  ['شنو يمشي مع الليقنز الاسود', { kind: 'with', has: [/مع الليقنز الأسود/], cards: every((r) => r.kind !== 'legging') }],
  ['what goes with the tekno shorts', { kind: 'with', cards: every((r) => r.kind !== 'short' && r.brand !== 'ahed') }],
  ['what color goes with navy', { kind: 'with', has: [/^Navy goes well with grey or black/] }],
]

// What only mentions one of them. `kind` null: this file leaves it alone. `intent`, where the subject was settled elsewhere.
const LEFT = [
  ['do you sell gym membership', null], ['phone holder for running', null], ['عندكم علاقة مفتاح النادي؟', null], ['ابي جيرسي نادي اوروبي', null], ['مضرب بادل', null], ['travel pillow', null], ['best gym in kuwait', null],
  ['gym near me', null], ['ابي شي لنادية', null], ['تجيبون للبيت', null], ['شنو في السله', null], ['leggings that define my shape', null], ['define my waist leggings', null], ['is any item missing from the set?', null],
  ['running shoes', null], ['football shoes', null], ['the zip of my jacket is broken', 'contact'], ['my jacket zipper broke', null], ['do you do gift wrapping', 'info'], ['light blue shorts', null], ['zip code', null],
  ['how much is delivery', 'delivery'], ['can I return worn leggings', 'returns'], ['I bought cotton leggings and they shrank, can i return them', 'contact'], ['the jacket is a bit small, can I exchange it for L', 'returns'],
  ['where is my order', 'order_status'], ['do you have nike', null], ['is vanquish original', 'info'], ['كلمني', 'contact'], ['SP1UYQXK2LHQ06N', 'order_status'],
]

// Conversations: [[messages], rule for the last answer].
const TALKS = [
  [['something for the gym', 'what are they made of?'], { has: [/Cloudsoft Leggings: 78% nylon/, /Tekno Shorts and Sgomma T-Shirt is not written/] }],
  [['something for the gym', 'is it cotton?'], { has: [/^No, these are not cotton/] }],
  [['something for the gym', 'the second one'], { has: [/^Cloudsoft Top: 78% nylon/], cards: every((r) => r.base === 'Cloudsoft Top') }],
  [['something for the gym', 'the second one', 'what goes with it?'], { kind: 'with', has: [/^With grey tops/], cards: every((r) => r.kind !== 'top') }],
  [['something for the gym', 'for men'], { kind: 'need:gym', has: [/^These fit what you said: shorts, a T-shirt and a tank/], not: [/^For the gym/], cards: MEN }],
  [['something for the gym', 'show me more'], { cards: (i, r, t) => i.length === 4 && !i.some((p) => t[0].items.some((x) => x.slug === p.slug)) }],
  [['something for the gym', 'cheaper'], { cards: every((r) => r.kind !== null) }],
  [['show me leggings', 'do they have pockets?'], { has: [/does not mention pockets/], cards: every((r) => r.kind === 'legging') }],
  [['show me leggings', 'how much is the first one?'], { has: [/: \d+(?:\.\d{3})? KWD\.$/], cards: (i) => i.length === 1 }],
  [['show me leggings', 'the last one', 'tell me more about it'], { has: [/^Cloudsoft Leggings: 78%/, /Care: cold machine wash/], cards: (i) => i.length === 1 }],
  [['show me leggings', 'the first one', 'what sizes?'], { has: [/^In stock: Cloudsoft Leggings/] }],
  [['show me leggings', 'can I wear them for running?'], { has: [/yes, and the page says/] }],
  [['show me leggings', 'how do I wash them?'], { has: [/Cloudsoft Leggings: cold machine wash/] }],
  [['something for hot weather', 'what material is best for that?'], { kind: 'material', has: [/^For heat and sweat/] }],
  [['tell me about AHED', 'do they have shorts?'], { kind: 'not_of', has: [/no AHED shorts/] }],
  [['tell me about AHED', 'do they have leggings?'], { cards: every((r) => r.brand === 'ahed' && r.kind === 'legging') }],
  [['what brands do you have', 'tell me about the second one'], { kind: 'brand', has: [/3 pieces from Eyesportwear/] }],
  [['شنو الماركات اللي عندكم', 'كلمني عن الثانيه'], { kind: 'brand', has: [/آي سبورت وير/] }],
  [['gift for my wife', 'she likes black', 'under 9 kd'], { cards: every((r) => r.colour.includes('black') && r.fils <= 8999) }],
  [['do you have matching sets', 'in grey', 'how much is it?'], { has: [/^Their prices:/], cards: every((r) => r.colour.includes('grey') && r.line === 'sculpt') }],
  [['do you have matching sets', 'show me more', 'how much is it?'], { cards: (i, r, t) => i.length > 0 && i.every((p, k) => p.slug === t[1].items[k].slug) }],
  [['ابي شي للجيم', 'شنو خامتهم؟'], { has: [/ليقنز كلاودسوفت: ٧٨٪ نايلون/] }],
  [['ابي شي للجيم', 'الثاني', 'شنو يمشي معاه؟'], { kind: 'with' }],
  [['ابي هديه لاختي', 'تحب الكحلي', 'بكم الثاني؟'], { cards: (i) => i.length === 1 }],
  [['how much is delivery', 'how long?'], { intent: 'delivery' }],
  [['show me leggings', 'how much is delivery'], { intent: 'delivery', cards: (i) => i.length === 0 }],
  [['something for the gym', 'I want to speak to someone'], { intent: 'contact' }],
]

// Several questions in one message: every one of them is answered, the pieces last.
const MANY = [
  ['how much is delivery and can I return it', [/costs 1 KWD/, /return or exchange within 2 days/], 'returns'],
  ['what brands do you have and what material is best for the gym', [/AHED: 27 pieces/, /For training: polyester or nylon/]],
  ['show me leggings and is it cotton', [/not cotton/, /Here is what I found/]],
  ['do you have something for yoga and how much is delivery', [/costs 1 KWD/, /For yoga and Pilates/], 'delivery'],
  ['عندكم شي للجيم وكم التوصيل وهل اقدر ارجعه', [/التوصيل داخل الكويت/, /إرجاع أو استبدال/, /للجيم تبي قطع/]],
  ['tell me about AHED and how do I pay', [/At checkout you can pay/, /27 pieces from AHED/], 'payment'],
  ['something for the gym, and a gift for my wife', [/For the gym/, /For a gift/]],
]
const ONE = [
  'I go to the gym every day, do you have leggings', 'i need something warm, my size is L', 'I received my order 5 days ago, can I still return it?', 'the leggings are too see through, I want to return',
]

/** Every check that a mutant can turn red, as [name, passed, detail]. */
async function checks(dir) {
  const out = []
  const put = (name, pass, detail = '') => out.push([name, !!pass, detail])
  const [a, b] = await Promise.all([
    ask([...ASKED.map((x) => x[0]), ...LEFT.map((x) => x[0])], { dir }),
    ask([...TALKS.map((x) => x[0]), ...MANY.map((x) => x[0]), ...ONE], { dir }),
  ])
  const rows = Object.fromEntries(a.rows.map((r) => [r.slug, r]))
  const judge = (label, talk, rule) => {
    const last = talk[talk.length - 1]
    const bad = []
    if ('kind' in rule && last.kind !== rule.kind) bad.push(`kind ${last.kind}`)
    if (rule.intent && last.intent !== rule.intent) bad.push(`intent ${last.intent}`)
    for (const re of rule.has ?? []) if (!re.test(last.reply)) bad.push(`no ${re}`)
    for (const re of rule.not ?? []) if (re.test(last.reply)) bad.push(`has ${re}`)
    if (rule.cards && !rule.cards(last.items, rows, talk)) bad.push(`cards ${slugs(last).join(',') || 'none'}`)
    put(label, bad.length === 0, `${bad.join('; ')} | ${last.reply}`)
  }
  ASKED.forEach(([q, rule], i) => judge(`«${q}» ${rule.kind}`, a.answers[i], rule))
  LEFT.forEach(([q, intent], i) => {
    const x = a.answers[ASKED.length + i][0]
    put(`«${q}» is left to the rest of the assistant`, x.kind === null && (intent === null || x.intent === intent), `${x.kind} ${x.intent} ${x.reply}`)
  })
  TALKS.forEach(([talk, rule], i) => judge(`${talk.map((q) => `«${q}»`).join(' then ')}`, b.answers[i], rule))
  MANY.forEach(([q, want, intent], i) => {
    const x = b.answers[TALKS.length + i][0]
    const at = want.map((re) => x.reply.search(re))
    put(`«${q}» gets an answer to each part`, at.every((n) => n >= 0) && x.reply.includes('\n\n') && (!intent || x.intent === intent), `${x.intent} ${at} ${x.reply}`)
  })
  ONE.forEach((q, i) => {
    const x = b.answers[TALKS.length + MANY.length + i][0]
    put(`«${q}» is one question`, !x.reply.includes('\n\n'), x.reply)
  })
  // Nothing sold out, nothing twice, never more than four, and a set of cards is always what the shop lists.
  const all = [...a.answers, ...b.answers].flat()
  put('no answer shows a piece twice, a sold-out one as buyable, or more than four', all.every((x) => x.items.length <= 4 && new Set(slugs(x)).size === x.items.length && x.items.every((p) => rows[p.slug] && p.buyable === p.in_stock)),
    all.filter((x) => new Set(slugs(x)).size !== x.items.length).map((x) => x.q).join(' | '))
  // NOTHING INVENTED: every percentage is one that a page shows, and a kind is never named that the shop has none of.
  const pages = new Set(Object.values(AHED_COLLECTIONS).flatMap((c) => [...c.fabric.en.matchAll(/([\d.]+)%/g), ...c.fabric.ar.matchAll(/([٠-٩٫]+)٪/g)].map((m) => m[1])))
  const odd = all.flatMap((x) => [...x.reply.matchAll(/([\d.]+)%(?! authentic)|([٠-٩٫]+)٪/g)].map((m) => m[1] ?? m[2]).filter((n) => !pages.has(n)).map((n) => `${x.q}: ${n}%`))
  put('every percentage in every answer is one a product page shows', odd.length === 0 && all.some((x) => /78%/.test(x.reply)), odd.join(' | '))
  // Prices in a set add up.
  const set = all.find((x) => x.q === 'do you have matching sets')
  const sums = [...set.reply.matchAll(/• (\w+), ([\w ]+): ([\w ,-]+), ([\d.]+) KWD together/g)].map((m) => {
    const mine = a.rows.filter((r) => r.line === m[1].toLowerCase() && r.tone.toLowerCase() === m[2])
    return [m[0], mine.reduce((s, r) => s + r.fils, 0) === Math.round(Number(m[4]) * 1000)]
  })
  put('the price of every set is the sum of its pieces', sums.length === 5 && sums.every((s) => s[1]), sums.filter((s) => !s[1]).map((s) => s[0]).join(' | ') || String(sums.length))
  // An Arabic answer writes its numbers in Arabic digits; a Latin phone number is marked left to right.
  const latin = all.filter((x) => x.lang === 'ar').map((x) => [x.q, x.reply.replace(/\u200E?\+?965[\d ]+/g, '').match(/[0-9]+/)]).filter(([, m]) => m)
  put('no Western digit in an Arabic answer', latin.length === 0, latin.map(([q, m]) => `${q}: ${m[0]}`).join(' | '))
  put('no answer has an empty place in it', all.every((x) => !/\(\)|: \.|, \.|، \.|undefined|null|  /.test(x.reply)), all.filter((x) => /\(\)|: \.|, \.|، \.|undefined|null|  /.test(x.reply)).map((x) => `${x.q}: ${x.reply}`).join(' | '))
  return { out, all }
}

// ------------------------------------------------------------------ 1. the facts are the pages'
head('ahed-facts.php says what the product pages say')
{
  const { stdout } = await new Promise((res) => execFile('php', ['-r', "define('SPORTA_AHED_FACTS', true); echo json_encode(require $argv[1]);", '--', join(STORE, 'ahed-facts.php')], (e, stdout) => res({ stdout })))
  const f = JSON.parse(stdout)
  const wrong = []
  for (const [id, c] of Object.entries(AHED_COLLECTIONS)) {
    const l = f.lines[id]
    if (!l || l.name[0] !== c.name.en || l.name[1] !== c.name.ar || l.fabric[0] !== c.fabric.en || l.fabric[1] !== c.fabric.ar) wrong.push(id)
    for (const [g, v] of Object.entries(c.garments)) if (JSON.stringify(v.features.map((x) => [x.en, x.ar])) !== JSON.stringify(l?.features?.[g])) wrong.push(`${id}/${g}`)
    if (l && l.mix.reduce((s, m) => s + m[1], 0) !== 100) wrong.push(`${id} mix`)
  }
  is(wrong.length === 0 && Object.keys(f.lines).length === Object.keys(AHED_COLLECTIONS).length, 'every line has the fabric and the features of its page, in both languages', wrong.join(', '))
  is(JSON.stringify(f.slugs) === JSON.stringify(Object.fromEntries(Object.entries(AHED_PRODUCTS).map(([s, p]) => [s, [p.collection, p.garment]]))), 'every AHED product is in its line', Object.keys(f.slugs).length)
  const src = readFileSync(join(STORE, 'ahed-facts.php'), 'utf8')
  is(!/aed|cost|sku|A-[A-Z]{3}|dubai|trading/i.test(src.replace(/^.*GENERATED.*$/m, '')), 'and no cost, code or supplier in the file')
  const deny = readFileSync(join(STORE, '.htaccess'), 'utf8').match(/<FilesMatch "\^\(([^)]+)\)\\\.php\$">/)?.[1].split('|') ?? []
  is(['ahed-facts', 'assistant-know', 'assistant-mind'].every((n) => deny.includes(n)), 'the three files cannot be opened from outside', deny.join(','))
}

// ------------------------------------------------------------------ 2 to 5. the answers
head('brands, materials, needs, conversations')
const real = await checks(STORE)
for (const [name, pass, detail] of real.out) is(pass, name, detail)

head('it follows what the owner writes')
{
  const [own, off, sold, sale] = await Promise.all([
    ask(['is the sgomma t-shirt cotton?', 'do you have cotton', 'هل ليقنز سكالبت قطن؟', 'what is the sculpt jacket made of'], { sql: ["update products set fabric='cotton:80,polyester:20' where slug='sgomma-t-shirt-navy'", "update products set fabric='cotton:95,elastane:5' where slug like 'sculpt-leggings-%'"] }),
    ask(['gift for my husband', 'هديه لزوجتي'], { sql: ["insert into settings (name, value) values ('returns_policy', '{\"window_days\":7,\"allow_return\":true,\"allow_exchange\":false}') on duplicate key update value=values(value)"] }),
    ask(['something for the gym', 'do you have matching sets', 'tell me about the tekno shorts', 'high waist leggings'], { sql: ["insert into product_variants (sku,slug,size,stock) select concat('T-',slug),slug,'M',0 from products where slug in ('tekno-shorts-black','sgomma-t-shirt-navy')", "update product_variants set stock=0 where slug like 'sculpt-%'"] }),
    ask(['tell me about AHED', 'do you have matching sets'], { sql: ["update products set sale_price=3, sale_starts_at=null, sale_ends_at=null where slug='sculpt-top-navy'"] }),
  ])
  const r = (x, i) => x.answers[i][0]
  is(/^Yes, the Sgomma T-Shirt: 80% cotton, 20% polyester\.$/.test(r(own, 0).reply), 'a material the owner entered is said as soon as it is there', r(own, 0).reply)
  is(/Sgomma T-Shirt: 80% cotton/.test(r(own, 1).reply) && slugs(r(own, 1)).includes('sgomma-t-shirt-navy') && !/None of our pieces/.test(r(own, 1).reply), '…and "do you have cotton" finds it', r(own, 1).reply)
  is(/نعم، ليقنز سكالبت: ٩٥٪ قطن/.test(r(own, 2).reply), 'the owner\'s own words win over the line\'s fabric, as on the page', r(own, 2).reply)
  is(/90% nylon, 10% spandex/.test(r(own, 3).reply), '…and the pieces the owner did not touch keep it', r(own, 3).reply)
  is(!/exchange/.test(r(off, 0).reply) && !/استبدال/.test(r(off, 1).reply), 'with exchanges switched off a gift is not promised one', r(off, 0).reply)
  is(!slugs(r(sold, 0)).some((s) => /tekno|sgomma|^sculpt/.test(s)) && r(sold, 0).items.length === 4, 'a sold-out piece is not suggested for the gym', slugs(r(sold, 0)).join(','))
  is(!/Sculpt/.test(r(sold, 1).reply) && /Cloudsoft, grey/.test(r(sold, 1).reply), '…nor counted into a set', r(sold, 1).reply)
  is(/high waist/.test(r(sold, 3).reply) && r(sold, 3).items.every((p) => !p.buyable), 'a feature question about sold-out pieces is still answered, and nothing is offered to buy', slugs(r(sold, 3)).join(','))
  is(/3 to 10 KWD/.test(r(sale, 0).reply) && /Sculpt, navy: top, leggings and jacket, 15\.200 KWD together/.test(r(sale, 1).reply), 'the prices are the ones checkout would charge, sale included', r(sale, 1).reply)
}

// ------------------------------------------------------------------ 6. the note, and what is offered next
head('the note the browser hands back, and the questions offered next')
{
  const bad = [
    { i: 'x'.repeat(5000), n: 999, p: 99, t: 'delivery', l: 'i' }, { i: ['a'], n: '4', p: null, t: 'drop table', l: 'zz' }, 'text', 42, [1, 2], { i: 'my card is 4111 1111 1111 1111', n: 4, p: 4, t: '', l: 'i' },
    { i: "leggings' or 1=1 -- <script>alert(1)</script>", n: -5, p: -1, t: 'returns', l: 't' }, { i: 'leggings\u0000\u0007', n: 4, p: 4, t: '', l: 'i' },
  ]
  const { answers } = await ask(bad.map((about) => ({ say: ['how much is it?', 'show me more'], about })))
  const notes = answers.flat().map((x) => x.about)
  is(answers.flat().every((x) => typeof x.reply === 'string' && x.reply !== ''), 'a note that was tampered with still gets an answer')
  is(notes.every((n) => n.i.length <= 160 && n.n >= 0 && n.p >= 0 && n.p <= 4 && ['', 'delivery', 'returns', 'payment'].includes(n.t) && ['', 'i', 't'].includes(n.l)), 'and the note that goes back is clean', JSON.stringify(notes.slice(0, 3)))
  is(!JSON.stringify(answers).includes('4111 1111 1111 1111'), 'a card number in it is masked')
  const { answers: long } = await ask([['show me leggings', ...Array(12).fill('in black')]])
  is(long[0].every((x) => x.about.i.length <= 160), 'a long conversation does not grow the note', String(long[0].at(-1).about.i.length))

  // Every question offered, asked in the conversation it is offered in.
  const offered = new Map()
  for (const x of real.all) for (const q of x.next ?? []) if (!offered.has(`${x.about?.i ?? ''}|${q}`)) offered.set(`${x.about?.i ?? ''}|${q}`, { say: [q], about: x.about, after: x.q })
  const list = [...offered.values()]
  const { answers: next } = await ask(list)
  const dead = next.map((t, i) => [list[i], t[0]]).filter(([, a]) => a.canned.length > 0 || a.intent === 'contact')
  is(list.length > 100 && dead.length === 0, `each of the ${list.length} questions offered under an answer has an answer`, dead.slice(0, 6).map(([l, a]) => `after «${l.after}»: «${l.say[0]}» -> ${a.reply.slice(0, 50)}`).join(' | '))
  is(real.all.every((x) => (x.next ?? []).length <= 3), 'never more than three of them')
  is(next.every((t, i) => ar(list[i].say[0]) === ar(t[0].reply)), 'in the language of the page')
}

// ------------------------------------------------------------------ 7. mutants
head('the files broken on purpose: each mutant turns a check red')
{
  const KNOW = 'assistant-know.php'
  const MIND = 'assistant-mind.php'
  const MUTANTS = [
    ['a fabric is made up for a piece with nothing written', KNOW, (s) => s.replace("    return $out;\n}\n\n/** The fabric a card shows", "    if ($out['fabric'] === null) { $out['fabric'] = ['100% cotton', '١٠٠٪ قطن']; $out['mix'] = ['cotton' => 100]; }\n    return $out;\n}\n\n/** The fabric a card shows")],
    ['Arabic words are looked for inside other words', KNOW, (s) => s.replace("(?<![\\p{L}\\p{N}])(?:و|ف)?(?:ال|لل|بال|ل|ب)?' . preg_quote($n, '/') . (str_ends_with($raw, '*') ? '' : '(?![\\p{L}\\p{N}])')", "' . preg_quote($n, '/') . ''")],
    ['a message that names another thing is read as a need', KNOW, (s) => s.replace("return $rest && !assistant_know_has($t, ASSISTANT_KNOW_WEAR) ? null : $k;", 'return $k;').replace("if ($rest && $cat !== null && array_filter($rest, fn ($w) => assistant_word_anywhere($cat, $w))) return null;", '')],
    ['a man is shown the women\'s lines', KNOW, (s) => s.replace("if ($lean === 'women' && !in_array('women', $only, true)) return false;", '').replace("if ($p['_gender'] !== null && !in_array($p['_gender'], $only, true)) return false;", '')],
    ['the four cards are one kind of piece', KNOW, (s) => s.replace('    for ($i = 0; $i < 60; $i++) {\n        $any = false;\n        foreach ($lists as $l) if (isset($l[$i])) { $out[] = $l[$i]; $any = true; }\n        if (!$any) break;\n    }\n    return $out;\n}\n\n/** The cards for a list', '    $out = array_merge([], ...$lists);\n    return $out;\n}\n\n/** The cards for a list')],
    ['a set mixes two colours', KNOW, (s) => s.replace("$by[$line . '|' . $colour][$kind] ??= $p;", "$by[$line . '|navy'][$kind] ??= $p;")],
    ['a verb is read as the name of a line', KNOW, (s) => s.replace("if ($id !== 'cloudsoft' && !isset($words[", "if (false && !isset($words[")],
    ['what goes with leggings is more leggings', KNOW, (s) => s.replace("$want = $kinds ? array_values(array_diff($pairs[$kinds[0]] ?? ['top', 'legging', 'tshirt', 'short', 'jacket'], $kinds)) :", '$want = $kinds ? $kinds :')],
    ['a feature nobody wrote is promised', KNOW, (s) => s.replace("'مخابي', 'مخباه'], null, ['pockets', 'جيوب'], false]", "'مخابي', 'مخباه'], '/stretch/i', ['pockets', 'جيوب'], false]")],
    ['a short question is read without the last answer', MIND, (s) => s.replace("    if ($about['l'] === '') return null;\n", '    return null;\n')],
    ['a statement is split off as a question', MIND, (s) => s.replace("return $asks && ($q['type'] || $q['generic'])", "return ($q['type'] || $q['generic'])").replace("&& !assistant_has($t, ['what', 'which', 'how', 'do you', 'is there', 'guide', 'chart', 'شنو', 'اي', 'كم', 'كيف', 'شلون', 'هل', 'عندكم', 'دليل', 'جدول'])) return null;", '&& false) return null;')],
    ['only the first question of several is answered', MIND, (s) => s.replace('const ASSISTANT_MIND_PARTS = 3;', 'const ASSISTANT_MIND_PARTS = 1;')],
    ['the pieces of the second page are taken for the first', MIND, (s) => s.replace("$shown = max(0, $about['n'] - ($about['p'] ?: ($about['n'] % 4 ?: 4)));", '$shown = 0;')],
    ['the note is not cleaned', MIND, (s) => s.replace("$i = trim(mb_substr(assistant_redact($i), 0, ASSISTANT_MIND_ITEMS));", '$i = $i;'), async (dir) => {
      const { answers } = await ask([{ say: ['how much is it?'], about: { i: 'my card is 4111 1111 1111 1111 leggings', n: 4, p: 4, t: '', l: 'i' } }], { dir })
      return [['a card number in the note is masked', !JSON.stringify(answers).includes('4111 1111 1111 1111')]]
    }],
  ]
  const tmp = mkdtempSync(join(tmpdir(), 'sporta-mind-mutant-'))
  try {
    // Three at a time: each is two PHP processes, and the machine has four cores.
    const queue = MUTANTS.map((m, n) => [n, ...m])
    const results = []
    await Promise.all([0, 1, 2].map(async () => {
      for (;;) {
        const job = queue.shift()
        if (!job) return
        const [n, name, file, mutate, only] = job
        const dir = join(tmp, String(n))
        cpSync(STORE, dir, { recursive: true, dereference: true, filter: (p) => !/\/(node_modules|\.git)(\/|$)/.test(p) })
        const src = readFileSync(join(dir, file), 'utf8')
        const bad = mutate(src)
        if (bad === src) { results[n] = [name, false, 'the source line was not found']; continue }
        writeFileSync(join(dir, file), bad)
        try {
          const red = (only ? await only(dir) : (await checks(dir)).out).filter(([, pass]) => !pass)
          results[n] = [`${name}: ${red.length} check(s) fail`, red.length > 0, '']
        } catch (e) {
          results[n] = [name, false, `it only made PHP fall over: ${e.message}`]        // proves nothing about the checks
        }
      }
    }))
    for (const [name, pass, detail] of results) is(pass, `MUTANT ${name}`, detail)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

console.log(`\n${ok} ok, ${fails} FAIL`)
process.exit(fails ? 1 : 0)
