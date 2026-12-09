// SPORTA AI: returns and exchanges, CHECKED from chat (owner, 2026-12-09: "add return and exchange to sporta ai", then
// "lookup and eligibility"). The assistant verifies an order number AND the phone recorded at checkout (returns_lookup, the
// same check the Returns page uses), then says which pieces can still go back or be exchanged, and the window. It never files a
// request from chat. Also: an order number that carries letters is no longer read as a card when a phone follows it
// ("SP1UYQXK2LHQ06N 96599887766" was masked as one 13-digit card).
//
//   npm run test:assistant-returns     (needs MariaDB and php -S 127.0.0.1:8095 php-store, as test:assistant does)
//
// Every check puts known rows in the database and asks the real route, or calls the real PHP functions; nothing is typed into
// a form and no request is filed.
//   LOOKUP     right order + phone: the delivered pieces, size, count, the window and the Returns page; the reply never carries the
//              phone or the customer's name. Wrong phone and unknown order: the same sentence (no hint that the order exists).
//              Not delivered, and delivered long ago: their own sentences.
//   MISSING    only one of the two given: it asks for the other.
//   POLICY     neither named: the policy answer as before. Returns off, exchanges on: only an exchange is offered.
//   LANGUAGE   Arabic: the same facts in Arabic.
//   REDACTION  an order number with letters and a phone: not a card (assistant_redact keeps both); a card glued to "SP" with
//              digits only, and a card typed plainly, are still masked.
//   PHONE      the phone is read after an order number, and the order's own digits are not read as a phone.
//   LIMIT      the 13th lookup in a minute is refused with the limit sentence (12 a minute, the route's own counter).
//   MUTATION   each rule is cut in turn on a COPY of php-store (never the repo); a check that holds on the real code must go red.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BASE = process.env.PHP_BASE ?? 'http://127.0.0.1:8095'
const run = promisify(execFile)
// UTF-8 on the way in: the Arabic piece names are written by this file, and a latin1 client stored them as mojibake.
const sql = async (q) => (await run('mariadb', ['--default-character-set=utf8mb4', 'sporta', '-N', '-B', '-e', q])).stdout.trim()
const PS = new URL('../dropin/php-store', import.meta.url).pathname

let fails = 0
const ok = (n, d = '') => console.log(`ok   ${n}${d ? `  — ${d}` : ''}`)
const bad = (n, d = '') => { fails++; console.log(`FAIL ${n}${d ? `  — ${d}` : ''}`) }
const check = (cond, n, d = '') => (cond ? ok(n, d) : bad(n, d))

const ask = async (message, lang = 'en') => {
  const res = await fetch(`${BASE}/api.php?r=assistant`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, lang }),
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}
const clearLimits = () => sql('delete from rate_limit')

// Rows: a delivered order (two pieces), an undelivered one, and one delivered 60 days ago, all for the same phone.
const PHONE = '96599887766'
const WRONG = '96599881122'
const SEED = [
  `delete from order_items where order_id in (select id from orders where track_id in ('SPRETTEST0001','SPRETTEST0002','SPRETTEST0003'))`,
  `delete from orders where track_id in ('SPRETTEST0001','SPRETTEST0002','SPRETTEST0003')`,
  `insert into orders (track_id, amount, subtotal, payment_method, payment_status, fulfilment_status, customer_phone, customer_name, fulfilled_at, created_at)
     values ('SPRETTEST0001', 20, 20, 'cod', 'paid', 'delivered', '${PHONE}', 'Test Buyer', now() - interval 3 day, now() - interval 5 day),
            ('SPRETTEST0002', 20, 20, 'cod', 'paid', 'packed', '${PHONE}', 'Test Buyer', NULL, now() - interval 1 day),
            ('SPRETTEST0003', 20, 20, 'cod', 'paid', 'delivered', '${PHONE}', 'Test Buyer', now() - interval 60 day, now() - interval 62 day)`,
  `insert into order_items (order_id, product_id, name_en, name_ar, size, qty, unit_price)
     select o.id, (select id from products limit 1), 'Cloudsoft Jacket', 'جاكيت كلاود', 'M', 2, 10 from orders o where o.track_id in ('SPRETTEST0001','SPRETTEST0002','SPRETTEST0003')`,
]
const POLICY_ON = `insert into settings (name, value) values ('returns_policy', '{"window_days":14,"allow_return":true,"allow_exchange":true}') on duplicate key update value=values(value)`
const POLICY_EXCHANGE_ONLY = `insert into settings (name, value) values ('returns_policy', '{"window_days":14,"allow_return":false,"allow_exchange":true}') on duplicate key update value=values(value)`
const cleanup = async () => {
  await sql(`delete from settings where name = 'returns_policy'`).catch(() => {})
  await sql(SEED[0]).catch(() => {})
  await sql(SEED[1]).catch(() => {})
}

