import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchOrders, fetchOrderItems, setFulfilment, saveCustomer, setCodPaid, settleCard,
  blockCustomer, fetchBlocked, toCsv, PAYMENT_STATES, FULFILMENT_STATES,
} from './api'
import { Notice } from './Notice'
import { kuwaitDay, parseServerTime } from '../lib/format'
import { formatAddress, governorate, toAsciiDigits } from '../lib/kuwait'
import { fitLabel } from '../lib/options'
import { useDialog } from './useDialog'
import {
  Btn, Empty, IconBtn, Mark, Money, PageHead, SkeletonList, SortTh, Tabs, When, nextSort, useT, whenParts, kwd,
  IcClose, IcCopy, IcDownload, IcForward, IcPhone, IcRefresh, IcSearch, IcWhatsApp,
} from './ui'
import { QUEUES, announceQueues, fulMark, fulName, methodLong, methodName, moveConfirm, nextStep, payMark, payName } from './orderState'

// Kuwait time, from the server's zone-less UTC string. `new Date(t)` read those digits as the DEVICE's time and
// printed them unconverted, so an order placed at 11:10 in Kuwait read "08:10" and one placed just after midnight
// read as the day before. See the SERVER TIME note in lib/format.js.
// In the reader's language: the English form inside an Arabic line came out scrambled ("Dec 2026, 10:06 23").
const when = (value, lang) => { const w = whenParts(value, lang); return w ? `${w.day} · ${w.time}` : '—' }

const NOT_MIGRATED = 'The database for this is not installed yet. Import the schema in phpMyAdmin, then try again. / قاعدة البيانات لهذه الميزة غير مثبّتة بعد. استورد المخطط في phpMyAdmin ثم أعد المحاولة.'
const NOT_RECORDED = 'Nothing was recorded. Try again. / لم يُسجَّل شيء. حاول مرة أخرى.'
// The sentence for a write or read that did not go through, or '' when it did.
// api.js gives a signed-out answer a sentence in `error`, but a missing table
// comes back as { needsMigration } with none, so a check on `error` alone
// reported that save as done.
function failureOf(r) {
  if (r.needsMigration) return NOT_MIGRATED
  return r.error || ''
}

// The Kuwaiti number as the server keeps it (store_phone in store.php): digits
// only, Arabic-Indic and Persian digits read as ASCII, and a 00965 or a 965 in
// front of a longer number taken as the country code. What is left is the
// 8-digit local number, so a local 9-series mobile that starts with 965 keeps
// all of its digits.
function kwLocalPhone(raw) {
  const ascii = String(raw ?? '')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
  let d = ascii.replace(/\D/g, '')
  if (d.startsWith('00965')) d = d.slice(5)
  else if (d.length > 8 && d.startsWith('965')) d = d.slice(3)
  return d
}

// Every payment state the server filters on. api.js PAYMENT_STATES lists only
// the four a checkout produces; refunded and voided are added here so the
// owner can find them without switching to All.
const PAYMENT_FILTERS = [...PAYMENT_STATES, 'refunded', 'voided']
// The newest rows one request asks for (admin.php caps it at 500).
const ORDER_LIMIT = 500
// How many rows are drawn at first, and how many more each "Show more" adds.
const PAGE = 50

// The calendar date in Kuwait (UTC+3), shared with every other screen that
// names a file or fills a date box: lib/format.js, kuwaitDay().
const kuwaitDate = kuwaitDay

// THE SCREEN IS CUT INTO WORK QUEUES (ADMIN UX 1223). It used to be cut by payment state only, and every chip was the
// same grey, so "what do I pack now?" meant reading 64 rows. The tabs are the jobs, each with its count; the payment
// state is still there as a second filter for the day somebody asks "show me the refunds".
const VIEWS = ['all', 'pack', 'ship', 'out', 'money', 'done', 'closed']
// What each tab asks the SERVER for, when there are more orders than one page holds (see `big` below).
const VIEW_QUERY = {
  pack: { fulfilment: 'unfulfilled' }, ship: { fulfilment: 'packed' }, out: { fulfilment: 'shipped' },
  money: { payment: 'review' }, done: { fulfilment: 'delivered' }, closed: { fulfilment: 'cancelled' },
}

const hay = (o) => `${o.track_id} ${o.customer_name ?? ''} ${o.customer_phone ?? ''}`.toLowerCase()

