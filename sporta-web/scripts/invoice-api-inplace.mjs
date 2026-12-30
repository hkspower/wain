#!/usr/bin/env node
// INVOICE API, PATCHED IN PLACE ON THE LIVE SERVER (owner, 2026-12-30: "1" = the in-place patch).
//
// Why this exists. The live API is NOT a copy of any commit (the 2026-12-30 fingerprint: store.php, api.php, admin.php,
// knet.php, .htaccess, install.mysql.sql, customer.php and customer-auth.php differ in size from their pre-invoice
// versions). A whole-file release would overwrite server-only changes. So this copies ONLY the invoice numbering into the
// live bytes: one new file (invoice-number.php, served only through its deny rule) and one inserted line or block at each
// of six places. Every insertion is written as old -> new text, and each old text MUST occur exactly once in the live file,
// or the run stops before anything is written.
//
// Modes (the job runs this from the downloaded tarball of a pushed commit):
//   plan   --live /sporta/site --src <repo root>            read-only: prints every check, writes nothing
//   apply  --live /sporta/site --src <repo root> --backup DIR   backs up, writes, php -l, probes, restores on failure
//   undo   --live /sporta/site --backup DIR                  puts the backed-up originals back
//
// Money path. knet/knet.php and pay/callback.php are the card settlements. Card payments are not offered on the live
// checkout (cash only; the 2026-12-18 records), but the settlements still run for a bank callback, so the change is kept to
// one line each and the probes below check the shop, not a payment.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, rmSync, renameSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname } from 'node:path'

const args = process.argv.slice(2)
const mode = args[0]
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const LIVE = flag('--live') || '/sporta/site'
const SRC = flag('--src')
const BACKUP = flag('--backup')

// The six insertions. Each old text must match once in the live file; the new text is the same change the branch made.
const EDITS = {
  'api/store.php': [[
    "require_once __DIR__ . '/loyalty.php';\n",
    "require_once __DIR__ . '/loyalty.php';\n// Invoice numbers, issued when a payment is recorded (invoice-number.php): the one rule every settlement shares.\nrequire_once __DIR__ . '/invoice-number.php';\n",
  ]],
  'api/api.php': [[
    "        'payment_status' => $o['payment_status'],\n        'customer_name'  => $full ? $o['customer_name'] : store_invoice_limited_name((string)$o['customer_name']),\n",
    "        'payment_status' => $o['payment_status'],\n        // The invoice number, once the payment was recorded (invoice-number.php); null before that.\n        'invoice_no'     => ($invNo = store_invoice_number_read($db, (int)$o['id'])) === null ? null : store_invoice_label($invNo),\n        'customer_name'  => $full ? $o['customer_name'] : store_invoice_limited_name((string)$o['customer_name']),\n",
  ]],
  'api/admin.php': [
    [
      "        $db->prepare('update orders set payment_status = ?, paid_at = ? where id = ?')\n           ->execute([$paid ? 'paid' : 'pending', $paid ? date('Y-m-d H:i:s') : null, $id]);\n",
      "        $db->prepare('update orders set payment_status = ?, paid_at = ? where id = ?')\n           ->execute([$paid ? 'paid' : 'pending', $paid ? date('Y-m-d H:i:s') : null, $id]);\n        // The invoice number for a cash order collected now, in this transaction (invoice-number.php).\n        if ($paid) store_invoice_number_try($db, $id);\n",
    ],
    [
      // The card_settled block: the call is the line that reads the order's fulfilment status. The 8-space prefix keeps it
      // apart from cod_paid's "if ($paid) store_payment_settled(...)" line.
      "        store_payment_settled($db, $id, 'paid', (string)$o['fulfilment_status']);\n",
      "        // The invoice number, in this transaction: a bank-confirmed payment settled by hand (invoice-number.php).\n        store_invoice_number_try($db, $id);\n        store_payment_settled($db, $id, 'paid', (string)$o['fulfilment_status']);\n",
    ],
  ],
  // The live KNET file has no loyalty call (it predates it): the anchor is its own settlement line, inside the store-library
  // block that runs before the commit, so store_invoice_number_try() is defined where it is called.
  'knet/knet.php': [[
    "store_payment_settled($pdo, (int) $order['id'], $after, (string) ($order['fulfilment_status'] ?? 'unfulfilled'));\n",
    "store_payment_settled($pdo, (int) $order['id'], $after, (string) ($order['fulfilment_status'] ?? 'unfulfilled'));\n    // The invoice number, in this same transaction: no gaps, no shared numbers (invoice-number.php).\n    if ($after === 'paid') store_invoice_number_try($pdo, (int) $order['id']);\n",
  ]],
  'pay/callback.php': [[
    "                    if ($status === 'paid' && function_exists('store_loyalty_earn')) {\n                        store_loyalty_earn($pdo, (int) $orderId);\n                    }\n",
    "                    if ($status === 'paid' && function_exists('store_loyalty_earn')) {\n                        store_loyalty_earn($pdo, (int) $orderId);\n                    }\n                    // The invoice number, in this same transaction (invoice-number.php).\n                    if ($status === 'paid') store_invoice_number_try($pdo, (int) $orderId);\n",
  ]],
  // The deny rule: the include is not a page. Its only line in the FilesMatch of include-only files.
  'api/.htaccess': [[ 'fit-cut|', 'fit-cut|invoice-number|' ]],
}
const NEW_FILE = 'api/invoice-number.php'