// PHP run straight on a copy or the repo's php-store: the redaction and the phone reader need no database.
const php = async (dir, code, input) => {
  const { stdout } = await run('php', ['-r', `require ${JSON.stringify(join(dir, 'store.php'))}; require ${JSON.stringify(join(dir, 'assistant.php'))}; ${code}`, '--', JSON.stringify(input)], { maxBuffer: 16 << 20 })
  return JSON.parse(stdout)
}
const redact = (dir, s) => php(dir, 'echo json_encode(assistant_redact(json_decode($argv[1], true)));', s)
const findPhone = (dir, s) => php(dir, 'echo json_encode(assistant_find_phone(json_decode($argv[1], true)));', s)

// ------------------------------------------------------------------------------------------------------------ the real route
await cleanup()
for (const q of SEED) await sql(q)
await clearLimits()
await sql(POLICY_ON)

{
  const r = await ask(`return SPRETTEST0001 ${PHONE}`)
  const reply = r.body?.reply ?? ''
  check(r.status === 200 && r.body?.intent === 'returns', 'LOOKUP: order and phone name the return question (intent returns)', `${r.status} ${r.body?.intent}`)
  check(/Cloudsoft Jacket/.test(reply) && /size M/.test(reply) && /× 2/.test(reply), 'LOOKUP: the delivered pieces are listed with size and count', reply.slice(0, 160))
  check(/14 days/.test(reply) && /Returns page/.test(reply), 'LOOKUP: the window and the Returns page are named', reply.slice(0, 160))
  check(!reply.includes(PHONE) && !reply.includes('Test Buyer'), 'LOOKUP: the reply carries neither the phone nor the customer name')
}
{
  const a = await ask(`return SPRETTEST0009 ${PHONE}`)   // no such order
  const b = await ask(`return SPRETTEST0001 ${WRONG}`)  // a real order, a wrong phone
  check(a.body?.reply === b.body?.reply && /could not match/.test(a.body?.reply ?? ''),
    'LOOKUP: an unknown order and a wrong phone get the same sentence (no hint the order exists)')
}
{
  const r = await ask(`return SPRETTEST0002 ${PHONE}`)
  check(/has not been delivered yet/.test(r.body?.reply ?? ''), 'LOOKUP: an order not yet delivered says so', (r.body?.reply ?? '').slice(0, 120))
}
{
  const r = await ask(`return SPRETTEST0003 ${PHONE}`)
  check(/review the request/.test(r.body?.reply ?? ''), 'LOOKUP: a delivery older than the window goes to our team, not refused', (r.body?.reply ?? '').slice(0, 140))
}
{
  const o = await ask('return SPRETTEST0001')
  const p = await ask(`return ${PHONE}`)
  check(/phone number you gave at checkout/.test(o.body?.reply ?? ''), 'MISSING: an order number alone asks for the phone')
  check(/order number/.test(p.body?.reply ?? ''), 'MISSING: a phone alone asks for the order number')
}
{
  const r = await ask('I want to return my order')
  check(/14 days/.test(r.body?.reply ?? '') && /Returns page/.test(r.body?.reply ?? ''), 'POLICY: neither named, the policy answer stands', (r.body?.reply ?? '').slice(0, 120))
}
{
  const ar = await ask(`ابغى ارجع الطلب SPRETTEST0001 رقمي ${PHONE}`, 'ar')
  const reply = ar.body?.reply ?? ''
  check(/جاكيت كلاود/.test(reply) && /مقاس M/.test(reply) && /إرجاع أو استبدال/.test(reply), 'LANGUAGE: the Arabic answer lists the pieces in Arabic', reply.slice(0, 160))
}
{
  await sql(POLICY_EXCHANGE_ONLY)
  const r = await ask(`return SPRETTEST0001 ${PHONE}`)
  const reply = r.body?.reply ?? ''
  check(/request an exchange/.test(reply) && !/a return or/.test(reply), 'POLICY: returns switched off, exchanges on: only an exchange is offered', reply.slice(0, 120))
  await sql(POLICY_ON)
}
{
  await clearLimits()
  let last = null
  for (let i = 0; i < 13; i++) last = await ask(`return SPRETTEST0001 ${WRONG}`)
  check(/Too many checks/.test(last?.body?.reply ?? ''), 'LIMIT: the 13th lookup in a minute gets the limit sentence (12 a minute, the route\'s own counter)', (last?.body?.reply ?? '').slice(0, 100))
  await clearLimits()
}

