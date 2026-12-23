import { useEffect, useState } from 'react'
import { fetchStats, fetchRevenueDaily, fetchCatalogState, fetchOrders } from './api'
import { Notice } from './Notice'
import { Btn, Money, PageHead, useT, kwd, count, IcBox, IcCash, IcCheckCircle, IcForward, IcTruck, IcAlert } from './ui'
import { QUEUES, announceQueues } from './orderState'

export default function Overview({ onGoto }) {
  const t = useT()
  const [state, setState] = useState({ loading: true })

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        // The orders are read too (the newest 500): the figures say what was earned, the orders say what is WAITING,
        // and "what do I do now" is the first thing this screen is opened for.
        const [s, r, c, o] = await Promise.all([fetchStats(), fetchRevenueDaily(14), fetchCatalogState(), fetchOrders({ limit: 500 })])
        if (!alive) return
        const orders = o.orders ?? []
        if (!o.error) announceQueues(orders)
        setState({
          loading: false,
          stats: s.stats,
          series: r.series ?? [],
          catalog: c.rows ?? [],
          live: c.live ?? 0,
          orders,
          ordersError: o.error || null,
          needsMigration: s.needsMigration || r.needsMigration || c.needsMigration,
          error: s.error || c.error,
          // A failed revenue series is not an empty one: it gets its own note
          // in place of the chart, so the KPIs above it still show.
          seriesError: r.error || null,
        })
      } catch {
        // A rejected or malformed load must not leave the skeleton up for good.
        if (alive) setState({ loading: false, error: t('Could not load the dashboard. Reload the page and try again.', 'تعذّر تحميل لوحة المعلومات. أعد تحميل الصفحة وحاول مرة أخرى.') })
      }
    })()
    return () => {
      alive = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (state.loading) return <Skeleton />

  if (state.error) return <Notice tone="error" title={t('Cannot load the dashboard', 'تعذّر تحميل لوحة المعلومات')}>{state.error}</Notice>

  if (state.needsMigration) {
    return (
      <Notice tone="warn" title="Database migration not applied yet">
        The admin needs the policies and functions in{' '}
        <code className="rounded bg-amber-100 px-1 font-mono text-[.85em]">
          api/schema.mysql.sql
        </code>
        . Open hPanel → Databases → phpMyAdmin, paste that file in, and run it — then reload this
        page. Until then the tables the admin reads do not exist.
      </Notice>
    )
  }

  const s = state.stats ?? {}
  const missing = state.catalog.filter((r) => r.state === 'missing').length
  const differs = state.catalog.filter((r) => r.state === 'differs').length
  const n = (q) => state.orders.filter(QUEUES[q]).length
  const cashToRecord = state.orders.filter((o) => o.fulfilment_status === 'delivered' && o.payment_method === 'cod' && o.payment_status === 'pending').length
  // WHAT IS WAITING, in the order the work is done. A line shows only while it has something in it.
  const todo = [
    { id: 'pack', n: n('pack'), Icon: IcBox, text: t('To pack', 'للتجهيز'), sub: t('Paid, or cash on delivery: ready to leave the shop.', 'مدفوعة، أو نقدًا عند الاستلام: جاهزة للخروج من المتجر.') },
    { id: 'ship', n: n('ship'), Icon: IcTruck, text: t('Packed, waiting for the driver', 'مجهّزة، بانتظار المندوب'), sub: t('Mark each one shipped when the driver takes it.', 'علّم كل طلب مشحونًا عند استلام المندوب له.') },
    { id: 'out', n: n('out'), Icon: IcTruck, text: t('On the way', 'في الطريق'), sub: t('Mark each one delivered once the parcel is in the customer’s hands.', 'علّم كل طلب «تم التسليم» بعد وصول الطرد إلى يد العميل.') },
    { id: 'money', n: n('money'), Icon: cashToRecord ? IcCash : IcAlert, text: t('Money to check', 'مبالغ للمراجعة'), sub: t('Cash the driver collected that is not recorded yet, and card payments the bank could not confirm.', 'نقد حصّله المندوب ولم يُسجَّل بعد، ودفعات بطاقة لم يؤكدها البنك.') },
  ].filter((x) => x.n > 0)

  return (
    <div className="ax-stack" style={{ gap: '1.75rem' }}>
      <PageHead title={t('Overview', 'نظرة عامة')} sub={t('What is waiting for you, then the figures.', 'ما ينتظرك أولًا، ثم الأرقام.')} />

      {/* Things that need a decision come before things that are merely true. */}
      {missing > 0 && (
        <Notice tone="error" title={t(`${missing} of ${state.catalog.length} products are not in the database`, `${missing} من ${state.catalog.length} منتجًا غير موجودة في قاعدة البيانات`)}>
          {t('Orders are priced from the products table. Until it holds the catalogue, every checkout fails with “Order has no payable amount”.', 'تُسعَّر الطلبات من جدول المنتجات. حتى يحتوي الكتالوج، يفشل كل طلب برسالة «لا مبلغ مستحق للطلب».')}{' '}
          <button className="inline-flex min-h-[44px] items-center font-semibold underline" onClick={() => onGoto?.('catalog')}>
            {t('Open Catalogue to fix it', 'افتح الكتالوج لإصلاحه')}
          </button>
        </Notice>
      )}
      {missing === 0 && differs > 0 && (
        <Notice tone="warn" title={t(`${differs} product prices differ from the site`, `${differs} سعر منتج يختلف عن الموقع`)}>
          {t('The database price is what customers are charged.', 'سعر قاعدة البيانات هو ما يُحاسَب عليه العميل.')}{' '}
          <button className="inline-flex min-h-[44px] items-center font-semibold underline" onClick={() => onGoto?.('catalog')}>
            {t('Review in Catalogue', 'راجعها في الكتالوج')}
          </button>
        </Notice>
      )}

      <section className="ax-card" data-todo aria-label={t('Waiting for you', 'بانتظارك')}>
        <div className="ax-card--pad" style={{ paddingBottom: '0.6rem' }}>
          <h2 className="ax-h2">{t('Waiting for you', 'بانتظارك')}</h2>
        </div>
        {state.ordersError ? (
          <p className="ax-card--pad ax-note" role="alert">{state.ordersError}</p>
        ) : !todo.length ? (
          <p className="ax-card--pad ax-row" style={{ paddingTop: 0 }}>
            <IcCheckCircle size={20} /> <span className="ax-note">{t('Nothing is waiting. Every order is packed, delivered and paid for.', 'لا شيء ينتظر. كل الطلبات مجهّزة ومسلَّمة ومدفوعة.')}</span>
          </p>
        ) : (
          <ul className="ax-todo">
            {todo.map((x) => (
              <li key={x.id}>
                <button type="button" className="ax-todo__row" data-queue={x.id} onClick={() => onGoto?.('orders', x.id)}>
                  <span className="ax-todo__n" aria-label={t(`${x.n} orders`, `عدد الطلبات ${x.n}`)}>{x.n}</span>
                  <span className="ax-grow">
                    {/* The count stands in its own box, so the words need no plural (Arabic has five). */}
                    <span className="ax-cell-main">{x.text}</span>
                    <span className="ax-cell-sub">{x.sub}</span>
                  </span>
                  <IcForward size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="ax-tiles">
        <Kpi label={t('Revenue (paid)', 'الإيراد (المدفوع)')} value={kwd(s.paid_revenue)} sub={t(`${s.paid_count ?? 0} orders`, `${s.paid_count ?? 0} طلب`)} />
        <Kpi label={t('Today', 'اليوم')} value={kwd(s.revenue_today)} sub={t(`${s.paid_today ?? 0} paid today`, `${s.paid_today ?? 0} مدفوع اليوم`)} />
        <Kpi label={t('Last 7 days', 'آخر 7 أيام')} value={kwd(s.revenue_7d)} sub={t(`${s.paid_7d ?? 0} paid`, `${s.paid_7d ?? 0} مدفوع`)} />
        {/* pending+cod and pending+card are opposite jobs: one is money out with
            a driver, the other is a checkout to chase with the bank. */}
        <Kpi label={t('Cash to collect', 'نقد للتحصيل')} value={kwd(s.cod_awaiting_amount)} sub={t(`${s.cod_awaiting_count ?? 0} cash orders not paid yet`, `${s.cod_awaiting_count ?? 0} طلب نقدي لم يُدفع بعد`)} />
      </div>

      {state.seriesError ? (
        <Notice tone="warn" title={t('Could not load the revenue chart', 'تعذّر تحميل مخطط الإيراد')}>
          {state.seriesError}
        </Notice>
      ) : (
        <Chart series={state.series} />
      )}

      <div className="ax-tiles" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(9rem, 1fr))' }}>
        <Kpi small label={t('Awaiting payment', 'بانتظار الدفع')} value={count(s.pending_count)} />
        <Kpi small label={t('Payments to check', 'دفعات للمراجعة')} value={count(s.review_count)} act={Number(s.review_count) > 0} onClick={Number(s.review_count) > 0 ? () => onGoto?.('orders', 'review') : undefined} />
        <Kpi small label={t('Failed payments', 'دفعات فشلت')} value={count(s.failed_count)} />
        <Kpi small label={t('Products live', 'منتجات معروضة')} value={count(state.live)} />
      </div>
    </div>
  )
}

function Kpi({ label, value, sub, act, small, onClick }) {
  const As = onClick ? 'button' : 'div'
  return (
    <As type={onClick ? 'button' : undefined} onClick={onClick} className="ax-tile" data-act={act ? '' : undefined}>
      <p className="ax-tile__label">{label}</p>
      {/* A money figure is never broken across lines (.ax-tile__value keeps it on one). */}
      <p className="ax-tile__value" style={small ? { fontSize: '1.125rem' } : undefined}>{value}</p>
      {sub && <p className="ax-tile__sub">{sub}</p>}
    </As>
  )
}

// Daily paid revenue. Bars rather than a line: fourteen discrete days is not a
// continuous signal, and a zero day should read as an empty slot, not a dip.
function Chart({ series }) {
  const t = useT()
  if (!series?.length) return null
  const max = Math.max(...series.map((d) => Number(d.revenue) || 0), 1)
  const total = series.reduce((t, d) => t + Number(d.revenue || 0), 0)
  // The shop's answer carries the money of each day and, today, no count of its orders. A count that did not come is not a 0.
  const counted = series.some((d) => d.orders != null)
  return (
    <section className="ax-card ax-card--pad">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="ax-h2">{t('Paid revenue, last 14 days', 'الإيراد المدفوع، آخر 14 يومًا')}</h2>
        <Money v={total} strong />
      </div>
      <div className="flex h-28 items-end gap-1.5">
        {series.map((d) => {
          const v = Number(d.revenue) || 0
          const pct = Math.round((v / max) * 100)
          const day = String(d.day).slice(5)
          return (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1">
              <div
                className="ax-bar" data-empty={v > 0 ? undefined : ''}
                style={{ height: `${Math.max(pct, 2)}%` }}
                title={`${day}: ${kwd(v)}${counted ? ` · ${Number(d.orders) || 0}` : ''}`}
              />
              <span className="text-[10px] tabular-nums text-slate-500">{day.slice(3)}</span>
            </div>
          )
        })}
      </div>
      {/* The bars carry their figures only in title tooltips, which a phone never
          shows and a screen reader does not announce. The same figures sit in a
          native disclosure, so touch, keyboard and screen-reader users can read
          each day. Closed by default, so the chart keeps its height. */}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer py-3 font-semibold text-slate-600">
          {t('Daily figures', 'الأرقام اليومية')}
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full tabular-nums">
            <thead>
              <tr className="text-xs text-slate-500">
                <th scope="col" className="py-1 text-start font-semibold">{t('Day', 'اليوم')}</th>
                <th scope="col" className="py-1 text-end font-semibold">{t('Revenue', 'الإيراد')}</th>
                {counted && <th scope="col" className="py-1 text-end font-semibold">{t('Orders', 'الطلبات')}</th>}
              </tr>
            </thead>
            <tbody>
              {series.map((d) => (
                <tr key={d.day} className="border-t border-slate-100">
                  <th scope="row" className="py-1 text-start font-normal text-slate-700">
                    {String(d.day)}
                  </th>
                  <td className="py-1 text-end text-slate-800">{kwd(d.revenue)}</td>
                  {counted && <td className="py-1 text-end text-slate-800">{Number(d.orders) || 0}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

function Skeleton() {
  return (
    <div className="space-y-6" role="status" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-7 w-40 rounded bg-slate-200" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl bg-slate-100" />
        ))}
      </div>
      <div className="h-40 rounded-xl bg-slate-100" />
    </div>
  )
}
