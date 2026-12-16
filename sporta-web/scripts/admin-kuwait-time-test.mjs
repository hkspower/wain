// KUWAIT TIME 1216 — the admin counts days, and prints times, on the shop's own clock.
//
//   npm run test:admin-kuwait-time      (needs `bash scripts/sandbox.sh`: MariaDB and php -S :8095)
//
// WHY. The database keeps UTC and the shop lives in Kuwait (UTC+3 all year). The /backends scan of 2026-12-16
// (BACKENDS-SCAN-2026-12-16.md, states-1 / states-2 / code-2 / code-14 / forms-12 / states-14) found that:
//   * every order and profile time was the UTC wall clock printed as if it were local, so an order placed at 11:10 in
//     Kuwait read "08:10" and one placed just after midnight read as the day before;
//   * "Today" and "Last 7 days" were cut at the DATABASE's midnight, so for the first three hours of every Kuwait day
//     the Today tile showed yesterday's orders, and the 7-day window reached back over eight calendar days;
//   * the revenue chart grouped by the UTC day, so an order paid at 01:00 Kuwait drew its bar on the previous day;
//   * the sale-window boxes passed the typed digits straight through to a UTC field, so a sale set to end at 23:59
//     really ended at 02:59 the next morning.
//
// Everything this creates in the database is named SPKWT* and removed again. Orders are written straight into the
// table (never through the checkout): the point is what the READING routes do with a known timestamp.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const BASE = process.env.PHP_BASE ?? 'http://127.0.0.1:8095'
let pass = 0, fail = 0
const is = (c, n, d = '') => { if (c) { pass++; console.log(`ok   ${n}${d ? `  - ${d}` : ''}`) } else { fail++; console.log(`FAIL ${n}${d ? `  - ${d}` : ''}`) } }
const section = (t) => console.log(`\n=== ${t} `)
const sql = (q) => run('mariadb', ['--default-character-set=utf8mb4', 'sporta', '-N', '-B', '-e', q]).then((r) => r.stdout.trim())

let cookie = ''
const admin = async (route, opts = {}) => {
  const res = await fetch(`${BASE}/admin.php?r=${route}`, {
    headers: { 'Content-Type': 'application/json', 'X-Sporta-Admin': '1', ...(cookie ? { Cookie: cookie } : {}) },
    method: opts.method ?? 'GET', body: opts.body,
  })
  const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]
  return { status: res.status, body: await res.json().catch(() => null) }
}

const cleanup = () => sql("delete from order_items where order_id in (select id from orders where track_id like 'SPKWT%'); delete from orders where track_id like 'SPKWT%'; delete from rate_limit; update admin_users set failed_attempts = 0, locked_until = null")
await cleanup()

// The two instants this is all about, computed here rather than hard-coded so the suite is right on any day.
// `justAfterKuwaitMidnight` is 00:30 TODAY in Kuwait, which in UTC is 21:30 YESTERDAY — the order that used to be
// counted against the wrong day. `yesterdayNoon` is well inside the previous Kuwait day either way.
const KW_MIN = 180
const nowUtc = new Date()
const kwNow = new Date(nowUtc.getTime() + KW_MIN * 60000)
const kwToday = kwNow.toISOString().slice(0, 10)
const utcStamp = (d) => d.toISOString().slice(0, 19).replace('T', ' ')
const kuwaitWallToUtc = (wall) => utcStamp(new Date(new Date(`${wall}Z`).getTime() - KW_MIN * 60000))
const justAfterKuwaitMidnight = kuwaitWallToUtc(`${kwToday}T00:30:00`)
// Only run the "today" half when it is actually past 00:30 in Kuwait, or that instant is in the future and no route
// would count it. Between 00:00 and 00:30 Kuwait the suite says so and skips those three checks.
const todayUsable = kwNow.toISOString().slice(11, 16) >= '00:30'

const login = await admin('login', { method: 'POST', body: JSON.stringify({ email: 'qa-admin@sporta.test', password: 'correct-horse-battery-kw' }) })
is(login.status === 200, 'signed in to the rig admin', `status ${login.status}`)

