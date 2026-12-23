import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAhedCost, fetchVariants, setStock } from './api'
import { formatServerClock } from '../lib/format'
import { toAsciiDigits } from '../lib/kuwait'
import { Notice } from './Notice'
import { Thumb, useShopPhotos } from './photos'
import { Btn, Empty, Money, PageHead, SkeletonList, Tabs, useT, kwd, count, IcRefresh, IcSearch } from './ui'

// The order sizes are read in, whatever order the rows arrive in.
const SIZE_ORDER = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', 'ONE']
const sizeRank = (s) => { const i = SIZE_ORDER.indexOf(String(s).toUpperCase()); return i < 0 ? 99 : i }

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
  const t = useT()
  const photos = useShopPhotos()
  // ONE ROW FOR EACH PRODUCT (ADMIN UX 1223). The screen listed every size as its own row: 172 rows for 46 products,
  // the name repeated on each, and counting one product meant finding its rows among the others. A product is one row
  // now, with a box for each size, so a shelf is counted in one line.
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [updatedAt, setUpdatedAt] = useState(null)
  // The AHED cost and dirham rate come from the admin API (admin.php?r=ahed_cost). Until they arrive, margin shows as
  // unknown, which is what it shows for a SKU with no cost, rather than a healthy number. If they never arrive, the
  // stock-held tile says Unknown and offers a retry, rather than adding up to a KWD 0.000 that is not true.
  const [ahed, setAhed] = useState(null)
  useEffect(() => {
    let live = true
    fetchAhedCost().then((r) => { if (live && r && r.cost_kwd) setAhed(r) })
    return () => { live = false }
  }, [])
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

  // What a piece cost: the size's own unit cost when the server has one, else the supplier table (AHED), else unknown.
  // Unknown is not zero: a margin is only ever worked out on pieces whose cost is known.
  const costOf = useCallback((r) => (r.unit_cost_kwd != null && r.unit_cost_kwd !== '' ? Number(r.unit_cost_kwd) : ahedCost(r.sku)), [ahedCost])

  const groups = useMemo(() => {
    const by = new Map()
    for (const r of state.rows ?? []) {
      const key = r.slug ?? r.sku
      if (!by.has(key)) by.set(key, { slug: key, name_en: r.name_en ?? '', name_ar: r.name_ar ?? '', price: Number(r.price ?? 0), sizes: [] })
      by.get(key).sizes.push({ ...r, stock: Number(r.stock ?? 0), cost: costOf(r) })
    }
    return [...by.values()].map((g) => {
      g.sizes.sort((a, b) => sizeRank(a.size) - sizeRank(b.size))
      const costs = g.sizes.map((r) => r.cost).filter((c) => c != null)
      // The dearest size decides the margin shown: the row must not look healthier than its worst size.
      const worst = costs.length ? Math.max(...costs) : null
      return {
        ...g,
        stock: g.sizes.reduce((n, r) => n + r.stock, 0),
        sold: g.sizes.reduce((n, r) => n + Number(r.sold_qty ?? 0), 0),
        out: g.sizes.filter((r) => r.stock === 0).length,
        low: g.sizes.some((r) => r.stock > 0 && r.stock <= Number(r.low_stock_threshold ?? 2)),
        loss: g.sizes.filter((r) => r.cost != null && g.price <= r.cost).map((r) => r.size),
        margin: worst == null ? null : g.price - worst,
        pct: worst ? Math.round(((g.price - worst) / worst) * 100) : null,
      }
    }).sort((a, b) => String(a.name_en).localeCompare(String(b.name_en)))
  }, [state.rows, costOf])

  const totals = useMemo(() => {
    const all = groups.flatMap((g) => g.sizes.map((r) => ({ ...r, price: g.price })))
    const costed = all.filter((r) => r.cost != null)
    return {
      sizes: all.length,
      pieces: all.reduce((n, r) => n + r.stock, 0),
      costed: costed.reduce((n, r) => n + r.stock, 0),
      costHeld: costed.reduce((n, r) => n + r.cost * r.stock, 0),
      retail: all.reduce((n, r) => n + r.price * r.stock, 0),
      soldOut: all.filter((r) => r.stock === 0).length,
      belowCost: costed.filter((r) => r.price <= r.cost).length,
    }
  }, [groups])

  async function save(sku, value) {
    // Number('') is 0, so an emptied box is refused here rather than saved as a count of zero.
    const n = Number(value)
    if (String(value).trim() === '' || !Number.isInteger(n) || n < 0) {
      setMsg(t('Stock must be a whole number, zero or more.', 'يجب أن يكون المخزون رقمًا صحيحًا، صفرًا أو أكثر.'))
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

  if (state.loading) return <SkeletonList rows={8} label={t('Loading the inventory…', 'جارٍ تحميل المخزون…')} />
  if (state.error) return <Notice tone="error" title={t('Cannot load inventory', 'تعذّر تحميل المخزون')}>{state.error}</Notice>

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

  const nameOf = (r) => (t.ar ? r.name_ar || r.name_en : r.name_en || r.name_ar) || r.slug
  const FILTERS = [
    ['all', t('All', 'الكل'), groups.length],
    ['low', t('Low stock', 'مخزون منخفض'), groups.filter((g) => g.low).length],
    ['out', t('Sold-out sizes', 'مقاسات نفدت'), groups.filter((g) => g.out).length],
    ['loss', t('Below cost', 'أقل من التكلفة'), groups.filter((g) => g.loss.length).length],
  ]
  const needle = q.trim().toLowerCase()
  const shown = groups.filter((g) => (
    (filter === 'all' || (filter === 'low' && g.low) || (filter === 'out' && g.out) || (filter === 'loss' && g.loss.length))
    && (!needle || `${g.name_en} ${g.name_ar} ${g.slug} ${g.sizes.map((r) => r.sku).join(' ')}`.toLowerCase().includes(needle))
  ))
  // An empty table means one of two things, and they must not read alike: no sizes on record at all, or a filter
  // that matched nothing.
  const emptyTitle = groups.length === 0 ? t('No sizes are on record yet', 'لا توجد مقاسات مسجّلة بعد') : t('Nothing matches', 'لا شيء يطابق')
  const emptySub = groups.length === 0
    ? t('Sizes appear here once a product has them.', 'تظهر المقاسات هنا عندما يكون للمنتج مقاسات.')
    : t('No product is under this tab or this search.', 'لا يوجد منتج تحت هذا التبويب أو هذا البحث.')
  const cell = (r) => (
    <StockCell
      key={r.sku}
      row={r}
      busy={busy.has(r.sku)}
      error={rowErr?.sku === r.sku ? rowErr.text : null}
      onSave={(v) => save(r.sku, v)}
    />
  )

  return (
    <div className="ax-stack">
      <PageHead
        title={t('Inventory', 'المخزون')}
        sub={t(
          'What the shop holds now, one row for each product. Type a count and leave the box to save it. A size at zero cannot be bought.',
          'ما يملكه المتجر الآن، صف لكل منتج. اكتب العدد واترك الخانة ليُحفظ. المقاس الذي عدده صفر لا يمكن شراؤه.',
        )}
      >
        {updatedAt && <span className="ax-note" aria-live="off">{t('Updated', 'آخر تحديث')} {formatServerClock(updatedAt)}</span>}
        <Btn Icon={IcRefresh} onClick={load}>{t('Refresh', 'تحديث')}</Btn>
      </PageHead>

      {/* Money out versus money in, on what is actually on the shelf. */}
      <div className="ax-tiles">
        {/* 42000 read as a part number; 42,000 reads as a count. */}
        <Tile label={t('Pieces in stock', 'القطع في المخزون')} value={count(totals.pieces)} sub={t(`${groups.length} products, ${count(totals.sizes)} sizes`, `${groups.length} منتجًا، ${count(totals.sizes)} مقاسًا`)} />
        <Tile
          label={t('Stock at cost', 'المخزون بالتكلفة')}
          value={totals.costed ? kwd(totals.costHeld) : t('Unknown', 'غير معروف')}
          sub={totals.costed < totals.pieces
            ? t(`${count(totals.costed)} of ${count(totals.pieces)} pieces have a cost`, `${count(totals.costed)} من ${count(totals.pieces)} قطعة لها تكلفة`)
            : t('every piece has a cost', 'لكل قطعة تكلفة')}
        />
        <Tile label={t('Retail value', 'القيمة بسعر البيع')} value={kwd(totals.retail)} sub={t('if it all sells', 'إذا بيع كله')} />
        <Tile
          label={t('Sold-out sizes', 'مقاسات نفدت')}
          value={count(totals.soldOut)}
          sub={totals.soldOut ? t('cannot be bought', 'لا يمكن شراؤها') : t('every size is available', 'كل المقاسات متوفرة')}
          act={totals.soldOut > 0}
          onClick={totals.soldOut ? () => setFilter('out') : undefined}
        />
      </div>

      {/* The finding that pays for this screen. Prices in the catalogue were
          placeholders, and some of them are under what the goods cost. */}
      {totals.belowCost > 0 && (
        <div className="ax-notice ax-notice--act" role="status">
          <strong>{t(`${totals.belowCost} size(s) are priced at or below what they cost`, `${totals.belowCost} مقاس سعره يساوي تكلفته أو أقل منها`)}</strong>
          <p>
            {t(
              'Every sale of these loses money. Raise the price in Catalogue: the price in the database is what customers are charged.',
              'كل بيع لهذه المقاسات خسارة. ارفع السعر من الكتالوج: السعر في قاعدة البيانات هو ما يُحاسَب عليه العميل.',
            )}{' '}
            <button type="button" className="ax-link" onClick={() => setFilter('loss')}>{t('Show them', 'اعرضها')}</button>
          </p>
        </div>
      )}

      {msg && <Notice tone="error" title={t('Could not save', 'تعذّر الحفظ')}>{msg}</Notice>}

      <div className="ax-toolbar">
        <Tabs label={t('Products by stock', 'المنتجات بحسب المخزون')} value={filter} onChange={setFilter}
          items={FILTERS.map(([id, label, n]) => ({ id, label, n, act: id !== 'all' }))} />
        <label className="ax-search">
          <span className="sr-only">{t('Search by product, item code or size', 'ابحث بالمنتج أو رمز الصنف أو المقاس')}</span>
          <IcSearch size={17} />
          <input type="search" className="ax-field__input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Product or item code…', 'المنتج أو رمز الصنف…')} />
        </label>
      </div>

      {shown.length === 0 ? <Empty title={emptyTitle} sub={emptySub}>{(filter !== 'all' || needle) && <Btn onClick={() => { setFilter('all'); setQ('') }}>{t('Show everything', 'اعرض الكل')}</Btn>}</Empty> : (
        <>
          {/* The table scrolls inside its own frame, never the page: see .admin-table-wrap in admin.css. */}
          <div className="ax-card ax-desk">
            <div className="admin-table-wrap">
              <table className="admin-table ax-table">
                <thead>
                  <tr>
                    <th scope="col">{t('Product', 'المنتج')}</th>
                    <th scope="col">{t('Stock by size', 'المخزون بحسب المقاس')}</th>
                    <th scope="col" className="ax-num">{t('In stock', 'في المخزون')}</th>
                    <th scope="col" className="ax-num">{t('Sold', 'المباع')}</th>
                    <th scope="col" className="ax-num">{t('Price', 'السعر')}</th>
                    <th scope="col" className="ax-num">{t('Margin', 'الهامش')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((g) => (
                    <tr key={g.slug} data-slug={g.slug}>
                      <td>
                        <span className="ax-withthumb">
                          <Thumb row={g} photos={photos} />
                          <span className="ax-grow">
                            <span className="ax-cell-main">{nameOf(g)}</span>
                            <span className="ax-cell-sub">
                              {g.out > 0 && <span className="ax-tag ax-tag--act">{t(`${g.out} sold out`, `${g.out} نفد`)}</span>}{' '}
                              {g.loss.length > 0 && <span className="ax-tag ax-tag--act">{t(`below cost: ${g.loss.join(', ')}`, `أقل من التكلفة: ${g.loss.join('، ')}`)}</span>}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td><span className="ax-stockrow">{g.sizes.map(cell)}</span></td>
                      <td className="ax-num ax-strong">{count(g.stock)}</td>
                      <td className="ax-num">{count(g.sold)}</td>
                      <td className="ax-num"><Money v={g.price} /></td>
                      <td className="ax-num">
                        {g.margin == null ? <span title={t('No cost on record', 'لا تكلفة مسجّلة')}>—</span> : (
                          <>
                            <Money v={g.margin} strong={g.margin > 0} />
                            {g.pct != null && <span className="ax-cell-sub">{g.pct > 0 ? '+' : ''}{g.pct}%</span>}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ax-table-foot"><span>{t(`${shown.length} of ${groups.length} products`, `${shown.length} من ${groups.length} منتجًا`)}</span></div>
          </div>

          {/* .admin-table is display:none below 768px (admin-mobile.css), so a table
              on its own is a blank screen on a phone — which is where the owner
              counts stock. Same rows, stacked. */}
          <div className="m-list">
            {shown.map((g) => (
              <div key={g.slug} className="m-row" data-slug={g.slug}>
                <div className="m-row__top">
                  <span className="ax-withthumb">
                    <Thumb row={g} photos={photos} />
                    <span className="m-row__title">{nameOf(g)}</span>
                  </span>
                  <span className="ax-tag">{count(g.stock)}</span>
                </div>
                <div className="m-row__meta">
                  <Money v={g.price} />
                  {g.margin != null && <> · {g.margin > 0 ? t('makes', 'ربح') : t('loses', 'خسارة')} {kwd(Math.abs(g.margin))}</>}
                  {g.out > 0 && <> · <span className="ax-tag ax-tag--act">{t(`${g.out} sold out`, `${g.out} نفد`)}</span></>}
                </div>
                <span className="ax-stockrow">{g.sizes.map(cell)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// A stock count is edited far more often than it is read, so it is an input in
// the row rather than a modal. Commits on blur or Enter; Escape puts it back.
function StockCell({ row, busy, error, onSave }) {
  const t = useT()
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
  const low = row.stock > 0 && row.stock <= Number(row.low_stock_threshold ?? 2)
  return (
    <label className="ax-stockcell" data-out={row.stock === 0 ? '' : undefined} data-low={low ? '' : undefined} title={row.sku}>
      <span className="ax-stockcell__size">{row.size}</span>
      <input
        value={value}
        onChange={(e) => {
          const raw = toAsciiDigits(e.target.value) // an Arabic keyboard types ٤٢ for 42
          const digits = raw.replace(/[^\d]/g, '')
          if (digits !== raw) setJunk(true)
          setValue(digits)
        }}
        onFocus={(e) => { editing.current = true; setJunk(false); e.target.select() }}
        onBlur={() => { editing.current = false; commit() }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') { setValue(String(row.stock)); setJunk(false) }
        }}
        disabled={busy}
        inputMode="numeric"
        aria-label={t(`Stock for ${row.name_en} size ${row.size}`, `مخزون ${row.name_ar || row.name_en} مقاس ${row.size}`)}
        aria-invalid={!!error || junk || undefined}
        className="ax-stockcell__input"
      />
      {junk && (
        <span role="status" className="ax-stockcell__msg">
          {t('Whole numbers only. This count will not be saved; type it again.', 'أرقام صحيحة فقط. لن يُحفظ هذا العدد؛ اكتبه من جديد.')}
        </span>
      )}
      {error && <span role="alert" className="ax-stockcell__msg">{error}</span>}
    </label>
  )
}

function Tile({ label, value, sub, act, onClick }) {
  const As = onClick ? 'button' : 'div'
  return (
    <As type={onClick ? 'button' : undefined} onClick={onClick} className="ax-tile" data-act={act ? '' : undefined}>
      <p className="ax-tile__label">{label}</p>
      {/* A money figure is never broken across lines: the size steps up with the room instead (.ax-tile__value). */}
      <p className="ax-tile__value">{value}</p>
      {sub && <p className="ax-tile__sub">{sub}</p>}
    </As>
  )
}
