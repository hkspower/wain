// knet/pay.php is the one place a card payment starts. Its CBK-config check must FAIL CLOSED when the
// private-config lookup throws (a malformed SPORTA_PRIVATE_CONFIG_DIR), and must carry on when the lookup
// resolves to a path with no file (no T-Pay on this shop). Before 2026-12-30 the throw case fell through
// to the classic Tranportal gateway (a fail-open on the money path). No database is needed: both answers
// stop before the rate limiter.
//
// Run: node scripts/knet-pay-failclosed-test.mjs      (PHP CLI only; no rig)
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'

const here = dirname(fileURLToPath(import.meta.url))
const DROPIN = join(here, '..', 'dropin')
const KNET_SRC = join(DROPIN, 'php-knet')
const RESOLVER_SRC = join(DROPIN, 'php-store', 'config-path.php')

// The VPS layout: knet/ beside api/config-path.php (knet.php requires ../api/config-path.php when it is there).
// Without the resolver a private-config install throws in knet_config_path, which is a different case.
function vpsTree() {
  const root = mkdtempSync(join(tmpdir(), 'knet-failclosed-'))
  cpSync(KNET_SRC, join(root, 'knet'), { recursive: true })
  mkdirSync(join(root, 'api'))
  cpSync(RESOLVER_SRC, join(root, 'api', 'config-path.php'))
  return root
}

let pass = 0, fail = 0
const ok = (cond, label) => { if (cond) { pass++; console.log(`ok   ${label}`) } else { fail++; console.log(`FAIL ${label}`) } }

function freePort() {
  return new Promise((res, rej) => {
    const s = createServer()
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)) })
    s.on('error', rej)
  })
}

async function serve(docroot, env) {
  const port = await freePort()
  const child = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', docroot], {
    env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'ignore'],
  })
  for (let i = 0; i < 100; i++) {
    try { await fetch(`http://127.0.0.1:${port}/`); break } catch { await new Promise((r) => setTimeout(r, 50)) }
  }
  return { port, stop: () => child.kill() }
}

// The request says it is HTTPS (knet_require_https reads X-Forwarded-Proto), with a valid track id.
async function askPay(port) {
  const r = await fetch(`http://127.0.0.1:${port}/pay.php?trackid=ABC123&lang=en`, {
    headers: { 'X-Forwarded-Proto': 'https' }, redirect: 'manual',
  })
  return { status: r.status, location: r.headers.get('location'), body: await r.text() }
}

// A copy of the drop-in with the fix reverted (the throw falls through), to prove the test sees it.
function mutantTree() {
  const root = vpsTree()
  const dir = join(root, 'knet')
  const file = join(dir, 'pay.php')
  const text = readFileSync(file, 'utf8')
  const fixed = 'if ($p === null) {\n        http_response_code(503);'
  if (!text.includes(fixed)) throw new Error('mutant anchor not found in pay.php')
  writeFileSync(file, text.replace(fixed, 'if ($p === null) { return; }\n    if (false) {\n        http_response_code(503);'))
  return root
}

const BROKEN = { SPORTA_PRIVATE_CONFIG_DIR: 'relative/not-absolute' }   // refused by the resolver: a throw
const EMPTY = { SPORTA_PRIVATE_CONFIG_DIR: '/nonexistent-sporta-private-dir' } // valid, but no pay-config.php

// 1. a malformed private-config path stops the payment (503, no redirect to a gateway)
{
  const root = vpsTree()
  const s = await serve(join(root, 'knet'), BROKEN)
  try {
    const a = await askPay(s.port)
    ok(a.status === 503, `malformed private-config dir: answers 503 (got ${a.status})`)
    ok(a.location === null, 'malformed private-config dir: no Location header, no gateway redirect')
    ok(/temporarily unavailable/.test(a.body), 'malformed private-config dir: the fail-closed message, not the classic one')
  } finally { s.stop(); rmSync(root, { recursive: true, force: true }) }
}

// 2. a valid directory with no pay-config.php carries on to the classic path (its own 503, a different message)
{
  const root = vpsTree()
  const s = await serve(join(root, 'knet'), EMPTY)
  try {
    const a = await askPay(s.port)
    ok(!/temporarily unavailable/.test(a.body), 'valid dir, no pay-config.php: does NOT stop at the CBK check')
    ok(/not configured/.test(a.body), 'valid dir, no pay-config.php: carries on to the KNET config ("not configured")')
  } finally { s.stop(); rmSync(root, { recursive: true, force: true }) }
}

// 3. mutation: the fix reverted must make case 1 fail
{
  const root = mutantTree()
  const s = await serve(join(root, 'knet'), BROKEN)
  try {
    const a = await askPay(s.port)
    ok(!(a.status === 503 && /temporarily unavailable/.test(a.body)), 'mutant (fix reverted): the malformed-dir case is NOT stopped (the test catches the fail-open)')
  } finally { s.stop(); rmSync(root, { recursive: true, force: true }) }
}

// 4. php lint of the file (the check that exists in every release)
try {
  execFileSync('php', ['-l', join(KNET_SRC, 'pay.php')], { stdio: 'pipe' })
  ok(true, 'pay.php passes php -l')
} catch { ok(false, 'pay.php passes php -l') }

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
