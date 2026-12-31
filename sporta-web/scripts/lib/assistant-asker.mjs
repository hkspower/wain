// سبورتا AI, asked from a test: a shop shaped like the live one, and whole conversations put to assistant_answer().
// Shared by assistant-mind-test.mjs and assistant-manners-test.mjs. Needs the rig's MariaDB (npm run sandbox); nothing is written.
import { execFile } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const STORE = new URL('../../dropin/php-store', import.meta.url).pathname

// The shop is a TEMPORARY copy of the products, sizes and settings tables with the same names: it hides the real ones for that
// connection only, so nothing is locked and nothing can be left behind. (Rows changed in a transaction made the suite's own
// processes wait for each other, and stopped test:assistant beside it with a deadlock.)
const copy = (table) => [`create temporary table copy_${table} like ${table}`, `insert into copy_${table} select * from ${table}`, `create temporary table ${table} like copy_${table}`, `insert into ${table} select * from copy_${table}`]
const LIVE = [
  ...copy('settings'), ...copy('product_variants'),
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
// Copying a table takes shared locks on its rows at the default isolation level; at this one it reads without any.
$db->exec('set session transaction isolation level read committed');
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
      $rows[] = ['q' => $m, 'page' => $lang, 'lang' => $a['lang'] ?? $lang, 'intent' => $a['intent'], 'kind' => assistant_know_last(), 'manner' => function_exists('assistant_manners_last') ? assistant_manners_last() : null,
                 'reply' => $a['reply'], 'items' => $a['data']['items'] ?? [], 'more' => $a['data']['more'] ?? 0,
                 'about' => $a['about'] ?? null, 'next' => $a['next'] ?? null, 'keys' => array_keys($a),
                 'canned' => array_values(array_filter(['no_idea', 'greeting', 'contact'], fn ($k) => $a['reply'] === assistant_canned($cfg, $k, ($a['lang'] ?? $lang) === 'ar')))];
    }
    $out[] = $rows;
  }
  $rows = array_map(fn ($p) => ['slug' => $p['slug'], 'fils' => $p['_fils'], 'brand' => $p['brand_slug'], 'cat' => $p['category'], 'kind' => assistant_know_kind($p), 'colour' => array_keys($p['_colour']), 'sizes' => $p['_sizes'],
                                'base' => assistant_faq_base_name($p, false), 'line' => assistant_know_piece($p)['line'], 'tone' => assistant_faq_colour_name($p, false)], assistant_catalogue($db)['rows']);
} finally { $db->rollBack(); }
echo json_encode(['answers' => $out, 'rows' => $rows], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
`
export const ar = (s) => /[\u0600-\u06FF]/.test(s)
/** talks: each a string, or [messages…] of one conversation, or { say: [...], about, page }. The page's language is the first message's, unless `page` says. */
export const ask = (talks, { dir = STORE, sql = [] } = {}) => new Promise((res, rej) => {
  const list = talks.map((x) => {
    const t = typeof x === 'string' ? { say: [x] } : Array.isArray(x) ? { say: x } : x
    return [t.page ?? (ar(t.say[0]) ? 'ar' : 'en'), t.say, t.about ?? null]
  })
  const c = execFile('php', ['-d', 'memory_limit=512M', '-r', DRIVER], { maxBuffer: 64 << 20 }, (e, stdout, stderr) => {
    try { res(JSON.parse(stdout)) } catch { rej(new Error(`php: ${(stderr || stdout || String(e)).slice(0, 400)}`)) }
  })
  c.stdin.end(JSON.stringify({ dir, sql: [...LIVE, ...sql], talks: list }))
})

/**
 * The assistant with one of its files broken on purpose, in a copy. mutants: [name, file, source => broken source, optional check].
 * check(dir) answers [[name, passed, detail], …]; a mutant is caught when one of them did not pass. Three at a time: each is two PHP
 * processes and the machine has four cores.
 */
// workers: how many mutants run at once. They share one database, so a suite whose checks write rows
// (an order lookup counts against the request limit) can deadlock with itself at three: pass 1 then.
export async function runMutants(mutants, check, is, { workers = 3 } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'sporta-ai-mutant-'))
  try {
    const queue = mutants.map((m, n) => [n, ...m])
    const results = []
    await Promise.all(Array.from({ length: workers }, async () => {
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
          const red = (await (only ?? check)(dir)).filter(([, pass]) => !pass)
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
