import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { IconInstagram, IconTikTok, IconWhatsApp } from './icons'

export default function Footer() {
  const { t } = useLang()
  const L = t.footer.links
  return (
    <footer className="app-footer mt-16 bg-ink text-slate-300">
      {/* The side gutter is on the inner block, not on this direct child of the
          footer: index.css gives every direct child of .app-footer the device's
          safe-area inset as its horizontal padding, which overrides px-6 and left
          the footer's copy and the club panel flush with the screen edges. */}
      <div className="mx-auto max-w-page">
      <div className="px-4 py-10 md:py-16">
        {/* From 768 px the brand block and the link columns share one row (brand left, links right); on a phone they stack. */}
        <div className="md:grid md:grid-cols-[1.4fr_1fr_1fr] md:items-start md:gap-10">
        {/* Brand + tagline + socials */}
        <div className="flex flex-col items-center gap-5 text-center md:items-start md:text-start">
          <picture>
            <source type="image/webp" srcSet="/logo-white.webp" />
            <img src="/logo-white.png" alt="Sporta Sports Wear" width="600" height="184" loading="lazy" decoding="async" className="h-12 w-auto" />
          </picture>
          <p className="max-w-md text-sm text-slate-400">{t.footer.tagline}</p>
          <div className="flex items-center gap-3">
            {[
              { href: 'https://www.instagram.com/sporta.sportwear', key: 'instagram', label: t.a11y.instagram, Icon: IconInstagram },
              { href: 'https://www.tiktok.com/@sporta.kw', key: 'tiktok', label: t.a11y.tiktok, Icon: IconTikTok },
              { href: 'https://wa.me/96522091914', key: 'whatsapp', label: t.a11y.whatsapp, Icon: IconWhatsApp },
            ].map((s) => (
              <a
                key={s.key}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={s.label}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 transition hover:border-brand-bright hover:text-brand-bright"
              >
                <s.Icon size={20} />
              </a>
            ))}
          </div>
        </div>

        {/* Link columns */}
        <div className="mt-10 grid grid-cols-2 gap-8 text-center sm:text-start md:col-span-2 md:mt-0 md:gap-10">
          <div>
            <h2 className="mb-3 text-sm font-bold text-brand-bright">{t.footer.infoTitle}</h2>
            <ul className="text-sm">
              <li><Link to="/about" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-brand-bright sm:justify-start">{L.about}</Link></li>
              <li><Link to="/about#why" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-brand-bright sm:justify-start">{L.why}</Link></li>
              <li><Link to="/terms" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-brand-bright sm:justify-start">{L.terms}</Link></li>
              <li><Link to="/privacy" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-brand-bright sm:justify-start">{L.privacy}</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-bold text-brand-bright">{t.footer.navTitle}</h2>
            <ul className="text-sm">
              <li><Link to="/contact" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-brand-bright sm:justify-start">{L.contact}</Link></li>
              <li><Link to="/terms#delivery" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-brand-bright sm:justify-start">{L.shipping}</Link></li>
              <li><Link to="/returns" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-brand-bright sm:justify-start">{L.returns}</Link></li>
              <li><Link to="/track" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-brand-bright sm:justify-start">{L.track}</Link></li>
            </ul>
          </div>
        </div>

        </div>

        {/* Club / newsletter CTA */}
        <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-3xl bg-ink-soft p-8 text-center md:mt-12 md:flex-row md:text-start">
          <div>
            <h2 className="text-xl font-extrabold text-white">{t.news.title}</h2>
            <p className="mt-1 text-sm text-slate-400">{t.news.sub}</p>
          </div>
          <a
            href="https://wa.me/96522091914"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            {t.news.cta}
          </a>
        </div>

        {/* No payment badge. Payment is cash on delivery only (SEO brief, 2026-12-18): a KNET badge on every page is a claim the
            checkout does not back. Put a badge back only when the owner confirms the method is live. */}
        <div className="mt-8 border-t border-white/10 pt-6">
          <p className="text-center text-[13px] text-slate-400">
            © {new Date().getFullYear()} Sporta — {t.footer.rights} · <bdi dir="ltr">30199/2023</bdi>
          </p>
        {/* Who the shop actually trades as. A customer disputing a charge, and
            the bank behind KNET, both need the legal entity named — the card
            statement says Al-Muhallab, not Sporta. */}
          <p className="mt-1 text-center text-[13px] text-slate-400">{t.footer.operator}</p>
        </div>
      </div>
      </div>
    </footer>
  )
}
