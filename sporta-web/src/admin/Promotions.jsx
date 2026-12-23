import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchAllProducts, fetchTopbar, saveProduct, saveSettings } from './api'
import { Notice } from './Notice'
import { Thumb, useShopPhotos } from './photos'
import { utcToKuwaitInput, kuwaitInputToUtc } from '../lib/format'
import {
  Btn, Empty, Field, Mark, Modal, Money, PageHead, SkeletonList, useT, kwd,
  IcCheckCircle, IcClock, IcRing, IcSearch, IcStar, IcXCircle,
  IcUp, IcDown,
} from './ui'

// Promotions: what the shop is pushing right now.
//
// Three things, because they are the three surfaces a promotion actually uses:
//   * the ANNOUNCEMENT BAR — the strip across the top of every page;
//   * a SALE PRICE on a product — "was 12.000, now 9.000", optionally dated;
//   * FEATURED products — the row the home page leads with.
//
// The sale price is the one with teeth. It is not a label: checkout charges it,
// computed on the server from the same row the shop displays, so the price the
// customer sees and the price the bank is asked for cannot disagree. And it is
// stored ALONGSIDE the list price rather than replacing it, so ending a sale is
// switching it off — nobody has to remember what the original price was.

// KUWAIT TIME IN, UTC OUT. The server stores and compares every window in UTC; a date box holds Kuwait time, the clock
// the shop runs on, and lib/format.js converts. Kuwait is UTC+3 all year.
const toInput = (v) => utcToKuwaitInput(v)
// A stored UTC stamp, sent back exactly as it came ("YYYY-MM-DD HH:MM").
const keepUtc = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '')
const utcStamp = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '')
const utcNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ')
// A window, read the way the server reads it (store_window_open): from its start to its end, both in UTC.
function windowState(from, to, now) {
  const a = utcStamp(from)
  const b = utcStamp(to)
  if (a && a > now) return 'soon'
  if (b && b < now) return 'ended'
  return 'live'
}
const BAR_BLANK = { enabled: false, text_en: '', text_ar: '', href: '', starts_at: '', ends_at: '', tone: 'brand', show_dot: true, alignment: 'center' }
// The bar as the shop draws it, for the preview (the shop's own colours: the logo orange, the charcoal, a light grey).
const TONE = {
  brand: { background: '#FF7B17', color: '#171A1E' },
  ink: { background: '#171A1E', color: '#FFFFFF' },
  silver: { background: '#E8EAED', color: '#171A1E' },
}