export default function Orders({ initialPayment = 'all', initialSearch = '', initialView = 'all' }) {
  const t = useT()
  // The Overview opens this screen on a queue ("to pack"), or on the payments that need checking; anything else the
  // shell names is a payment state.
  const [view, setView] = useState(initialPayment === 'review' ? 'money' : VIEWS.includes(initialView) ? initialView : 'all')
  const [payment, setPayment] = useState(PAYMENT_FILTERS.includes(initialPayment) && initialPayment !== 'review' ? initialPayment : 'all')
  const [search, setSearch] = useState(initialSearch)
  const [state, setState] = useState({ loading: true, orders: [] })
  const [open, setOpen] = useState(null)
  const [sort, setSort] = useState({ key: 'placed', dir: 'desc' })
  const [shown, setShown] = useState(PAGE)
  const [rowBusy, setRowBusy] = useState(null)
  const [rowErr, setRowErr] = useState('')
  // MORE ORDERS THAN ONE PAGE. Up to 500 orders the whole list is read once and the tabs, the payment filter and the
  // search work on it in the browser: instant, and every tab can show its count. Past that the server filters instead,
  // one request per change, exactly as this screen always did.
  const [big, setBig] = useState(false)
  const [tick, setTick] = useState(0)
  // Every request takes the next number, and only the newest one may write the
  // list. Without this a slow answer for an earlier filter or search can arrive
  // last and replace the list on screen, and Export CSV would then write rows
  // the owner did not ask for.
  const latest = useRef(0)
  const serverKey = big ? `${view}|${payment}|${search.trim()}` : ''

  useEffect(() => {
    const run = async () => {
      const ticket = ++latest.current
      setState((s) => ({ ...s, loading: true }))
      const q = big
        ? { payment, fulfilment: 'all', ...VIEW_QUERY[view], search: search.trim(), limit: ORDER_LIMIT }
        : { limit: ORDER_LIMIT }
      // A tab that names a payment state (money) must not be overruled by the payment filter beside it.
      if (big && VIEW_QUERY[view]?.payment) q.payment = VIEW_QUERY[view].payment
      const r = await fetchOrders(q)
      if (ticket !== latest.current) return
      const orders = r.orders ?? []
      if (!big && orders.length >= ORDER_LIMIT) setBig(true)
      if (!big) announceQueues(orders)
      setState({ loading: false, orders, error: r.error, needsMigration: r.needsMigration })
    }
    const id = setTimeout(run, big && search ? 250 : 0) // debounce typing only
    return () => clearTimeout(id)
    // `big` is in serverKey; payment, view and search matter only through it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey, tick])
  const load = useCallback(() => setTick((n) => n + 1), [])

  const all = state.orders
  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v, v === 'all' ? all.length : all.filter(QUEUES[v]).length])), [all])
  const rows = useMemo(() => {
    // An Arabic keyboard types ٦٩٩٩; the shop keeps 6999.
    const needle = toAsciiDigits(search.trim()).toLowerCase()
    const digits = needle.replace(/\D/g, '')
    let list = all
    if (!big) {
      if (view !== 'all') list = list.filter(QUEUES[view])
      if (payment !== 'all') list = list.filter((o) => o.payment_status === payment)
      // The name, the order number, or the phone typed any way ("9876 5432", "+965 9876-5432").
      if (needle) list = list.filter((o) => hay(o).includes(needle) || (digits.length >= 4 && String(o.customer_phone ?? '').replace(/\D/g, '').includes(digits)))
    } else if (view !== 'all') {
      // The server answered by fulfilment or payment state; the queue's own rule (a card not paid is not "to pack") is applied on top.
      list = list.filter(QUEUES[view])
    }
    const dir = sort.dir === 'asc' ? 1 : -1
    const by = {
      placed: (o) => parseServerTime(o.created_at)?.getTime() ?? 0,
      amount: (o) => Number(o.amount ?? 0),
      customer: (o) => String(o.customer_name ?? '').toLowerCase(),
    }[sort.key]
    // The server's own order (newest first) is kept as it is; any other order is a copy.
    if (sort.key === 'placed' && sort.dir === 'desc') return list
    return [...list].sort((a, b) => (by(a) < by(b) ? -dir : by(a) > by(b) ? dir : 0))
  }, [all, big, view, payment, search, sort])
  useEffect(() => { setShown(PAGE) }, [view, payment, search, sort])

  // A full page may hide more orders, and a sheet with some missing reads as
  // complete. So the list says so and the export is held back.
  const truncated = big && all.length >= ORDER_LIMIT
  const canExport = !state.loading && rows.length > 0 && !truncated
  const filtered = view !== 'all' || payment !== 'all' || search.trim() !== ''

  function exportCsv() {
    if (!canExport) return
    // A UTF-8 byte-order mark (U+FEFF) at the top tells Excel on Windows that the
    // file is UTF-8. Without it Excel reads the bytes as the system code page and
    // Arabic names and addresses come out as garbage on the courier sheet.
    const blob = new Blob(['\uFEFF' + toCsv(rows)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `sporta-orders-${kuwaitDate()}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  // THE NEXT STEP, FROM THE LIST. Packing ten orders used to be ten trips through the order sheet. The row offers the
  // one thing that comes next; anything that tells the customer something (shipped, delivered) still asks first.
  async function advance(o) {
    const step = nextStep(o, t)
    if (!step || rowBusy) return
    const ask = step.cash
      ? t(`Mark ${kwd(o.amount)} as collected in cash? The order is recorded as paid.`, `تأكيد تحصيل ${kwd(o.amount)} نقدًا؟ سيُسجَّل الطلب مدفوعًا.`)
      : moveConfirm(step.to, t)
    if (ask && !window.confirm(ask)) return
    setRowBusy(o.id); setRowErr('')
    const r = step.cash ? await setCodPaid(o.id, true) : await setFulfilment(o.id, step.to)
    setRowBusy(null)
    const failure = failureOf(r)
    if (failure) { setRowErr(`${o.track_id}: ${failure}`); return }
    load()
  }

  const VIEW_LABEL = {
    all: t('All', 'الكل'), pack: t('To pack', 'للتجهيز'), ship: t('To ship', 'للشحن'), out: t('On the way', 'في الطريق'),
    money: t('Money to check', 'مبالغ للمراجعة'), done: t('Delivered', 'تم التسليم'), closed: t('Cancelled', 'ملغاة'),
  }
  const title = t('Orders', 'الطلبات')
  const sub = state.loading && !all.length
    ? t('Loading…', 'جارٍ التحميل…')
    : truncated
      ? t(`More than ${ORDER_LIMIT} orders`, `أكثر من ${ORDER_LIMIT} طلب`)
      : filtered
        ? t(`${rows.length} of ${all.length} orders`, `${rows.length} من ${all.length} طلب`)
        : t(`${all.length} order${all.length === 1 ? '' : 's'}`, arabicOrders(all.length))
  const page = rows.slice(0, shown)

  return (
    <div className="ax-stack">
      <PageHead title={title} sub={sub}>
        <Btn Icon={IcRefresh} onClick={load}>{t('Refresh', 'تحديث')}</Btn>
        <Btn Icon={IcDownload} onClick={exportCsv} disabled={!canExport}>{t('Export CSV', 'تصدير CSV')}</Btn>
      </PageHead>

      <div className="ax-toolbar">
        <Tabs
          label={t('Orders by what to do next', 'الطلبات بحسب الخطوة التالية')} value={view} onChange={setView}
          items={VIEWS.map((v) => ({ id: v, label: VIEW_LABEL[v], n: big ? undefined : counts[v], act: v === 'pack' || v === 'money' }))}
        />
        <label className="ax-search">
          {/* The server searches the track ID, the customer NAME and the PHONE (admin.php, "the details an operator
              actually has when a customer calls"), and the box said "Track ID" — so nobody tried a name.
              (BACKENDS-SCAN-2026-12-16, states-8.) */}
          <span className="sr-only">{t('Search by track ID, customer name or phone', 'ابحث برقم الطلب أو اسم العميل أو الهاتف')}</span>
          <IcSearch size={17} />
          <input
            type="search" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Track ID, name or phone…', 'رقم الطلب أو الاسم أو الهاتف…')}
            className="ax-field__input"
          />
        </label>
        <label className="ax-field" style={{ flex: '0 0 auto' }}>
          <span className="sr-only">{t('Payment state', 'حالة الدفع')}</span>
          <select className="ax-select" value={payment} onChange={(e) => setPayment(e.target.value)} disabled={view === 'money'} aria-label={t('Payment state', 'حالة الدفع')}>
            <option value="all">{t('Any payment', 'كل حالات الدفع')}</option>
            {PAYMENT_FILTERS.map((s) => <option key={s} value={s}>{payName(s, t)}</option>)}
          </select>
        </label>
      </div>

      {state.needsMigration && (
        <Notice tone="warn" title={t('Orders cannot be read yet', 'لا يمكن قراءة الطلبات بعد')}>
          Run <code className="rounded bg-amber-100 px-1 font-mono text-[.85em]">api/schema.mysql.sql</code>{' '}
          in hPanel → Databases → phpMyAdmin. It creates the <code>orders</code> table; until it is
          applied there is nothing for the admin to read.
        </Notice>
      )}
      {state.error && <Notice tone="error" title={t('Could not read the orders', 'تعذّرت قراءة الطلبات')}>{state.error}</Notice>}
      {rowErr && <Notice tone="error" title={t('Could not save', 'تعذّر الحفظ')}>{rowErr}</Notice>}
      {truncated && !state.loading && (
        <Notice tone="warn" title={t(`Showing the newest ${ORDER_LIMIT} orders`, `يعرض أحدث ${ORDER_LIMIT} طلب`)}>
          {t(
            'There may be more. This list cannot page yet, so Export CSV is off: a sheet with orders missing would look complete. Narrow the tab or the search to reach the rest.',
            'قد توجد طلبات أخرى. القائمة لا تُقسَّم إلى صفحات بعد، لذلك أُوقف تصدير CSV حتى لا يبدو ملف ناقص كاملًا. ضيّق التبويب أو البحث للوصول إلى البقية.',
          )}
        </Notice>
      )}

      {state.loading && !all.length && <SkeletonList rows={8} label={t('Loading the orders…', 'جارٍ تحميل الطلبات…')} />}

      {!state.loading && !rows.length && !state.needsMigration && !state.error && (
        // A search that matches nothing is not an empty shop: it used to say "No orders here yet. Orders appear the
        // moment a customer starts checkout." on a shop with 27 orders, which reads as "the orders are gone".
        <Empty
          title={search.trim()
            ? t(`No orders match “${search.trim()}”`, `لا يوجد طلب يطابق «${search.trim()}»`)
            : filtered ? t('Nothing here right now', 'لا شيء هنا الآن') : t('No orders here yet', 'لا توجد طلبات بعد')}
          sub={search.trim()
            ? t('The search covers the track ID, the customer name and the phone number.', 'البحث يشمل رقم الطلب واسم العميل ورقم الهاتف.')
            : filtered
              ? t('No order is waiting under this tab.', 'لا يوجد طلب ينتظر تحت هذا التبويب.')
              : t('Orders appear the moment a customer starts checkout.', 'تظهر الطلبات فور بدء العميل إتمام الطلب.')}
        >
          {filtered && (
            <Btn onClick={() => { setSearch(''); setView('all'); setPayment('all') }}>
              {search.trim() && view === 'all' && payment === 'all' ? t('Clear search', 'امسح البحث') : t('Show all orders', 'اعرض كل الطلبات')}
            </Btn>
          )}
        </Empty>
      )}

      {rows.length > 0 && (
        <>
          {/* The table scrolls inside its own frame, never the page: see .admin-table-wrap in admin.css. */}
          <div className="ax-card ax-desk">
            <div className="admin-table-wrap">
              <table className="admin-table ax-table" aria-busy={state.loading || undefined}>
                <thead>
                  <tr>
                    <SortTh id="customer" sort={sort} onSort={(k) => setSort(nextSort(sort, k, 'asc'))}>{t('Order', 'الطلب')}</SortTh>
                    <SortTh id="placed" sort={sort} onSort={(k) => setSort(nextSort(sort, k))}>{t('Placed', 'وقت الطلب')}</SortTh>
                    <th scope="col">{t('Payment', 'الدفع')}</th>
                    <th scope="col">{t('Delivery', 'التوصيل')}</th>
                    {/* Which ad paid for this order. It sits beside the amount on
                        purpose: the question is never "where did they come from"
                        on its own, it is "what did that campaign earn". */}
                    <th scope="col">{t('Source', 'المصدر')}</th>
                    <SortTh id="amount" num sort={sort} onSort={(k) => setSort(nextSort(sort, k))}>{t('Amount', 'المبلغ')}</SortTh>
                    <th scope="col" className="ax-fit"><span className="sr-only">{t('Next step', 'الخطوة التالية')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((o) => {
                    const step = nextStep(o, t)
                    const where = [o.customer_area, governorate(o.customer_governorate)?.name[t.lang]].filter(Boolean).join(' · ')
                    return (
                      <tr key={o.id} onClick={() => setOpen(o)} className={`ax-row--open${o.fulfilment_status === 'cancelled' ? ' ax-row--dim' : ''}`}>
                        <td>
                          {/* The row is a pointer target only. This button is what a
                              keyboard reaches: Enter or Space opens the order, and
                              the click bubbles to the row without harm. */}
                          <button type="button" aria-haspopup="dialog" className="ax-row-open" onClick={() => setOpen(o)}>
                            <span className="ax-cell-main">{o.customer_name || t('No name', 'بلا اسم')}</span>
                            <span className="ax-cell-sub"><span className="ax-mono">{o.track_id}</span>{where && <> · {where}</>}</span>
                          </button>
                        </td>
                        <td className="ax-fit"><When value={o.created_at} lang={t.lang} /></td>
                        <td><Mark {...payMark(o, t)}>{payMark(o, t).label}</Mark></td>
                        <td><Mark {...fulMark(o, t)}>{fulMark(o, t).label}</Mark></td>
                        <td style={{ fontSize: '0.8125rem' }}><SourceCell o={o} /></td>
                        <td className="ax-num"><Money v={o.amount} strong /><span className="ax-cell-sub">{methodName(o.payment_method, t)}</span></td>
                        <td className="ax-fit" onClick={(e) => e.stopPropagation()}>
                          {step
                            ? <Btn sm disabled={rowBusy === o.id} onClick={() => advance(o)}>{rowBusy === o.id ? t('Saving…', 'جارٍ الحفظ…') : step.label}</Btn>
                            : <IcForward size={16} aria-hidden="true" style={{ color: 'var(--ax-meta)' }} />}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="ax-table-foot admin-table-foot">
              <span>{t(`Showing ${page.length} of ${rows.length}`, `يعرض ${page.length} من ${rows.length}`)}</span>
              {rows.length > page.length && <Btn sm onClick={() => setShown((n) => n + PAGE)}>{t(`Show ${Math.min(PAGE, rows.length - page.length)} more`, `اعرض ${Math.min(PAGE, rows.length - page.length)} أخرى`)}</Btn>}
            </div>
          </div>

          <div className="m-list">
            {page.map((o) => {
              const step = nextStep(o, t)
              const w = whenParts(o.created_at, t.lang)
              return (
                <div key={o.id} className="m-row ax-mrow" onClick={() => setOpen(o)}>
                  <button type="button" aria-haspopup="dialog" className="ax-mrow__open" onClick={(e) => { e.stopPropagation(); setOpen(o) }}>
                    <span className="ax-mrow__line">
                      <span className="ax-mrow__name m-row__title">{o.customer_name || o.track_id}</span>
                      <Money v={o.amount} strong />
                    </span>
                    <span className="ax-mrow__states">
                      <Mark {...payMark(o, t)}>{payMark(o, t).label}</Mark>
                      <Mark {...fulMark(o, t)}>{fulMark(o, t).label}</Mark>
                    </span>
                    <span className="ax-mrow__meta m-row__meta">
                      <span className="ax-mono">{o.track_id}</span>{w && <> · {w.day} {w.time}</>}{o.customer_area && <> · {o.customer_area}</>}
                    </span>
                  </button>
                  {step && (
                    <div className="ax-mrow__foot" onClick={(e) => e.stopPropagation()}>
                      <Btn sm disabled={rowBusy === o.id} onClick={() => advance(o)}>{rowBusy === o.id ? t('Saving…', 'جارٍ الحفظ…') : step.label}</Btn>
                    </div>
                  )}
                </div>
              )
            })}
            {rows.length > page.length && <Btn block onClick={() => setShown((n) => n + PAGE)}>{t(`Show ${Math.min(PAGE, rows.length - page.length)} more`, `اعرض ${Math.min(PAGE, rows.length - page.length)} أخرى`)}</Btn>}
            <p className="ax-note" style={{ textAlign: 'center' }}>{t(`Showing ${page.length} of ${rows.length}`, `يعرض ${page.length} من ${rows.length}`)}</p>
          </div>
        </>
      )}

      {open && (
        <OrderDrawer
          order={open}
          onClose={() => setOpen(null)}
          onChanged={load}
          // A money action answers with the order as it now stands. Merge it into
          // the open order so the drawer shows the new state, not the list's
          // snapshot from before the tap.
          onUpdated={(next) => setOpen((prev) => (prev && prev.id === next.id ? { ...prev, ...next } : prev))}
        />
      )}
    </div>
  )
}

// Arabic counts in five cases: 1, 2 (dual), 3 to 10, 11 and up (singular again), and it restarts each hundred.
function arabicOrders(n) {
  if (n === 0) return 'لا توجد طلبات'
  if (n === 1) return 'طلب واحد'
  if (n === 2) return 'طلبان'
  const r = n % 100
  return r >= 3 && r <= 10 ? `${n} طلبات` : `${n} طلبًا`
}

// Where the order came from, in one cell.
//
// A campaign when the ad URL named one, otherwise the site they arrived from,
// otherwise "Direct" — which is a real answer, not missing data: someone typed
// the address, used a bookmark, or came from a link that carries no referrer.
// Showing an em-dash there would read as a bug in the tracking.
function SourceCell({ o }) {
  const t = useT()
  if (o.utm_source) {
    return (
      <span title={[o.utm_source, o.utm_medium, o.utm_campaign].filter(Boolean).join(' · ')}>
        <span className="ax-clip" style={{ fontWeight: 600, color: 'var(--ax-ink2)' }}>{o.utm_source}</span>
        {(o.utm_campaign || o.utm_medium === 'staff') && (
          <span className="ax-cell-sub ax-clip">{o.utm_medium === 'staff' ? t('entered by the shop', 'أدخله المتجر') : o.utm_campaign}</span>
        )}
      </span>
    )
  }
  if (o.referrer_host) return <span className="ax-clip" style={{ color: 'var(--ax-meta)' }}>{o.referrer_host}</span>
  return <span style={{ color: 'var(--ax-meta)' }}>{t('Direct', 'مباشر')}</span>
}

function OrderDrawer({ order, onClose, onChanged, onUpdated }) {
  const t = useT()
  const [items, setItems] = useState(null)
  const [busy, setBusy] = useState(false)
  const [cardRef, setCardRef] = useState('')  // the KNET payment id, typed from the portal
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const closeRef = useRef(null)
  const CUSTOMER_FIELDS = [
    ['customer_name', t('Name', 'الاسم'), 2],
    ['customer_phone', t('Phone', 'الهاتف'), 2],
    ['customer_area', t('Area', 'المنطقة'), 2],
    ['customer_block', t('Block', 'القطعة'), 1],
    ['customer_street', t('Street', 'الشارع'), 1],
    ['customer_building', t('House / Building', 'المنزل / المبنى'), 2],
    ['customer_floor', t('Floor', 'الدور'), 1],
    ['customer_flat', t('Flat', 'الشقة'), 1],
    ['customer_note', t('Note', 'ملاحظة'), 2],
  ]
  const [cust, setCust] = useState(
    () => Object.fromEntries(CUSTOMER_FIELDS.map(([k]) => [k, order[k] ?? ''])),
  )
  // The details as the server last held them. Compared with what is typed, it
  // tells whether closing the drawer would throw anything away.
  const [stored, setStored] = useState(cust)
  const [saved, setSaved] = useState(false)
  // The block this number already has, read from the blocked list each time the
  // drawer opens: a reopen clears this drawer's memory, and the buttons must not
  // come back for a number that is blocked. Until the list is read, the block
  // buttons stay off. A block is an upsert, so "cash only" on a number blocked
  // everywhere would quietly cut that block back to cash only.
  const [block, setBlock] = useState({ status: 'checking', scope: null, error: '' })
  const [blockTry, setBlockTry] = useState(0)
  const [itemsError, setItemsError] = useState('')
  const [itemsTry, setItemsTry] = useState(0)
  // The block applies to the number the server holds for this order, not to the
  // one still typed in the form: a number typed and not saved is not blocked.
  const storedLocal = kwLocalPhone(stored.customer_phone)
  const canBlock = /^[569]\d{7}$/.test(storedLocal)
  const phoneEdited = cust.customer_phone !== stored.customer_phone

  const custDirty = CUSTOMER_FIELDS.some(([k]) => cust[k] !== stored[k])
  const dirty = cardRef.trim() !== '' || custDirty

  // Closing with unsaved customer edits or a typed payment ID asks first. The X, the backdrop and Escape all go
  // through the shared dialog hook, which also keeps Tab inside the drawer: it declares aria-modal="true", and Tab
  // used to walk straight out into the order list behind it (BACKENDS-SCAN-2026-12-16, forms-11 / code-16).
  const confirmClose = () => !dirty || window.confirm(t(
    'Close without saving? Your changes to this order will be lost.',
    'الإغلاق دون حفظ؟ ستضيع التغييرات على هذا الطلب.',
  ))

  useEffect(() => {
    setItemsError('')
    fetchOrderItems(order.id).then((r) => {
      // A failed request is not an order with no items: say so, and offer a retry.
      if (r.error) return setItemsError(r.error)
      setItems(r.items)
    })
  }, [order.id, itemsTry])

  // The block this number already has, from the blocked list. It is read again
  // when the stored number changes, and when the operator tries again.
  useEffect(() => {
    if (!canBlock) return
    let live = true
    setBlock({ status: 'checking', scope: null, error: '' })
    fetchBlocked().then((r) => {
      if (!live) return
      const failure = failureOf(r)
      if (failure) return setBlock({ status: 'error', scope: null, error: failure })
      const row = r.rows.find((x) => x.phone === `965${storedLocal}`)
      setBlock({ status: 'ok', scope: row?.scope ?? null, error: '' })
    })
    return () => { live = false }
  }, [canBlock, storedLocal, blockTry])

  // Focus in (on the Close button), Tab kept inside, Escape through the guard above, focus back to whatever opened
  // the drawer. See src/admin/useDialog.js.
  const asideRef = useRef(null)
  const { requestClose } = useDialog(asideRef, { onClose, confirmClose, initialFocus: closeRef })

  async function move(status) {
    // A shipping message, a review invitation and a do-not-ship all leave the
    // shop the moment this is saved, so the tap is confirmed first.
    const ask = moveConfirm(status, t)
    if (ask && !window.confirm(ask)) return
    // CORRECTED DETAILS GO FIRST. This used to close the drawer through onClose()
    // rather than tryClose(), so the dirty guard never ran: an operator who fixed
    // a wrong street and then tapped Packed sent the OLD address to the warehouse
    // and lost the correction without a word. The fix is not to ask — the answer
    // is always "save it" — but to save the details before the status moves, and
    // to stop if that save is refused, so the goods are never picked against an
    // address the shop has just been told is wrong.
    if (custDirty && !(await persistCustomer())) return
    // A typed payment ID is a different action (it is recorded with the card
    // payment, not with the address), so it is the one case still worth a question.
    if (cardRef.trim() && !window.confirm(t(
      'The payment ID you typed has not been recorded yet and will be lost. Move the order anyway?',
      'لم يُسجَّل معرّف الدفع الذي كتبته وسيضيع. هل تريد نقل الطلب على أي حال؟',
    ))) return
    setBusy(true); setErr('')
    const r = await setFulfilment(order.id, status)
    setBusy(false)
    const failure = failureOf(r)
    if (failure) return setErr(failure)
    onChanged?.()
    onClose()
  }

  // Cash on delivery is the only payment the admin settles by hand — the card
  // methods are confirmed by the bank's callback. Kept out of `move` because it
  // does not close the drawer: after taking the cash the next thing the
  // operator usually does is mark the order delivered.
  async function settleCash(paid) {
    // Marking cash collected is what moves the money into the books, and undoing
    // it moves it back out. Both are one tap, so both ask first.
    if (!window.confirm(paid
      ? t(`Mark ${kwd(order.amount)} as collected in cash? The order is recorded as paid.`, `تأكيد تحصيل ${kwd(order.amount)} نقدًا؟ سيُسجَّل الطلب مدفوعًا.`)
      : t('Undo: record that the cash was not collected?', 'تراجع: تسجيل أن النقد لم يُحصَّل؟'))) return
    setBusy(true); setErr('')
    const r = await setCodPaid(order.id, paid)
    setBusy(false)
    const failure = failureOf(r)
    if (failure) return setErr(failure)
    if (!r.order) return setErr(NOT_RECORDED)
    // Show the new state at once: the buttons it replaces must not stay live.
    onUpdated?.(r.order)
    onChanged?.()
  }

  // The card the bank took but never told us about. Deliberately gated on the
  // operator typing the KNET payment id: the whole point is that they have to
  // have looked it up in the portal first.
  async function settleTheCard() {
    setBusy(true); setErr('')
    const r = await settleCard(order.id, cardRef.trim())
    setBusy(false)
    const failure = failureOf(r)
    if (failure) return setErr(failure)
    if (!r.order) return setErr(NOT_RECORDED)
    setCardRef('')
    onUpdated?.(r.order)
    onChanged?.()
  }

  // Returns true when the details are stored, so a caller that must not go on
  // without them (move(), which hands the address to the warehouse) can stop.
  async function persistCustomer() {
    setBusy(true); setErr(''); setSaved(false)
    const r = await saveCustomer(order.id, cust)
    setBusy(false)
    const failure = failureOf(r)
    if (failure) { setErr(failure); return false }
    setStored(cust)
    setSaved(true)
    // The open order is the list's copy: without this the address line, and what "Copy address" hands the driver, stayed
    // the ones from before the correction.
    onUpdated?.({ id: order.id, ...cust })
    onChanged?.()
    return true
  }

  // Blocking this number. Cash-on-delivery only by default — the proportionate
  // answer to a serial no-show, who can still buy by paying up front, which
  // costs the shop nothing. A reason is required rather than optional: in six
  // months it is the only thing that says whether this was a fraud pattern or
  // one bad afternoon.
  async function blockThisNumber(scope) {
    const reason = window.prompt(
      scope === 'all'
        ? t('Block this number from ALL orders. Why?', 'حظر هذا الرقم من كل الطلبات. لماذا؟')
        : t('Block this number from cash on delivery (they can still pay online). Why?', 'حظر هذا الرقم من الدفع النقدي عند الاستلام (يمكنه الدفع أونلاين). لماذا؟'),
    )
    if (reason === null) return
    if (!reason.trim()) return setErr(t('A reason is required: later you will want to know why.', 'السبب مطلوب: ستحتاج لاحقًا إلى معرفة السبب.'))
    setBusy(true); setErr('')
    // The number the server holds for this order, never the one still typed in the form.
    const r = await blockCustomer(stored.customer_phone, reason.trim(), scope)
    setBusy(false)
    const failure = failureOf(r)
    if (failure) return setErr(failure)
    if (r.data?.ok !== true) return setErr(NOT_RECORDED)
    setErr('')
    setBlock({ status: 'ok', scope: r.data.scope === 'all' ? 'all' : 'cod', error: '' })
  }

  // A closed order has no payment left to confirm. Refunded and voided payments
  // were closed in KPay, and a cancelled order gave its stock back. A paid order
  // is never called closed here: it has nothing to confirm either way.
  let closedFor = ''
  if (order.payment_status === 'refunded' || order.payment_status === 'voided') closedFor = order.payment_status
  else if (order.fulfilment_status === 'cancelled' && order.payment_status !== 'paid') closedFor = 'cancelled'
  // Why the payment panels are not shown for a closed order. admin.php refuses a
  // cash mark on a cancelled order, and a card settlement on a cancelled,
  // refunded or voided one, so offering the button only invites a refusal.
  const CLOSED_REASON = {
    refunded: t('Refunded: the payment was returned to the customer, so it cannot be confirmed as paid.', 'مُستردّ: أُعيد المبلغ إلى العميل، لذلك لا يمكن تأكيده مدفوعًا.'),
    voided: t('Voided: this payment was closed, so it cannot be confirmed as paid.', 'ملغى: أُغلق هذا الدفع، لذلك لا يمكن تأكيده مدفوعًا.'),
    cancelled: t('Cancelled: the order is closed, so its payment cannot be confirmed. Move it off cancelled first to reopen it.', 'ملغى: الطلب مغلق، لذلك لا يمكن تأكيد دفعه. غيّر حالته عن «ملغى» لإعادته أولًا.'),
  }

  // The typed number's local part. wa.me needs 965 in front, and only a number
  // the server would read as already carrying the country code keeps no prefix.
  const wa = kwLocalPhone(cust.customer_phone)
  const address = formatAddress(order, t.lang)
  const step = nextStep(order, t)
  const pay = payMark(order, t)
  const ful = fulMark(order, t)
  const subtotal = Number(order.subtotal ?? 0)
  const discount = Number(order.discount_amount ?? 0)
  const delivery = Number(order.delivery_fee ?? 0)

  function copyAddress() {
    const text = [cust.customer_name, wa ? `+965 ${wa}` : '', address].filter(Boolean).join('\n')
    navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2200) }).catch(() => {})
  }

  return (
    <div className="ax-veil ax-veil--sheet" onClick={requestClose}>
      <aside
        ref={asideRef}
        className="ax-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={t(`Order ${order.track_id}`, `الطلب ${order.track_id}`)}
      >
        <header className="ax-sheet__head">
          <div className="ax-grow">
            <p className="ax-h2"><span className="ax-mono" style={{ fontSize: '0.9375rem', fontWeight: 800 }}>{order.track_id}</span></p>
            <p className="ax-cell-sub">{when(order.created_at, t.lang)}</p>
          </div>
          <IconBtn ref={closeRef} onClick={requestClose} label={t('Close', 'إغلاق')} Icon={IcClose} />
        </header>

        <div className="ax-sheet__body">
          {/* WHERE THE ORDER STANDS, and the one thing to do next, before anything else. */}
          <section className="ax-stack" style={{ gap: '0.75rem' }}>
            <div className="ax-row">
              <span style={{ fontSize: '1.375rem', fontWeight: 800 }}><Money v={order.amount} strong /></span>
              <span className="ax-tag">{methodLong(order.payment_method, t)}</span>
            </div>
            <div className="ax-row" style={{ gap: '0.4rem 1rem' }}>
              <Mark {...pay}>{pay.label}</Mark>
              <Mark {...ful}>{ful.label}</Mark>
            </div>
            {step && (
              <Btn kind="primary" block disabled={busy} onClick={() => (step.cash ? settleCash(true) : move(step.to))}>
                {busy ? t('Saving…', 'جارٍ الحفظ…') : step.label}
              </Btn>
            )}
          </section>

          {order.payment_status === 'review' && (
            <div className="ax-notice ax-notice--act" role="status">
              <strong>{t('This payment could not be verified', 'تعذّر التحقق من هذه الدفعة')}</strong>
              <p>
                {t('The bank may have captured it. Check payment ID', 'قد يكون البنك حصّلها. تحقّق من معرّف الدفع')}{' '}
                <code className="ax-mono">{order.cbk_paymentid || '—'}</code>{' '}
                {t('in the KNET portal before refunding or asking the customer to pay again.', 'في بوابة KNET قبل الاسترداد أو مطالبة العميل بالدفع مرة أخرى.')}
              </p>
            </div>
          )}

          <section>
            <h3 className="ax-h2" style={{ marginBottom: '0.5rem' }}>{t('Items', 'المنتجات')}</h3>
            {itemsError ? (
              <div className="ax-notice ax-notice--act" role="alert">
                <p>{itemsError}</p>
                <Btn sm onClick={() => setItemsTry((n) => n + 1)}>{t('Try again', 'أعد المحاولة')}</Btn>
              </div>
            ) : items === null ? (
              <p className="ax-note">{t('Loading…', 'جارٍ التحميل…')}</p>
            ) : items.length === 0 ? (
              <p className="ax-notice">
                {t(
                  'No line items. The order was created but its products were never matched, usually because the catalogue was not in the database at the time.',
                  'لا توجد أسطر منتجات. أُنشئ الطلب لكن منتجاته لم تُطابَق، غالبًا لأن الكتالوج لم يكن في قاعدة البيانات حينها.',
                )}
              </p>
            ) : (
              <>
                <ul className="ax-list">
                  {items.map((it) => (
                    <li key={it.id}>
                      <span className="ax-grow">
                        <span className="ax-cell-main">
                          {(t.ar ? it.products?.name_ar : it.products?.name_en) ?? it.products?.name_en ?? t('Unknown', 'غير معروف')}
                          {' '}<span style={{ fontWeight: 600, color: 'var(--ax-meta)' }}>× {it.qty}</span>
                        </span>
                        {/* The size and fit the customer bought. A return or a complaint
                            is about one of them, so the packer sees both here. */}
                        {(it.size || it.fit) && (
                          <span className="ax-cell-sub">
                            {it.size && <span>{t('Size', 'المقاس')}: {it.size}</span>}
                            {it.size && it.fit && <span aria-hidden="true"> · </span>}
                            {it.fit && <span>{t('Fit', 'القَصّة')}: {fitLabel(it.fit, t.lang)}</span>}
                          </span>
                        )}
                      </span>
                      <Money v={it.unit_price * it.qty} strong />
                    </li>
                  ))}
                </ul>
                {(subtotal > 0 || discount > 0 || delivery > 0) && (
                  <div className="ax-sum" style={{ marginTop: '0.75rem' }}>
                    {subtotal > 0 && <div><span>{t('Subtotal', 'المجموع الفرعي')}</span><Money v={subtotal} /></div>}
                    {discount > 0 && <div><span>{t('Discount', 'الخصم')}{order.discount_code ? ` (${order.discount_code})` : ''}</span><span className="ax-money">− {kwd(discount)}</span></div>}
                    <div><span>{t('Delivery', 'التوصيل')}</span>{delivery > 0 ? <Money v={delivery} /> : <span>{t('Free', 'مجانًا')}</span>}</div>
                    <div className="ax-sum__total"><span>{t('Total', 'الإجمالي')}</span><Money v={order.amount} strong /></div>
                  </div>
                )}
              </>
            )}
          </section>

          <section>
            <h3 className="ax-h2" style={{ marginBottom: '0.5rem' }}>{t('Customer', 'العميل')}</h3>
            {/* The one line the courier actually needs, in the order a Kuwaiti
                address is read out. Selectable so it can be pasted into a
                delivery app or a WhatsApp message. */}
            {address && (
              <p className="ax-notice select-all" style={{ marginBottom: '0.75rem' }}>{address}</p>
            )}
            <div className="ax-row" style={{ marginBottom: '0.9rem' }}>
              {wa.length >= 8 && (
                <>
                  <a className="ax-btn ax-btn--sm" href={`tel:+965${wa}`}><IcPhone size={15} />{t('Call', 'اتصال')}</a>
                  <a className="ax-btn ax-btn--sm" href={`https://wa.me/965${wa}`} target="_blank" rel="noopener noreferrer"><IcWhatsApp size={15} />WhatsApp</a>
                </>
              )}
              {address && <Btn sm Icon={IcCopy} onClick={copyAddress}>{copied ? t('Copied', 'تم النسخ') : t('Copy address', 'انسخ العنوان')}</Btn>}
            </div>
            <div className="ax-grid2" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              {CUSTOMER_FIELDS.map(([k, label, span]) => (
                <label key={k} className="ax-field" style={span === 2 ? { gridColumn: '1 / -1' } : undefined}>
                  <span className="ax-field__label">{label}</span>
                  <input
                    value={cust[k]}
                    onChange={(e) => { setCust({ ...cust, [k]: e.target.value }); setSaved(false) }}
                    className="ax-field__input"
                    dir={k === 'customer_phone' ? 'ltr' : undefined}
                    inputMode={k === 'customer_phone' ? 'tel' : undefined}
                  />
                </label>
              ))}
            </div>
            <div className="ax-row" style={{ marginTop: '0.75rem' }}>
              <Btn onClick={persistCustomer} disabled={busy || !custDirty}>{t('Save details', 'احفظ التفاصيل')}</Btn>
              {saved && <span role="status" className="ax-st" data-tone="done">{t('Saved', 'تم الحفظ')}</span>}
            </div>
            <p className="ax-field__hint" style={{ marginTop: '0.5rem' }}>
              {t('Captured at checkout. Blank on orders placed before checkout started asking.', 'مأخوذة عند إتمام الطلب. فارغة في الطلبات الأقدم من بدء طلبها.')}
            </p>
          </section>

          <section>
            <h3 className="ax-h2" style={{ marginBottom: '0.5rem' }}>{t('Payment', 'الدفع')}</h3>
            {/* Cash on delivery: the money arrives at the door, so this is the
                one payment the admin confirms. Previously this panel printed
                "mark it paid" with no control that could — every cash order
                stayed pending and its revenue never reached the dashboard. */}
            {closedFor && <p className="ax-notice">{CLOSED_REASON[closedFor]}</p>}
            {order.payment_method === 'cod' && order.payment_status === 'pending' && !closedFor && (
              <div className="ax-notice">
                <p>
                  {t('Cash on delivery: the driver collects', 'نقدًا عند الاستلام: يحصّل المندوب')} <strong>{kwd(order.amount)}</strong> {t('at the door.', 'عند الباب.')}
                </p>
                <Btn kind={step?.cash ? undefined : 'primary'} onClick={() => settleCash(true)} disabled={busy} style={{ marginTop: '0.5rem' }}>
                  {busy ? t('Saving…', 'جارٍ الحفظ…') : t(`Cash collected — mark paid (${kwd(order.amount)})`, `تم تحصيل النقد: سجّله مدفوعًا (${kwd(order.amount)})`)}
                </Btn>
              </div>
            )}
            {/* A card order that is not paid. KPG reports the result through
                the customer's browser, so a closed tab or a dropped connection
                leaves the money at the bank and the order here — the one
                failure mode this integration cannot design away. The operator
                confirms it in the KNET portal and types the payment id; nothing
                settles without it. */}
            {order.payment_method !== 'cod' && order.payment_status !== 'paid' && !closedFor && (
              <div className="ax-notice ax-notice--act">
                <p>
                  {t('Did the bank actually take this payment? Find the order in the', 'هل حصّل البنك هذه الدفعة فعلًا؟ ابحث عن الطلب في')}{' '}
                  <strong>{t('KNET portal', 'بوابة KNET')}</strong>{t(', then enter its payment ID to settle it here.', '، ثم أدخل معرّف الدفع لتسجيلها هنا.')}
                  {order.cbk_paymentid ? (
                    <> {t('The gateway reported', 'أبلغت البوابة عن')} <code className="ax-mono">{order.cbk_paymentid}</code>.</>
                  ) : null}
                </p>
                <div className="ax-row" style={{ marginTop: '0.5rem' }}>
                  <input
                    value={cardRef}
                    onChange={(e) => setCardRef(e.target.value)}
                    placeholder={t('KNET payment ID', 'معرّف دفع KNET')}
                    aria-label={t('KNET payment ID', 'معرّف دفع KNET')}
                    dir="ltr"
                    className="ax-field__input ax-grow"
                    style={{ minWidth: '12rem', fontFamily: 'ui-monospace, monospace' }}
                  />
                  <Btn kind="primary" onClick={settleTheCard} disabled={busy || cardRef.trim().length < 6}>
                    {busy ? t('Saving…', 'جارٍ الحفظ…') : t(`Confirm paid (${kwd(order.amount)})`, `تأكيد الدفع (${kwd(order.amount)})`)}
                  </Btn>
                </div>
                <p className="ax-field__hint" style={{ marginTop: '0.5rem' }}>
                  {t('Recorded as a manual settlement, never as a bank callback.', 'تُسجَّل كتسوية يدوية، وليس كإشعار من البنك.')}
                </p>
              </div>
            )}
            {order.payment_method === 'cod' && order.payment_status === 'paid' && (
              <div className="ax-notice">
                <p>
                  {t('Cash recorded as collected', 'سُجّل النقد محصَّلًا')}{order.paid_at ? ` · ${when(order.paid_at, t.lang)}` : ''}.
                </p>
                <button type="button" onClick={() => settleCash(false)} disabled={busy} className="ax-link">
                  {t('Undo — cash was not collected', 'تراجع: النقد لم يُحصَّل')}
                </button>
              </div>
            )}
            {(order.cbk_paymentid || order.cbk_reference || order.paid_at) && (
              <dl className="ax-dl" style={{ marginTop: '0.9rem' }}>
                {order.paid_at && <div><dt>{t('Paid at', 'وقت الدفع')}</dt><dd>{when(order.paid_at, t.lang)}</dd></div>}
                {order.cbk_paymentid && <div><dt>{t('KNET payment ID', 'معرّف دفع KNET')}</dt><dd className="ax-mono">{order.cbk_paymentid}</dd></div>}
                {order.cbk_reference && <div><dt>{t('KNET reference', 'مرجع KNET')}</dt><dd className="ax-mono">{order.cbk_reference}</dd></div>}
              </dl>
            )}
          </section>

          <section>
            <h3 className="ax-h2" style={{ marginBottom: '0.5rem' }}>{t('Move fulfilment to', 'انقل حالة التوصيل إلى')}</h3>
            <div className="ax-row">
              {FULFILMENT_STATES.filter((s) => s !== order.fulfilment_status).map((s) => (
                // Cancelling is set apart from the moves that only record progress:
                // it sends the warehouse a do-not-ship and releases the stock, so it
                // is pushed to the end of the row and named in full, not a twin of "delivered".
                <Btn key={s} sm onClick={() => move(s)} disabled={busy} className={s === 'cancelled' ? 'ax-end' : ''} data-move={s}>
                  {s === 'cancelled' ? t('Cancel the order', 'ألغِ الطلب') : fulName(s, t)}
                </Btn>
              ))}
            </div>
            {order.payment_status !== 'paid' && order.payment_method !== 'cod' && !closedFor && (
              <p className="ax-field__hint" style={{ marginTop: '0.5rem' }}>
                {t('This order is not marked paid: confirm the payment with the bank before shipping.', 'هذا الطلب غير مسجَّل مدفوعًا: أكّد الدفع مع البنك قبل الشحن.')}
              </p>
            )}
          </section>

          {/* Refusing this number future business. Cash on delivery is the
              only payment that spends the shop's money before anyone pays —
              the courier goes out either way — so that is what a no-show
              loses first. Paying online stays open, because a prepaid order
              costs the shop nothing and a blocked customer who can still buy
              is a customer. */}
          {canBlock && (
            <section>
              <h3 className="ax-h2" style={{ marginBottom: '0.5rem' }}>{t('Block this number', 'حظر هذا الرقم')}</h3>
              {block.status === 'checking' && <p className="ax-note">{t('Checking the block list…', 'جارٍ التحقق من قائمة الحظر…')}</p>}
              {block.status === 'error' && (
                <div className="ax-notice ax-notice--act" role="alert">
                  <p>{block.error}</p>
                  <Btn sm onClick={() => setBlockTry((n) => n + 1)}>{t('Try again', 'أعد المحاولة')}</Btn>
                </div>
              )}
              {block.status === 'ok' && block.scope === 'all' && (
                <p className="ax-notice">{t('Blocked from all orders. Manage the list under Blocked numbers.', 'محظور من كل الطلبات. أدِر القائمة من قسم الأرقام المحظورة.')}</p>
              )}
              {block.status === 'ok' && block.scope === 'cod' && (
                <div className="ax-row">
                  <span className="ax-note ax-grow">{t('Blocked from cash on delivery; they can still pay online.', 'محظور من الدفع النقدي عند الاستلام؛ يمكنه الدفع أونلاين.')}</span>
                  <Btn sm onClick={() => blockThisNumber('all')} disabled={busy}>{t('Block all orders', 'حظر كلي')}</Btn>
                </div>
              )}
              {block.status === 'ok' && !block.scope && (
                <div className="ax-row">
                  <span className="ax-note" style={{ flexBasis: '100%' }}>{t('Refused delivery or a fake order?', 'رُفض التوصيل أو طلب وهمي؟')}</span>
                  <Btn sm onClick={() => blockThisNumber('cod')} disabled={busy}>{t('Block cash on delivery', 'حظر الدفع النقدي عند الاستلام')}</Btn>
                  <Btn sm onClick={() => blockThisNumber('all')} disabled={busy}>{t('Block all orders', 'حظر كلي')}</Btn>
                </div>
              )}
              {phoneEdited && (
                <p className="ax-field__hint" style={{ marginTop: '0.5rem' }}>
                  {t('Blocks the number saved on this order. Save the details first to block a changed number.', 'يُحظر الرقم المحفوظ على هذا الطلب. احفظ التفاصيل أولًا لحظر رقم معدّل.')}
                </p>
              )}
            </section>
          )}

          {err && <Notice tone="error" title={t('Could not save', 'تعذّر الحفظ')}>{err}</Notice>}
        </div>
      </aside>
    </div>
  )
}
