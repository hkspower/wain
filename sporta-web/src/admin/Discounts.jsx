import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchDiscounts, saveDiscount, setDiscountActive, deleteDiscount, fetchAllProducts } from './api'
import { Notice } from './Notice'
import { useDialog, confirmDiscard } from './useDialog'
import { utcToKuwaitInput, kuwaitInputToUtc } from '../lib/format'
import { IconClose } from '../components/icons'
import { useLang } from '../i18n/LanguageContext'
import { Btn, Empty, IconBtn, Mark, PageHead, SkeletonList, useT, kwd, IcCheckCircle, IcClock, IcEdit, IcPlus, IcTrash, IcXCircle } from './ui'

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
  const t = useT()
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
    if (!window.confirm(t(`Delete “${d.label}”?`, `حذف «${d.label}»؟`))) return
    setMsg(null)
    const r = await deleteDiscount(d.id)
    if (r.error) setMsg({ tone: 'error', text: r.error })
    load()
  }

  if (state.loading && !state.rows.length) return <SkeletonList rows={5} label={t('Loading the discounts…', 'جارٍ تحميل الخصومات…')} />
  if (state.needsMigration) {
    return (
      <Notice tone="warn" title="The discounts table is not installed yet">
        Import <code className="rounded bg-amber-100 px-1 font-mono text-[.85em]">api/promo.mysql.sql</code>{' '}
        once in phpMyAdmin — hPanel → Databases → phpMyAdmin → your database → Import. Safe to re-run.
      </Notice>
    )
  }
  if (state.error) return <Notice tone="error" title={t('Cannot load the discounts', 'تعذّر تحميل الخصومات')}>{state.error}</Notice>

  const codes = state.rows.filter((d) => d.kind === 'code')
  const autos = state.rows.filter((d) => d.kind === 'auto')
  const edit = (d) => setEditing({ ...d, starts_at: toInput(d.starts_at), ends_at: toInput(d.ends_at), category: d.category ?? '', code: d.code ?? '' })

  return (
    <div className="ax-stack" style={{ gap: '2rem' }}>
      <PageHead title={t('Discounts', 'الخصومات')} sub={t('Codes the customer types, and rules that apply themselves.', 'أكواد يكتبها العميل، وقواعد تُطبَّق من نفسها.')}>
        <Btn kind="primary" Icon={IcPlus} onClick={() => setEditing({ ...BLANK })}>{t('New discount', 'خصم جديد')}</Btn>
      </PageHead>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <Group
        title={t('Codes', 'الأكواد')} note={t('The customer enters these at checkout.', 'يكتبها العميل عند إتمام الطلب.')}
        empty={t('No codes yet', 'لا توجد أكواد بعد')} rows={codes} onEdit={edit} onToggle={toggle} onRemove={remove}
      />
      <Group
        title={t('Automatic', 'تلقائية')} note={t('These apply themselves when an order qualifies: nothing to type.', 'تُطبَّق من نفسها عند استيفاء الشروط: لا شيء يُكتب.')}
        empty={t('No automatic rules yet', 'لا توجد قواعد تلقائية بعد')} rows={autos} onEdit={edit} onToggle={toggle} onRemove={remove}
      />

      <p className="ax-notice">
        {t(
          'Automatic rules apply first, best one first, then at most one typed code. The total is capped at 60% of the order: the backstop against two reasonable discounts adding up to a free one. Checkout shows the customer exactly what was applied.',
          'تُطبَّق القواعد التلقائية أولًا، الأفضل فالأفضل، ثم كود واحد مكتوب على الأكثر. الإجمالي لا يتجاوز 60% من الطلب: حماية من أن يجتمع خصمان معقولان فيصبح الطلب مجانيًا. يرى العميل عند إتمام الطلب ما طُبِّق بالضبط.',
        )}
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

function Group({ title, note, empty, rows, onEdit, onToggle, onRemove }) {
  const t = useT()
  const worth = (d) => (d.type === 'percent' ? `${Number(d.value)}%` : kwd(d.value))
  const terms = (d) => [
    Number(d.min_order) > 0 && t(`orders over ${kwd(d.min_order)}`, `للطلبات فوق ${kwd(d.min_order)}`),
    d.category && t(`${d.category} only`, `على ${d.category} فقط`),
  ].filter(Boolean).join(' · ') || t('every order', 'كل الطلبات')
  const used = (d) => (d.usage_limit > 0 ? `${d.used_count} / ${d.usage_limit}` : `${d.used_count ?? 0}`)
  const when = (d) => (d.starts_at || d.ends_at
    ? [d.starts_at ? `${t('from', 'من')} ${toInput(d.starts_at).replace('T', ' ')}` : '', d.ends_at ? `${t('until', 'حتى')} ${toInput(d.ends_at).replace('T', ' ')}` : t('no end date', 'بلا تاريخ انتهاء')].filter(Boolean).join(' · ')
    : t('always', 'دائمًا'))
  // `live` is the SERVER's answer, not a re-derivation here: an expired discount that the admin renders as active is
  // exactly the disagreement that gets support calls.
  const mark = (d) => (d.live ? { tone: 'done', Icon: IcCheckCircle, label: t('Live', 'يعمل') }
    : d.active ? { tone: 'wait', Icon: IcClock, label: t('Not live now', 'لا يعمل الآن') }
      : { tone: 'off', Icon: IcXCircle, label: t('Off', 'موقوف') })
  const actions = (d, grow) => (
    <>
      <Btn sm className={grow ? 'ax-grow' : ''} onClick={() => onToggle(d)}>{d.active ? t('Switch off', 'إيقاف') : t('Switch on', 'تشغيل')}</Btn>
      <Btn sm className={grow ? 'ax-grow' : ''} Icon={IcEdit} onClick={() => onEdit(d)}>{t('Edit', 'تعديل')}</Btn>
      <IconBtn label={t(`Delete ${d.label}`, `حذف ${d.label}`)} Icon={IcTrash} size={17} onClick={() => onRemove(d)} />
    </>
  )
  return (
    <section className="ax-stack" style={{ gap: '0.75rem' }}>
      <div>
        <h2 className="ax-h2">{title} <span className="ax-tag">{rows.length}</span></h2>
        <p className="ax-note">{note}</p>
      </div>
      {!rows.length ? <Empty title={empty} /> : (
        <>
          <div className="ax-card ax-desk">
            <div className="admin-table-wrap">
              <table className="admin-table ax-table">
                <thead>
                  <tr>
                    <th scope="col">{t('Discount', 'الخصم')}</th>
                    <th scope="col" className="ax-num">{t('Off', 'القيمة')}</th>
                    <th scope="col">{t('Applies to', 'ينطبق على')}</th>
                    <th scope="col" className="ax-num">{t('Used', 'الاستخدام')}</th>
                    <th scope="col">{t('When', 'المدة')}</th>
                    <th scope="col">{t('State', 'الحالة')}</th>
                    <th scope="col" className="ax-fit"><span className="sr-only">{t('Actions', 'إجراءات')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} data-discount={d.id} className={d.active ? undefined : 'ax-row--dim'}>
                      <td>
                        <span className="ax-cell-main">{d.label}</span>
                        {d.code && <span className="ax-cell-sub"><code className="ax-tag ax-mono">{d.code}</code></span>}
                      </td>
                      <td className="ax-num ax-strong">{worth(d)}</td>
                      <td>{terms(d)}</td>
                      <td className="ax-num">{used(d)}</td>
                      <td className="ax-money" style={{ whiteSpace: 'normal', fontSize: '0.8125rem' }}>{when(d)}</td>
                      <td><Mark {...mark(d)}>{mark(d).label}</Mark></td>
                      <td className="ax-fit"><span className="ax-row" style={{ flexWrap: 'nowrap', gap: '0.4rem' }}>{actions(d)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="m-list">
            {rows.map((d) => (
              <div key={d.id} className="m-row" data-discount={d.id}>
                <div className="m-row__top">
                  <span className="m-row__title">{d.label}</span>
                  <span className="ax-strong">{worth(d)}</span>
                </div>
                <div className="m-row__meta">
                  {d.code && <><code className="ax-tag ax-mono">{d.code}</code> · </>}{terms(d)} · {t('used', 'استُخدم')} {used(d)}
                </div>
                <div className="m-row__meta"><Mark {...mark(d)}>{mark(d).label}</Mark> <span className="ax-money" style={{ whiteSpace: 'normal' }}>{when(d)}</span></div>
                <div className="ax-row" style={{ marginTop: '0.35rem' }}>{actions(d, true)}</div>
              </div>
            ))}
          </div>
        </>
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
          <h2 id={titleId} className="text-lg font-bold text-slate-900">{form.id ? (ar ? 'تعديل الخصم' : 'Edit discount') : (ar ? 'خصم جديد' : 'New discount')}</h2>
          <button type="button" onClick={requestClose} aria-label={ar ? 'إغلاق' : 'Close'} className="flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-700">
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[['code', ar ? 'كود يكتبه العميل' : 'A code they type'], ['auto', ar ? 'يُطبَّق تلقائيًا' : 'Applies itself']].map(([k, label]) => (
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
            <span className="text-xs font-semibold text-slate-600">{ar ? 'الكود' : 'Code'}</span>
            <input
              value={form.code}
              onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="SAVE10" required
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 font-mono text-sm uppercase outline-none focus:border-indigo-400"
            />
            <span className="mt-1 block text-xs text-slate-500">
              {ar ? 'حروف إنجليزية وأرقام فقط. لا فرق عند العميل بين الحروف الكبيرة والصغيرة.' : 'Letters and numbers only. Case does not matter to the customer — it is stored uppercase.'}
            </span>
          </label>
        )}

        <label className="block">
          <span className="text-xs font-semibold text-slate-600">{ar ? 'الاسم' : 'Name'}</span>
          <input
            value={form.label} onChange={(e) => set('label', e.target.value)} required
            placeholder={ar ? 'خصم الترحيب 10%' : '10% welcome offer'}
            className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
          />
          <span className="mt-1 block text-xs text-slate-500">
            {ar ? 'يراه العميل عند إتمام الطلب وفي الفاتورة.' : 'The customer sees this at checkout and on the invoice.'}
          </span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">{ar ? 'نوع الخصم' : 'Kind of discount'}</span>
            <select
              value={form.type} onChange={(e) => set('type', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            >
              <option value="percent">{ar ? 'نسبة مئوية' : 'Percentage off'}</option>
              <option value="fixed">{ar ? 'مبلغ ثابت (د.ك)' : 'Fixed amount off (KWD)'}</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">
              {form.type === 'percent' ? (ar ? 'النسبة (1–90)' : 'Percent (1–90)') : (ar ? 'المبلغ بالدينار' : 'Amount in KWD')}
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
            <span className="text-xs font-semibold text-slate-600">{ar ? 'أقل قيمة للطلب (د.ك)' : 'Minimum order (KWD)'}</span>
            <input
              type="number" step="0.001" min="0" value={form.min_order}
              onChange={(e) => set('min_order', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
            <span className="mt-1 block text-xs text-slate-500">{ar ? '0 يعني بلا حدّ أدنى.' : '0 means no minimum.'}</span>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">{ar ? 'عدد مرات الاستخدام' : 'Times it may be used'}</span>
            <input
              type="number" step="1" min="0" value={form.usage_limit}
              onChange={(e) => set('usage_limit', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
            <span className="mt-1 block text-xs text-slate-500">{ar ? '0 يعني بلا حدّ.' : '0 means unlimited.'}</span>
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
            <span className="text-xs font-semibold text-slate-600">{ar ? 'يبدأ (بتوقيت الكويت، اختياري)' : 'Starts (Kuwait time, optional)'}</span>
            <input
              type="datetime-local" value={form.starts_at} onChange={(e) => set('starts_at', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">{ar ? 'ينتهي (بتوقيت الكويت، اختياري)' : 'Ends (Kuwait time, optional)'}</span>
            <input
              type="datetime-local" value={form.ends_at} onChange={(e) => set('ends_at', e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </label>
        </div>
        <p className="-mt-2 text-xs text-slate-500">
          {ar
            ? 'الأوقات بتوقيت الكويت، وهو توقيت المتجر. يبدأ الخصم وينتهي في الساعة التي تكتبها.'
            : 'Times are Kuwait time, the clock the shop runs on. A discount starts and ends at the hour you type.'}
        </p>

        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input
            type="checkbox" checked={!!form.active}
            onChange={(e) => set('active', e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          {ar ? 'مفعّل' : 'Switched on'}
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
            {ar ? 'إلغاء' : 'Cancel'}
          </button>
          <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40">
            {busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'حفظ' : 'Save')}
          </button>
        </div>
      </form>
    </div>
  )
}
