import { useCallback, useEffect, useState } from 'react'
import { fetchAllProducts, saveProduct, saveSettings } from './api'
import { Notice } from './Notice'
import { formatKWD, utcToKuwaitInput, kuwaitInputToUtc } from '../lib/format'
import { useLang } from '../i18n/LanguageContext'

// Promotions: what the shop is pushing right now.
//
// Three things, because they are the three surfaces a promotion actually uses:
//   * a SALE PRICE on a product — "was 12.000, now 9.000", optionally dated;
//   * FEATURED products — the row the home page leads with;
//   * the PROMO BAR — the strip across the top of every page.
//
// The sale price is the one with teeth. It is not a label: checkout charges it,
// computed on the server from the same row the shop displays, so the price the
// customer sees and the price the bank is asked for cannot disagree. And it is
// stored ALONGSIDE the list price rather than replacing it, so ending a sale is
// switching it off — nobody has to remember what the original price was.

const kwd = (n) => formatKWD(Number(n ?? 0), 'en')
// KUWAIT TIME IN, UTC OUT. The server stores and compares the window in UTC; the box used to pass the typed digits
// straight through, so a sale an owner ended at 23:59 really ended at 02:59 the next morning. The box holds Kuwait
// time now, the clock the shop runs on, and these two convert. Kuwait is UTC+3 all year. See lib/format.js.
const toInput = (v) => utcToKuwaitInput(v)

// The sale window, read the way the server reads it (store_window_open): a sale
// counts from its start to its end, both in UTC. The server compares the stored
// "YYYY-MM-DD HH:MM:SS" text with the current UTC time, and so does this.
const utcStamp = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '')
const utcNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ')
function saleState(p, now) {
  const from = utcStamp(p.sale_starts_at)
  const to = utcStamp(p.sale_ends_at)
  if (from && from > now) return 'soon'
  if (to && to < now) return 'ended'
  return 'live'
}
const SALE_TONE = { live: 'text-emerald-700', soon: 'text-amber-800', ended: 'text-rose-700' }

