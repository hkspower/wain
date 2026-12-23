import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { OrderHelp, OrderSummary } from '../components/OrderParts'
import { IconCheck, IconClose } from '../components/icons'
import { cleanOrderId, forgetOrder, orderInAddress, orderPath, recentOrders, returnsOpen, trackView, whatsappLink, within } from '../lib/orders'
import { formatKWD, formatServerDateTime } from '../lib/format'
import { phpContent, phpOrderInvoice } from '../lib/backend'
import { phpOrderStatus } from '../lib/backend'
import { usePageMeta } from '../lib/seo'

// ORDER TRACKING (ORDER PAGES 1223), by the order number of the confirmation page.
//
// THE ADDRESS NAMES THE ORDER. /track?id=<number> (and ?trackid=<number>, which the bank's own pages and older links
// use) loads that order at once; pressing Track puts the number in the address; the back button goes to the lookup
// before. So a link from the confirmation, from Sporta AI or from a message opens the order itself and not an empty
// box, and a reload keeps what is on screen. (It used to read nothing from the address: every such link opened the
// empty form.)
//
// WHAT IS SHOWN is the server's: the state of the order and of its payment (?r=status), and what is in it from the
// public LIMITED invoice (?r=invoice), the same two answers the confirmation page draws. lib/orders.js trackView turns
// the state into the badge, the one sentence and the steps.

