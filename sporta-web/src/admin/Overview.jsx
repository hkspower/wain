import { useEffect, useState } from 'react'
import { fetchStats, fetchRevenueDaily, fetchCatalogState } from './api'
import { formatKWD } from '../lib/format'
import { Notice } from './Notice'

const kwd = (n) => formatKWD(Number(n ?? 0), 'en')

// Shown when the three loads cannot be combined (a rejected call or a malformed
// answer). Bilingual on purpose: every admin string carries Arabic and English.
const LOAD_FAILED =
  'Could not load the dashboard. Reload the page and try again. / تعذّر تحميل لوحة المعلومات. أعد تحميل الصفحة وحاول مرة أخرى.'

export default function Overview({ onGoto }) {
  const [state, setState] = useState({ loading: true })

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [s, r, c] = await Promise.all([fetchStats(), fetchRevenueDaily(14), fetchCatalogState()])
        if (!alive) return
        setState({
          loading: false,
          stats: s.stats,
          series: r.series ?? [],
          catalog: c.rows ?? [],
          needsMigration: s.needsMigration || r.needsMigration || c.needsMigration,
          error: s.error || c.error,
          // A failed revenue series is not an empty one: it gets its own note
          // in place of the chart, so the KPIs above it still show.
          seriesError: r.error || null,
        })
      } catch {
        // A rejected or malformed load must not leave the skeleton up for good.
        if (alive) setState({ loading: false, error: LOAD_FAILED })
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  if (state.loading) return <Skeleton />

  if (state.error) return <Notice tone="error" title="Cannot load the dashboard">{state.error}</Notice>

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

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold text-slate-800">Overview</h1>
        <p className="mt-1 text-sm text-slate-500">Live figures from the orders table.</p>
      </header>

      {/* Things that need a decision come before things that are merely true. */}
      {missing > 0 && (
        <Notice tone="error" title={`${missing} of ${state.catalog.length} products are not in the database`}>
          Orders are priced from the products table. Until it holds the catalogue, every checkout
          fails with “Order has no payable amount”.{' '}
          <button className="inline-flex min-h-[44px] items-center font-semibold underline" onClick={() => onGoto?.('catalog')}>
            Open Catalogue to fix it
          </button>
        </Notice>
      )}
      {missing === 0 && differs > 0 && (
        <Notice tone="warn" title={`${differs} product prices differ from the site`}>
          The database price is what customers are charged.{' '}
          <button className="inline-flex min-h-[44px] items-center font-semibold underline" onClick={() => onGoto?.('catalog')}>
            Review in Catalogue
          </button>
        </Notice>
      )}
      {Number(s.review_count) > 0 && (
        <Notice tone="warn" title={`${s.review_count} payment(s) need checking`}>
          The bank may have taken the money but the server could not verify the amount or the
          order. Check these in the KNET portal before refunding or re-charging.{' '}
          <button className="inline-flex min-h-[44px] items-center font-semibold underline" onClick={() => onGoto?.('orders', 'review')}>
            Show them
          </button>
        </Notice>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Revenue (paid)" value={kwd(s.paid_revenue)} sub={`${s.paid_count ?? 0} orders`} accent />
        <Kpi label="Today" value={kwd(s.revenue_today)} sub={`${s.paid_today ?? 0} paid today`} />
        <Kpi label="Last 7 days" value={kwd(s.revenue_7d)} sub={`${s.paid_7d ?? 0} paid`} />
        <Kpi
          label="Awaiting shipment"
          value={String(s.unfulfilled_count ?? 0)}
          sub="paid, not yet sent"
          warn={Number(s.unfulfilled_count) > 0}
        />
      </div>

      {state.seriesError ? (
        <Notice tone="warn" title="Could not load the revenue chart / تعذّر تحميل مخطط الإيراد">
          {state.seriesError}
        </Notice>
      ) : (
        <Chart series={state.series} />
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Mini label="Pending" value={s.pending_count} />
        {/* pending+cod and pending+card are opposite jobs: one is money out with
            a driver, the other is a checkout to chase with the bank. One
            "Pending" number could not tell the operator which. */}
        <Mini
          label="Cash to collect"
          value={`${s.cod_awaiting_count ?? 0}`}
          sub={kwd(s.cod_awaiting_amount)}
          warn={Number(s.cod_awaiting_count) > 0}
        />
        <Mini label="Needs review" value={s.review_count} warn />
        <Mini label="Failed" value={s.failed_count} />
        <Mini label="Products live" value={state.catalog.length - missing} />
      </div>
    </div>
  )
}

function Kpi({ label, value, sub, accent, warn }) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        accent ? 'border-indigo-200 bg-indigo-50' : warn ? 'border-amber-200 bg-amber-50' : 'border-slate-300 bg-white'
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      {/* whitespace-nowrap: a money figure is never broken across lines (see the Inventory tiles). */}
      <p
        // nowrap as a style, not the utility: on /backends the Tailwind utility layer loses to the admin's own
        // unlayered sheets, so `whitespace-nowrap` computed as `normal` there (measured 2026-12-16). A money
        // figure must never be broken across lines whatever the cascade does.
        style={{ whiteSpace: 'nowrap' }}
        className={`mt-1 whitespace-nowrap text-lg font-extrabold tabular-nums min-[400px]:text-xl lg:text-2xl ${
          accent ? 'text-indigo-700' : warn ? 'text-amber-700' : 'text-slate-800'
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  )
}

function Mini({ label, value, sub, warn }) {
  const n = Number(value ?? 0)
  return (
    <div className="rounded-lg border border-slate-300 bg-white px-3 py-2">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${warn && n > 0 ? 'text-amber-600' : 'text-slate-800'}`}>{n}</p>
      {sub && <p className="text-xs tabular-nums text-slate-500">{sub}</p>}
    </div>
  )
}

// Daily paid revenue. Bars rather than a line: fourteen discrete days is not a
// continuous signal, and a zero day should read as an empty slot, not a dip.
function Chart({ series }) {
  if (!series?.length) return null
  const max = Math.max(...series.map((d) => Number(d.revenue) || 0), 1)
  const total = series.reduce((t, d) => t + Number(d.revenue || 0), 0)
  return (
    <section className="rounded-xl border border-slate-300 bg-white p-4">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-sm font-bold text-slate-700">Paid revenue · last 14 days</h2>
        <span className="text-sm font-semibold tabular-nums text-slate-500">{kwd(total)}</span>
      </div>
      <div className="flex h-28 items-end gap-1.5">
        {series.map((d) => {
          const v = Number(d.revenue) || 0
          const pct = Math.round((v / max) * 100)
          const day = String(d.day).slice(5)
          return (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1">
              <div
                className={`w-full rounded-t transition-colors ${v > 0 ? 'bg-indigo-500 group-hover:bg-indigo-600' : 'bg-slate-100'}`}
                style={{ height: `${Math.max(pct, 2)}%` }}
                title={`${day}: ${kwd(v)} · ${d.orders} order(s)`}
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
          Daily figures / الأرقام اليومية
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full tabular-nums">
            <thead>
              <tr className="text-xs text-slate-500">
                <th scope="col" className="py-1 text-start font-semibold">Day / اليوم</th>
                <th scope="col" className="py-1 text-end font-semibold">Revenue / الإيراد</th>
                <th scope="col" className="py-1 text-end font-semibold">Orders / الطلبات</th>
              </tr>
            </thead>
            <tbody>
              {series.map((d) => (
                <tr key={d.day} className="border-t border-slate-100">
                  <th scope="row" className="py-1 text-start font-normal text-slate-700">
                    {String(d.day)}
                  </th>
                  <td className="py-1 text-end text-slate-800">{kwd(d.revenue)}</td>
                  <td className="py-1 text-end text-slate-800">{Number(d.orders) || 0}</td>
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
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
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
