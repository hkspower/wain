#!/usr/bin/env node
// SUPPORT STAFF NAME: a customer's ticket never shows the operator's login.
// support_admin_reply stores the operator's e-mail as author_name (the admin view needs it). support_ticket_public
// (the customer's view) answers every staff reply as "Sporta", including replies stored before this fix; the admin
// view (support_admin_detail) still shows the stored author. Rig-free: a private SQLite database, the real support.php.
//   node scripts/support-staff-name-test.mjs
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SUPPORT = join(ROOT, 'dropin/php-store/support.php')
const OPERATOR = 'ops-login@example.test'
let fails = 0
const ok = (c, m, d = '') => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || !d ? '' : '  — ' + d)) }

const dir = mkdtempSync(join(tmpdir(), 'support-staff-name-'))
const script = join(dir, 'probe.php')
writeFileSync(script, `<?php
declare(strict_types=1);
require ${JSON.stringify(SUPPORT)};
$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec('create table support_tickets (id integer primary key, reference text, customer_email text, customer_name text, customer_phone text, order_track_id text, subject text, status text, priority text, assigned_to text, last_customer_at text, last_staff_at text, resolved_at text, created_at text, updated_at text)');
$db->exec('create table support_messages (id integer primary key, ticket_id integer, author_kind text, author_name text, body text, visible_to_customer integer, created_at text)');
$db->exec("insert into support_tickets (id, reference, customer_email, customer_name, subject, status, priority, created_at, updated_at) values (1, 'STABCDEFGH1234', 'shopper@example.test', 'Shopper', 'Delivery', 'waiting_customer', 'normal', '2026-12-10', '2026-12-10')");
$ins = $db->prepare('insert into support_messages (ticket_id, author_kind, author_name, body, visible_to_customer, created_at) values (1, ?, ?, ?, ?, ?)');
$ins->execute(['customer', 'Shopper', 'Where is my order?', 1, '2026-12-10 09:00']);
$ins->execute(['staff', ${JSON.stringify(OPERATOR)}, 'It is on the way.', 1, '2026-12-10 09:05']);
$ins->execute(['internal', ${JSON.stringify(OPERATOR)}, 'Internal note only.', 0, '2026-12-10 09:06']);
$public = support_ticket_public($db, ['reference' => 'STABCDEFGH1234', 'email' => 'shopper@example.test']);
$admin = support_admin_detail($db, 1);
echo json_encode(['public' => $public, 'admin' => $admin], JSON_UNESCAPED_UNICODE);
`)

const run = spawnSync('php', [script], { encoding: 'utf8' })
rmSync(dir, { recursive: true, force: true })
let out = null
try { out = JSON.parse(run.stdout) } catch { out = null }
ok(run.status === 0 && out !== null, 'the probe runs against the real support.php', (run.stderr || run.stdout || '').slice(0, 200))

if (out) {
  const pub = out.public?.messages ?? []
  const staff = pub.filter((m) => m.author_kind === 'staff')
  const customer = pub.filter((m) => m.author_kind === 'customer')
  ok(staff.length === 1 && staff[0].author_name === 'Sporta', 'the customer sees a staff reply as "Sporta", not the operator login', JSON.stringify(staff))
  ok(!JSON.stringify(out.public).includes(OPERATOR), 'the operator login appears nowhere in the customer answer')
  ok(customer.length === 1 && customer[0].author_name === 'Shopper', 'a customer message keeps its own name')
  ok(pub.every((m) => m.body !== 'Internal note only.'), 'an internal note is still hidden from the customer')
  const adm = out.admin?.messages ?? []
  const stored = adm.find((m) => m.author_kind === 'staff')
  ok(stored && stored.author_name === OPERATOR, 'the admin view still shows the stored operator name', JSON.stringify(stored))
}

console.log(fails === 0 ? '\nALL OK' : `\n${fails} FAILED`)
process.exit(fails === 0 ? 0 : 1)
