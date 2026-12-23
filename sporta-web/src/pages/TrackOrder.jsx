import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { ltr } from '../lib/bidi'
import { formatKWD } from '../lib/format'
import { phpOrderStatus } from '../lib/backend'
import { usePageMeta } from '../lib/seo'

// The delivery steps, in order. A status the server does not list is never drawn as a step.
const STEP_ORDER = ['unfulfilled', 'packed', 'shipped', 'delivered']

// A server timestamp is "YYYY-MM-DD HH:MM:SS" in UTC; shown in Kuwait time, in the page's language.
function dayOf(value, lang) {
  if (!value) return ''
  const d = new Date(String(value).replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-KW', {
      timeZone: 'Asia/Kuwait', dateStyle: 'medium', timeStyle: 'short',
    }).format(d)
  } catch {
    return ''
  }
}

// PROGRESS (owner request 2026-12-12: "improve order tracking inside profile user", option 1): the four delivery steps as a
// progress bar. Each step that has been reached shows the day it was reached (from the order's own event list). A cancelled
// order says so instead. The bar is a list, and the current step is marked for screen readers.
function Progress({ row, lang, t }) {
  if (row.fulfilment_status === 'cancelled') {
    return <p className="mt-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">{t.cancelled}</p>
  }
  const current = STEP_ORDER.indexOf(row.fulfilment_status)
  if (current < 0) return null
  const when = {}
  for (const e of row.events || []) if (e && e.status && e.occurred_at && !when[e.status]) when[e.status] = e.occurred_at
  const placed = dayOf(when.unfulfilled || row.created_at, lang)
  return (
    <div className="mt-5">
      <p className="text-sm font-semibold text-slate-800">{t.progress}</p>
      {placed && <p className="mt-0.5 text-xs text-slate-500">{t.placed.replace('{d}', placed)}</p>}
      <ol className="mt-3 grid grid-cols-4 gap-1" aria-label={t.progress}>
        {STEP_ORDER.map((s, i) => {
          const reached = i <= current
          const stamp = dayOf(when[s], lang)
          return (
            <li key={s} aria-current={i === current ? 'step' : undefined} className="min-w-0 text-center">
              <span
                aria-hidden="true"
                className={`mx-auto block h-2.5 w-full rounded-full ${reached ? 'bg-brand-bright' : 'bg-slate-200'}`}
              />
              <span className={`mt-2 block text-[11px] font-semibold leading-tight ${reached ? 'text-slate-900' : 'text-slate-500'}`}>
                {t.steps[s]}
              </span>
              {stamp && <span className="mt-0.5 block text-[10px] leading-tight text-slate-500">{stamp}</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

// Order tracking by the track id shown after checkout. Reads status through the
// get_order_status RPC (orders are not client-readable under RLS).
export default function TrackOrder() {
  const { t, lang } = useLang()
  // "Open full order" in Sporta AI and the links in the shop's messages name the order in the address: it is looked up at once.
  const [id, setId] = useState(() => { const p = new URLSearchParams(window.location.search); return (p.get('id') || p.get('trackid') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 30) })
  const [state, setState] = useState({ status: 'idle' })
  // The search snippet is the full sentence written for it (t.seo.track). The
  // on-page line (t.track.sub) is a 32-character instruction and makes a poor result.
  // An order lookup is a private page, not a landing page: noindex (SEO brief, 2026-12-18).
  usePageMeta({ title: t.track.title, description: t.seo.track, path: '/track', robots: 'noindex, follow' })

  // ONE ANSWER COUNTS: THE LAST QUESTION ASKED.
  //
  // Every lookup used to apply its own answer whenever it arrived. Track order A (a slow reply), then B (a fast one):
  // B's card appeared, then A's reply landed and replaced it, while the box above said B. The shopper read the wrong
  // order's status next to the number they had just typed. Each lookup now takes a ticket and only the newest ticket
  // may write the result; leaving the page also invalidates the ticket, so a late reply is not applied to nothing.
  const ticket = useRef(0)
  useEffect(() => () => { ticket.current += 1 }, [])
  useEffect(() => { if (id) submit() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e?.preventDefault()
    const trackId = id.trim()
    if (!trackId) return
    const mine = ++ticket.current
    setState({ status: 'loading' })
    try {
      const row = await phpOrderStatus(trackId)
      if (mine !== ticket.current) return
      if (!row) return setState({ status: 'notfound' })
      // The row does not carry the track id — it IS the query. Put it back so
      // the card can print the number that was actually looked up.
      setState({ status: 'found', row: { ...row, track_id: trackId } })
    } catch {
      if (mine === ticket.current) setState({ status: 'error' })
    }
  }

  const badge = {
    paid: 'bg-brand-light text-brand-dark',
    pending: 'bg-amber-100 text-amber-700',
    failed: 'bg-rose-100 text-rose-700',
  }

  return (
    <section className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-3xl font-extrabold text-slate-900">{t.track.title}</h1>
      <p className="mt-2 text-slate-500">{t.track.sub}</p>

      <form onSubmit={submit} className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input
          value={id}
          onChange={(e) => setId(e.target.value)}
          placeholder={t.track.placeholder}
          aria-label={t.track.placeholder}
          className="flex-1 rounded-full border border-black/15 bg-white px-5 py-3 outline-none focus:border-brand-dark"
        />
        <button className="btn btn-primary w-full sm:w-auto">{t.track.cta}</button>
      </form>

      <div className="mt-8">
        {state.status === 'loading' && <div className="skeleton h-20 rounded-2xl" />}
        {state.status === 'notfound' && <p className="text-slate-600">{t.track.notfound}</p>}
        {state.status === 'error' && <p className="text-slate-600">{t.track.error}</p>}
        {state.status === 'found' && (
          <div className="card p-6">
            <div className="flex items-center justify-between gap-3">
              {/* The order number is a Latin run: isolated so Arabic cannot
                  reorder it, and slate-600 because slate-500 on this card was
                  under the contrast floor. */}
              <span dir="ltr" className="font-mono text-sm text-slate-600">{ltr(state.row.track_id)}</span>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${badge[state.row.payment_status] || ''}`}>
                {t.track.states[state.row.payment_status] || state.row.payment_status}
              </span>
            </div>
            {/* formatKWD, not a hand-built string: "10.000 KWD" put the
                currency on the wrong side in Arabic and used the wrong digits.
                Intl knows where د.ك goes. */}
            <p className="text-accent mt-3 font-display text-2xl font-extrabold tabular-nums">
              {formatKWD(state.row.amount, lang)}
            </p>
            <Progress row={state.row} lang={lang} t={t.track} />
            <Link
              to={`/invoice/${encodeURIComponent(state.row.track_id)}`}
              className="text-accent mt-4 inline-block text-sm font-semibold underline underline-offset-2"
            >
              {t.invoice.view}
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}
