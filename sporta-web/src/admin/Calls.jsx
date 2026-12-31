import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCalls, saveCall, markCallDone } from './api'
import { Notice } from './Notice'
import { Btn, Empty, Field, PageHead, SkeletonList, useT } from './ui'

// The call log: who rang the shop's phone line, why, the order it concerned, and any callback owed.
//
// It records calls; it does not make them. Nothing here dials a number or records audio: a telephone
// provider is a separate decision. Callbacks are typed in Kuwait time (the shop's clock) and the server
// stores them in UTC.

const REASONS = [
  ['order', 'An order', 'طلب'],
  ['delivery', 'Delivery', 'التوصيل'],
  ['return', 'Return or exchange', 'إرجاع أو استبدال'],
  ['product', 'A product', 'منتج'],
  ['payment', 'Payment', 'الدفع'],
  ['other', 'Something else', 'أخرى'],
]
const OUTCOMES = [
  ['answered', 'Answered', 'تمت الإجابة'],
  ['callback', 'Callback owed', 'مكالمة متابعة'],
  ['missed', 'Missed', 'لم يُرد'],
  ['closed', 'Closed', 'مغلقة'],
]

const BLANK = { caller_phone: '', caller_name: '', reason: 'order', order_ref: '', outcome: 'answered', notes: '', callback_date: '', callback_time: '' }

// The form sends the Kuwait wall time the boxes show; the server converts it to UTC.
function kuwaitStamp(date, time) {
  return date && time ? `${date}T${time}` : ''
}

