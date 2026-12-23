// ADMIN UX 1223: the back office's own kit. One page head, one button, one table, one way to show a state, on every
// screen. The styles are the "ax-" classes in src/styles/admin.css; read the note at the top of that section first.
//
// THE SHELL DOES NOT IMPORT THIS FILE. AdminApp.jsx is the one chunk every visit downloads and it has a size budget
// (npm run test:profiles-split), so the kit travels with the first screen that needs it, as its own shared chunk.
import { useRef } from 'react'
import { Svg, IconWhatsApp } from '../components/icons'
import { useLang } from '../i18n/LanguageContext'
import { formatKWD, kuwaitDay, parseServerTime } from '../lib/format'
import { useDialog } from './useDialog'

// ------------------------------------------------------------------------------------------------------ language
// Every string a screen shows is written twice, English then Arabic, where it is used: t('Orders', 'الطلبات').
// The owner reads one language, never a mix (the screens used to print English headings over Arabic menus).
export function useT() {
  const { lang } = useLang()
  const ar = lang === 'ar'
  const t = (en, a) => (ar ? a : en)
  t.lang = lang
  t.ar = ar
  return t
}

// --------------------------------------------------------------------------------------------------------- icons
// Drawn from the brand's own set (brand/iconset/*.svg): the 24 grid, round joins, one line weight that follows the
// size (see Svg). An icon that points FORWARD takes the class ax-flip and is mirrored in Arabic by one CSS rule.
const mk = (body, cls) => function Ic(p) { return <Svg {...p} className={`${cls ?? ''} ${p.className ?? ''}`.trim()}>{body}</Svg> }
export const IcSearch = mk(<><circle cx="10.75" cy="10.75" r="6.75" /><path d="M15.75 15.75 20.5 20.5" /></>)
export const IcPlus = mk(<path d="M12 5.25v13.5M5.25 12h13.5" />)
export const IcMinus = mk(<path d="M5.25 12h13.5" />)
export const IcRefresh = mk(<><path d="M19 12a7 7 0 1 1-2.05-4.95" /><path d="M16.95 3.25v3.8h-3.8" /></>)
export const IcDownload = mk(<><path d="M12 3.75v11.25M7.5 10.5 12 15l4.5-4.5" /><path d="M4.25 15.5v2.75a2 2 0 0 0 2 2h11.5a2 2 0 0 0 2-2v-2.75" /></>)
export const IcDown = mk(<path d="M5.5 9.25 12 15.75l6.5-6.5" />)
export const IcUp = mk(<path d="M5.5 14.75 12 8.25l6.5 6.5" />)
// Back to where one came from: it points at the START of the line, so it is mirrored in Arabic like IcForward.
export const IcBackward = mk(<path d="M14.75 5.5 8.25 12l6.5 6.5" />, 'ax-flip')
export const IcForward = mk(<path d="M9.25 5.5 15.75 12l-6.5 6.5" />, 'ax-flip')
export const IcCheck = mk(<path d="M5 12.5l4.25 4.25L19 7" />)
export const IcCheckCircle = mk(<><circle cx="12" cy="12" r="8.75" /><path d="M8.25 12.25l2.5 2.5 5-5.25" /></>)
export const IcXCircle = mk(<><circle cx="12" cy="12" r="8.75" /><path d="M9.25 9.25l5.5 5.5M14.75 9.25l-5.5 5.5" /></>)
export const IcRing = mk(<circle cx="12" cy="12" r="8.75" />)
export const IcClock = mk(<><circle cx="12" cy="12" r="8.75" /><path d="M12 7.25v5l3.25 2" /></>)
export const IcAlert = mk(<><path d="M10.3 4.9a2 2 0 0 1 3.4 0l7.45 12.9a2 2 0 0 1-1.7 3H4.55a2 2 0 0 1-1.7-3Z" /><path d="M12 9.75v4M12 17.25h.01" /></>)
export const IcInfo = mk(<><circle cx="12" cy="12" r="8.75" /><path d="M12 11v5.25M12 7.75h.01" /></>)
export const IcCash = mk(<><rect x="2.75" y="6" width="18.5" height="12" rx="2.5" /><circle cx="12" cy="12" r="2.5" /><path d="M6.25 12h.01M17.75 12h.01" /></>)
export const IcCard = mk(<><rect x="2.75" y="5.25" width="18.5" height="13.5" rx="2.5" /><path d="M2.75 9.75h18.5M6.25 15h4" /></>)
export const IcTruck = mk(<><path d="M6.25 15.75v-8.5a1.75 1.75 0 0 1 1.75-1.75h5.75a1.75 1.75 0 0 1 1.75 1.75v10" /><path d="M15.5 9.5h2.65a1.5 1.5 0 0 1 1.2.6l1.9 2.55a1.5 1.5 0 0 1 .3.9v2.7a1 1 0 0 1-1 1h-.6M10.6 17.25h4.7" /><circle cx="8.75" cy="17.25" r="1.85" /><circle cx="17.75" cy="17.25" r="1.85" /></>, 'ax-flip')
export const IcBox = mk(<><path d="M20.25 8v8a2 2 0 0 1-1 1.75l-6.25 3.5a2 2 0 0 1-2 0l-6.25-3.5a2 2 0 0 1-1-1.75V8a2 2 0 0 1 1-1.75l6.25-3.5a2 2 0 0 1 2 0l6.25 3.5a2 2 0 0 1 1 1.75Z" /><path d="M3.9 7.2 12 11.75l8.1-4.55M12 11.75V21" /></>)
export const IcPhone = mk(<path d="M7.1 3.75h1.9a1 1 0 0 1 .95.68l1.05 3.15a1 1 0 0 1-.4 1.14l-1.55 1.04a10.5 10.5 0 0 0 5.18 5.18l1.04-1.55a1 1 0 0 1 1.14-.4l3.15 1.05a1 1 0 0 1 .68.95v1.9a2.1 2.1 0 0 1-2.25 2.1A15.2 15.2 0 0 1 5 6a2.1 2.1 0 0 1 2.1-2.25Z" />)
export const IcCopy = mk(<><rect x="8.75" y="8.75" width="11.5" height="11.5" rx="2.25" /><path d="M15.25 8.75V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v7A2.25 2.25 0 0 0 6 15.25h2.75" /></>)
export const IcEdit = mk(<path d="M4.25 19.75 5 15.5 16 4.5a2.12 2.12 0 0 1 3 3L8 18.5Z" />)
export const IcTrash = mk(<><path d="M4.25 6.75h15.5M9.25 6.75v-1.5a1.25 1.25 0 0 1 1.25-1.25h3a1.25 1.25 0 0 1 1.25 1.25v1.5" /><path d="M6.25 6.75l.8 12.3a2 2 0 0 0 2 1.95h5.9a2 2 0 0 0 2-1.95l.8-12.3M10.25 10.75v6M13.75 10.75v6" /></>)
export const IcClose = mk(<path d="M6.75 6.75l10.5 10.5M17.25 6.75 6.75 17.25" />)
export const IcExternal = mk(<><path d="M13.25 4.75h6v6M19.25 4.75 11 13" /><path d="M18.25 13.25v4.5a2.25 2.25 0 0 1-2.25 2.25h-10.5a2.25 2.25 0 0 1-2.25-2.25V7.25A2.25 2.25 0 0 1 5.5 5h4.5" /></>)
export const IcReceipt = mk(<><path d="M5.25 3.25h13.5v17.5l-2.25-1.5-2.25 1.5-2.25-1.5-2.25 1.5-2.25-1.5-2.25 1.5Z" /><path d="M8.75 8.25h6.5M8.75 12h6.5M8.75 15.75h3.5" /></>)
export const IcCalendar = mk(<><rect x="3.25" y="5" width="17.5" height="15.75" rx="2.5" /><path d="M3.25 9.75h17.5M8 3v3.25M16 3v3.25" /></>)
export const IcUser = mk(<><circle cx="12" cy="8.25" r="4" /><path d="M4.5 20.25a7.5 7.5 0 0 1 15 0" /></>)
export const IcPin = mk(<><path d="M12 21.25s-6.75-5.6-6.75-11A6.75 6.75 0 0 1 18.75 10.25c0 5.4-6.75 11-6.75 11Z" /><circle cx="12" cy="10.25" r="2.5" /></>)
export const IcBack = mk(<><path d="M8.5 3.75 4.25 8l4.25 4.25" /><path d="M4.25 8h10a5.5 5.5 0 0 1 0 11H8.25" /></>, 'ax-flip')
export const IcTicket = mk(<><path d="M3.25 8.25V6.5a1.5 1.5 0 0 1 1.5-1.5h14.5a1.5 1.5 0 0 1 1.5 1.5v1.75a2.25 2.25 0 0 0 0 4.5v1.75a1.5 1.5 0 0 1-1.5 1.5H4.75a1.5 1.5 0 0 1-1.5-1.5v-1.75a2.25 2.25 0 0 0 0-4.5Z" /><path d="M14.5 6.5v1.25M14.5 10.5v3M14.5 16.25v1.25" /></>)
export const IcStar = mk(<path d="M12 3.6l2.6 5.3 5.85.85-4.23 4.12 1 5.83L12 16.95 6.78 19.7l1-5.83L3.55 9.75l5.85-.85Z" />)
export const IcEye = mk(<><path d="M2.75 12c1.9-3.4 5.2-6.25 9.25-6.25s7.35 2.85 9.25 6.25c-1.9 3.4-5.2 6.25-9.25 6.25S4.65 15.4 2.75 12Z" /><circle cx="12" cy="12" r="2.75" /></>)
export const IcTrend = mk(<><path d="M3.25 16.75 9.25 10.75l3.5 3.5 7.75-7.75" /><path d="M15.25 6.5h5.5v5.5" /></>)
export const IcShirt = mk(<path d="M8.5 3.75 3 6.5l1.75 4.25 2.75-1v10.5h9V9.75l2.75 1L21 6.5l-5.5-2.75a3.5 3.5 0 0 1-7 0Z" />)
export { IconWhatsApp as IcWhatsApp }