// --------------------------------------------------------------------------------------------- redaction and the phone reader
const keep = await redact(PS, `SP1UYQXK2LHQ06N ${PHONE}`)
check(keep === `SP1UYQXK2LHQ06N ${PHONE}`, 'REDACTION: an order number with letters, then a phone, is not masked', keep)
const card = await redact(PS, 'my card is 4111 1111 1111 1111')
check(/card number removed/.test(card), 'REDACTION: a card typed plainly is still masked', card)
const glued = await redact(PS, 'SP4111111111111111')
check(!/4111111111111111/.test(glued), 'REDACTION: a card glued to SP with digits only is still masked', glued)
const phone1 = await findPhone(PS, `return SP1UYQXK2LHQ06N ${PHONE}`)
check(phone1 === '965' + PHONE.slice(3), 'PHONE: the phone is read after an order number with letters', String(phone1))
const phone2 = await findPhone(PS, 'SP26112600011 55512345')
check(phone2 === '96555512345', 'PHONE: the phone is read, and the order number\'s digits are not read as a phone', String(phone2))

// ----------------------------------------------------------------------------------------------------------- mutation
// Each rule is cut in turn on a COPY of php-store. The check that holds on the real code must go red on the copy.
const cutCopy = (label, before, after) => {
  const tmp = mkdtempSync(join(tmpdir(), 'sporta-ret-'))
  cpSync(PS, join(tmp, 'php-store'), { recursive: true })
  const f = join(tmp, 'php-store', 'assistant.php')
  const src = readFileSync(f, 'utf8')
  if (!src.includes(before)) { rmSync(tmp, { recursive: true, force: true }); bad(`MUTANT "${label}": the text to cut is in the file`); return null }
  writeFileSync(f, src.replace(before, after))
  return { dir: join(tmp, 'php-store'), done: () => rmSync(tmp, { recursive: true, force: true }) }
}
const MUTANTS = [
  {
    label: 'the phone is never read',
    before: 'function assistant_find_phone(string $text): ?string\n{',
    after: 'function assistant_find_phone(string $text): ?string\n{ return null;',
    holds: async (dir) => (await findPhone(dir, `return SP1UYQXK2LHQ06N ${PHONE}`)) !== null,
  },
  {
    label: 'an order with letters is masked again',
    before: 'static function (array $m) use (&$setAside): string { $setAside[] = $m[0]; return "\\u{E000}"; }',
    after: "static function (array $m) use (&$setAside): string { return $m[0]; }",
    holds: async (dir) => (await redact(dir, `SP1UYQXK2LHQ06N ${PHONE}`)) === `SP1UYQXK2LHQ06N ${PHONE}`,
  },
  {
    label: 'the lookup limit is gone',
    before: "if (!store_rate_limit_hit($db, 'return_lookup', store_client_identity(), 12, 60)['allowed']) {",
    after: 'if (false) {',
    holds: async (dir) => {
      // a PHP run that asks the same check 13 times against the rig's database; the copy's rule decides the count
      await clearLimits()
      const code = `require_once ${JSON.stringify(join(dir, 'store.php'))}; $db = store_db(); $n = 0;
        for ($i = 0; $i < 13; $i++) { $r = assistant_return_check($db, 'return SPRETTEST0001 ${WRONG}', false); if (str_contains($r[0], 'Too many')) $n++; }
        echo json_encode($n);`
      const { stdout } = await run('php', ['-r', `require ${JSON.stringify(join(dir, 'store.php'))}; require ${JSON.stringify(join(dir, 'assistant.php'))}; ${code}`], { maxBuffer: 16 << 20 })
      await clearLimits()
      return JSON.parse(stdout) >= 1
    },
  },
]
for (const m of MUTANTS) {
  const copy = cutCopy(m.label, m.before, m.after)
  if (!copy) continue
  try {
    const stillHolds = await m.holds(copy.dir)
    check(stillHolds === false, `MUTANT "${m.label}": its check goes red with the rule cut`, `holds=${stillHolds}`)
  } catch (e) {
    bad(`MUTANT "${m.label}": its check ran`, String(e.message).split('\n')[0])
  } finally {
    copy.done()
  }
}

await cleanup()
await clearLimits()
console.log(`\n${fails === 0 ? 'all green' : `${fails} failing`}`)
process.exitCode = fails ? 1 : 0
