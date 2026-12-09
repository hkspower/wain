// SEO ORGANIZATION 1212 (owner, 2026-12-09: "add all social media accounts and fav icon as seo").
//
//   npm run test:seo-organization   (rig-free: the PHP CLI only, no database. The renderer is loaded with its own test guard, so
//                                    nothing is served; each mutant runs against a copy of dropin/php-store.)
//
// The home page's head now declares the business for crawlers that read no script: an Organization block with the name, the address, the
// logo (the owner's favicon, else logo.png), the telephone and e-mail saved in Site content, and sameAs = each social account saved there.
// A social value that is not one of the four network address shapes is dropped; so is a telephone or e-mail that does not validate.
//
// What is asserted (real sporta_seo_organization() and sporta_seo_render() output, parsed):
//   sameAs     the saved accounts, in the order instagram, tiktok, snapchat, x; a value on another host or with the wrong shape is dropped
//   logo       the favicon's 192 px picture as an absolute address; with no favicon, the shop's logo.png
//   contact    the telephone normalised to digits with the plus; a telephone that does not validate and an e-mail that does not are left out
//   empty      nothing saved: name, url, logo and alternate name only, and no sameAs key
//   render     the block is in the head of an indexable home page, once, and is not in a noindex page or when there is no organization
//   JSON       every block parses; the Arabic alternate name is present
//   MUTATIONS  each rule cut from a copy turns a check red
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const WEB = join(dirname(fileURLToPath(import.meta.url)), '..')
const STORE = join(WEB, 'dropin', 'php-store')
const SEO_SRC = readFileSync(join(STORE, 'seo-page.php'), 'utf8')
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

// The harness: loads the renderer with the test guard, runs the cases, prints one JSON object.
const HARNESS = String.raw`<?php
define('SPORTA_SEO_TEST', 1);
require $argv[1];
$icon = ['v' => 7, 'urls' => ['32' => '/api/api.php?r=site_icon&s=32&v=abc', '180' => '/api/api.php?r=site_icon&s=180&v=abc', '192' => '/api/api.php?r=site_icon&s=192&v=abc']];
$full = ['phone' => '+965 2222 3333', 'email' => 'hello@example.com', 'instagram' => 'https://www.instagram.com/sporta.kw', 'tiktok' => 'https://www.tiktok.com/@sporta.kw', 'snapchat' => 'https://www.snapchat.com/add/sporta.kw', 'x' => 'https://x.com/sporta_kw'];
$cases = [
  'full' => [$full, $icon],
  'evil' => [array_merge($full, ['tiktok' => 'https://evil.example/@x', 'snapchat' => 'http://www.snapchat.com/add/sporta.kw']), $icon],
  'badphone' => [array_merge($full, ['phone' => 'call me']), $icon],
  'bademail' => [array_merge($full, ['email' => 'a@b']), $icon],
  'noicon' => [$full, null],
  'empty' => [[], null],
];
$org = [];
foreach ($cases as $name => $c) { $org[$name] = sporta_seo_organization($c[0], $c[1]); }
$meta = ['title' => 'Sporta', 'description' => 'd', 'indexable' => true, 'type' => 'website', 'canonical' => 'https://www.sporta.com.kw/', 'image' => 'https://www.sporta.com.kw/logo.png', 'locale' => 'ar_KW', 'localeAlternate' => 'en_US', 'ar' => 'https://www.sporta.com.kw/', 'en' => 'https://www.sporta.com.kw/?lang=en'];
$html = '<!doctype html><html><head><title>x</title></head><body><div id="root"></div></body></html>';
$home = sporta_seo_render($html, $meta, 'ar', null, null, null, null, $org['full']);
$hiddenMeta = $meta; $hiddenMeta['indexable'] = false;
$hidden = sporta_seo_render($html, $hiddenMeta, 'ar', null, null, null, null, $org['full']);
$none = sporta_seo_render($html, $meta, 'ar', null, null, null, null, null);
preg_match('~<script type="application/ld\+json" data-sporta-ssr-organization="true">(.*?)</script>~s', $home, $m);
echo json_encode([
  'org' => $org,
  'home' => substr_count($home, 'data-sporta-ssr-organization="true"'),
  'hidden' => substr_count($hidden, 'data-sporta-ssr-organization'),
  'none' => substr_count($none, 'data-sporta-ssr-organization'),
  'homeJson' => isset($m[1]) ? json_decode($m[1], true) : null,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
`

const writeHarness = (dir) => { const f = join(dir, 'harness.php'); writeFileSync(f, HARNESS); return f }
async function runHarness(storeDir, harness) {
  const { stdout } = await run('php', [harness, join(storeDir, 'seo-page.php')], { maxBuffer: 8 * 1024 * 1024 })
  return JSON.parse(stdout)
}

