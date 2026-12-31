// CALL LOG (2026-12-31, owner: "build call center"): the back-office record of the shop's phone line, against the real PHP and a real MariaDB.
//
//   npm run test:calls      (needs `bash scripts/sandbox.sh`: MariaDB and php -S :8095)
//
// Asserted:
//   - a call is saved with its phone (8 digits, +965 accepted, stored without the code), its reason, its order number (upper-cased), its outcome and notes;
//   - a callback needs a due time typed in Kuwait time, and is stored in UTC (Kuwait is UTC+3, so 14:30 Kuwait is 11:30 UTC);
//   - bad input is refused with a named reason and writes nothing: a phone that is not a Kuwait number, an unknown reason, an order number with a space,
//     a control character in the notes, a callback without a due time, a 31 February;
//   - the list shows a callback still owed (earliest due first) and the latest calls; reading writes nothing;
//   - marking a callback done sets callback_done; marking it again, marking a call that is not a callback, or an unknown id is refused;
//   - the write routes refuse a GET and a request without the admin header.
// Everything the suite creates uses the phone 9000 9xxx and is removed again.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const BASE = process.env.PHP_BASE ?? 'http://127.0.0.1:8095'
let pass = 0, fail = 0
const is = (c, n, d = '') => { if (c) { pass++; console.log(`ok   ${n}${d ? `  - ${d}` : ''}`) } else { fail++; console.log(`FAIL ${n}${d ? `  - ${d}` : ''}`) } }
const sql = (q) => run('mariadb', ['--default-character-set=utf8mb4', 'sporta', '-N', '-B', '-e', q]).then((r) => r.stdout.trim())