export default function Promotions() {
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)
  const [state, setState] = useState({ loading: true, rows: [] })
  const [busy, setBusy] = useState(false)
  const [bar, setBar] = useState(null)
  const [msg, setMsg] = useState(null)
  const [q, setQ] = useState('')

  // Only the first load shows the "Loading…" line. A refresh keeps the screen
  // mounted, so the controls, their focus and anything typed into them survive,
  // and shows a small "Updating…" line instead. The bar has its own fetch below
  // and is never reset from here: a product reload used to discard unsaved bar text.
  const load = useCallback(async () => {
    setBusy(true)
    const p = await fetchAllProducts()
    setState({ loading: false, rows: p.rows, error: p.error, needsMigration: p.needsMigration })
    setBusy(false)
  }, [])
  useEffect(() => { load() }, [load])

  // The promo bar rides on the same settings table the slider does, but it is
  // fetched with the public slides payload so this screen does not need a
  // fourth endpoint for one record.
  useEffect(() => {
    let alive = true
    fetch(`${(window.SPORTA_CONFIG?.phpApiUrl || '/api').replace(/\/$/, '')}/api.php?r=slides`)
      .then((r) => r.json())
      .then((d) => { if (alive && d?.promo_bar) setBar({ ...d.promo_bar, starts_at: '', ends_at: '' }) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  async function saveBar(next) {
    setBar(next)
    const r = await saveSettings('promo_bar', next)
    setMsg(r.error ? { tone: 'error', text: r.error } : { tone: 'ok', text: tx('Promo bar saved.', 'تم حفظ شريط الإعلان.') })
  }

  async function patchProduct(p, patch) {
    // saveProduct is a full save, so the row is sent back whole with the one
    // field changed. Sending a partial would blank everything omitted.
    const r = await saveProduct({
      ...p,
      sale_price: p.sale_price ?? '',
      sale_starts_at: toInput(p.sale_starts_at),
      sale_ends_at: toInput(p.sale_ends_at),
      ...patch,
    })
    if (r.error) { setMsg({ tone: 'error', text: r.error }); return false }
    setMsg(null)
    load()
    return true
  }

  if (state.loading) return <p className="text-sm text-slate-500">Loading…</p>
  if (state.needsMigration) {
    return (
      <Notice tone="warn" title="The promotions columns are not installed yet">
        Import <code className="rounded bg-amber-100 px-1 font-mono text-[.85em]">api/promo.mysql.sql</code>{' '}
        once in phpMyAdmin — hPanel → Databases → phpMyAdmin → your database → Import. Safe to re-run.
      </Notice>
    )
  }
  if (state.error) return <Notice tone="error" title="Cannot load the catalogue">{state.error}</Notice>

  const onSale = state.rows.filter((p) => p.sale_price)
  const featured = state.rows.filter((p) => Number(p.featured))
  const search = q.trim().toLowerCase()
  const matches = search
    ? state.rows.filter((p) => `${p.name_en} ${p.name_ar} ${p.slug}`.toLowerCase().includes(search))
    : []

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Promotions</h1>
        <p className="mt-0.5 text-sm text-slate-500">Sale prices, the featured row, and the bar across the top.</p>
        {/* Reserved line, so the page does not jump while a refresh runs. */}
        <p role="status" className="mt-1 h-4 text-xs text-slate-500">
          {busy ? tx('Updating…', 'جارٍ التحديث…') : ''}
        </p>
      </div>

      {/* The success box uses the "info" tone: Notice defines no "ok" tone, so a
          success used to render as an unstyled box (PCS-21). */}
      {msg && <Notice tone={msg.tone === 'ok' ? 'info' : 'error'}>{msg.text}</Notice>}

      {/* ------------------------------------------------------- the promo bar */}
      {bar && (
        <section className="rounded-xl border border-slate-300 bg-white p-5">
          <h2 className="font-bold text-slate-800">The bar across the top</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {tx(
              'Seen on every page, in both languages. Showing the bar needs both lines filled in.',
              'يظهر في كل صفحة بالعربية والإنجليزية. إظهار الشريط يتطلب ملء النصين معاً.',
            )}
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">English</span>
              <input
                value={bar.text_en ?? ''} onChange={(e) => setBar({ ...bar, text_en: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Arabic</span>
              <input
                dir="rtl" value={bar.text_ar ?? ''} onChange={(e) => setBar({ ...bar, text_ar: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
              />
            </label>
          </div>

          <label className="mt-3 block">
            <span className="text-xs font-semibold text-slate-600">Links to (optional)</span>
            <input
              value={bar.href ?? ''} onChange={(e) => setBar({ ...bar, href: e.target.value })}
              placeholder="/shop"
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
            <span className="mt-1 block text-xs text-slate-500">
              A path on this site. Links to other sites are refused.
            </span>
          </label>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <input
                type="checkbox" checked={!!bar.enabled}
                onChange={(e) => setBar({ ...bar, enabled: e.target.checked })}
                className="h-4 w-4 accent-indigo-600"
              />
              Show the bar
            </label>
            <button
              onClick={() => saveBar(bar)}
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
            >
              Save the bar
            </button>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ on sale */}
      <section>
        <h2 className="font-bold text-slate-800">On sale</h2>
        <p className="mb-3 text-sm text-slate-500">
          Checkout charges the sale price. The old price stays on the row, so ending a sale is one click.
        </p>
        {!onSale.length ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Nothing is on sale. Find a product below to put one on.
          </p>
        ) : (
          <ul className="space-y-2">
            {onSale.map((p) => <SaleRow key={p.id} p={p} onPatch={patchProduct} />)}
          </ul>
        )}
      </section>

      {/* ----------------------------------------------------------- featured */}
      <section>
        <h2 className="font-bold text-slate-800">Featured</h2>
        <p className="mb-3 text-sm text-slate-500">
          The row the home page leads with. Lowest number first.
        </p>
        {!featured.length ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Nothing featured yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {featured
              .sort((a, b) => (a.featured_sort ?? 0) - (b.featured_sort ?? 0))
              .map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-300 bg-white p-3">
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">{p.name_en}</span>
                  {!Number(p.active) && <OffBadge />}
                  <label className="flex items-center gap-2 text-xs text-slate-500">
                    Order
                    <input
                      type="number" step="1" defaultValue={p.featured_sort ?? 0}
                      onBlur={(e) => {
                        const v = Number(e.target.value)
                        if (v !== (p.featured_sort ?? 0)) patchProduct(p, { featured_sort: v })
                      }}
                      className="w-16 rounded-lg border border-[#7d8799] px-2 py-1.5 text-sm"
                    />
                  </label>
                  <button
                    onClick={() => patchProduct(p, { featured: false })}
                    className="rounded-lg border border-[#7d8799] px-3 py-2 text-sm font-semibold text-slate-700 hover:border-slate-500"
                  >
                    Remove
                  </button>
                </li>
              ))}
          </ul>
        )}
      </section>

      {/* ------------------------------------------------------------- picker */}
      <section className="rounded-xl border border-slate-300 bg-white p-5">
        <h2 className="font-bold text-slate-800">Put a product on sale, or feature it</h2>
        <input
          value={q} onChange={(e) => setQ(e.target.value)}
          aria-label={tx('Search the catalogue', 'ابحث في المنتجات')}
          placeholder={tx('Search the catalogue…', 'ابحث في المنتجات…')}
          className="mt-3 w-full rounded-lg border border-[#7d8799] px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
        />
        {search && !matches.length && (
          <p className="mt-3 text-sm text-slate-500">Nothing matches “{q}”.</p>
        )}
        {matches.length > 40 && (
          <p className="mt-3 text-sm text-slate-500">
            {tx(
              `Showing 40 of ${matches.length}. Refine the search to see the rest.`,
              `تعرض 40 من ${matches.length}. ضيّق البحث لرؤية الباقي.`,
            )}
          </p>
        )}
        {!!matches.length && (
          <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto">
            {matches.slice(0, 40).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-100 p-2.5">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{p.name_en}</span>
                {!Number(p.active) && <OffBadge />}
                <span className="text-sm text-slate-500">{kwd(p.price)}</span>
                <button
                  onClick={() => patchProduct(p, { featured: !Number(p.featured) })}
                  aria-pressed={!!Number(p.featured)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                    Number(p.featured)
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                      : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {Number(p.featured) ? 'Featured' : 'Feature'}
                </button>
                <SaleButton p={p} onPatch={patchProduct} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function SaleButton({ p, onPatch }) {
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)
  const [open, setOpen] = useState(false)
  const [price, setPrice] = useState('')
  if (p.sale_price) {
    return (
      <button
        onClick={() => onPatch(p, { sale_price: '' })}
        className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800"
      >
        End sale
      </button>
    )
  }
  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="rounded-lg border border-[#7d8799] px-3 py-1.5 text-xs font-bold text-slate-700">
        Put on sale
      </button>
    )
  }
  // Set stays off until a price is typed. An empty save used to close the field
  // with no message, so the owner read it as a sale having been set (PCS-30).
  const hasPrice = price.trim() !== ''
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <input
        type="number" step="0.001" autoFocus value={price}
        onChange={(e) => setPrice(e.target.value)}
        aria-label={tx('Sale price', 'سعر التخفيض')}
        placeholder={`< ${p.price}`}
        className="w-24 rounded-lg border border-[#7d8799] px-2 py-1.5 text-xs"
      />
      <button
        onClick={async () => { if (await onPatch(p, { sale_price: price })) setOpen(false) }}
        disabled={!hasPrice}
        className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-40"
      >Set</button>
      <button onClick={() => setOpen(false)} className="px-1 text-xs text-slate-500">Cancel</button>
      {!hasPrice && (
        <span className="basis-full text-xs text-amber-800">
          {tx('Type the sale price first.', 'اكتب سعر التخفيض أولاً.')}
        </span>
      )}
    </span>
  )
}

function SaleRow({ p, onPatch }) {
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)
  const sale = saleState(p, utcNow())
  const starts = p.sale_starts_at ? toInput(p.sale_starts_at).replace('T', ' ') : ''
  const ends = p.sale_ends_at ? toInput(p.sale_ends_at).replace('T', ' ') : ''
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-300 bg-white p-3">
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2 font-semibold text-slate-800">
          <span className="truncate">{p.name_en}</span>
          {!Number(p.active) && <OffBadge />}
        </p>
        <p className="mt-0.5 text-sm">
          <span className="text-slate-500 line-through">{kwd(p.price)}</span>
          <span className="ms-2 font-bold text-emerald-700">{kwd(p.sale_price)}</span>
          <span className="ms-2 text-xs text-slate-500">
            {Math.round((1 - Number(p.sale_price) / Number(p.price)) * 100)}% off
          </span>
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          <span className={`font-bold ${SALE_TONE[sale]}`}>
            {sale === 'ended' ? tx('Ended', 'انتهى')
              : sale === 'soon' ? tx('Not started yet', 'لم يبدأ بعد')
              : tx('Live now', 'يعمل الآن')}
          </span>
          {starts && ` · ${tx('from', 'من')} ${starts}`}
          {' · '}
          {ends ? `${tx('until', 'حتى')} ${ends}` : tx('no end date', 'بلا تاريخ انتهاء')}
        </p>
      </div>
      <label className="flex items-center gap-1.5 text-xs text-slate-500">
        {tx('Ends (Kuwait time)', 'ينتهي (بتوقيت الكويت)')}
        <input
          type="datetime-local" defaultValue={toInput(p.sale_ends_at)}
          onBlur={(e) => {
            if (e.target.value !== toInput(p.sale_ends_at)) onPatch(p, { sale_ends_at: kuwaitInputToUtc(e.target.value) })
          }}
          className="rounded-lg border border-[#7d8799] px-2 py-1.5 text-xs"
        />
      </label>
      <button
        onClick={() => onPatch(p, { sale_price: '' })}
        className="rounded-lg border border-[#7d8799] px-3 py-2 text-sm font-semibold text-slate-700 hover:border-slate-500"
      >
        End sale
      </button>
    </li>
  )
}

// A switched-off product is not shown to shoppers (the public list reads
// active = 1 only), so a featured or on-sale row says so (PCS-07). Only the
// active flag is shown here: whether a photo exists is decided on disk by
// product-listable.php, and products_all does not report it.
function OffBadge() {
  const { lang } = useLang()
  return (
    <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">
      {lang === 'ar' ? 'مخفي عن المتجر' : 'Hidden from shop'}
    </span>
  )
}
