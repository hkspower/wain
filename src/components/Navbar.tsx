"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SITE } from "@/lib/site";
import { AR } from "@/lib/i18n";
import SiteIcon from "@/components/SiteIcon";

/** Pages that exist in both languages, by their Arabic address. */
const BILINGUAL_AR = ["/", "/about", "/explore"];

/** The same page in the other language, or null if there is none.
 *  Arabic is the root; English lives under /en. */
export function twinOf(lang: "en" | "ar", pathname: string): string | null {
  if (lang === "ar") {
    if (BILINGUAL_AR.includes(pathname) || pathname.startsWith("/places/")) {
      return pathname === "/" ? "/en" : `/en${pathname}`;
    }
    return null;
  }
  // English: /en is home, /en/x is x.
  if (pathname === "/en") return "/";
  if (pathname.startsWith("/en/")) return pathname.replace(/^\/en/, "");
  return null;
}

export default function Navbar({ lang }: { lang: "en" | "ar" }) {
  const pathname = usePathname() || "/";
  const ar = lang === "ar";

  // The root layout sets lang on the server. The browser keeps it in step
  // when the visitor moves between the two trees.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = ar ? "rtl" : "ltr";
  }, [lang, ar]);

  const twin = twinOf(lang, pathname);

  const links: { href: string; label: string; icon?: string }[] = ar
    ? [
        { href: "/explore", label: AR.nav.places },
        { href: "/game", label: AR.nav.game },
        { href: "/race", label: AR.nav.race },
        { href: "/hub", label: AR.nav.hub },
        { href: "/about", label: AR.nav.about },
      ]
    : [
        { href: "/en/explore", label: "Places" },
        { href: "/game", label: "The Game" },
        { href: "/race", label: "Race", icon: "flag" },
        { href: "/hub", label: "Online Hub" },
        { href: "/en/about", label: "About" },
      ];

  const switchLabel = ar ? AR.nav.switchTo : "العربية";

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-night-900/80 backdrop-blur-md">
      <nav className="site-container site-nav">
        <Link href={ar ? "/" : "/en"} className="flex min-h-11 items-center gap-2" aria-label={SITE.name}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/brand/night-racers-mark.svg" alt="" width={28} height={28} className="site-brand-mark" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/brand/night-racers-wordmark.webp"
            alt={SITE.name}
            width={155}
            height={24}
            className="h-6 w-auto"
          />
          <span className="hidden text-sm font-medium text-white/85 sm:inline" dir="rtl" lang="ar">
            {SITE.nameAr}
          </span>
        </Link>

        <div className="site-nav-links">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white/85 transition hover:bg-night-700 hover:text-white"
            >
              {link.label}
              {link.icon && <SiteIcon name={link.icon} className="size-4 text-accent-400" />}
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
              {switchLabel}
            </Link>
          )}
          <Link href="/race" className="site-cta">
            {ar ? AR.nav.play : "Play now"}
          </Link>
          <details className="site-menu">
            <summary className="site-menu-button">{ar ? AR.nav.menu : "Menu"}</summary>
            <div className="site-menu-panel">
              {links.map((link) => (
                <Link key={link.href} href={link.href} className="site-menu-link">
                  {link.label}
                  {link.icon && <SiteIcon name={link.icon} className="ml-1.5 size-4 text-accent-400" />}
                </Link>
              ))}
              {twin && (
                <Link href={twin} lang={ar ? "en" : "ar"} className="site-menu-link">
                  {switchLabel}
                </Link>
              )}
            </div>
          </details>
        </div>
      </nav>
    </header>
  );
}