// The UTC stamp the server returns, read as Kuwait time for the list.
function showKuwait(utc) {
  if (!utc) return ''
  const d = new Date(String(utc).replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return String(utc)
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuwait', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d)
}

export default function Calls() {
  const t = useT()
  const [state, setState] = useState({ loading: true })
  const [form, setForm] = useState(BLANK)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [busyId, setBusyId] = useState(0)

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }))
    const r = await fetchCalls()
    if (r.error || r.needsMigration || r.signedOut) setState({ loading: false, error: r.error ?? null, needsMigration: r.needsMigration, signedOut: r.signedOut })
    else setState({ loading: false, owed: r.owed, recent: r.recent })
  }, [])

  useEffect(() => { load() }, [load])

  // Quiet refresh: every 30 s and when the tab comes back, the lists are read again in the background.
  // It never clears the form, never shows the loading state again, and keeps the last good lists if a read fails.
  // It waits while the tab is hidden or while a save or a Done click is in progress.
  const busyRef = useRef(false)
  busyRef.current = saving || busyId !== 0
  useEffect(() => {
    let alive = true
    const quiet = async () => {
      if (!alive || document.hidden || busyRef.current) return
      const r = await fetchCalls()
      if (!alive || r.error || r.needsMigration || r.signedOut) return
      setState((s) => ({ ...s, loading: false, owed: r.owed, recent: r.recent }))
    }
    const timer = setInterval(quiet, 30000)
    const onShow = () => { if (!document.hidden) quiet() }
    document.addEventListener('visibilitychange', onShow)
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onShow) }
  }, [])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setFormError('')
    const body = {
      caller_phone: form.caller_phone,
      caller_name: form.caller_name,
      reason: form.reason,
      order_ref: form.order_ref,
      outcome: form.outcome,
      notes: form.notes,
      callback_due: form.outcome === 'callback' ? kuwaitStamp(form.callback_date, form.callback_time) : '',
    }
    setSaving(true)
    const r = await saveCall(body)
    setSaving(false)
    if (r.error || !r.call) {
      setFormError(r.error ?? t('The call was not saved. Check the phone number and the other fields.', 'لم تُحفظ المكالمة. تحقق من رقم الهاتف والحقول الأخرى.'))
      return
    }
    setForm(BLANK)
    load()
  }

  async function done(id) {
    setBusyId(id)
    const r = await markCallDone(id)
    setBusyId(0)
    if (r.error) setFormError(r.error)
    load()
  }

  if (state.loading && !state.owed) return <SkeletonList rows={4} label={t('Loading calls', 'جارٍ تحميل المكالمات')} />
  if (state.needsMigration) return <Notice tone="warn" title={t('The call log is not installed yet', 'سجل المكالمات غير مثبّت بعد')}>{t('The database needs its calls table. The owner runs the database step first.', 'قاعدة البيانات تحتاج جدول المكالمات. يشغّل المالك خطوة قاعدة البيانات أولًا.')}</Notice>
  if (state.signedOut) return <Notice tone="error" title={t('Sign in again', 'سجّل الدخول مرة أخرى')}>{t('Your session ended.', 'انتهت جلستك.')}</Notice>
  if (state.error) return <Notice tone="error" title={t('Cannot load the calls', 'تعذّر تحميل المكالمات')}>{state.error}</Notice>

  return (
    <>
      <PageHead title={t('Calls', 'المكالمات')} sub={t('What the shop phone line was asked, and the callbacks still owed.', 'ما سُئل عنه خط الهاتف، والمكالمات التي لم تُرَدّ بعد.')} />

      {/* data-sporta-nobar: this form has its own Save button; the shared sticky save bar must not copy it. */}
      <form onSubmit={submit} data-sporta-nobar="1" className="ax-card" style={{ padding: '1rem', display: 'grid', gap: '1rem' }}>
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>{t('Log a call', 'سجّل مكالمة')}</h2>
        <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(13rem, 1fr))', alignItems: 'end' }}>
          <Field id="call-phone" label={t('Phone', 'الهاتف')}>
            <input id="call-phone" dir="ltr" inputMode="tel" value={form.caller_phone} onChange={set('caller_phone')} placeholder="9xxxxxxx" required />
          </Field>
          <Field id="call-name" label={t('Name (optional)', 'الاسم (اختياري)')}>
            <input id="call-name" value={form.caller_name} onChange={set('caller_name')} maxLength={80} />
          </Field>
          <Field id="call-reason" label={t('Reason', 'السبب')}>
            <select id="call-reason" value={form.reason} onChange={set('reason')}>
              {REASONS.map(([v, en, ar]) => <option key={v} value={v}>{t(en, ar)}</option>)}
            </select>
          </Field>
          <Field id="call-order" label={t('Order number (optional)', 'رقم الطلب (اختياري)')}>
            <input id="call-order" dir="ltr" value={form.order_ref} onChange={set('order_ref')} maxLength={40} />
          </Field>
          <Field id="call-outcome" label={t('Outcome', 'النتيجة')}>
            <select id="call-outcome" value={form.outcome} onChange={set('outcome')}>
              {OUTCOMES.map(([v, en, ar]) => <option key={v} value={v}>{t(en, ar)}</option>)}
            </select>
          </Field>
          {form.outcome === 'callback' && (
            <>
              <Field id="call-date" label={t('Call back on (Kuwait time)', 'مكالمة المتابعة في (توقيت الكويت)')}>
                <input id="call-date" type="date" value={form.callback_date} onChange={set('callback_date')} required />
              </Field>
              <Field id="call-time" label={t('At', 'في الساعة')}>
                <input id="call-time" type="time" value={form.callback_time} onChange={set('callback_time')} required />
              </Field>
            </>
          )}
        </div>
        <Field id="call-notes" label={t('Notes', 'ملاحظات')}>
          <textarea id="call-notes" rows={3} value={form.notes} onChange={set('notes')} maxLength={1000} />
        </Field>
        {formError && <p role="alert" style={{ color: '#b34d00', margin: 0 }}>{formError}</p>}
        <div><Btn kind="primary" type="submit" disabled={saving}>{saving ? t('Saving…', 'جارٍ الحفظ…') : t('Save call', 'احفظ المكالمة')}</Btn></div>
      </form>

      <section aria-labelledby="calls-owed" style={{ marginTop: '1.5rem' }}>
        <h2 id="calls-owed" style={{ fontSize: '1.05rem' }}>{t('Callbacks owed', 'مكالمات متابعة مستحقة')}</h2>
        {state.owed.length === 0
          ? <Empty title={t('No callbacks owed', 'لا توجد مكالمات متابعة مستحقة')} />
          : (
            <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '.5rem' }}>
              {state.owed.map((c) => (
                <li key={c.id} className="ax-card" style={{ padding: '.75rem', display: 'flex', gap: '.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: '12rem' }}>
                    <strong dir="ltr">{c.caller_phone}</strong> {c.caller_name && <span>· {c.caller_name}</span>}
                    <div style={{ fontSize: '.9rem' }}>{t('Due', 'مستحقة')}: {showKuwait(c.callback_due)} · {c.order_ref ? `${c.order_ref} · ` : ''}{c.notes}</div>
                  </div>
                  <Btn kind="primary" sm disabled={busyId === c.id} onClick={() => done(c.id)}>{t('Done', 'تمّت')}</Btn>
                </li>
              ))}
            </ul>
          )}
      </section>

      <section aria-labelledby="calls-recent" style={{ marginTop: '1.5rem' }}>
        <h2 id="calls-recent" style={{ fontSize: '1.05rem' }}>{t('Recent calls', 'آخر المكالمات')}</h2>
        {state.recent.length === 0
          ? <Empty title={t('No calls logged yet', 'لم تُسجَّل مكالمات بعد')} />
          : (
            <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '.5rem' }}>
              {state.recent.map((c) => (
                <li key={c.id} className="ax-card" style={{ padding: '.75rem' }}>
                  <strong dir="ltr">{c.caller_phone}</strong> {c.caller_name && <span>· {c.caller_name}</span>}
                  <div style={{ fontSize: '.9rem' }}>{showKuwait(c.created_at)} · {c.reason}{c.order_ref ? ` · ${c.order_ref}` : ''} · {c.outcome}{c.callback_done ? ` · ${t('callback done', 'تمت المتابعة')}` : ''}</div>
                  {c.notes && <div style={{ fontSize: '.9rem' }}>{c.notes}</div>}
                </li>
              ))}
            </ul>
          )}
      </section>
    </>
  )
}