// The delivery steps as a list down the card: a mark, the step's name and the time it was reached. Down, not across:
// four names side by side on a phone were 11px, cut, and their dates 10px. A list holds any name in either language,
// and in Arabic it simply starts from the right. A step that is done carries a tick, the one the order is at is
// ringed, and each says so in words as well ("done", "now", "to come"), so they are not told apart by colour alone.
function Progress({ steps, lang, t }) {
  return (
    <div className="mt-5">
      <h2 className="op-h2">
        {t.progress} <span className="ms-1 text-sm font-normal text-slate-600">({t.kuwait})</span>
      </h2>
      <ol data-track-steps className="op-steps">
        {steps.map((s) => {
          const at = s.at ? formatServerDateTime(s.at, lang, '') : ''
          return (
            <li key={s.status} data-step={s.status} data-step-state={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
              <span aria-hidden="true" className="op-steps__mark">{s.state === 'done' && <IconCheck size={16} bold />}</span>
              <span className="op-steps__text">
                <span className="op-steps__name">{t.steps[s.status]}</span>
                <span className="sr-only"> ({t.stepState[s.state]})</span>
                {at && <span data-step-time className="op-steps__time">{at}</span>}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export default function TrackOrder() {
  const { t, lang } = useLang()
  const [id, setId] = useState('')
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

  const [params] = useSearchParams()
  const navigate = useNavigate()
  const asked = orderInAddress(params, ['id', 'trackid'])
  // Pressing Track on the number that is already shown asks again (a shopper watching an order move).
  const [round, setRound] = useState(0)
  const [recent, setRecent] = useState(() => recentOrders())

  // The box and the card follow the address BEFORE the page is painted (a layout effect), so a link that names an
  // order never shows the empty form first.
  useLayoutEffect(() => {
    const mine = ++ticket.current
    if (!asked) {
      setState({ status: 'idle' })
      return
    }
    setId(asked)
    setState({ status: 'loading', id: asked })
    ;(async () => {
      // The order's state is the answer the card cannot do without; the lines and the shop's number dress it and are
      // waited for a few seconds at most. The card is drawn once, whole, and nothing is slid into it afterwards.
      const [s, inv, content] = await Promise.all([
        within(phpOrderStatus(asked).then((row) => ({ row }), () => ({ failed: true })), 12000, { failed: true }),
        within(phpOrderInvoice(asked), 6000, null),
        within(phpContent(), 4000, null),
      ])
      if (mine !== ticket.current) return
      if (s.failed) setState({ status: 'error', id: asked })
      else if (!s.row) setState({ status: 'notfound', id: asked, content })
      else setState({ status: 'found', id: asked, row: s.row, inv, content })
    })()
  }, [asked, round])

  function submit(e) {
    e.preventDefault()
    const typed = cleanOrderId(id)
    if (!typed) return
    if (typed === asked) {
      setRound((r) => r + 1)
      return
    }
    navigate(linkTo(typed))
  }

  // The address of an order on this page. The rest of the address stays, and an English page says so in it
  // (lib/orders.js orderPath), so a reload, or the link sent to somebody, opens in the language being read.
  const linkTo = (order) => {
    const next = new URLSearchParams(params)
    next.delete('trackid')
    next.set('id', order)
    return orderPath(`/track?${next}`, lang)
  }

  const R = t.result
  const found = state.status === 'found' ? state : null
  const view = found ? trackView(found.row) : null
  // The number as the shop stores it, when the invoice gave it.
  const shown = found?.inv?.track_id ? String(found.inv.track_id) : state.id
  const wa = found ? whatsappLink(found.content, R.waText.replace('{id}', shown)) : null
  const waBare = state.status === 'notfound' ? whatsappLink(state.content, R.waTextBare) : null
  const policy = found?.content?.returns
  const returnsWord = policy && policy.allow_return === false ? t.returns.aExchange
    : policy && policy.allow_exchange === false ? t.returns.aReturn : t.track.returns
  const said = state.status === 'loading' ? t.track.looking
    : state.status === 'notfound' ? t.track.notfound
      : state.status === 'error' ? t.track.error
        : found ? t.track.notes[view.note] : ''

  return (
    <section data-order-page="track" data-state={state.status} className="op-page mx-auto w-full max-w-xl px-4 pb-12 pt-10 sm:pt-14">
      <h1 className="text-3xl font-extrabold text-slate-900">{t.track.title}</h1>
      <p className="mt-2 text-slate-600">{t.track.sub}</p>

      <form onSubmit={submit} noValidate className="mt-6">
        <label htmlFor="track-id" className="mb-1.5 block text-sm font-bold text-slate-900">{t.track.label}</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id="track-id" name="order" value={id} onChange={(e) => setId(e.target.value)}
            placeholder={t.track.placeholder} maxLength={64}
            autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="search"
            className="op-input min-w-0 flex-1"
          />
          <button className="btn btn-primary w-full sm:w-auto">{t.track.cta}</button>
        </div>
      </form>

      {recent.length > 0 && (
        <div data-track-recent className="mt-5">
          <h2 className="text-sm font-bold text-slate-900">{t.track.recent}</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {recent.map((o) => (
              <li key={o.id} className="op-chip">
                <Link to={linkTo(o.id)} dir="ltr" aria-current={o.id === asked ? 'true' : undefined} className="op-chip__go">{o.id}</Link>
                <button
                  type="button" className="op-chip__x" aria-label={t.track.forget.replace('{id}', o.id)}
                  onClick={() => setRecent(forgetOrder(o.id))}
                >
                  <IconClose size={16} />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-sm text-slate-600">{t.track.recentNote}</p>
        </div>
      )}

      {/* One line a screen reader hears for each lookup: looking, then what was found. */}
      <p role="status" aria-live="polite" className="sr-only">{said}</p>

      <div className="mt-8" data-track-result>
        {state.status === 'loading' && <div aria-hidden="true" className="skeleton h-72 rounded-3xl" />}

        {state.status === 'notfound' && (
          <div data-track-missing className="op-panel">
            <p className="font-semibold text-slate-900">{t.track.notfound}</p>
            <p className="mt-1 text-sm text-slate-600">{t.track.notfoundHelp}</p>
            <OrderHelp wa={waBare} t={t} ask={false} className="mt-1 justify-start" />
          </div>
        )}

        {state.status === 'error' && (
          <div data-track-error className="op-panel">
            <p className="font-semibold text-slate-900">{t.track.error}</p>
            <button type="button" onClick={() => setRound((r) => r + 1)} className="btn btn-ghost mt-3 text-slate-900">{R.retry}</button>
          </div>
        )}

        {found && (
          <article data-track-card className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-600">{t.track.label}</p>
                <p className="op-number"><span dir="ltr" data-order-id>{shown}</span></p>
              </div>
              <span data-track-pay={view.badge} className={`op-badge ${view.badge === 'paid' || view.badge === 'cash' ? 'op-badge--good' : ''}`}>
                {t.track.pay[view.badge]}
              </span>
            </div>

            {/* formatKWD, not a hand-built string: Intl knows where the currency goes in each language. */}
            <p className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span data-track-amount className="amount text-accent font-display text-2xl font-extrabold tabular-nums">{formatKWD(found.row.amount, lang)}</span>
              <span data-track-amount-note className="text-sm text-slate-600">{view.due ? t.track.due : t.track.total}</span>
            </p>

            <p data-track-note className="mt-3 text-slate-900">{t.track.notes[view.note]}</p>

            {view.steps && <Progress steps={view.steps} lang={lang} t={t.track} />}

            {found.inv && (
              <OrderSummary
                inv={found.inv} amount={found.row.amount} lang={lang} t={t} className="mt-5"
                totalLabel={view.due ? R.totalCash : view.badge === 'paid' ? R.totalPaid : t.cart.total}
              />
            )}

            <div data-track-links className="mt-4 flex flex-wrap gap-x-6">
              <Link to={orderPath(`/invoice/${encodeURIComponent(shown)}`, lang)} data-track-invoice className="op-link">{t.invoice.view}</Link>
              {/* Only while the owner's return window is open (lib/orders.js returnsOpen). */}
              {returnsOpen(view, policy) && <Link to={orderPath('/returns', lang)} data-track-returns className="op-link">{returnsWord}</Link>}
            </div>
            <OrderHelp wa={wa} t={t} className="justify-start" />
          </article>
        )}
      </div>
    </section>
  )
}