let cookie = ''
const admin = async (route, opts = {}) => {
  const res = await fetch(`${BASE}/admin.php?r=${route}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.admin === false ? {} : { 'X-Sporta-Admin': '1' }), ...(cookie ? { Cookie: cookie } : {}) },
    method: opts.method ?? 'GET', body: opts.body,
  })
  const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]
  return { status: res.status, body: await res.json().catch(() => null) }
}
const post = (route, body, extra = {}) => admin(route, { method: 'POST', body: JSON.stringify(body), ...extra })

const cleanup = () => sql("delete from call_logs where caller_phone like '90009%'; delete from rate_limit; update admin_users set failed_attempts = 0, locked_until = null")
await cleanup()
const signIn = await post('login', { email: 'qa-admin@sporta.test', password: 'correct-horse-battery-kw' })
is(signIn.status === 200, 'the admin signs in', `${signIn.status}`)

const base = { caller_name: 'Test Caller', caller_phone: '90009001', reason: 'order', order_ref: 'sp26123100001', outcome: 'answered', notes: 'Asked about the delivery day.' }

// ---- a plain call
const saved = await post('call_save', base)
is(saved.status === 201 && saved.body?.call?.id > 0, 'a call is saved (201)', `${saved.status}`)
const row = saved.body?.call ?? {}
is(row.caller_phone === '90009001' && row.reason === 'order' && row.outcome === 'answered', 'the phone, reason and outcome are stored as sent')
is(row.order_ref === 'SP26123100001', 'the order number is upper-cased', row.order_ref)
is(row.callback_done === false && row.callback_due === null, 'an answered call has no callback')
is(row.created_by === 'qa-admin@sporta.test', 'the row keeps who logged it', row.created_by)

// +965 and spaces are accepted; the stored phone is the 8 digits
const withCode = await post('call_save', { ...base, caller_phone: '+965 9000 9002' })
is(withCode.status === 201 && withCode.body?.call?.caller_phone === '90009002', 'a +965 number with spaces is stored as 8 digits', `${withCode.status}`)

// ---- a callback, typed in Kuwait time
const cb = await post('call_save', { ...base, caller_phone: '90009003', outcome: 'callback', callback_due: '2026-12-31T14:30' })
is(cb.status === 201, 'a callback with a Kuwait time is saved (201)', `${cb.status}`)
const cbId = cb.body?.call?.id
const cbUtc = await sql(`select date_format(callback_due, '%Y-%m-%d %H:%i') from call_logs where id = ${Number(cbId)}`)
is(cbUtc === '2026-12-31 11:30', 'the callback is stored in UTC (14:30 Kuwait is 11:30 UTC)', cbUtc)

// ---- refusals write nothing
const before = Number(await sql("select count(*) from call_logs where caller_phone like '90009%'"))
const refuse = async (label, body, code) => {
  const r = await post('call_save', { ...base, ...body })
  is(r.status === 400 && r.body?.error === code, `refused: ${label}`, `${r.status} ${r.body?.error}`)
}
await refuse('a phone that is not a Kuwait number', { caller_phone: '12345' }, 'invalid_phone')
await refuse('a landline-like 7-digit number', { caller_phone: '9000900' }, 'invalid_phone')
await refuse('an unknown reason', { reason: 'gossip' }, 'invalid_reason')
await refuse('an order number with a space', { order_ref: 'SP 123' }, 'invalid_order')
await refuse('a control character in the notes', { notes: 'a\u0007b' }, 'invalid_notes')
await refuse('a callback with no due time', { outcome: 'callback', callback_due: '' }, 'callback_due_required')
await refuse('a callback on 31 February', { outcome: 'callback', callback_due: '2026-02-31T10:00' }, 'callback_due_required')
const after = Number(await sql("select count(*) from call_logs where caller_phone like '90009%'"))
is(after === before, 'a refused call writes nothing', `${before} -> ${after}`)

// ---- the list
const listed = await admin('call_list')
is(listed.status === 200 && Array.isArray(listed.body?.owed) && Array.isArray(listed.body?.recent), 'the list has owed and recent')
is(listed.body?.owed?.some((c) => c.id === cbId), 'the open callback is in the owed list')
is(listed.body?.recent?.some((c) => c.id === Number(row.id)), 'the saved call is in the recent list')
const again = Number(await sql("select count(*) from call_logs where caller_phone like '90009%'"))
is(again === after, 'reading the list writes nothing')

// ---- marking a callback done
const done = await post('call_done', { id: cbId })
is(done.status === 200 && done.body?.call?.callback_done === true, 'a callback is marked done')
const doneAgain = await post('call_done', { id: cbId })
is(doneAgain.status === 409 && doneAgain.body?.error === 'not_a_callback', 'marking it again is refused (409)', `${doneAgain.status}`)
const notCb = await post('call_done', { id: Number(row.id) })
is(notCb.status === 409 && notCb.body?.error === 'not_a_callback', 'marking an answered call is refused (409)', `${notCb.status}`)
const missing = await post('call_done', { id: 999999999 })
is(missing.status === 404 && missing.body?.error === 'not_found', 'an unknown id is refused (404)', `${missing.status}`)
const notNum = await post('call_done', { id: 'abc' })
is(notNum.status === 400 && notNum.body?.error === 'invalid_id', 'a non-numeric id is refused', `${notNum.status}`)

// ---- transport guards
const getSave = await admin('call_save', { method: 'GET' })
is(getSave.status === 405, 'a GET to call_save is refused (405)', `${getSave.status}`)
// The admin's own guard refuses a request without the header before the route runs (400); what matters is that it is refused and nothing is written.
const noHeader = await post('call_save', base, { admin: false })
is(noHeader.status >= 400 && noHeader.status < 500 && noHeader.body?.error !== undefined, 'a save without the admin header is refused', `${noHeader.status} ${noHeader.body?.error}`)
is(Number(await sql("select count(*) from call_logs where caller_phone like '90009%'")) === after, 'the refused save without the header writes nothing')

await cleanup()
const left = Number(await sql("select count(*) from call_logs where caller_phone like '90009%'"))
is(left === 0, 'the suite leaves no call behind', `${left}`)

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail === 0 ? 0 : 1)
