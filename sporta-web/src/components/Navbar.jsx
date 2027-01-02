import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { useCart } from '../lib/cart'
import CartDrawer from './CartDrawer'
import { IconArrowRight, IconBag, IconGlobe, IconBack } from './icons'
import { phpSlides } from '../lib/backend'

// ---- THE ANNOUNCEMENT LINE (TOP BAR 1223) -------------------------------------------------------------------------
//
// What the owner sets in /backends -> Promotions arrives with api.php?r=slides as `promo_bar`: live (the server's own
// answer about the switch AND the schedule), text_en, text_ar, href, tone (brand | ink | silver), show_dot and
// alignment (center | start). All of them are drawn here; before this, only the words and the link were.
//
// IT IS REMEMBERED BETWEEN VISITS, the same way the hero's height is (see index.html). The answer lands after the
// first paint, so a bar drawn from the shipped sentence and then corrected moved the page: measured on a shop with the
// bar switched off, the header went 142 -> 114px a third of a second in and the whole page jumped 28px (layout shift
// 0.034 on a phone, 0.023 on a desktop), on every single load. The last answer is kept in localStorage and the first
// paint is drawn from it. What happens when the new answer differs:
//   - the words, the tone, the dot, the side or the link changed: they change in place. The line is one fixed box, so
//     nothing moves.
//   - the bar was switched on or off: that changes the header's height, so it waits for the next page (a page switch
//     redraws everything anyway). Nothing moves under a reader.
//   - nothing was remembered (a first visit): the shipped sentence stands in, and the answer is followed at once.
const BAR_KEY = 'sporta_bar'
const BAR_TONES = ['brand', 'ink', 'silver']

// Exactly the fields the bar draws, each one checked again. It is used on the server's answer and on what comes back
// out of localStorage alike: a stored value is something any script on this origin could have written.
export function cleanBar(b) {
  if (!b || typeof b !== 'object') return null
  const text = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 160) : '')
  // Same-origin paths only, the server's own rule (store_topbar_setting): never "//host" and never a scheme.
  const href = typeof b.href === 'string' && /^\/(?![/\\])[A-Za-z0-9/_\-?=&%.#]{0,180}$/.test(b.href) ? b.href : ''
  return {
    live: b.live === true,
    text_en: text(b.text_en),
    text_ar: text(b.text_ar),
    href,
    tone: BAR_TONES.includes(b.tone) ? b.tone : 'brand',
    show_dot: b.show_dot !== false,
    alignment: b.alignment === 'start' ? 'start' : 'center',
  }
}
function recallBar() {
  try { return cleanBar(JSON.parse(localStorage.getItem(BAR_KEY))) } catch { return null }
}
function keepBar(b) {
  try { localStorage.setItem(BAR_KEY, JSON.stringify(b)) } catch { /* private mode: the bar still works, it is only not remembered */ }
}