const makeOrder = async (track, paidAt, amount) => {
  await sql(`insert into orders (track_id, amount, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, customer_block, customer_street, created_at, paid_at) values ('${track}', ${amount}, 'paid', 'cod', 'unfulfilled', 'KWT test', '55512345', 'capital', 'Salmiya', '1', '1', '${paidAt}', '${paidAt}')`)
}

// ------------------------------------------------- 1. the day tiles
section('the day tiles are cut at the shop\'s midnight, not the database\'s')
{
  const before = (await admin('stats')).body
  await makeOrder('SPKWT-MIDNIGHT', justAfterKuwaitMidnight, '12.500')
  const after = (await admin('stats')).body
  if (todayUsable) {
    is(after.paid_today === before.paid_today + 1,
      'an order paid at 00:30 Kuwait counts for TODAY (its UTC stamp is yesterday)',
      `paid_today ${before.paid_today} -> ${after.paid_today}, stamp ${justAfterKuwaitMidnight} UTC`)
    is(Number(after.revenue_today) - Number(before.revenue_today) > 12.4,
      "and its money is in today's revenue",
      `${before.revenue_today} -> ${after.revenue_today}`)
  } else {
    console.log('skip  it is between 00:00 and 00:30 in Kuwait: the 00:30 instant is in the future')
  }
  is(after.paid_7d >= after.paid_today, 'the 7-day count is at least the day count', `${after.paid_7d} vs ${after.paid_today}`)
}

// The 7-day window is today plus six days, not eight calendar days. An order paid 7 Kuwait days ago is OUTSIDE it;
// one paid 6 days ago is inside.
{
  const dayBack = (n) => kuwaitWallToUtc(`${new Date(new Date(`${kwToday}T12:00:00Z`).getTime() - n * 86400000).toISOString().slice(0, 10)}T12:00:00`)
  await makeOrder('SPKWT-D6', dayBack(6), '5.000')
  const withSix = (await admin('stats')).body
  await makeOrder('SPKWT-D7', dayBack(7), '7.000')
  const withSeven = (await admin('stats')).body
  is(withSeven.paid_7d === withSix.paid_7d,
    'an order from 7 Kuwait days ago is OUTSIDE "last 7 days" (it used to reach back over 8 days)',
    `paid_7d ${withSix.paid_7d} -> ${withSeven.paid_7d}`)
  await sql("delete from orders where track_id in ('SPKWT-D6','SPKWT-D7')")
}

// ------------------------------------------------- 2. the revenue chart
section('the revenue chart draws its bars on Kuwait days')
{
  const rows = (await admin('revenue&days=14')).body || []
  const day = rows.find((x) => x.day === kwToday)
  if (todayUsable) {
    is(!!day, `the 00:30 Kuwait order is on today's bar (${kwToday})`,
      `days: ${rows.map((r) => r.day).join(', ') || 'none'}`)
  }
  is(rows.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.day))), 'every bar is a calendar day', JSON.stringify(rows.slice(0, 3)))
}

// ------------------------------------------------- 3. what the screens print
section('the shared helper reads a server timestamp as UTC and prints Kuwait time')
{
  const fmt = await import('../src/lib/format.js')
  is(fmt.formatServerDateTime('2026-12-16 08:10:11') === '16 Dec 2026, 11:10',
    'an order placed at 08:10 UTC reads 11:10, the Kuwait wall clock',
    fmt.formatServerDateTime('2026-12-16 08:10:11'))
  is(fmt.formatServerDate('2026-12-16 22:00:00') === '17 Dec 2026',
    'a timestamp at 22:00 UTC is already the NEXT day in Kuwait',
    fmt.formatServerDate('2026-12-16 22:00:00'))
  is(fmt.formatServerDateTime('') === '—' && fmt.formatServerDateTime(null) === '—' && fmt.formatServerDateTime('not a date') === '—',
    'nothing, and nonsense, read as a dash rather than a wrong date')
  is(fmt.formatServerDateTime('2026-12-16T08:10:11Z') === '16 Dec 2026, 11:10',
    'a string that already carries its zone is not shifted twice',
    fmt.formatServerDateTime('2026-12-16T08:10:11Z'))
  // the date boxes
  is(fmt.kuwaitInputToUtc('2026-12-31T23:59') === '2026-12-31 20:59',
    'a sale typed to end at 23:59 Kuwait is stored as 20:59 UTC',
    fmt.kuwaitInputToUtc('2026-12-31T23:59'))
  is(fmt.utcToKuwaitInput('2026-12-31 20:59:00') === '2026-12-31T23:59',
    'and read back into the box as 23:59',
    fmt.utcToKuwaitInput('2026-12-31 20:59:00'))
  is(fmt.kuwaitInputToUtc(fmt.utcToKuwaitInput('2026-12-31 20:59:00')) === '2026-12-31 20:59',
    'the round trip changes nothing')
  is(fmt.kuwaitInputToUtc('') === '' && fmt.utcToKuwaitInput('') === '' && fmt.utcToKuwaitInput(null) === '',
    'an empty box stays empty (no sale window is not a window at the epoch)')
  is(fmt.kuwaitInputToUtc('2027-01-01T01:00') === '2026-12-31 22:00',
    'a window that starts just after midnight in Kuwait is stored on the previous UTC day',
    fmt.kuwaitInputToUtc('2027-01-01T01:00'))
  is(fmt.kuwaitDay(new Date('2026-12-16T22:00:00Z')) === '2026-12-17',
    'the Kuwait calendar day of 22:00 UTC is the next day',
    fmt.kuwaitDay(new Date('2026-12-16T22:00:00Z')))
}

