#!/usr/bin/env node
// SIGN IN WITH APPLE, the owner's settings in the database (dropin/php-store/apple-settings.php, owner decision 2026-12-11).
//
//   npm run test:apple-settings     needs the rig's MariaDB (bash scripts/sandbox.sh). Every case runs in one transaction that is
//                                   rolled back: the shop's data is not changed. The pure validator is in test:apple-lib.
//
// WHAT IT HOLDS
//   1. PRECEDENCE: with no saved row the server configuration stands; with a saved row the row answers all three values, even
//      when the configuration says otherwise; a saved "off" switches the button off although the configuration says on.
//   2. THE SECRET IS NEVER VIEWED: the view the Apple card reads carries whether a secret is set, never the secret itself.
//   3. THE SOURCE LABEL says 'server' or 'admin' by whether the row exists.
//   4. A SAVE IS VISIBLE AT ONCE: a second read in the same request sees the new row (the cache is cleared on save).
//   5. A SAVE WITHOUT A NEW SECRET COPIES THE SECRET IN USE: the first save from the card keeps the server's secret.
//   6. MUTANTS: each rule cut in a copy of the folder; each cut must turn at least one check red.
import { execFile } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const STORE = join(HERE, '../dropin/php-store')
let pass = 0
let fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

// The PHP side: one case per process; the row is cleared first, so the rig's own data cannot answer for a case.
const DRIVER = `
$in = json_decode(stream_get_contents(STDIN), true);
require $in['dir'] . '/store.php';
require_once $in['dir'] . '/apple-lib.php';
require_once $in['dir'] . '/apple-settings.php';
$db = store_db();
$db->beginTransaction();
$out = [];
$serverCfg = ['apple_signin_enabled' => false, 'apple_services_id' => 'com.server.signin', 'apple_state_secret' => str_repeat('c', 40), 'apple_jwks_url' => ''];
$serverOn = ['apple_signin_enabled' => true, 'apple_services_id' => 'com.server.signin', 'apple_state_secret' => str_repeat('c', 40), 'apple_jwks_url' => ''];
try {
  $db->exec("delete from settings where name = 'apple_signin'");
  $adminOn = ['enabled' => true, 'services_id' => 'com.admin.signin', 'state_secret' => str_repeat('a', 40)];
  switch ($in['case']) {
    case 'no_row':
      $eff = apple_effective_config($db, $serverOn);
      $out = ['enabled' => apple_enabled($eff), 'services' => $eff['apple_services_id'], 'secret' => $eff['apple_state_secret'], 'source' => apple_settings_source($db)];
      break;
    case 'row_wins':
      apple_settings_save($db, $adminOn);
      $eff = apple_effective_config($db, $serverOff = $serverCfg);
      $out = ['enabled' => apple_enabled($eff), 'services' => $eff['apple_services_id'], 'secret' => $eff['apple_state_secret'], 'source' => apple_settings_source($db)];
      break;
    case 'row_off':
      // The keys stay in place and only the switch is off: the owner turned it off, the configuration still says on.
      apple_settings_save($db, ['enabled' => false, 'services_id' => 'com.admin.signin', 'state_secret' => str_repeat('a', 40)]);
      $eff = apple_effective_config($db, $serverOn);
      $out = ['enabled' => apple_enabled($eff), 'source' => apple_settings_source($db)];
      break;
    case 'view':
      apple_settings_save($db, $adminOn);
      $view = apple_settings_view($db, $serverCfg);
      $out = ['json' => json_encode($view), 'view' => $view];
      break;
    case 'cache':
      apple_settings_save($db, ['enabled' => false, 'services_id' => 'one.two.three', 'state_secret' => '']);
      $first = apple_settings_view($db, $serverCfg)['services_id'];
      apple_settings_save($db, ['enabled' => false, 'services_id' => 'four.five.six', 'state_secret' => '']);
      $out = ['first' => $first, 'second' => apple_settings_view($db, $serverCfg)['services_id']];
      break;
    case 'keep_secret':
      $cur = apple_effective_config($db, $serverCfg);
      apple_settings_save($db, ['enabled' => false, 'services_id' => $cur['apple_services_id'], 'state_secret' => $cur['apple_state_secret']]);
      $after = apple_effective_config($db, ['apple_state_secret' => 'not-used']);
      $out = ['secret' => $after['apple_state_secret'], 'services' => $after['apple_services_id'], 'source' => apple_settings_source($db)];
      break;
  }
} finally { $db->rollBack(); }
echo json_encode($out, JSON_UNESCAPED_UNICODE);
`

async function php(input, dir = STORE) {
  const child = run('php', ['-d', 'memory_limit=256M', '-r', DRIVER], { maxBuffer: 8 << 20 })
  child.child.stdin.end(JSON.stringify({ dir, ...input }))
  const { stdout, stderr } = await child
  try { return JSON.parse(stdout) } catch (e) { throw new Error('php did not answer: ' + (stderr || stdout).slice(0, 500)) }
}