// ---------------------------------------------------------------------------------------------------------- money
const KWD = (n) => formatKWD(Number(n ?? 0), 'en')
// "KWD 17.000" reads the same in both languages and never breaks or flips inside an Arabic line.
export function Money({ v, strong }) {
  return <span className={`ax-money${strong ? ' ax-strong' : ''}`}>{KWD(v)}</span>
}
export const kwd = KWD
// Grouped digits: a bare 42000 reads as a code, 42,000 reads as a count.
export const count = (n) => Number(n ?? 0).toLocaleString('en-US')

// ----------------------------------------------------------------------------------------------------------- time
// "Today 14:17", "Yesterday 09:02", "21 Dec 18:40": what a person asks of a list of orders. Kuwait time, always (see
// the SERVER TIME note in lib/format.js); the full date is the cell's title.
const fmt = new Map()
function f(lang, opts) {
  const k = lang + JSON.stringify(opts)
  if (!fmt.has(k)) fmt.set(k, new Intl.DateTimeFormat(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB', { timeZone: 'Asia/Kuwait', ...opts }))
  return fmt.get(k)
}
export function whenParts(value, lang = 'en') {
  const d = parseServerTime(value)
  if (!d) return null
  const day = kuwaitDay(d)
  const today = kuwaitDay()
  const yesterday = kuwaitDay(new Date(Date.now() - 86400000))
  const sameYear = day.slice(0, 4) === today.slice(0, 4)
  const label = day === today ? (lang === 'ar' ? 'اليوم' : 'Today')
    : day === yesterday ? (lang === 'ar' ? 'أمس' : 'Yesterday')
      : f(lang, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(d)
  return {
    day: label,
    time: f(lang, { hour: '2-digit', minute: '2-digit', hour12: false }).format(d),
    full: f(lang, { dateStyle: 'full', timeStyle: 'short' }).format(d),
    ms: d.getTime(),
  }
}
export function When({ value, lang }) {
  const w = whenParts(value, lang)
  if (!w) return <span className="ax-cell-sub">—</span>
  return (
    <time dateTime={new Date(w.ms).toISOString()} title={w.full}>
      <span className="ax-cell-main" style={{ fontWeight: 600 }}>{w.day}</span>
      <span className="ax-cell-sub ax-money">{w.time}</span>
    </time>
  )
}

// ------------------------------------------------------------------------------------------------------- page head
export function PageHead({ title, sub, children }) {
  return (
    <header className="ax-head">
      <div className="ax-grow">
        <h1 className="ax-head__title">{title}</h1>
        {sub && <p className="ax-head__sub">{sub}</p>}
      </div>
      {children && <div className="ax-head__actions">{children}</div>}
    </header>
  )
}

// --------------------------------------------------------------------------------------------------------- buttons
export function Btn({ kind, sm, block, Icon, children, className = '', ...rest }) {
  const cls = ['ax-btn', kind && `ax-btn--${kind}`, sm && 'ax-btn--sm', block && 'ax-btn--block', className].filter(Boolean).join(' ')
  return (
    <button type="button" {...rest} className={cls}>
      {Icon && <Icon size={sm ? 15 : 17} />}
      {children}
    </button>
  )
}
// An icon with no words needs a name: `label` is read out and shown as the tooltip.
export function IconBtn({ label, Icon, size = 19, className = '', ...rest }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={`ax-btn ax-btn--quiet ax-btn--icon ${className}`.trim()}>
      <Icon size={size} />
    </button>
  )
}

// ------------------------------------------------------------------------------------------------------ status marks
// tone: done (ink), wait (grey), off (grey), act (the accent: the shop has to do something), or none.
export function Mark({ tone, Icon, steps, children }) {
  return (
    <span className="ax-st" data-tone={tone}>
      {steps != null
        ? <span className="ax-steps" aria-hidden="true">{[1, 2, 3].map((i) => <i key={i} data-on={i <= steps ? '' : undefined} />)}</span>
        : Icon ? <Icon size={15} /> : null}
      {children}
    </span>
  )
}

// ------------------------------------------------------------------------------------------------------ filter tabs
// items: [{ id, label, n, act }]. `n` is the count beside the label; `act` paints the count in the accent while it is
// above zero (there is something waiting under that tab).
export function Tabs({ label, value, onChange, items }) {
  return (
    <div className="ax-tabs" role="group" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.id} type="button" className="ax-tab" aria-pressed={value === it.id}
          data-tab-id={it.id} data-act={it.act && it.n > 0 ? '' : undefined}
          onClick={() => onChange(it.id)}
        >
          {it.label}
          {it.n != null && <span className="ax-tab__n">{it.n}</span>}
        </button>
      ))}
    </div>
  )
}

