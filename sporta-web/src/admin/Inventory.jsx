import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAhedCost, fetchVariants, setStock } from './api'
import { AHED_COLLECTIONS } from '../lib/ahed'
import { formatKWD, formatServerClock } from '../lib/format'
import { Notice } from './Notice'
import { useLang } from '../i18n/LanguageContext'

const kwd = (n) => formatKWD(Number(n ?? 0), 'en')
// Grouped digits: a bare 42000 reads as a code, 42,000 reads as a count.
const count = (n) => Number(n ?? 0).toLocaleString('en-US')

// Stock, per size, for the AHED shipment — and the one number the owner could
// not see anywhere before: what each piece cost against what it sells for.
//
// The invoice is in dirhams and the shop prices in dinars, so margin needs a
// rate; it is stated on screen rather than hidden in the arithmetic, because it
// drifts and the owner is the one who knows when it has.
export default function Inventory() {
  const [state, setState] = useState({ loading: true, rows: [] })
  // The SKUs with a save in flight. Per row, so one save finishing does not unlock another row's box.
  const [busy, setBusy] = useState(() => new Set())
  const [msg, setMsg] = useState('')
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [updatedAt, setUpdatedAt] = useState(null)
  // The AHED cost and dirham rate come from the admin API (admin.php?r=ahed_cost). Until they arrive, margin shows as
  // unknown, which is what it shows for a SKU with no cost, rather than a healthy number. If they never arrive, the
  // stock-held tile says Unknown and offers a retry, rather than adding up to a KWD 0.000 that is not true.
  const [ahed, setAhed] = useState(null)
  const [ahedFailed, setAhedFailed] = useState(false)
  const loadAhed = useCallback(() => {
    fetchAhedCost().then((r) => {
      if (r && r.cost_kwd) {
        setAhed(r)
        setAhedFailed(false)
      } else {
        setAhedFailed(true)
      }
    })
  }, [])
  useEffect(() => { loadAhed() }, [loadAhed])
  const ahedCost = useCallback((sku) => ahed?.cost_kwd?.[sku] ?? null, [ahed])
  // Mirrors `busy` for the poll, which runs on a timer and must not read a
  // stale value from the render it was created in.
  const busyRef = useRef(new Set())
  // Writes this screen made whose inventory_version no read has confirmed yet, keyed by SKU.
  const savedRef = useRef(new Map())
  // The save error for one row, shown beside that row.
  const [rowErr, setRowErr] = useState(null)

  // A silent refresh (the timer, or the tab coming back) keeps the table the
  // shopkeeper already sees when it fails, instead of blanking it to an error.
  const refresh = useCallback(async ({ silent = false } = {}) => {
    const r = await fetchVariants()
    if (silent && r.error) return
    // A read that began before one of our saves can land after it and still carry the count that save replaced.
    // Its inventory_version is older than the save's, so the saved count stays until a read has caught up.
    const saved = savedRef.current
    const rows = (r.rows ?? []).map((row) => {
      const s = saved.get(row.sku)
      if (!s) return row
      if (row.inventory_version < s.version) return { ...row, stock: s.stock, inventory_version: s.version }
      saved.delete(row.sku)
      return row
    })
    setState({ loading: false, ...r, rows })
    if (!r.error) setUpdatedAt(new Date())
  }, [])

  const load = useCallback(() => refresh(), [refresh])

  // Stock changes come from the storefront and from other staff, so the screen
  // polls. Polling is paused while the tab is hidden and while a save is in
  // flight, so an optimistic update is never overwritten by a stale read.
  useEffect(() => {
    refresh()
    const tick = () => {
      if (document.visibilityState === 'visible' && busyRef.current.size === 0) {
        refresh({ silent: true })
      }
    }
    const id = setInterval(tick, 15000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [refresh])

  const rows = useMemo(() => {
    const withMargin = (state.rows ?? []).map((r) => {
      const cost = ahedCost(r.sku)
      const price = Number(r.price ?? 0)
      return {
        ...r,
        cost,
        price,
        // Margin per piece, in dinars. Null when we do not know the cost, which
        // is not the same as zero and must not be drawn as a healthy 0%.
        profit: cost == null ? null : price - cost,
        pct: cost == null || cost === 0 ? null : Math.round(((price - cost) / cost) * 100),
      }
    })
    return onlyProblems
      ? withMargin.filter((r) => r.stock === 0 || (r.profit != null && r.profit <= 0))
      : withMargin
  }, [state.rows, onlyProblems, ahedCost])

  const totals = useMemo(() => {
    const all = state.rows ?? []
    const pieces = all.reduce((n, r) => n + Number(r.stock || 0), 0)
    const received = all.reduce((n, r) => n + Number(r.received || 0), 0)
    const costHeld = all.reduce((n, r) => n + (ahedCost(r.sku) ?? 0) * Number(r.stock || 0), 0)
    const retail = all.reduce((n, r) => n + Number(r.price || 0) * Number(r.stock || 0), 0)
    const soldOut = all.filter((r) => Number(r.stock) === 0).length
    const belowCost = all.filter((r) => {
      const c = ahedCost(r.sku)
      return c != null && Number(r.price) <= c
    })
    return { pieces, received, costHeld, retail, soldOut, belowCost }
  }, [state.rows, ahedCost])

  async function save(sku, value) {
    // Number('') is 0, so an emptied box is refused here rather than saved as a count of zero.
    const n = Number(value)
    if (String(value).trim() === '' || !Number.isInteger(n) || n < 0) {
      setMsg('Stock must be a whole number, zero or more.')
      return
    }
    busyRef.current.add(sku)
    setBusy((b) => new Set(b).add(sku))
    setMsg('')
    setRowErr(null)
    const r = await setStock(sku, n)
    busyRef.current.delete(sku)
    setBusy((b) => {
      const next = new Set(b)
      next.delete(sku)
      return next
    })
    if (r.error) {
      // Shown beside the row that failed, where the owner is looking, not only at the top of the page.
      setRowErr({ sku, text: r.error })
      return
    }
    if (r.needsMigration) {
      await load()
      return
    }
    const version = r.variant?.inventory_version
    const hasVersion = Number.isInteger(version)
    if (hasVersion) savedRef.current.set(sku, { stock: n, version })
    setState((s) => ({
      ...s,
      rows: s.rows.map((row) => (row.sku === sku
        ? { ...row, stock: n, ...(hasVersion ? { inventory_version: version } : {}) }
        : row)),
    }))
  }

  if (state.loading) return <div className="h-40 rounded-xl bg-slate-100" aria-busy="true" />
  if (state.error) return <Notice tone="error" title="Cannot load inventory">{state.error}</Notice>

  if (state.needsMigration) {
    return (
      <Notice tone="warn" title="Inventory table not created yet">
        <p>
          Run <code className="rounded bg-amber-100 px-1 font-mono text-[.85em]">api/schema.mysql.sql</code>{' '}
          in hPanel → Databases → phpMyAdmin. It creates <code>product_variants</code> and loads the AHED
          packing slip — 42 sizes across 27 products, 48 pieces.
        </p>
        <p className="mt-2">
          Until then a product page offers every size, whether or not the shop has it.
        </p>
      </Notice>
    )
  }

  // Until the cost table arrives the tile says so. If it failed, the tile says Unknown and offers a retry, rather than
  // adding up to a KWD 0.000 that is not true.
  const costValue = ahed ? kwd(totals.costHeld) : ahedFailed ? 'Unknown' : '…'
  const costSub = ahed ? `at ${ahed.fx?.aedPerKwd ?? '…'} AED/KWD` : ahedFailed ? (
    <>
      Cost table did not load.{' '}
      <button type="button" onClick={loadAhed} className="inline-flex min-h-[44px] items-center font-semibold text-indigo-600 underline">
        Retry
      </button>
    </>
  ) : null
  // An empty table means one of two things, and they must not read alike: no sizes on record at all, or a filter
  // that matched nothing.
  const emptyText = (state.rows ?? []).length === 0
    ? 'No sizes are on record yet.'
    : 'Nothing to show — no size is sold out and nothing is priced under cost.'

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-800">Inventory</h1>
        <p className="mt-1 text-sm text-slate-500">
          AHED shipment, {ahed?.fx?.asOf ?? '…'}. Stock is what the shop holds now. A size at zero is marked OUT
          here; on the shop it is struck out and cannot be bought.
        </p>
      </header>

      {/* Money out versus money in, on what is actually on the shelf. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* 42000 read as a part number; 42,000 reads as a count. */}
        <Tile label="Pieces in stock" value={count(totals.pieces)} sub={`${count(totals.received)} received`} />
        <Tile label="Cost of stock held" value={costValue} sub={costSub} warn={ahedFailed} />
        <Tile label="Retail value" value={kwd(totals.retail)} sub="if it all sells" accent />
        <Tile
          label="Sold-out sizes"
          value={count(totals.soldOut)}
          sub={totals.soldOut ? 'not buyable' : 'all sizes available'}
          warn={totals.soldOut > 0}
        />
      </div>

      {/* The finding that pays for this screen. Prices in the catalogue were
          placeholders, and some of them are under what AHED charged. */}
      {totals.belowCost.length > 0 && (
        <Notice
          tone="error"
          title={`${totals.belowCost.length} size(s) are priced at or below what they cost`}
        >
          Every sale of these loses money. Wholesale is converted at{' '}
          {ahed?.fx?.aedPerKwd ?? '…'} AED to the dinar. If the rate is wrong, it is set in{' '}
          <code className="rounded bg-rose-100 px-1 font-mono text-[.85em]">data/ahed.json</code> and reaches this
          screen only after <code>ahed-cost.php</code> is regenerated from it and deployed, so editing the JSON alone
          changes nothing here. The price itself can be raised in Catalogue: the database price is what customers
          are charged.
        </Notice>
      )}

      {msg && <Notice tone="error" title="Could not save">{msg}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
          <input
            type="checkbox"
            checked={onlyProblems}
            onChange={(e) => setOnlyProblems(e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          Only sold out or losing money
        </label>
        {updatedAt && (
          <span className="text-xs text-slate-500" aria-live="off">
            Live · updated {formatServerClock(updatedAt)}
          </span>
        )}
        <button onClick={load} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-indigo-600 underline">
          Refresh
        </button>
      </div>

      {/* The table scrolls inside its own frame, never the page: see .admin-table-wrap in admin.css. */}
      <div className="admin-table-wrap">
      <table className="admin-table w-full text-sm">
        <thead>
          <tr className="text-start text-xs uppercase tracking-wide text-slate-500">
            <Th>Product</Th>
            <Th>Size</Th>
            <Th>Item code</Th>
            <Th right>Stock</Th>
            <Th right>Cost</Th>
            <Th right>Price</Th>
            <Th right>Margin</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.sku} className={r.stock === 0 ? 'bg-slate-50/70' : undefined}>
              <td className="py-2 pe-3 font-semibold text-slate-800">
                {r.name_en}
                <span className="ms-2 text-xs font-normal text-slate-500">
                  {AHED_COLLECTIONS[r.collection]?.name.en ?? r.collection}
                </span>
              </td>
              <td className="py-2 pe-3 font-bold text-slate-700">{r.size}</td>
              <td className="py-2 pe-3 font-mono text-xs text-slate-500">{r.sku}</td>
              <td className="py-2 pe-3 text-end">
                <StockCell
                  row={r}
                  busy={busy.has(r.sku)}
                  error={rowErr?.sku === r.sku ? rowErr.text : null}
                  onSave={(v) => save(r.sku, v)}
                />
              </td>
              <td className="py-2 pe-3 text-end tabular-nums text-slate-500">
                {r.cost == null ? '—' : kwd(r.cost)}
              </td>
              <td className="py-2 pe-3 text-end tabular-nums text-slate-700">{kwd(r.price)}</td>
              <td className="py-2 text-end tabular-nums">
                {r.profit == null ? (
                  <span className="text-slate-500">—</span>
                ) : (
                  <span className={r.profit <= 0 ? 'font-bold text-rose-600' : 'font-semibold text-emerald-700'}>
                    {kwd(r.profit)}
                    <span className="ms-1 text-xs font-normal opacity-70">
                      {r.pct == null ? '' : `${r.pct > 0 ? '+' : ''}${r.pct}%`}
                    </span>
                  </span>
                )}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="py-6 text-center text-slate-500">
                {emptyText}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>

      {/* .admin-table is display:none below 768px (admin-mobile.css), so a table
          on its own is a blank screen on a phone — which is where the owner
          counts stock. Same rows, stacked. */}
      <div className="m-list">
        {rows.map((r) => (
          <div key={r.sku} className="m-row">
            <div className="m-row__top">
              <span className="m-row__title">{r.name_en}</span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                {r.size}
              </span>
            </div>
            <div className="m-row__meta flex items-center justify-between gap-3">
              <span className="font-mono text-xs">{r.sku}</span>
              <StockCell
                row={r}
                busy={busy.has(r.sku)}
                error={rowErr?.sku === r.sku ? rowErr.text : null}
                onSave={(v) => save(r.sku, v)}
              />
            </div>
            <div className="m-row__meta flex flex-wrap items-baseline gap-x-3">
              <span>Cost {r.cost == null ? '—' : kwd(r.cost)}</span>
              <span>Price {kwd(r.price)}</span>
              {r.profit != null && (
                <span className={r.profit <= 0 ? 'font-bold text-rose-600' : 'font-semibold text-emerald-700'}>
                  {r.profit <= 0 ? 'Loses ' : 'Makes '}
                  {kwd(Math.abs(r.profit))}
                </span>
              )}
            </div>
          </div>
        ))}
        {rows.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-500">
            {emptyText}
          </p>
        )}
      </div>
    </div>
  )
}

// A stock count is edited far more often than it is read, so it is an input in
// the row rather than a modal. Commits on blur or Enter; Escape puts it back.
function StockCell({ row, busy, error, onSave }) {
  const { lang } = useLang()
  const [value, setValue] = useState(String(row.stock))
  // Set when a character that is not a digit was typed in this edit. The box drops it, so the digits left are not
  // what the owner typed (1.5 would read 15). While set, nothing is saved and a hint says so, until the next focus.
  const [junk, setJunk] = useState(false)
  // While the field has focus, a live update must not replace what is typed.
  const editing = useRef(false)
  useEffect(() => {
    if (!editing.current) setValue(String(row.stock))
  }, [row.stock])
  // A save that ends and leaves the count where it was has failed. The box goes back to the shop's number, so it
  // never shows a count the shop does not hold. Reads the current row.stock, so a poll during the save is not lost.
  const wasBusy = useRef(false)
  useEffect(() => {
    if (wasBusy.current && !busy && !editing.current) setValue(String(row.stock))
    wasBusy.current = busy
  }, [busy, row.stock])

  const commit = () => {
    const v = value.trim()
    // An emptied box is not a count of zero. Put the number back and send nothing.
    if (v === '') {
      setValue(String(row.stock))
      return
    }
    // The owner typed something other than a whole count. Send nothing; put the shop's number back.
    if (junk) {
      setValue(String(row.stock))
      return
    }
    if (String(row.stock) !== v) onSave(v)
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="inline-flex items-center gap-1.5">
        {row.stock === 0 && <span className="text-xs font-bold text-rose-600">OUT</span>}
        <input
          value={value}
          onChange={(e) => {
            const raw = e.target.value
            const digits = raw.replace(/[^\d]/g, '')
            if (digits !== raw) setJunk(true)
            setValue(digits)
          }}
          onFocus={() => { editing.current = true; setJunk(false) }}
          onBlur={() => { editing.current = false; commit() }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') { setValue(String(row.stock)); setJunk(false) }
          }}
          disabled={busy}
          inputMode="numeric"
          aria-label={`Stock for ${row.name_en} size ${row.size}`}
          className="w-16 rounded-lg border border-[#7d8799] px-2 py-1 text-end font-bold tabular-nums outline-none focus:border-indigo-500 disabled:opacity-50"
        />
      </span>
      {junk && (
        <span role="status" className="max-w-[14rem] text-end text-xs font-semibold text-amber-800">
          {lang === 'ar'
            ? 'أرقام صحيحة فقط. لن يُحفظ هذا العدد؛ اكتبه من جديد.'
            : 'Whole numbers only. This count will not be saved; type it again.'}
        </span>
      )}
      {error && (
        <span role="alert" className="max-w-[14rem] text-end text-xs font-semibold text-rose-600">
          {error}
        </span>
      )}
    </span>
  )
}

function Th({ children, right }) {
  return <th className={`pb-2 font-semibold ${right ? 'text-end' : 'text-start'}`}>{children}</th>
}

function Tile({ label, value, sub, accent, warn }) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        accent
          ? 'border-indigo-200 bg-indigo-50'
          : warn
            ? 'border-amber-200 bg-amber-50'
            : 'border-slate-300 bg-white'
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        // A money figure is never broken across lines: `break-words` split "KWD 250,792.000" after the comma group and
        // left ".000" alone on the next line (measured at 390px and at 1024px, where four tiles are about 175px wide),
        // which also made the tiles different heights. The size steps up with the room instead, so the whole figure
        // stays on one line at every width.
      <p
        // nowrap as a style, not the utility: on /backends the Tailwind utility layer loses to the admin's own
        // unlayered sheets, so `whitespace-nowrap` computed as `normal` there (measured 2026-12-16). A money
        // figure must never be broken across lines whatever the cascade does.
        style={{ whiteSpace: 'nowrap' }}
        className={`mt-1 whitespace-nowrap text-base font-extrabold tabular-nums min-[400px]:text-lg xl:text-xl ${
          accent ? 'text-indigo-700' : warn ? 'text-amber-700' : 'text-slate-800'
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  )
}