function usePromoBar(pathname) {
  const [bar, setBar] = useState(recallBar)
  const waiting = useRef(null)
  useEffect(() => {
    let alive = true
    phpSlides()
      .then((d) => {
        const next = cleanBar(d?.promo_bar)
        if (!alive || !next) return
        keepBar(next)
        setBar((shown) => {
          if (!shown || shown.live === next.live) { waiting.current = null; return next }
          waiting.current = next
          return shown
        })
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])
  // A page switch takes the answer that was waiting (the bar switched on or off since the last visit).
  useLayoutEffect(() => {
    if (!waiting.current) return
    setBar(waiting.current)
    waiting.current = null
  }, [pathname])
  return bar
}

// Kuwait time as an analogue clock (owner, 2026-12-12: "add analogue clock"). The markup is the one sporta-clock.js and
// sporta-clock.css already animate (`.clock`, `[data-hand]`), so the hands sweep smoothly between the once-a-second
// redraws. Kuwait is UTC+3 all year (no daylight saving), so the hour is read from UTC, never from the device's zone.
function KuwaitClock({ lang }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  const ms = now.getTime() + 3 * 3600 * 1000
  const sec = Math.floor(ms / 1000) % 60
  const min = Math.floor(ms / 60000) % 60
  const hr = Math.floor(ms / 3600000) % 12
  const label = `${String(Math.floor(ms / 3600000) % 24).padStart(2, '0')}:${String(min).padStart(2, '0')}`
  const ticks = Array.from({ length: 12 }, (_, i) => i * 30)
  return (
    <span
      role="img"
      aria-label={lang === 'ar' ? `الوقت في الكويت ${label}` : `Kuwait time ${label}`}
      title={lang === 'ar' ? `الوقت في الكويت ${label}` : `Kuwait time ${label}`}
      dir="ltr"
      className="clock flex shrink-0 items-center is-sweeping"
    >
      <svg width="40" height="40" viewBox="0 0 48 48" className="h-10 w-10 sm:h-11 sm:w-11" aria-hidden="true" focusable="false">
        <circle cx="24" cy="24" r="22" className="clock__face fill-white/10 stroke-white/25" strokeWidth="1" />
        {ticks.map((deg) => (
          <line
            key={deg}
            x1="24" y1={deg % 90 === 0 ? 5.5 : 6.5} x2="24" y2={deg % 90 === 0 ? 10 : 9}
            className={deg % 90 === 0 ? 'stroke-white/80' : 'stroke-white/50'}
            strokeWidth={deg % 90 === 0 ? 2.2 : 1.2} strokeLinecap="round" transform={`rotate(${deg} 24 24)`}
          />
        ))}
        <line data-hand="hour" x1="24" y1="24" x2="24" y2="13" className="stroke-white" strokeWidth="2.4" strokeLinecap="round"
          transform={`rotate(${(hr * 30 + min * 0.5)} 24 24)`} />
        <line data-hand="minute" x1="24" y1="24" x2="24" y2="8" className="stroke-white/90" strokeWidth="1.6" strokeLinecap="round"
          transform={`rotate(${min * 6} 24 24)`} />
        <line data-hand="second" x1="24" y1="28" x2="24" y2="6" className="stroke-brand-bright" strokeWidth="0.9" strokeLinecap="round"
          transform={`rotate(${sec * 6} 24 24)`} />
        <circle cx="24" cy="24" r="1.6" className="fill-white" />
      </svg>
    </span>
  )
}

// The number on the bag. Latin digits (the shop's rule for every number a shopper compares), and "99+" past two digits so
// the badge never grows wider than the button it sits on.
function BagCount({ count }) {
  if (!(count > 0)) return null
  return (
    <span className="tb-badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>
  )
}

export default function Navbar() {
  const { t, lang, toggle } = useLang()
  const { pathname, search } = useLocation()
  const bar = usePromoBar(pathname)
  const { count } = useCart()
  const [cartOpen, setCartOpen] = useState(false)

  // Auto-hide on scroll down, reveal on scroll up (phones and tablets; the translate is confined to them by CSS). The
  // three rows are a fifth of a small phone's screen, and giving them back while someone scrolls a product grid is the
  // biggest space win there is. It reveals the instant they scroll up, so nothing is ever more than a flick away.
  const [hidden, setHidden] = useState(false)
  const lastY = useRef(0)
  const headerRef = useRef(null)
  // A new page starts at the top with the header showing (APP FEEL 1220). The scroll listener below would reveal it a frame after
  // the page's scroll reset, which is too late for the page switch: the browser captures the new page right after the commit, so
  // the header would be missing from the snapshot and pop in when the animation ended. So the reveal happens here, in a layout
  // effect (flushed before the browser paints or captures), and without the 0.3 s slide for that one change.
  const firstPath = useRef(pathname)
  // Showing the header AT ONCE (no slide), for the two moments a slide would be wrong: a page switch, and the keyboard's focus
  // walking into a header that is slid away.
  const showNow = () => {
    const el = headerRef.current
    lastY.current = window.scrollY
    if (!el) { setHidden(false); return }
    el.style.transition = 'none'
    el.classList.remove('is-hidden')
    setHidden(false)
    // Two frames later the page has been drawn (or captured) with the header in place: the slide may come back.
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = '' }))
  }
  useLayoutEffect(() => {
    if (firstPath.current === pathname) return
    firstPath.current = pathname
    showNow()
    lastY.current = 0
  }, [pathname])
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY
      // Ignore the rubber-band overscroll region and tiny jitters.
      if (y < 120) setHidden(false)
      // A header that holds the keyboard's focus is never slid away from under it (WCAG 2.4.11, focus not obscured).
      else if (Math.abs(y - lastY.current) > 8) setHidden(y > lastY.current && !headerRef.current?.contains(document.activeElement))
      lastY.current = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  // FOCUS WALKS INTO A HIDDEN HEADER (Shift+Tab from the page, or a screen reader's jump). Two things have to happen.
  // The header is shown AT ONCE, not slid: a control that holds the focus must be on the screen (WCAG 2.4.11).
  // And the page is put back where it was. The browser measures the control BEFORE this event (traced: by the time any
  // handler runs, its scroll is already decided), while the header was still slid away, and it centres what it takes to be
  // off screen: the page jumped 445px up on a phone, away from what the shopper was reading. The header is in view now and
  // nothing needs to move, so the first step of that scroll is undone before it is painted.
  const onFocusIn = () => {
    if (!headerRef.current?.classList.contains('is-hidden')) return
    const y = window.scrollY
    showNow()
    const undo = () => {
      window.removeEventListener('scroll', undo)
      if (window.scrollY !== y) window.scrollTo({ top: y, left: window.scrollX, behavior: 'instant' })
    }
    window.addEventListener('scroll', undo, { passive: true })
    setTimeout(() => window.removeEventListener('scroll', undo), 400)
  }
  // A tab that takes the focus is brought into view INSIDE THE ROW. Only the row moves, never the page (scrollIntoView
  // would move both, and did: 73px, when the tab's own header was still slid away).
  const showTab = (e) => {
    const row = tabsRef.current
    if (!row || row.scrollWidth <= row.clientWidth) return
    const r = row.getBoundingClientRect(), a = e.currentTarget.getBoundingClientRect()
    if (a.left < r.left) row.scrollBy({ left: a.left - r.left - 8, behavior: 'instant' })
    else if (a.right > r.right) row.scrollBy({ left: a.right - r.right + 8, behavior: 'instant' })
  }

  // THE MENU ROW. From 360px every tab fits (see the classes on the list); narrower than that, or at a large text setting, the
  // row scrolls sideways inside itself. Then two things keep it honest: the current page's tab is brought into view, and the
  // side that has more tabs fades out, so a cut label reads as "there is more" and not as a mistake.
  const tabsRef = useRef(null)
  const [more, setMore] = useState('')
  const readTabs = () => {
    const row = tabsRef.current
    if (!row) return
    const max = row.scrollWidth - row.clientWidth
    // scrollLeft is 0 at the start edge in both directions and runs negative in a right-to-left row.
    const x = Math.abs(row.scrollLeft)
    const next = max <= 1 ? '' : `${x > 2 ? 'start' : ''}${x < max - 2 ? 'end' : ''}`
    setMore((was) => (was === next ? was : next))
  }
  useLayoutEffect(() => {
    const row = tabsRef.current
    const tab = row?.querySelector('[aria-current="page"]')
    if (tab && row.scrollWidth > row.clientWidth) {
      const r = row.getBoundingClientRect(), a = tab.getBoundingClientRect()
      row.scrollBy({ left: a.left + a.width / 2 - (r.left + r.width / 2), behavior: 'instant' })
    }
    readTabs()
  }, [pathname, lang])
  useEffect(() => {
    const row = tabsRef.current
    if (!row) return undefined
    row.addEventListener('scroll', readTabs, { passive: true })
    // The row's width changes with the screen, and its content's with the font arriving: both are a resize of something here.
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(readTabs) : null
    ro?.observe(row)
    for (const li of row.children) ro?.observe(li)
    return () => { row.removeEventListener('scroll', readTabs); ro?.disconnect() }
  }, [pathname, lang])

  // Prefetch route chunks on hover so the next click renders instantly.
  const links = [
    { to: '/', label: t.nav.home },
    { to: '/shop', label: t.nav.shop, prefetch: () => import('../pages/Shop') },
    // The catalogue page (a printable and searchable list of every product), served by the catalogue add-on on the live site.
    { to: '/catalogue', label: t.nav.catalogue },
    { to: '/about', label: t.nav.about, prefetch: () => import('../pages/About') },
    { to: '/contact', label: t.nav.contact, prefetch: () => import('../pages/Contact') },
    // Sporta AI as a full page (owner, 2026-12-12): the only way in now that the floating button and the top-bar icon are gone.
    { to: '/ai', label: t.assistant.title },
  ]

  // The shop listing the shopper last looked at (a category, a brand, a search), so the product page's way back returns to
  // that view and not to the whole shop.
  const lastShop = useRef('/shop')
  if (pathname === '/shop' || pathname.startsWith('/shop/')) lastShop.current = `${pathname}${search}`

  // The bag button, one for both headers: the icon, the count, and a name that says the count too ("Bag: 2 items").
  const bagLabel = count > 0 ? `${t.nav.cart}: ${t.checkout.itemsCount(count)}` : t.nav.cart
  const bagButton = (
    <button type="button" onClick={() => setCartOpen(true)} className="tb-tool tb-bag" aria-label={bagLabel} aria-haspopup="dialog">
      <IconBag size={24} />
      <BagCount count={count} />
    </button>
  )

  // PRODUCT PAGE UX 1213: on a product page the announcement bar, the logo row and the menu are hidden. The page keeps one
  // slim bar: a way back to the shop, and the bag (the buy controls stay on the page itself).
  //
  // IT CARRIES THE HEADER'S REF. React keeps the same <header> element when the shop's header turns into this bar, so a
  // header that was slid away when a card was tapped (a phone, scrolled down the grid) kept its 0.3s slide: without
  // the ref the page switch above could not switch that slide off, and the bar came down from above the screen while
  // the product page was already there (the app-feel suite's "header is showing when the new page is captured"
  // failed at 390px for exactly this).
  if (pathname.startsWith('/product/')) {
    return (
      <header ref={headerRef} className="app-header sticky top-0 z-30 border-b border-white/10 bg-ink/95 text-white backdrop-blur">
        {/* The gutter is on the inner row: index.css sets the side padding of a header's direct child, and the arrow stood on the screen's edge. */}
        <div className="mx-auto max-w-page">
          <div className="flex items-center justify-between gap-4 px-4 py-2" data-top-row>
            <Link to={lastShop.current} className="tb-back">
              <IconBack size={20} />
              {t.nav.shop}
            </Link>
            {bagButton}
          </div>
        </div>
        <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
      </header>
    )
  }

  // AI FULL SCREEN 1222 (owner, 2026-12-22: "make sporta ai full screen"): on /ai the chat is the whole screen, and its own
  // slim bar (AssistantPanel) carries the way back, the name, the sound and the language.
  if (pathname === '/ai') return null

  // What the line says: the owner's words while their bar is live, nothing while it is off, and the shipped sentence only
  // until the shop has answered once.
  const barText = bar ? (bar.live ? (lang === 'ar' ? bar.text_ar : bar.text_en) : '') : t.ann
  const other = lang === 'en' ? 'AR' : 'EN'

  return (
    <header
      ref={headerRef}
      onFocusCapture={onFocusIn}
      className={`app-header ${barText ? 'has-bar' : ''} ${hidden ? 'is-hidden' : ''} sticky top-0 z-30 border-b border-white/10 bg-ink/95 text-white backdrop-blur`}
    >
      {barText && <PromoBar bar={bar} text={barText} />}

      {/* THE LOGO ROW: the Kuwait clock on the start edge, the logo in the middle, the language switch and the bag on the end
          edge (owner, 2026-12-12), in a taller row with a bigger mark (owner, 2026-12-19).
          THE LOGO IS IN THE MIDDLE OF THE SCREEN, not of what is left over. As a flex row it was centred between a 40px clock
          and 130px of buttons, so it stood 47px off centre on a 390px phone and 54px off at 1280px. The row is a grid whose two
          sides are equal (1fr auto 1fr), so the middle column is the screen's own middle. Below 360px there is no room for
          two equal sides, and the row falls back to "what is left".
          The side gutter lives on this inner row: index.css gives every direct child of .app-header the device's safe-area
          inset as its horizontal padding, and that rule outranks a utility on the child itself. */}
      <div className="mx-auto max-w-page">
        <div
          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-4 py-3 min-[360px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:py-4"
          data-top-row
        >
          <div className="flex items-center justify-start">
            <KuwaitClock lang={lang} />
          </div>
          {/* The official mark, white for the dark header (600x184, the file's real size, so the declared ratio is the true
              one). alt is empty on purpose: the link is named "Sporta — home", and the picture adds nothing to that.
              The link is the logo and nothing else: it used to stretch across the whole middle of the row (1044px of empty
              bar at 1280px), so a click anywhere near the top of the page went home. */}
          <NavLink to="/" aria-label={t.a11y.homeLink} className="tb-logo">
            <picture>
              <source type="image/webp" srcSet="/logo-white.webp" />
              <img src="/logo-white.png" alt="" width="600" height="184" decoding="async" className="h-8 w-auto min-[360px]:h-9 md:h-10" />
            </picture>
          </NavLink>
          {/* The tools on the end side: the language switch and the bag. Sporta AI is not here (owner, 2026-12-22); it is
              reached from the menu row, at /ai. Search and the wishlist were taken out by the owner (2026-12-12). */}
          <div className="flex items-center justify-end gap-0.5 sm:gap-4">
            {/* The button says the language it switches TO, in that language's own letters, and its name says so too
                (the visible "EN" is part of the name: WCAG 2.5.3). The globe joins it from 375px: on a narrower phone the
                two sides of the row would otherwise be too wide to leave the logo its full size in the middle. */}
            <button type="button" onClick={toggle} aria-label={`${t.a11y.switchLang} (${other})`} className="tb-tool tb-lang">
              <IconGlobe size={20} className="hidden min-[375px]:block" />
              <span lang={lang === 'en' ? 'ar' : 'en'}>{other}</span>
            </button>
            {bagButton}
          </div>
        </div>
      </div>
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />

      {/* THE MENU ROW. One line per label (MENU 1213), and the current page carries a 3px orange underline, so it reads
          without colour. On a phone the six tabs share the row's width: from 360px they all fit (13px labels below 375px,
          14px from there), where the row used to need 430px in Arabic and 447px in English and the last tab, Sporta AI,
          stood cut in half at the screen's edge on every phone. Narrower than 360px, or at a large text setting, the row
          scrolls sideways inside itself and fades on the side that has more. From 640px the tabs are centred. */}
      <nav aria-label={t.a11y.mainNav} className="border-t border-white/5">
        <ul
          ref={tabsRef}
          data-more={more || undefined}
          className="tb-tabs mx-auto flex max-w-page items-stretch overflow-x-auto px-2 text-[0.8125rem] font-semibold min-[375px]:text-sm sm:justify-center sm:gap-6 sm:overflow-visible sm:px-4"
        >
          {links.map((l) => (
            <li key={l.to} className="flex shrink-0 grow basis-auto sm:grow-0">
              <NavLink
                to={l.to}
                end={l.to === '/'}
                onMouseEnter={l.prefetch}
                onFocus={showTab}
                className={({ isActive }) =>
                  `tb-tab flex min-h-11 w-full items-center justify-center whitespace-nowrap px-1 min-[414px]:px-1.5 transition-colors hover:text-brand-bright sm:px-2 ${isActive ? 'text-brand-bright shadow-[inset_0_-3px_0_#FF7B17]' : 'text-white/80'}`
                }
              >
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}

// The announcement line itself: ONE line in a fixed box.
//
// The fixed box is load-bearing and was measured twice. A line that wraps changes height when the Arabic font arrives
// (two lines in the fallback face, one in IBM Plex Sans Arabic: the bar shrank 18px mid-load and slid the page up, a
// 0.0256 layout shift), and this element sits above everything else, so any change in its height moves the whole site.
// But the box used to be 28px with the words free to wrap inside it: on a 320px phone the shop's own sentence drew as
// two squeezed, half-cut lines. Now the words never wrap, and a sentence too long for the screen ends in an ellipsis.
//
// The colours are the owner's `tone`: brand (near-black on the logo orange, 6.7:1, what the logo itself does), ink
// (white on a strip darker than the header, with an orange dot) and silver (near-black on light silver).
function PromoBar({ bar, text }) {
  const tone = bar?.tone || 'brand'
  const start = bar?.alignment === 'start'
  const textRef = useRef(null)
  const [cut, setCut] = useState(false)
  const [open, setOpen] = useState(false)
  // Whether the sentence is cut by the ellipsis. Measured again when the words or the width change, so a phone turned
  // sideways or a language switch is right at once. A cut sentence can be read in full: see the panel below.
  useLayoutEffect(() => {
    const el = textRef.current
    if (!el) return undefined
    const check = () => setCut(el.scrollWidth > el.clientWidth + 1)
    check()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(check) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [text])
  useEffect(() => { if (!cut) setOpen(false) }, [cut])
  useEffect(() => {
    if (!open) return undefined
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [open])

  // Both wrappers are <b>, not <span>, on purpose. The live sporta-features.js (FIXES-1220C, fixTop) removes the second
  // div, span or p that holds exactly the shop's own sentence, meant for a line the old build drew twice. With two nested
  // spans it deleted the words and left an empty strip (live for an hour on 23 December).
  const inner = (
    <b className={`tb-ann__in font-bold mx-auto flex h-full w-full max-w-page items-center gap-2 px-4 ${start ? 'justify-start' : 'justify-center'}`}>
      {(bar ? bar.show_dot : true) && <span className="tb-ann__dot" aria-hidden="true" />}
      <b ref={textRef} className="tb-ann__text font-bold text-xs">{text}</b>
      {/* A link says so: an arrow after the words, pointing the way the page reads. */}
      {bar?.href && <IconArrowRight size={16} className="tb-ann__go" />}
      {cut && !bar?.href && <IconChevron className="tb-ann__more-ic" open={open} />}
    </b>
  )
  const className = `tb-ann tb-ann--${tone}`
  const align = start ? 'start' : 'center'
  // A link goes where it says: a cut link carries the full sentence as a tooltip (a mouse), and a finger reaches it on
  // the page it opens. A words-only bar that is cut opens the full sentence on a tap, a click or Enter, and closes the same
  // way or with Escape. The panel is absolute: it draws over the page and moves nothing.
  if (bar?.href) {
    return (
      <Link to={bar.href} className={className} data-tone={tone} data-align={align} title={cut ? text : undefined}>{inner}</Link>
    )
  }
  const onKey = (e) => { if (cut && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setOpen((o) => !o) } }
  return (
    <>
      <p className={`${className}${cut ? ' tb-ann--cut' : ''}`} data-tone={tone} data-align={align}
         role={cut ? 'button' : undefined} tabIndex={cut ? 0 : undefined}
         aria-expanded={cut ? open : undefined}
         onClick={cut ? () => setOpen((o) => !o) : undefined} onKeyDown={cut ? onKey : undefined}>
        {inner}
      </p>
      {cut && open && (
        <div className={`tb-ann-more tb-ann-more--${tone}`} data-tone={tone} aria-hidden="true">{text}</div>
      )}
    </>
  )
}

function IconChevron({ open, className }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
         style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 160ms ease' }}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}