// A column heading that sorts. sort = { key, dir }.
export function SortTh({ id, sort, onSort, num, children }) {
  const dir = sort.key === id ? sort.dir : undefined
  return (
    <th scope="col" className={num ? 'ax-num' : undefined} aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}>
      <button type="button" className="ax-sort" data-dir={dir} onClick={() => onSort(id)}>
        {children}
        <IcDown size={13} />
      </button>
    </th>
  )
}
export const nextSort = (sort, key, firstDir = 'desc') =>
  (sort.key === key ? { key, dir: sort.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: firstDir })

// -------------------------------------------------------------------------------------------------- empty, loading
export function Empty({ title, sub, children }) {
  return (
    <div className="ax-empty">
      <p className="ax-empty__title">{title}</p>
      {sub && <p className="ax-empty__sub">{sub}</p>}
      {children}
    </div>
  )
}
// The shape of a list while it loads: the same height as a few rows, so the page does not jump when they arrive.
export function SkeletonList({ rows = 6, label }) {
  return (
    <div className="ax-card" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ display: 'flex', gap: '1rem', padding: '1rem 0.875rem', borderTop: i ? '1px solid var(--ax-hair)' : 0 }}>
            <span className="ax-skel" style={{ width: `${28 + ((i * 7) % 18)}%` }} />
            <span className="ax-skel" style={{ width: '14%' }} />
            <span className="ax-skel" style={{ width: '18%', marginInlineStart: 'auto' }} />
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------- a dialog, a sheet
// The shared behaviour (focus in, Tab kept inside, Escape through the guard, focus back) is useDialog's. `sheet` slides
// from the end edge and fills a phone; a dialog is centred and becomes the whole screen on a phone.
export function Modal({ sheet, label, title, sub, onClose, confirmClose, foot, children, closeLabel, as: As = 'div', ...rest }) {
  const ref = useRef(null)
  const closeRef = useRef(null)
  const { requestClose } = useDialog(ref, { onClose, confirmClose, initialFocus: closeRef })
  return (
    <div className={`ax-veil ${sheet ? 'ax-veil--sheet' : 'ax-veil--center'}`} onClick={requestClose}>
      <As
        ref={ref} role="dialog" aria-modal="true" aria-label={label ?? (typeof title === 'string' ? title : undefined)}
        className={sheet ? 'ax-sheet' : 'ax-dialog'} onClick={(e) => e.stopPropagation()} {...rest}
      >
        <div className={sheet ? 'ax-sheet__head' : 'ax-dialog__head'}>
          <div className="ax-grow">
            <p className="ax-h2">{title}</p>
            {sub && <p className="ax-cell-sub">{sub}</p>}
          </div>
          <IconBtn ref={closeRef} label={closeLabel} Icon={IcClose} onClick={requestClose} />
        </div>
        <div className={sheet ? 'ax-sheet__body' : 'ax-dialog__body'}>{children}</div>
        {foot && <div className={sheet ? 'ax-sheet__foot' : 'ax-dialog__foot'}>{typeof foot === 'function' ? foot(requestClose) : foot}</div>}
      </As>
    </div>
  )
}

// A labelled box. `error` is read out with the field and marks it.
export function Field({ label, hint, error, children, id }) {
  return (
    <label className="ax-field" htmlFor={id}>
      <span className="ax-field__label">{label}</span>
      {children}
      {error ? <span className="ax-field__error" role="alert">{error}</span> : hint ? <span className="ax-field__hint">{hint}</span> : null}
    </label>
  )
}