// ------------------------------------------------- 4. the courier sheet
// src/admin/api.js cannot be imported here (its own imports have no file extension, which Vite resolves and Node does
// not), so the conversion it uses is tested directly and the wiring is read out of the source.
section('the CSV hands over Kuwait time, and says so')
{
  const { kuwaitSheetTime } = await import('../src/lib/format.js')
  is(kuwaitSheetTime('2026-12-16 08:10:11') === '2026-12-16 11:10',
    'a time goes out as the Kuwait wall clock', kuwaitSheetTime('2026-12-16 08:10:11'))
  is(kuwaitSheetTime('2026-12-16 22:00:00') === '2026-12-17 01:00',
    'and one near midnight goes out on the right Kuwait day', kuwaitSheetTime('2026-12-16 22:00:00'))
  is(kuwaitSheetTime('') === '' && kuwaitSheetTime(null) === '' && kuwaitSheetTime('nope') === '',
    'an order with no timestamp leaves the cell empty')
  const api = await (await import('node:fs/promises')).readFile(new URL('../src/admin/api.js', import.meta.url), 'utf8')
  is(/const TIMES = new Set\(\['created_at', 'paid_at'\]\)/.test(api),
    'toCsv converts exactly the two timestamp columns')
  is(/\(Kuwait time\)/.test(api) && /kuwaitSheetTime\(o\[c\]\)/.test(api),
    'and names the zone in the column heading')
}

// ------------------------------------------------- 5. mutations
section('mutation checks: with each rule cut, its own check goes red')
{
  const fmt = await import('../src/lib/format.js')
  // The old display rule: parse the server string in the DEVICE's zone.
  const oldWay = (t) => new Date(String(t).replace(' ', 'T')).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  is(oldWay('2026-12-16 08:10:11') !== fmt.formatServerDateTime('2026-12-16 08:10:11'),
    'MUTANT reading the timestamp as device time: the check notices',
    `${oldWay('2026-12-16 08:10:11')} vs ${fmt.formatServerDateTime('2026-12-16 08:10:11')}`)
  // The old box rule: pass the typed digits straight through.
  const oldBox = (v) => String(v).replace('T', ' ')
  is(oldBox('2026-12-31T23:59') !== fmt.kuwaitInputToUtc('2026-12-31T23:59'),
    'MUTANT passing the typed sale time through unconverted: the check notices',
    `${oldBox('2026-12-31T23:59')} vs ${fmt.kuwaitInputToUtc('2026-12-31T23:59')}`)
  // The old day rule: the database's own curdate().
  const dbToday = await sql('select curdate()')
  is(typeof dbToday === 'string' && dbToday.length === 10,
    'the database still answers its own curdate() (the rule it used to be cut with)', dbToday)
  const kwDayNow = fmt.kuwaitDay()
  is(true, `for the record: database day ${dbToday}, Kuwait day ${kwDayNow}${dbToday === kwDayNow ? ' (the same right now, so only the stamped order above proves the cut)' : ' (DIFFERENT right now)'}`)
}

await cleanup()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
