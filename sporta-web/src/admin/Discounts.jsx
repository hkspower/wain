import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchDiscounts, saveDiscount, setDiscountActive, deleteDiscount, fetchAllProducts } from './api'
import { Notice } from './Notice'
import { useDialog, confirmDiscard } from './useDialog'
import { utcToKuwaitInput, kuwaitInputToUtc } from '../lib/format'
import { formatKWD } from '../lib/format'
import { IconClose } from '../components/icons'
import { useLang } from '../i18n/LanguageContext'

// Discount codes and automatic rules.
//
// Both live in one table because they are the same arithmetic — a window, a
// minimum, a limit, and money off — and two copies of that would drift. The
// only difference is whether the customer has to type something.
//
// EVERYTHING HERE IS APPLIED BY THE SERVER. The checkout may send a code; it
// may never send an amount. That is the same rule that stops the browser
// naming a price, and it matters more here, because a discount is a number the
// customer actively wants to be bigger. What this screen edits is the rule —
// never the total.
//
// Two ceilings, and they catch different mistakes:
//   * 90% per rule, which catches "100" typed for "10";
//   * 60% on the stack, which catches two sane rules adding up to a free order.
// The second lives in store.php because it is the one that has to hold when a
// rule this screen never saw meets a rule it did.

const kwd = (n) => formatKWD(Number(n ?? 0), 'en')

const BLANK = {
  id: 0, kind: 'code', code: '', label: '', type: 'percent', value: 10,
  min_order: 0, category: '', starts_at: '', ends_at: '', usage_limit: 0, active: true,
}

// datetime-local wants "YYYY-MM-DDTHH:MM"; MySQL gives "YYYY-MM-DD HH:MM:SS" in UTC.
// KUWAIT TIME IN, UTC OUT: the server stores and compares these in UTC, and the boxes used to pass the typed digits
// straight through, so a window an owner set to end at 23:59 really ended at 02:59 the next morning and the label
// asked them to do the sum themselves. The boxes hold Kuwait time now, the clock the shop runs on, and these two
// convert. Kuwait is UTC+3 all year. See lib/format.js; the product editor and Promotions do the same.
const toInput = (v) => utcToKuwaitInput(v)

export default function Discounts() {
  const [state, setState] = useState({ loading: true, rows: [] })
  const [editing, setEditing] = useState(null)
  const [msg, setMsg] = useState(null)

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }))
    const r = await fetchDiscounts()
    setState({ loading: false, rows: r.rows, error: r.error, needsMigration: r.needsMigration })
  }, [])
  useEffect(() => { load() }, [load])

  async function toggle(d) {
    // An earlier refusal is cleared, so a later success does not leave it on screen.
    setMsg(null)
    setState((s) => ({ ...s, rows: s.rows.map((x) => (x.id === d.id ? { ...x, active: !x.active } : x)) }))
    const r = await setDiscountActive(d.id, !d.active)
    if (r.error) { setMsg({ tone: 'error', text: r.error }) }
    load()
  }

  async function remove(d) {
    if (!window.confirm(`Delete “${d.label}”?`)) return
    setMsg(null)
    const r = await deleteDiscount(d.id)
    if (r.error) setMsg({ tone: 'error', text: r.error })
    load()
  }

  if (state.loading) return <p className="text-sm text-slate-500">Loading…</p>
  if (state.needsMigration) {
    return (
      <Notice tone="warn" title="The discounts table is not installed yet">
        Import <code className="rounded bg-amber-100 px-1 font-mono text-[.85em]">api/promo.mysql.sql</code>{' '}
        once in phpMyAdmin — hPanel → Databases → phpMyAdmin → your database → Import. Safe to re-run.
      </Notice>
    )
  }
  if (state.error) return <Notice tone="error" title="Cannot load the discounts">{state.error}</Notice>

  const codes = state.rows.filter((d) => d.kind === 'code')
  const autos = state.rows.filter((d) => d.kind === 'auto')

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Discounts</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Codes the customer types, and rules that apply themselves.
          </p>
        </div>
        <button
          onClick={() => setEditing({ ...BLANK })}
          className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
        >
          New discount
        </button>
      </div>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <Group
        title="Codes" note="The customer enters these at checkout."
        rows={codes} onEdit={setEditing} onToggle={toggle} onRemove={remove}
      />
      <Group
        title="Automatic" note="These apply themselves when an order qualifies — nothing to type."
        rows={autos} onEdit={setEditing} onToggle={toggle} onRemove={remove}
      />

      <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
        Automatic rules apply first, best one first, then at most one typed code. The total is
        capped at 60% of the order — the backstop against two reasonable discounts adding up to a
        free one. Checkout shows the customer exactly what was applied.
      </p>

      {editing && (
        <Editor
          value={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); setMsg(null); load() }}
        />
      )}
    </div>
  )
}