function count(text, needle) { return text.split(needle).length - 1 }
function replaceOnce(text, oldText, newText) { return text.split(oldText).join(newText) }
function stamp() { return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') }
function log(msg) { console.log(msg) }

// Check every edit against the live bytes. Returns { ok, perFile: { path: { text, problems } } }.
function check() {
  const out = { ok: true, perFile: {} }
  for (const [rel, pairs] of Object.entries(EDITS)) {
    const path = join(LIVE, rel)
    const problems = []
    if (!existsSync(path)) { problems.push('missing on the server'); out.ok = false; out.perFile[rel] = { problems, text: null }; continue }
    let text = readFileSync(path, 'utf8')
    const size = statSync(path).size
    pairs.forEach(([oldText, newText], i) => {
      const n = count(text, oldText)
      if (n !== 1) { problems.push(`edit ${i + 1}: the old text occurs ${n} times (must be 1)`); out.ok = false }
      else text = replaceOnce(text, oldText, newText)
    })
    out.perFile[rel] = { problems, text, size }
    log(`${problems.length ? 'FAIL' : 'ok  '} ${rel} (${size} bytes): ${pairs.length} edit(s)${problems.length ? ' — ' + problems.join('; ') : ''}`)
  }
  const newPath = join(LIVE, NEW_FILE)
  log(`${existsSync(newPath) ? 'NOTE' : 'ok  '} ${NEW_FILE}: ${existsSync(newPath) ? 'already on the server (will be replaced)' : 'new file'}`)
  return out
}

function phpLint(path) {
  execFileSync('php', ['-l', path], { stdio: 'pipe' })
}

async function probe() {
  const bad = []
  const r1 = await fetch('https://www.sporta.com.kw/api/api.php?r=products')
  if (r1.status !== 200) bad.push(`products ${r1.status}`)
  else {
    const j = await r1.json()
    const n = Array.isArray(j) ? j.length : (j.products ? j.products.length : -1)
    log(`probe products: ${n}`)
    if (n < 1) bad.push('products empty')
  }
  const r2 = await fetch('https://www.sporta.com.kw/api/api.php?r=invoice&id=SP0000000000')
  const t2 = await r2.text()
  if (r2.status !== 200 || t2.trim() !== 'null') bad.push(`invoice route ${r2.status} ${t2.slice(0, 40)}`)
  else log('probe invoice (unknown order): 200 null')
  const r3 = await fetch('https://www.sporta.com.kw/api/invoice-number.php')
  if (r3.status === 200 && (await r3.text()).length > 0) bad.push('invoice-number.php answers directly')
  else log(`probe invoice-number.php directly: ${r3.status} (denied or absent)`)
  return bad
}

function restore(backupDir, manifest) {
  for (const rel of Object.keys(EDITS)) {
    const src = join(backupDir, rel)
    if (existsSync(src)) copyFileSync(src, join(LIVE, rel))
  }
  if (manifest.newFileExisted === false) rmSync(join(LIVE, NEW_FILE), { force: true })
  else if (existsSync(join(backupDir, NEW_FILE))) copyFileSync(join(backupDir, NEW_FILE), join(LIVE, NEW_FILE))
  log('restored the originals from ' + backupDir)
}

async function main() {
  if (mode === 'plan') {
    if (!SRC) throw new Error('plan needs --src')
    const c = check()
    const srcFile = join(SRC, 'sporta-web', 'dropin', 'php-store', 'invoice-number.php')
    if (!existsSync(srcFile)) throw new Error('source file missing: ' + srcFile)
    log(c.ok ? 'PATCH_PLAN_OK nothing was changed' : 'PATCH_PLAN_FAIL nothing was changed')
    process.exitCode = c.ok ? 0 : 1
    return
  }
  if (mode === 'apply') {
    if (!SRC || !BACKUP) throw new Error('apply needs --src and --backup')
    const c = check()
    if (!c.ok) { log('PATCH_FAIL the live files do not match: nothing was written'); process.exitCode = 1; return }
    const srcFile = join(SRC, 'sporta-web', 'dropin', 'php-store', 'invoice-number.php')
    const dir = join(BACKUP, 'invoice-api-' + stamp())
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const manifest = { newFileExisted: existsSync(join(LIVE, NEW_FILE)), files: Object.keys(EDITS) }
    for (const rel of Object.keys(EDITS)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true })
      copyFileSync(join(LIVE, rel), join(dir, rel))
    }
    if (manifest.newFileExisted) copyFileSync(join(LIVE, NEW_FILE), join(dir, NEW_FILE))
    writeFileSync(join(dir, 'MANIFEST.json'), JSON.stringify(manifest, null, 2))
    log('backup: ' + dir)
    try {
      // Write the new file and every patched file through a temporary name, then rename: a half-written file is never served.
      const tmpNew = join(LIVE, NEW_FILE + '.tmp')
      copyFileSync(srcFile, tmpNew)
      phpLint(tmpNew)
      renameSync(tmpNew, join(LIVE, NEW_FILE))
      for (const [rel, info] of Object.entries(c.perFile)) {
        const tmp = join(LIVE, rel + '.tmp')
        writeFileSync(tmp, info.text)
        phpLint(tmp)
        renameSync(tmp, join(LIVE, rel))
        log('wrote ' + rel)
      }
      const bad = await probe()
      if (bad.length) throw new Error('probes failed: ' + bad.join('; '))
      log('PATCH_APPLY_OK backup ' + dir)
    } catch (e) {
      log('PATCH_FAILED ' + e.message + ' — restoring')
      // Remove any half-written temp file, so a failed run leaves nothing behind in the live folders.
      for (const rel of [NEW_FILE, ...Object.keys(EDITS)]) rmSync(join(LIVE, rel + '.tmp'), { force: true })
      restore(dir, manifest)
      const after = await probe().catch(() => ['probe error'])
      log(after.length ? 'after restore, probes: ' + after.join('; ') : 'after restore: probes ok')
      process.exitCode = 1
    }
    return
  }
  if (mode === 'undo') {
    if (!BACKUP) throw new Error('undo needs --backup <the invoice-api-* folder>')
    const manifest = JSON.parse(readFileSync(join(BACKUP, 'MANIFEST.json'), 'utf8'))
    restore(BACKUP, manifest)
    log('UNDO_OK')
    return
  }
  throw new Error('mode must be plan, apply or undo')
}

main().catch((e) => { log('PATCH_FAIL ' + e.message); process.exitCode = 1 })
