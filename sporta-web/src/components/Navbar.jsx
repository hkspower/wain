import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { useCart } from '../lib/cart'
import CartDrawer from './CartDrawer'
import { IconArrowRight, IconBag, IconGlobe } from './icons'
import { phpSlides } from '../lib/backend'

// The bar across the top, when the admin has set one.
//
// It starts as the SHIPPED sentence and swaps only if the server answers with
// something different. That ordering matters: the bar is the first painted
// element on the page, and rendering nothing until a fetch resolves would be a
// flash of missing content on every single load — and a layout shift on the
// one element measured for CLS. The shipped text is never wrong, only
// sometimes out of date by one request.
function usePromoBar() {
  const [bar, setBar] = useState(null)
  useEffect(() => {
    let alive = true
    phpSlides()
      .then((d) => { if (alive && d?.promo_bar) setBar(d.promo_bar) })
      .catch(() => {})
    return () => { alive = false }
  }, [])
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

export default function Navbar() {
  const { t, lang, toggle } = useLang()
  const bar = usePromoBar()
  const { count } = useCart()
  const [cartOpen, setCartOpen] = useState(false)

  // Auto-hide on scroll down, reveal on scroll up. Three stacked rows —
  // announcement, logo bar, nav — are 135px, a fifth of an iPhone SE screen,
  // held permanently. Giving it back while someone is scrolling a product grid
  // is the single biggest space win available on a phone. It reveals the
  // instant they scroll up, so nothing is ever more than a flick away, and the
  // translate is confined to phone widths by CSS.
  const [hidden, setHidden] = useState(false)
  const lastY = useRef(0)
  const headerRef = useRef(null)
  // A new page starts at the top with the header showing (APP FEEL 1220). The scroll listener below would reveal it a frame after
  // the page's scroll reset, which is too late for the page switch: the browser captures the new page right after the commit, so
  // the header would be missing from the snapshot and pop in when the animation ended. So the reveal happens here, in a layout
  // effect (flushed before the browser paints or captures), and without the 0.3 s slide for that one change.
  const { pathname } = useLocation()
  const firstPath = useRef(pathname)
  useLayoutEffect(() => {
    if (firstPath.current === pathname) return
    firstPath.current = pathname
    const el = headerRef.current
    lastY.current = 0
    if (!el) { setHidden(false); return }
    el.style.transition = 'none'
    setHidden(false)
    // Two frames later the page has been drawn (or captured) with the header in place: the slide may come back.
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = '' }))
  }, [pathname])
  // The row of tabs scrolls sideways on a phone, and the last tabs start past its edge: on /ai the lit tab was cut in half. The
  // row (and only the row) is moved so the current page's tab stands in the middle of it, as far as it can go.
  const tabsRef = useRef(null)
  useLayoutEffect(() => {
    const row = tabsRef.current
    const tab = row?.querySelector('[aria-current="page"]')
    if (!tab || row.scrollWidth <= row.clientWidth) return
    const r = row.getBoundingClientRect(), a = tab.getBoundingClientRect()
    row.scrollBy({ left: a.left + a.width / 2 - (r.left + r.width / 2), behavior: 'instant' })
  }, [pathname, lang])
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY
      // Ignore the rubber-band overscroll region and tiny jitters.
      if (y < 120) setHidden(false)
      else if (Math.abs(y - lastY.current) > 8) setHidden(y > lastY.current)
      lastY.current = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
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

  // PRODUCT PAGE UX 1213: on a product page the announcement bar, the logo row and the menu are hidden. The page keeps one
  // slim bar: a way back to the shop, and the bag (the buy controls stay on the page itself).
  if (pathname.startsWith('/product/')) {
    return (
      <header className="app-header sticky top-0 z-30 border-b border-white/10 bg-ink/95 text-white backdrop-blur">
        {/* The gutter is on the inner row: index.css sets the side padding of a header's direct child, and the arrow stood on the screen's edge. */}
        <div className="mx-auto max-w-page">
          <div className="flex items-center justify-between gap-4 px-4 py-2">
            <Link to="/shop" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-white hover:text-brand-bright">
              <IconArrowRight size={20} className="rotate-180 rtl:rotate-0" />
              {t.nav.shop}
            </Link>
            <button onClick={() => setCartOpen(true)} className="tap relative -me-2.5 flex min-h-11 min-w-11 items-center justify-center" aria-label={t.nav.cart}>
              <IconBag size={24} />
            </button>
          </div>
        </div>
      </header>
    )
  }

  // AI FULL SCREEN 1222 (owner, 2026-12-22: "make sporta ai full screen"): on /ai the chat is the whole screen, and its own
  // slim bar (AssistantPanel) carries the way back, the name, the sound and the language.
  if (pathname === '/ai') return null

  return (
    <header ref={headerRef} className={`app-header ${hidden ? 'is-hidden' : ''} sticky top-0 z-30 border-b border-white/10 bg-ink/95 text-white backdrop-blur`}>
      {/* Announcement bar, with its height reserved.
          The Arabic sentence is long enough to wrap to two lines in the fallback
          font and fit on one once IBM Plex Sans Arabic arrives. The bar
          therefore SHRANK by 18px mid-load and slid the entire page up with it —
          measured as a single 0.0256 layout shift on the Arabic homepage, which
          was all of that page's remaining CLS once the font metrics were
          matched. A fixed line box cannot change when the font does.
          h-7 = 28px, the one-line height at both breakpoints' font sizes;
          overflow-hidden means a longer future sentence clips rather than
          reopening the shift. */}
      {/* on-brand, not text-white. White on #E0561C measures 3.81:1 and this is
          11px — it was the least readable line on the site, and it is the line
          that says same-day delivery. Near-black on the same orange is 4.59:1,
          and it is what the logo itself does. */}
      <PromoBar bar={bar} fallback={t.ann} lang={lang} />
      {/* Tighter on phones: at the old padding the three header rows ate 138px,
          21% of an iPhone SE viewport, before any content appeared. */}
      {/* The side gutter lives on the inner row, not on this <nav>. Index.css
          gives every direct child of .app-header the device's safe-area inset
          as its horizontal padding, and that rule outranks px-3 on the nav
          itself: at 390px the language toggle sat flush against the left edge
          and the search icon against the right, with no 16px gutter at all. */}
      <nav className="mx-auto flex max-w-page items-center py-3 sm:py-4">
      <div className="flex w-full flex-row items-center justify-between gap-4 px-4">
        {/* One row, three parts: the Kuwait clock on the start edge, the logo centred, the language switch and the bag on the end edge. */}
        <div className="flex shrink-0 items-center">
          <KuwaitClock lang={lang} />
        </div>
        {/* logo, centred between the clock and the icons. (owner, 2026-12-12: "icons at one row with logo, all icons same side"). */}
        {/* logo (centred) — official mark, white variant for dark header.
            Dark surface, so the white logo; the WebP is the same mark (600x184,
            the real size of the file, so the declared ratio is the true one).
            alt is empty on purpose: the link itself is labelled "Sporta — home"
            (t.a11y.homeLink), so the picture adds nothing a screen reader needs. */}
        <NavLink to="/" aria-label={t.a11y.homeLink} className="flex min-h-11 flex-1 items-center justify-center">
          <picture>
            <source type="image/webp" srcSet="/logo-white.webp" />
            <img src="/logo-white.png" alt="" width="600" height="184" decoding="async" className="h-9 w-auto md:h-10" />
          </picture>
        </NavLink>

        {/* The icons on the end side: the language switch and the bag. Sporta AI is not in the top bar (owner, 2026-12-22); it is
            still reached from the main menu row, at /ai. */}
        <div className="flex items-center justify-end gap-3 sm:gap-5">
          <button
            onClick={toggle}
            aria-label={t.a11y.switchLang}
            className="tap flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-white/20 px-3 py-1 text-sm font-bold tracking-wide text-white/90 hover:border-brand-dark hover:text-brand-bright"
          >
            <IconGlobe size={18} /> {lang === 'en' ? 'AR' : 'EN'}
          </button>
          <button onClick={() => setCartOpen(true)} className="tap relative flex min-h-11 min-w-11 items-center justify-center" aria-label={t.nav.cart}>
            <IconBag size={24} />
            {count > 0 && (
              <span className="absolute -end-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-bright px-1 text-xs font-bold text-ink">
                {count}
              </span>
            )}
          </button>
        </div>
      </div>
      </nav>
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />

      {/* secondary nav row */}
      <div className="border-t border-white/5">
        {/* LARGE TEXT: at 120% text on a 320px phone the five tabs are wider than the screen. The row scrolls sideways
            inside itself (overflow-x-auto, from the start edge) instead of pushing the whole page past the screen. From
            640px the tabs are centred as before. */}
        <ul ref={tabsRef} className="mx-auto flex max-w-page items-center justify-start gap-2 overflow-x-auto px-4 text-sm font-semibold sm:justify-center sm:gap-6 sm:overflow-visible">
          {/* MENU 1213: one line per label (a label wraps into two lines otherwise: "من / نحن", "اتصل / بنا"); the row
              scrolls sideways when the tabs do not fit. The current page has a 3px orange underline, so it reads without colour. */}
          {links.map((l) => (
            <li key={l.to} className="shrink-0">
              <NavLink
                to={l.to}
                end={l.to === '/'}
                onMouseEnter={l.prefetch}
                className={({ isActive }) =>
                  `flex min-h-11 items-center whitespace-nowrap px-2 transition hover:text-brand-bright ${isActive ? 'text-brand-bright shadow-[inset_0_-3px_0_#FF7B17]' : 'text-white/80'}`
                }
              >
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </header>
  )
}

// The announcement strip.
//
// h-7 and overflow-hidden are load-bearing and were measured: a fixed one-line
// box cannot change height when the font swaps or when the admin writes a
// longer sentence, and this element sits above everything else on the page, so
// any change in its height moves the entire site.
//
// on-brand, not text-white: white on #E0561C measures 3.81:1 at 11px, which
// made this the least readable line on the site — and it is the line that says
// same-day delivery. Near-black on the same orange is 4.59:1.
function PromoBar({ bar, fallback, lang }) {
  // `live` is the SERVER's answer about the schedule. The browser is not asked
  // to decide whether a promotion has started.
  const text = bar?.live ? (lang === 'ar' ? bar.text_ar : bar.text_en) : null
  const shown = text ?? (bar && !bar.live ? '' : fallback)
  if (bar && !bar.live && !text) return null

  // The gutter is on the text, not on the strip. The strip is a direct child of
  // .app-header, and index.css overrides the horizontal padding of those
  // children, so px-4 on the strip itself did nothing and a two-line sentence
  // ran edge to edge at 390px.
  const className =
    'on-brand flex h-7 items-center justify-center overflow-hidden bg-brand-bright text-center text-xs font-semibold leading-none sm:text-xs'
  const copy = <span className="px-4">{shown}</span>
  return bar?.href ? (
    <Link to={bar.href} className={`${className} underline-offset-2 hover:underline`}>{copy}</Link>
  ) : (
    <p className={className}>{copy}</p>
  )
}
