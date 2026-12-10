import Link from "next/link";
import { SITE } from "@/lib/site";

const links = [
  // The game has two doors now: this one opens the page that explains
  // it, in either language, and the next one starts the engine.
  { href: "/game", label: "The Game" },
  { href: "/race", label: "Race 🏁" },
  { href: "/hub", label: "Online Hub" },
  { href: "/explore", label: "Places" },
  { href: "/about", label: "About" },
];

export default function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-night-900/80 backdrop-blur-md">
      <nav className="site-container site-nav">
        <Link href="/" className="flex items-center gap-2" aria-label={SITE.name}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/night-racers-wordmark.webp"
            alt={SITE.name}
            width={155}
            height={24}
            className="h-6 w-auto"
          />
          <span className="hidden text-sm font-medium text-white/70 sm:inline" dir="rtl" lang="ar">
            {SITE.nameAr}
          </span>
        </Link>

        {/* Desktop: the row of links. Phone: the menu below takes its place. */}
        <div className="site-nav-links">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-white/70 transition hover:bg-night-700 hover:text-white"
            >
              {link.label}
            </Link>
          ))}
        </div>

        <div className="site-nav-end">
          <Link href="/race" className="site-cta">
            Play now
          </Link>
          {/* A details element opens with no script, so the menu works before
              anything has loaded. Shown on phones only (see globals.css). */}
          <details className="site-menu">
            <summary className="site-menu-button">Menu</summary>
            <div className="site-menu-panel">
              {links.map((link) => (
                <Link key={link.href} href={link.href} className="site-menu-link">
                  {link.label}
                </Link>
              ))}
            </div>
          </details>
        </div>
      </nav>
    </header>
  );
}