export default function Promotions() {
  const t = useT()
  const photos = useShopPhotos()
  const [state, setState] = useState({ loading: true, rows: [] })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [q, setQ] = useState('')
  const [sale, setSale] = useState(null) // the product whose sale is being edited

  // Only the first load shows the skeleton. A refresh keeps the screen mounted, so the controls, their focus and
  // anything typed into them survive, and shows a small "Updating…" line instead.
  const load = useCallback(async () => {
    setBusy(true)
    const p = await fetchAllProducts()
    setState({ loading: false, rows: p.rows, error: p.error, needsMigration: p.needsMigration })
    setBusy(false)
  }, [])
  useEffect(() => { load() }, [load])

  // A product as the save wants it: whole, with the sale window as the server keeps it (see the note below).
  const whole = (p, patch) => ({
    ...p,
    sale_price: p.sale_price ?? '',
    sale_starts_at: keepUtc(p.sale_starts_at),
    sale_ends_at: keepUtc(p.sale_ends_at),
    ...patch,
  })

  // Moving a featured product trades places with its neighbour. The row is then numbered 0, 1, 2 … as it stands, and
  // only the products whose number changed are saved: nobody types an order number.
  async function moveFeatured(list, i, d) {
    const j = i + d
    if (j < 0 || j >= list.length || busy) return
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    setBusy(true)
    for (let k = 0; k < next.length; k++) {
      if (Number(next[k].featured_sort ?? 0) === k) continue
      const r = await saveProduct(whole(next[k], { featured_sort: k }))
      if (r.error) { setMsg({ tone: 'error', text: r.error }); break }
    }
    load()
  }

  async function patchProduct(p, patch) {
    // saveProduct is a full save, so the row is sent back whole with the one field changed. Sending a partial would
    // blank everything omitted.
    //
    // THE SALE WINDOW GOES BACK AS IT CAME, IN UTC. This used to send it through the Kuwait-time converter, and the
    // server read those digits as UTC: every change made from this screen (featuring a product, moving it in the row)
    // pushed that product's sale three hours later, start and end, each time.
    const r = await saveProduct(whole(p, patch))
    if (r.error) { setMsg({ tone: 'error', text: r.error }); return false }
    setMsg(null)
    load()
    return true
  }

  const now = utcNow()
  const nameOf = (p) => (t.ar ? p.name_ar || p.name_en : p.name_en || p.name_ar)
  const onSale = useMemo(() => state.rows.filter((p) => p.sale_price), [state.rows])
  const featured = useMemo(() => state.rows.filter((p) => Number(p.featured)).sort((a, b) => (a.featured_sort ?? 0) - (b.featured_sort ?? 0)), [state.rows])
  const search = q.trim().toLowerCase()
  const matches = search ? state.rows.filter((p) => `${p.name_en} ${p.name_ar} ${p.slug}`.toLowerCase().includes(search)) : []

  if (state.loading) return <SkeletonList rows={6} label={t('Loading the promotions…', 'جارٍ تحميل العروض…')} />
  if (state.needsMigration) {
    return (
      <Notice tone="warn" title="The promotions columns are not installed yet">
        Import <code className="rounded bg-amber-100 px-1 font-mono text-[.85em]">api/promo.mysql.sql</code>{' '}
        once in phpMyAdmin — hPanel → Databases → phpMyAdmin → your database → Import. Safe to re-run.
      </Notice>
    )
  }
  if (state.error) return <Notice tone="error" title={t('Cannot load the catalogue', 'تعذّر تحميل الكتالوج')}>{state.error}</Notice>

  const saleMark = (p) => {
    const s = windowState(p.sale_starts_at, p.sale_ends_at, now)
    if (!Number(p.active)) return { tone: 'off', Icon: IcXCircle, label: t('Hidden from the shop', 'مخفي عن المتجر') }
    if (s === 'ended') return { tone: 'off', Icon: IcXCircle, label: t('Ended', 'انتهى') }
    if (s === 'soon') return { tone: 'wait', Icon: IcClock, label: t('Not started yet', 'لم يبدأ بعد') }
    return { tone: 'done', Icon: IcCheckCircle, label: t('Live now', 'يعمل الآن') }
  }
  const windowText = (p) => {
    const from = p.sale_starts_at ? toInput(p.sale_starts_at).replace('T', ' ') : ''
    const to = p.sale_ends_at ? toInput(p.sale_ends_at).replace('T', ' ') : ''
    return [from && `${t('from', 'من')} ${from}`, to ? `${t('until', 'حتى')} ${to}` : t('no end date', 'بلا تاريخ انتهاء')].filter(Boolean).join(' · ')
  }
  const offPct = (p) => Math.round((1 - Number(p.sale_price) / Number(p.price)) * 100)

  return (
    <div className="ax-stack" style={{ gap: '2rem' }}>
      <PageHead
        title={t('Promotions', 'العروض')}
        sub={t('The bar across the top of the shop, sale prices, and the row the home page leads with.', 'الشريط في أعلى المتجر، وأسعار التخفيض، والصف الذي تبدأ به الصفحة الرئيسية.')}
      >
        {/* Reserved, so the page does not jump while a refresh runs. */}
        <span role="status" className="ax-note" style={{ minWidth: '5rem', textAlign: 'end' }}>{busy ? t('Updating…', 'جارٍ التحديث…') : ''}</span>
      </PageHead>

      {msg && <Notice tone={msg.tone === 'ok' ? 'info' : 'error'}>{msg.text}</Notice>}

      <TopBar />

      {/* ------------------------------------------------------------ on sale */}
      <section className="ax-stack" style={{ gap: '0.75rem' }}>
        <div>
          <h2 className="ax-h2">{t('On sale', 'عليها تخفيض')} <span className="ax-tag">{onSale.length}</span></h2>
          <p className="ax-note">{t('Checkout charges the sale price. The old price stays on the product, so ending a sale is one tap.', 'يُحاسَب العميل بسعر التخفيض. السعر القديم يبقى على المنتج، فإنهاء التخفيض بضغطة واحدة.')}</p>
        </div>
        {!onSale.length ? (
          <Empty title={t('Nothing is on sale', 'لا يوجد تخفيض الآن')} sub={t('Find a product below to put one on.', 'ابحث عن منتج في الأسفل لتضع عليه تخفيضًا.')} />
        ) : (
          <>
            <div className="ax-card ax-desk">
              <div className="admin-table-wrap">
                <table className="admin-table ax-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('Product', 'المنتج')}</th>
                      <th scope="col" className="ax-num">{t('Price', 'السعر')}</th>
                      <th scope="col" className="ax-num">{t('Sale price', 'سعر التخفيض')}</th>
                      <th scope="col" className="ax-num">{t('Off', 'الخصم')}</th>
                      <th scope="col">{t('When', 'المدة')}</th>
                      <th scope="col" className="ax-fit"><span className="sr-only">{t('Actions', 'إجراءات')}</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {onSale.map((p) => (
                      <tr key={p.id} data-slug={p.slug}>
                        <td><span className="ax-withthumb"><Thumb row={p} photos={photos} /><span className="ax-cell-main">{nameOf(p)}</span></span></td>
                        <td className="ax-num"><s className="ax-money">{kwd(p.price)}</s></td>
                        <td className="ax-num"><Money v={p.sale_price} strong /></td>
                        <td className="ax-num"><span className="ax-tag ax-tag--act">−{offPct(p)}%</span></td>
                        <td>
                          <Mark {...saleMark(p)}>{saleMark(p).label}</Mark>
                          <span className="ax-cell-sub ax-money" style={{ whiteSpace: 'normal' }}>{windowText(p)}</span>
                        </td>
                        <td className="ax-fit">
                          <span className="ax-row" style={{ flexWrap: 'nowrap' }}>
                            <Btn sm onClick={() => setSale(p)}>{t('Change', 'تعديل')}</Btn>
                            <Btn sm onClick={() => patchProduct(p, { sale_price: '' })}>{t('End sale', 'إنهاء التخفيض')}</Btn>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="m-list">
              {onSale.map((p) => (
                <div key={p.id} className="m-row" data-slug={p.slug}>
                  <div className="m-row__top">
                    <span className="ax-withthumb"><Thumb row={p} photos={photos} /><span className="m-row__title">{nameOf(p)}</span></span>
                    <span className="ax-tag ax-tag--act">−{offPct(p)}%</span>
                  </div>
                  <div className="m-row__meta"><s className="ax-money">{kwd(p.price)}</s> → <Money v={p.sale_price} strong /></div>
                  <div className="m-row__meta"><Mark {...saleMark(p)}>{saleMark(p).label}</Mark> <span className="ax-money" style={{ whiteSpace: 'normal' }}>{windowText(p)}</span></div>
                  <div className="ax-row" style={{ marginTop: '0.35rem' }}>
                    <Btn sm className="ax-grow" onClick={() => setSale(p)}>{t('Change', 'تعديل')}</Btn>
                    <Btn sm className="ax-grow" onClick={() => patchProduct(p, { sale_price: '' })}>{t('End sale', 'إنهاء التخفيض')}</Btn>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* ----------------------------------------------------------- featured */}
      <section className="ax-stack" style={{ gap: '0.75rem' }}>
        <div>
          <h2 className="ax-h2">{t('Featured', 'المنتجات المميّزة')} <span className="ax-tag">{featured.length}</span></h2>
          <p className="ax-note">{t('The row the home page leads with, in this order.', 'الصف الذي تبدأ به الصفحة الرئيسية، بهذا الترتيب.')}</p>
        </div>
        {!featured.length ? (
          <Empty title={t('Nothing featured yet', 'لا منتجات مميّزة بعد')} sub={t('Find a product below and feature it.', 'ابحث عن منتج في الأسفل وميّزه.')} />
        ) : (
          <ol className="ax-list" data-featured>
            {featured.map((p, i) => (
              <li key={p.id}>
                <span className="ax-tag" aria-hidden="true">{i + 1}</span>
                <Thumb row={p} photos={photos} />
                <span className="ax-grow">
                  <span className="ax-cell-main">{nameOf(p)}</span>
                  {!Number(p.active) && <span className="ax-cell-sub">{t('Hidden from the shop', 'مخفي عن المتجر')}</span>}
                </span>
                <Btn sm disabled={i === 0 || busy} aria-label={t(`Move ${nameOf(p)} up`, `انقل ${nameOf(p)} إلى أعلى`)} onClick={() => moveFeatured(featured, i, -1)}><IcUp size={16} /></Btn>
                <Btn sm disabled={i === featured.length - 1 || busy} aria-label={t(`Move ${nameOf(p)} down`, `انقل ${nameOf(p)} إلى أسفل`)} onClick={() => moveFeatured(featured, i, 1)}><IcDown size={16} /></Btn>
                <Btn sm onClick={() => patchProduct(p, { featured: false })}>{t('Remove', 'إزالة')}</Btn>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* ------------------------------------------------------------- picker */}
      <section className="ax-card ax-card--pad ax-stack" style={{ gap: '0.75rem' }}>
        <h2 className="ax-h2">{t('Put a product on sale, or feature it', 'ضع تخفيضًا على منتج، أو ميّزه')}</h2>
        <label className="ax-search">
          <span className="sr-only">{t('Search the catalogue', 'ابحث في المنتجات')}</span>
          <IcSearch size={17} />
          <input type="search" className="ax-field__input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search the catalogue…', 'ابحث في المنتجات…')} />
        </label>
        {search && !matches.length && <p className="ax-note">{t(`Nothing matches “${q}”.`, `لا شيء يطابق «${q}».`)}</p>}
        {matches.length > 40 && <p className="ax-note">{t(`Showing 40 of ${matches.length}. Refine the search to see the rest.`, `تعرض 40 من ${matches.length}. ضيّق البحث لرؤية الباقي.`)}</p>}
        {!!matches.length && (
          <ul className="ax-list" style={{ maxHeight: '24rem', overflowY: 'auto' }} data-picker>
            {matches.slice(0, 40).map((p) => (
              <li key={p.id} style={{ flexWrap: 'wrap' }}>
                <Thumb row={p} photos={photos} />
                <span className="ax-grow" style={{ minWidth: '10rem' }}>
                  <span className="ax-cell-main">{nameOf(p)}</span>
                  <span className="ax-cell-sub">
                    {p.sale_price ? <><s className="ax-money">{kwd(p.price)}</s> <Money v={p.sale_price} strong /></> : <Money v={p.price} />}
                    {!Number(p.active) && <> · {t('Hidden from the shop', 'مخفي عن المتجر')}</>}
                  </span>
                </span>
                <Btn sm Icon={Number(p.featured) ? IcStar : IcRing} aria-pressed={!!Number(p.featured)}
                  onClick={() => patchProduct(p, Number(p.featured) ? { featured: false } : { featured: true, featured_sort: featured.length })}>
                  {Number(p.featured) ? t('Featured', 'مميّز') : t('Feature', 'ميّزه')}
                </Btn>
                <Btn sm onClick={() => setSale(p)}>{p.sale_price ? t('Change sale', 'عدّل التخفيض') : t('Put on sale', 'ضع تخفيضًا')}</Btn>
              </li>
            ))}
          </ul>
        )}
      </section>

      {sale && <SaleEditor p={sale} name={nameOf(sale)} onClose={() => setSale(null)} onSave={async (patch) => { if (await patchProduct(sale, patch)) setSale(null) }} />}
    </div>
  )
}

// One product's sale: the price (typed, or worked out from a percentage), and optionally when it starts and ends.
function SaleEditor({ p, name, onClose, onSave }) {
  const t = useT()
  const list = Number(p.price)
  const [price, setPrice] = useState(p.sale_price ? String(Number(p.sale_price)) : '')
  const [from, setFrom] = useState(toInput(p.sale_starts_at))
  const [to, setTo] = useState(toInput(p.sale_ends_at))
  const [busy, setBusy] = useState(false)
  const n = Number(price)
  const valid = price.trim() !== '' && n > 0 && n < list
  const pct = valid ? Math.round((1 - n / list) * 100) : ''
  const backwards = from && to && from >= to
  const dirty = price !== (p.sale_price ? String(Number(p.sale_price)) : '') || from !== toInput(p.sale_starts_at) || to !== toInput(p.sale_ends_at)
  const submit = async (e) => {
    e.preventDefault()
    if (!valid || backwards || busy) return
    setBusy(true)
    await onSave({ sale_price: price, sale_starts_at: kuwaitInputToUtc(from), sale_ends_at: kuwaitInputToUtc(to) })
    setBusy(false)
  }
  return (
    <Modal
      as="form" onSubmit={submit} title={t('Sale price', 'سعر التخفيض')} sub={name} onClose={onClose} closeLabel={t('Close', 'إغلاق')}
      confirmClose={() => !dirty || window.confirm(t('Discard the changes you have made?', 'هل تريد تجاهل التغييرات التي أجريتها؟'))}
      data-sale-editor
      foot={(close) => (
        <>
          {p.sale_price && <Btn style={{ marginInlineEnd: 'auto' }} onClick={() => onSave({ sale_price: '' })}>{t('End sale', 'إنهاء التخفيض')}</Btn>}
          <Btn onClick={close}>{t('Cancel', 'إلغاء')}</Btn>
          <Btn kind="primary" type="submit" disabled={!valid || backwards || busy}>{busy ? t('Saving…', 'جارٍ الحفظ…') : t('Save', 'حفظ')}</Btn>
        </>
      )}
    >
      <p className="ax-note">{t('Price now', 'السعر الآن')}: <Money v={list} strong /></p>
      <div className="ax-grid2">
        <Field label={t('Sale price (KWD)', 'سعر التخفيض (د.ك)')}
          error={price.trim() !== '' && !valid ? t('It must be above zero and below the price.', 'يجب أن يكون أكبر من صفر وأقل من السعر.') : undefined}>
          <input className="ax-field__input" dir="ltr" type="number" step="0.001" min="0.001" inputMode="decimal" autoFocus value={price} onChange={(e) => setPrice(e.target.value)} data-f="sale" />
        </Field>
        <Field label={t('Or a percentage off', 'أو نسبة خصم')} hint={t('Fills in the sale price for you.', 'تحسب سعر التخفيض لك.')}>
          <input className="ax-field__input" dir="ltr" type="number" step="1" min="1" max="90" inputMode="numeric" value={pct}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= 90) setPrice((Math.round(list * (100 - v) * 10) / 1000).toFixed(3)); else if (e.target.value === '') setPrice('') }} data-f="pct" />
        </Field>
      </div>
      <div className="ax-grid2">
        <Field label={t('Starts (optional)', 'يبدأ (اختياري)')}>
          <input className="ax-field__input" dir="ltr" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} data-f="from" />
        </Field>
        <Field label={t('Ends (optional)', 'ينتهي (اختياري)')} error={backwards ? t('The end must be after the start.', 'يجب أن يكون الانتهاء بعد البداية.') : undefined}>
          <input className="ax-field__input" dir="ltr" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} data-f="to" />
        </Field>
      </div>
      <p className="ax-field__hint">{t('Times are Kuwait time. With no dates the sale starts now and runs until you end it.', 'الأوقات بتوقيت الكويت. بلا تواريخ يبدأ التخفيض الآن ويستمر حتى تنهيه.')}</p>
    </Modal>
  )
}

// THE ANNOUNCEMENT BAR. Its own component, with its own read: the whole record comes from the admin (topbar_settings),
// schedule and look included. It used to be read from the shop's public answer, which carries neither, and saved back
// with an empty schedule: pressing "Save the bar" here quietly removed the dates and the look set anywhere else.
function TopBar() {
  const t = useT()
  const [bar, setBar] = useState(null)
  const [stored, setStored] = useState(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const [tryLoad, setTryLoad] = useState(0)

  useEffect(() => {
    let live = true
    setFailed('')
    fetchTopbar().then((r) => {
      if (!live) return
      if (r.error || !r.bar) { setFailed(r.error || t('The bar could not be read.', 'تعذّرت قراءة الشريط.')); return }
      const b = { ...BAR_BLANK, ...r.bar, starts_at: toInput(r.bar.starts_at), ends_at: toInput(r.bar.ends_at) }
      setBar(b); setStored(b)
    })
    return () => { live = false }
  }, [tryLoad]) // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) {
    return (
      <section className="ax-card ax-card--pad ax-stack" style={{ gap: '0.5rem' }}>
        <h2 className="ax-h2">{t('The bar across the top', 'الشريط في أعلى المتجر')}</h2>
        <div className="ax-notice ax-notice--act" role="alert"><p>{failed}</p><Btn sm onClick={() => setTryLoad((n) => n + 1)}>{t('Try again', 'أعد المحاولة')}</Btn></div>
      </section>
    )
  }
  if (!bar) return <SkeletonList rows={3} label={t('Loading the bar…', 'جارٍ تحميل الشريط…')} />

  const set = (k, v) => { setBar((b) => ({ ...b, [k]: v })); setNote(null) }
  const dirty = JSON.stringify(bar) !== JSON.stringify(stored)
  const missing = bar.enabled && (!bar.text_en.trim() || !bar.text_ar.trim())
  const backwards = bar.starts_at && bar.ends_at && bar.starts_at >= bar.ends_at
  const state = !stored.enabled ? 'off' : windowState(kuwaitInputToUtc(stored.starts_at), kuwaitInputToUtc(stored.ends_at), utcNow())
  const mark = state === 'off' ? { tone: 'off', Icon: IcXCircle, label: t('Not shown', 'غير معروض') }
    : state === 'soon' ? { tone: 'wait', Icon: IcClock, label: t('Scheduled', 'مجدول') }
      : state === 'ended' ? { tone: 'off', Icon: IcXCircle, label: t('Ended', 'انتهى') }
        : { tone: 'done', Icon: IcCheckCircle, label: t('Showing now', 'معروض الآن') }

  async function save(e) {
    e.preventDefault()
    if (missing || backwards || busy) return
    setBusy(true); setNote(null)
    const r = await saveSettings('promo_bar', { ...bar, starts_at: kuwaitInputToUtc(bar.starts_at), ends_at: kuwaitInputToUtc(bar.ends_at) })
    setBusy(false)
    if (r.error) { setNote({ bad: true, text: r.error }); return }
    setStored(bar)
    setNote({ text: t('Saved. The shop shows it on its next page load.', 'تم الحفظ. يعرضه المتجر عند تحميل الصفحة التالية.') })
  }
  const line = (lang) => (
    <div className="ax-barprev" style={{ ...TONE[bar.tone], justifyContent: bar.alignment === 'start' ? 'flex-start' : 'center' }} dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
      {bar.show_dot && <i aria-hidden="true" />}
      <span>{(lang === 'ar' ? bar.text_ar : bar.text_en) || (lang === 'ar' ? 'النص العربي يظهر هنا' : 'The English line shows here')}</span>
    </div>
  )

  return (
    <form className="ax-card ax-card--pad ax-stack" style={{ gap: '1rem' }} onSubmit={save} data-topbar>
      <div className="ax-row">
        <div className="ax-grow">
          <h2 className="ax-h2">{t('The bar across the top', 'الشريط في أعلى المتجر')}</h2>
          <p className="ax-note">{t('Seen on every page of the shop, one line in each language.', 'يظهر في كل صفحات المتجر، سطر لكل لغة.')}</p>
        </div>
        <Mark {...mark}>{mark.label}</Mark>
      </div>

      <div className="ax-stack" style={{ gap: '0.4rem' }} aria-label={t('How it looks in the shop', 'كما يظهر في المتجر')} role="group">
        {line('ar')}
        {line('en')}
      </div>

      <div className="ax-grid2">
        <Field label={t('Arabic line', 'السطر العربي')} hint={`${bar.text_ar.length} / 160`}>
          <input className="ax-field__input" dir="rtl" lang="ar" maxLength={160} value={bar.text_ar} onChange={(e) => set('text_ar', e.target.value)} aria-invalid={(missing && !bar.text_ar.trim()) || undefined} data-f="ar" />
        </Field>
        <Field label={t('English line', 'السطر الإنجليزي')} hint={`${bar.text_en.length} / 160`}>
          <input className="ax-field__input" dir="ltr" lang="en" maxLength={160} value={bar.text_en} onChange={(e) => set('text_en', e.target.value)} aria-invalid={(missing && !bar.text_en.trim()) || undefined} data-f="en" />
        </Field>
      </div>
      <div className="ax-grid2">
        <Field label={t('Opens (optional)', 'يفتح (اختياري)')} hint={t('A page of this shop, like /shop. Other sites are refused.', 'صفحة من هذا المتجر، مثل ‎/shop‎. المواقع الأخرى مرفوضة.')}>
          <input className="ax-field__input" dir="ltr" value={bar.href} onChange={(e) => set('href', e.target.value)} placeholder="/shop" data-f="href" />
        </Field>
        <Field label={t('Colour', 'اللون')}>
          <select className="ax-select" value={bar.tone} onChange={(e) => set('tone', e.target.value)} data-f="tone">
            <option value="brand">{t('Orange (the logo)', 'برتقالي (لون الشعار)')}</option>
            <option value="ink">{t('Black', 'أسود')}</option>
            <option value="silver">{t('Light grey', 'رمادي فاتح')}</option>
          </select>
        </Field>
      </div>
      <div className="ax-grid2">
        <Field label={t('Starts (Kuwait time, optional)', 'يبدأ (بتوقيت الكويت، اختياري)')}>
          <input className="ax-field__input" dir="ltr" type="datetime-local" value={bar.starts_at} onChange={(e) => set('starts_at', e.target.value)} data-f="from" />
        </Field>
        <Field label={t('Ends (Kuwait time, optional)', 'ينتهي (بتوقيت الكويت، اختياري)')} error={backwards ? t('The end must be after the start.', 'يجب أن يكون الانتهاء بعد البداية.') : undefined}>
          <input className="ax-field__input" dir="ltr" type="datetime-local" value={bar.ends_at} onChange={(e) => set('ends_at', e.target.value)} data-f="to" />
        </Field>
      </div>
      <div className="ax-row" style={{ gap: '0.5rem 1.5rem' }}>
        <label className="ax-row" style={{ gap: '0.5rem', minHeight: '2.75rem' }}>
          <input type="checkbox" className="ax-check" checked={!!bar.show_dot} onChange={(e) => set('show_dot', e.target.checked)} data-f="dot" />
          <span className="ax-field__label">{t('A dot before the text', 'نقطة قبل النص')}</span>
        </label>
        <label className="ax-row" style={{ gap: '0.5rem', minHeight: '2.75rem' }}>
          <input type="checkbox" className="ax-check" checked={bar.alignment === 'start'} onChange={(e) => set('alignment', e.target.checked ? 'start' : 'center')} data-f="start" />
          <span className="ax-field__label">{t('Text at the start, not centred', 'النص في البداية، لا في الوسط')}</span>
        </label>
      </div>

      {/* data-sporta-nobar: the add-on must not copy this Save into its floating bar, which covered the rows under it. */}
      <div className="ax-row" data-sporta-nobar="1" style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--ax-hair)' }}>
        <label className="ax-row ax-grow" style={{ gap: '0.5rem', minHeight: '2.75rem' }}>
          <input type="checkbox" className="ax-check" checked={!!bar.enabled} onChange={(e) => set('enabled', e.target.checked)} data-f="on" />
          <span className="ax-field__label" style={{ fontSize: '0.9375rem' }}>{t('Show the bar', 'اعرض الشريط')}</span>
        </label>
        {note && <span role={note.bad ? 'alert' : 'status'} className={note.bad ? 'ax-field__error' : 'ax-note'}>{note.text}</span>}
        {missing && <span className="ax-field__error" role="alert">{t('Showing the bar needs both lines.', 'عرض الشريط يحتاج السطرين معًا.')}</span>}
        <Btn kind="primary" type="submit" disabled={!dirty || missing || backwards || busy}>{busy ? t('Saving…', 'جارٍ الحفظ…') : t('Save the bar', 'احفظ الشريط')}</Btn>
      </div>
    </form>
  )
}
