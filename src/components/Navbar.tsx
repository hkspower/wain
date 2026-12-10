"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SITE } from "@/lib/site";
import { AR } from "@/lib/i18n";

/** Paths that exist in both languages. Anything else has no Arabic twin. */
const BILINGUAL = ["/", "/about", "/explore"];

export function arabicPath(path: string): string {
  return path === "/" ? "/ar" : `/ar${path}`;
}

export function englishPath(path: string): string {
  const p = path.replace(/^\/ar(?=\/|$)/, "");
  return p === "" ? "/" : p;
}

export function isArabicPath(path: string): boolean {
  return path === "/ar" || path.startsWith("/ar/");
}

export default function Navbar() {
  const pathname = usePathname() || "/";
  const ar = isArabicPath(pathname);

  // The root layout sets lang="en" once, on the server. The Arabic pages
  // change the document's language and direction in the browser.
  useEffect(() => {
    document.documentElement.lang = ar ? "ar" : "en";
    document.documentElement.dir = ar ? "rtl" : "ltr";
  }, [ar]);

  const base = englishPath(pathname);
  const twin = ar
    ? base
    : BILINGUAL.includes(pathname) || pathname.startsWith("/places/")
      ? arabicPath(pathname)
      : null;

  const links = ar
    ? [
        { href: "/ar/explore", label: AR.nav.places },
        { href: "/game", label: AR.nav.game },
        { href: "/race", label: AR.nav.race },
        { href: "/hub", label: AR.nav.hub },
        { href: "/ar/about", label: AR.nav.about },
      ]
    : [
        { href: "/explore", label: "Places" },
        { href: "/game", label: "The Game" },
        { href: "/race", label: "Race 🏁" },
        { href: "/hub", label: "Online Hub" },
        { href: "/about", label: "About" },
      ];

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-night-900/80 backdrop-blur-md">
      <nav className="site-container site-nav">
        <Link href={ar ? "/ar" : "/"} className="flex items-center gap-2" aria-label={SITE.name}>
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
          {twin && (
            <Link
              href={twin}
              lang={ar ? "en" : "ar"}
              className="hidden rounded-lg border border-white/20 px-2.5 py-1.5 text-sm font-semibold text-white/80 transition hover:border-white/40 hover:text-white sm:inline-block"
            >
              {ar ? AR.nav.switchTo : "العربية"}
            </Link>
          )}
          <Link href="/race" className="site-cta">
            {ar ? AR.nav.play : "Play now"}
          </Link>
          {/* A details element opens with no script, so the menu works before
              anything has loaded. Shown on phones only (see globals.css). */}
          <details className="site-menu">
            <summary className="site-menu-button">{ar ? AR.nav.menu : "Menu"}</summary>
            <div className="site-menu-panel">
              {links.map((link) => (
                <Link key={link.href} href={link.href} className="site-menu-link">
                  {link.label}
                </Link>
              ))}
              {twin && (
                <Link href={twin} lang={ar ? "en" : "ar"} className="site-menu-link">
                  {ar ? AR.nav.switchTo : "العربية"}
                </Link>
              )}
            </div>
          </details>
        </div>
      </nav>
    </header>
  );
}