function Group({ title, note, rows, onEdit, onToggle, onRemove }) {
  return (
    <section>
      <h2 className="font-bold text-slate-800">{title}</h2>
      <p className="mb-3 text-sm text-slate-500">{note}</p>
      {!rows.length ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
          None yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-300 bg-white p-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-800">
                  {d.code && <code className="me-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-sm">{d.code}</code>}
                  {d.label}
                </p>
                <p className="mt-0.5 text-sm text-slate-500">
                  {d.type === 'percent' ? `${d.value}% off` : `${kwd(d.value)} off`}
                  {Number(d.min_order) > 0 && ` · orders over ${kwd(d.min_order)}`}
                  {d.category && ` · ${d.category} only`}
                  {d.usage_limit > 0 && ` · used ${d.used_count} of ${d.usage_limit}`}
                  {d.usage_limit === 0 && d.used_count > 0 && ` · used ${d.used_count}×`}
                </p>
                {(d.starts_at || d.ends_at) && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {d.starts_at ? `from ${toInput(d.starts_at).replace('T', ' ')}` : 'from now'}
                    {' · '}
                    {d.ends_at ? `until ${toInput(d.ends_at).replace('T', ' ')} Kuwait time` : 'no end date'}
                  </p>
                )}
              </div>

              {/* `live` is the SERVER's answer, not a re-derivation here: an
                  expired discount that the admin renders as active is exactly
                  the disagreement that gets support calls. */}
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                d.live ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
              }`}>
                {d.live ? 'Live' : d.active ? 'Not live' : 'Off'}
              </span>

              <button onClick={() => onToggle(d)}
                className="rounded-lg border border-[#7d8799] px-3 py-2 text-sm font-semibold text-slate-700 hover:border-slate-500">
                {d.active ? 'Switch off' : 'Switch on'}
              </button>
              <button onClick={() => onEdit({ ...d, starts_at: toInput(d.starts_at), ends_at: toInput(d.ends_at), category: d.category ?? '', code: d.code ?? '' })}
                className="rounded-lg border border-[#7d8799] px-3 py-2 text-sm font-semibold text-slate-700 hover:border-slate-500">
                Edit
              </button>
              <button onClick={() => onRemove(d)}
                className="rounded-lg px-2 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50">
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Editor({ value, onClose, onSaved }) {
  const { lang } = useLang()
  const ar = lang === 'ar'
  const [form, setForm] = useState(value)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const titleId = useId()
  const panelRef = useRef(null)
  const errRef = useRef(null)
  // Anything typed that is not saved yet. Escape and Cancel used to throw it away without a word
  // (BACKENDS-SCAN-2026-12-16, forms-2). Focus, the Tab trap, Escape and the question come from the shared hook.
  const dirty = JSON.stringify(form) !== JSON.stringify(value)
  const { requestClose } = useDialog(panelRef, { onClose, confirmClose: () => confirmDiscard(dirty) })
  // A save error is put next to the Save button and focused, so it is read out
  // where the owner just acted, not at the top of a long form.
  useEffect(() => { if (error) errRef.current?.focus() }, [error])

  // The categories the shop's products use. A discount may name only one of
  // these (the server refuses any other), so the field is a list, not free text.
  const [cats, setCats] = useState({ loading: true, failed: false, names: [] })
  useEffect(() => {
    let live = true
    fetchAllProducts().then((r) => {
      if (!live) return
      if (r.error) { setCats({ loading: false, failed: true, names: [] }); return }
      const names = [...new Set(r.rows.map((p) => (p.category ?? '').trim()).filter(Boolean))]
      setCats({ loading: false, failed: false, names: names.sort((a, b) => a.localeCompare(b)) })
    })
    return () => { live = false }
  }, [])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    // The two date boxes hold Kuwait time (see toInput above); the server wants UTC.
    const r = await saveDiscount({
      ...form,
      category: form.category || null,
      starts_at: kuwaitInputToUtc(form.starts_at),
      ends_at: kuwaitInputToUtc(form.ends_at),
    })
    setBusy(false)
    if (r.error) setError(r.error)
    else onSaved()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 py-10">
      <form
        ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        onSubmit={submit} className="w-full max-w-lg space-y-5 rounded-2xl bg-white p-6 focus:outline-none"
      >
        <div className="flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-bold text-slate-900">{form.id ? 'Edit discount' : 'New discount'}</h2>
          <button type="button" onClick={requestClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-700">
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[['code', 'A code they type'], ['auto', 'Applies itself']].map(([k, label]) => (
            <button
              key={k} type="button" onClick={() => set('kind', k)}
              aria-pressed={form.kind === k}
              className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${
                form.kind === k ? 'border-indigo-500 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700'
              }`}
            >{label}</button>
          ))}
        </div>

        {form.kind === 'code' && (
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Code</span>
            <input
              value={form.code}
              onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="SAVE10" required
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 font-mono text-sm uppercase outline-none focus:border-indigo-400"
            />
            <span className="mt-1 block text-xs text-slate-500">
              Letters and numbers only. Case does not matter to the customer — it is stored uppercase.
            </span>
          </label>
        )}

        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Name</span>
          <input
            value={form.label} onChange={(e) => set('label', e.target.value)} required
            placeholder="10% welcome offer"
            className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
          />
          <span className="mt-1 block text-xs text-slate-500">
            The customer sees this at checkout and on the invoice.
          </span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Kind of discount</span>
            <select
              value={form.type} onChange={(e) => set('type', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            >
              <option value="percent">Percentage off</option>
              <option value="fixed">Fixed amount off (KWD)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">
              {form.type === 'percent' ? 'Percent (1–90)' : 'Amount in KWD'}
            </span>
            <input
              type="number" step={form.type === 'percent' ? '1' : '0.001'}
              min={form.type === 'percent' ? '1' : '0.001'} max={form.type === 'percent' ? '90' : '9999'}
              value={form.value} onChange={(e) => set('value', e.target.value)} required
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Minimum order (KWD)</span>
            <input
              type="number" step="0.001" min="0" value={form.min_order}
              onChange={(e) => set('min_order', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
            <span className="mt-1 block text-xs text-slate-500">0 means no minimum.</span>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Times it may be used</span>
            <input
              type="number" step="1" min="0" value={form.usage_limit}
              onChange={(e) => set('usage_limit', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
            <span className="mt-1 block text-xs text-slate-500">0 means unlimited.</span>
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-semibold text-slate-600">
            {ar ? 'على فئة واحدة فقط (اختياري)' : 'Only on one category (optional)'}
          </span>
          <select
            value={form.category} onChange={(e) => set('category', e.target.value)} disabled={cats.loading}
            className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400 disabled:opacity-60"
          >
            <option value="">
              {cats.loading ? (ar ? 'جارٍ تحميل الفئات…' : 'Loading categories…') : (ar ? 'المتجر كله' : 'Whole shop')}
            </option>
            {/* A category the discount already names but no product carries any more:
                kept visible so the owner sees why saving would be refused. */}
            {form.category && !cats.names.includes(form.category) && (
              <option value={form.category}>
                {cats.loading || cats.failed
                  ? form.category
                  : `${form.category} ${ar ? '(لا يوجد منتج فيها الآن)' : '(no product is in it now)'}`}
              </option>
            )}
            {cats.names.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <span className="mt-1 block text-xs text-slate-500">
            {cats.failed
              ? (ar ? 'تعذّر تحميل قائمة الفئات. أغلق النافذة وأعد فتحها.' : 'The category list could not be loaded. Close this and open it again.')
              : (ar
                ? 'اتركه على "المتجر كله" لكل المتجر. عند اختيار فئة، يُحسب الخصم على أسطر تلك الفئة فقط، لا على الطلب كله.'
                : 'Leave it on “Whole shop” for the whole shop. When a category is picked, the discount is worked out on that category’s lines only, not on the whole order.')}
          </span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Starts (Kuwait time, optional)</span>
            <input
              type="datetime-local" value={form.starts_at} onChange={(e) => set('starts_at', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Ends (Kuwait time, optional)</span>
            <input
              type="datetime-local" value={form.ends_at} onChange={(e) => set('ends_at', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </label>
        </div>
        <p className="-mt-2 text-xs text-slate-500">
          Times are Kuwait time, the clock the shop runs on. They are stored as UTC for you, so a promotion
          starts and ends at the hour you typed — it used to begin three hours early, which is a price nobody meant
          to offer.
        </p>

        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input
            type="checkbox" checked={!!form.active}
            onChange={(e) => set('active', e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          Switched on
        </label>

        {error && (
          <div ref={errRef} tabIndex={-1} className="focus:outline-none">
            <Notice tone="error">{error}</Notice>
          </div>
        )}

        {/* data-sporta-nobar: see the note in Slides.jsx - the add-on must not mirror a Save that already sits in a
            footer which never scrolls away, and its floating bar covered this row. */}
        <div data-sporta-nobar="1" className="sticky bottom-0 z-10 -mx-6 -mb-6 flex items-center justify-end gap-2 rounded-b-2xl border-t border-slate-200 bg-white px-6 py-3">
          <button type="button" onClick={requestClose} className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600">
            Cancel
          </button>
          <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40">
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  )
}