// Mutants: a text cut in a copy of apple-settings.php. Each cut must match exactly once and then turn a check red.
const MUTANTS = [
  {
    name: 'the saved row is ignored',
    from: 'if ($row === []) return $cfg;',
    to: 'return $cfg;',
    red: (r) => r.rowWins.enabled !== false || r.rowWins.services !== 'com.admin.signin'
  },
  {
    name: 'the view carries the secret',
    from: "'return_url' => APPLE_CALLBACK,",
    to: "'return_url' => APPLE_CALLBACK, 'state_secret' => $eff['apple_state_secret'],",
    red: (r) => r.view.json.includes('a'.repeat(40))
  },
  {
    name: 'the source label ignores the row',
    from: "return store_setting_row($db, APPLE_SETTINGS_NAME) === [] ? 'server' : 'admin';",
    to: "return 'server';",
    red: (r) => r.rowWins.source !== 'admin'
  },
  {
    name: 'a saved off does not switch the button off',
    from: "$cfg['apple_signin_enabled'] = ($row['enabled'] ?? false) === true;",
    to: "$cfg['apple_signin_enabled'] = ($row['enabled'] ?? false) === true || ($cfg['apple_signin_enabled'] ?? false) === true;",
    red: (r) => r.rowOff.enabled !== false
  },
  {
    name: 'a save without a new secret drops the secret in use',
    from: "'state_secret' => (string)$clean['state_secret'],",
    to: "'state_secret' => '',",
    red: (r) => r.keepSecret.secret !== 'c'.repeat(40)
  }
]

// ------------------------------------------------------------------------------------------------ the cases
head('1. precedence: the configuration stands with no row; the row answers all three values when it exists')
const none = await php({ case: 'no_row' })
is(none.enabled === true && none.services === 'com.server.signin' && none.secret === 'c'.repeat(40), 'with no saved row the server configuration is used', JSON.stringify(none))
is(none.source === 'server', 'the source reads "server" with no row', none.source)
const rowWins = await php({ case: 'row_wins' })
is(rowWins.enabled === true && rowWins.services === 'com.admin.signin' && rowWins.secret === 'a'.repeat(40), 'the saved row answers the Services ID and the secret, over the configuration', JSON.stringify(rowWins))
is(rowWins.source === 'admin', 'the source reads "admin" once a row exists', rowWins.source)
const rowOff = await php({ case: 'row_off' })
is(rowOff.enabled === false && rowOff.source === 'admin', 'a saved "off" switches the button off although the configuration says on', JSON.stringify(rowOff))

head('2. the view never carries the secret')
const view = await php({ case: 'view' })
is(!view.json.includes('a'.repeat(40)) && !view.json.includes('c'.repeat(40)), 'the view JSON holds neither the saved secret nor the server secret')
is(view.view.secret_set === true && view.view.services_id === 'com.admin.signin' && view.view.enabled === true, 'the view says the secret is set, and carries the Services ID and the switch', JSON.stringify(view.view))
is(view.view.return_url === 'https://www.sporta.com.kw/api/apple-auth.php', 'the view names the one return address to register')

head('3. a save is visible to the next read in the same request')
const cache = await php({ case: 'cache' })
is(cache.first === 'one.two.three' && cache.second === 'four.five.six', 'the second save shows at once in the next read', JSON.stringify(cache))

head('4. a save without a new secret keeps the secret in use')
const keep = await php({ case: 'keep_secret' })
is(keep.secret === 'c'.repeat(40) && keep.services === 'com.server.signin' && keep.source === 'admin', 'the first save from the card writes the server secret, so the shop keeps it', JSON.stringify(keep))

// ------------------------------------------------------------------------------------------------ the mutants
head('5. MUTANTS: each rule cut in a copy must turn a check red')
const tmp = mkdtempSync(join(tmpdir(), 'apple-settings-mut-'))
try {
  const original = readFileSync(join(STORE, 'apple-settings.php'), 'utf8')
  for (const m of MUTANTS) {
    const cut = original.split(m.from)
    if (cut.length !== 2) { is(false, `MUTANT ${m.name}: the cut text occurs exactly once in the file`, `found ${cut.length - 1} times`); continue }
    const copy = join(tmp, m.name.replace(/\W+/g, '-'))
    cpSync(STORE, copy, { recursive: true })
    writeFileSync(join(copy, 'apple-settings.php'), original.replace(m.from, m.to))
    const r = {
      rowWins: await php({ case: 'row_wins' }, copy),
      rowOff: await php({ case: 'row_off' }, copy),
      view: await php({ case: 'view' }, copy),
      keepSecret: await php({ case: 'keep_secret' }, copy)
    }
    is(m.red(r), `MUTANT ${m.name}: a check goes red with the rule cut`, JSON.stringify({ enabled: r.rowWins.enabled, services: r.rowWins.services, source: r.rowWins.source }))
  }
} finally { rmSync(tmp, { recursive: true, force: true }) }

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