const tmp = mkdtempSync(join(tmpdir(), 'seo-org-'))
try {
  const harness = writeHarness(tmp)
  const R = await runHarness(STORE, harness)
  const O = R.org

  head('the saved accounts, and only the ones the store writes')
  is(JSON.stringify(O.full.sameAs) === JSON.stringify(['https://www.instagram.com/sporta.kw', 'https://www.tiktok.com/@sporta.kw', 'https://www.snapchat.com/add/sporta.kw', 'https://x.com/sporta_kw']), 'sameAs lists all four saved accounts, in the order instagram, tiktok, snapchat, x', JSON.stringify(O.full.sameAs))
  is(JSON.stringify(O.evil.sameAs) === JSON.stringify(['https://www.instagram.com/sporta.kw', 'https://x.com/sporta_kw']), 'a TikTok value on another host and a Snapchat value on http are dropped', JSON.stringify(O.evil.sameAs))

  head('logo, telephone and e-mail')
  is(O.full.logo === 'https://www.sporta.com.kw/api/api.php?r=site_icon&s=192&v=abc', 'the logo is the favicon\'s 192 px picture as an absolute address', O.full.logo)
  is(O.noicon.logo === 'https://www.sporta.com.kw/logo.png', 'with no favicon the logo is the shop\'s logo.png', O.noicon.logo)
  is(O.full.telephone === '+96522223333' && O.full.email === 'hello@example.com', 'the telephone is digits with the plus, the e-mail as saved', JSON.stringify([O.full.telephone, O.full.email]))
  is(!('telephone' in O.badphone), 'a telephone that does not validate is left out', JSON.stringify(O.badphone))
  is(!('email' in O.bademail), 'an e-mail that does not validate is left out', JSON.stringify(O.bademail))

  head('the fixed fields, and nothing saved')
  is(O.full.name === 'Sporta' && O.full.alternateName === 'سبورتا' && O.full.url === 'https://www.sporta.com.kw/' && O.full['@type'] === 'Organization', 'name, Arabic alternate name, url and @type are the shop\'s', JSON.stringify(O.full))
  is(!('sameAs' in O.empty) && !('telephone' in O.empty) && !('email' in O.empty) && O.empty.logo === 'https://www.sporta.com.kw/logo.png', 'nothing saved: name, url and logo only, and no sameAs key', JSON.stringify(O.empty))

  head('the head of the home page')
  is(R.home === 1, 'the home page carries the block once', String(R.home))
  is(R.hidden === 0, 'a noindex page carries no organization block', String(R.hidden))
  is(R.none === 0, 'with no organization the page carries none', String(R.none))
  is(R.homeJson && R.homeJson['@type'] === 'Organization' && JSON.stringify(R.homeJson.sameAs) === JSON.stringify(O.full.sameAs), 'the block in the head parses and carries the same sameAs', JSON.stringify(R.homeJson))

  // ---------------------------------------------------------------------------------------------- mutants
  head('mutants: with one rule cut, its check fails')
  // Each mutant: [label, text as it is in the renderer, text as it would be, the check that must turn red]. The text must be found exactly once.
  const MUT = [
    ['sameAs accepts any value', "if ($url !== '' && preg_match($re, $url)) $same[] = $url;", "if ($url !== '') $same[] = $url;", (M) => JSON.stringify(M.org.evil.sameAs) !== JSON.stringify(O.evil.sameAs)],
    ['the logo is always logo.png', "? SPORTA_SEO_ORIGIN . (string)$icon['urls']['192']", "? SPORTA_SEO_ORIGIN . '/logo.png'", (M) => M.org.full.logo !== O.full.logo],
    ['the telephone is not validated', "if (preg_match('/^\\+?[0-9]{6,15}$/D', $phone)) $org['telephone'] = $phone;", "$org['telephone'] = $phone;", (M) => M.org.badphone.telephone !== undefined],
    ['the e-mail is not validated', "if ($email !== '' && strlen($email) <= 120 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false) $org['email'] = $email;", "if ($email !== '') $org['email'] = $email;", (M) => M.org.bademail.email !== undefined],
    ['the block is printed on a noindex page too', "if ($organization !== null && $meta['indexable']) {", "if ($organization !== null) {", (M) => M.hidden !== 0],
    ['the block is never printed', "if ($organization !== null && $meta['indexable']) {", "if (false) {", (M) => M.home !== 1],
  ]
  for (const [label, from, to, caught] of MUT) {
    const n = SEO_SRC.split(from).length - 1
    if (n !== 1) { is(false, `mutant "${label}": the text to cut is found once in the renderer (found ${n})`); continue }
    const dir = mkdtempSync(join(tmp, 'm-'))
    cpSync(STORE, dir, { recursive: true })
    writeFileSync(join(dir, 'seo-page.php'), SEO_SRC.replace(from, to))
    const M = await runHarness(dir, harness)
    is(caught(M), `mutant "${label}": its check goes red with it cut`, JSON.stringify([M.org.badphone, M.org.bademail, M.hidden, M.home]).slice(0, 200))
    rmSync(dir, { recursive: true, force: true })
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
