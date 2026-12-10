"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE, copyrightLine } from "@/lib/site";
import { AR } from "@/lib/i18n";
import { isArabicPath } from "@/components/Navbar";

export default function Footer() {
  const ar = isArabicPath(usePathname() || "/");
  const link = "inline-flex min-h-8 items-center transition hover:text-brand-400";
  return (
    <footer className="border-t border-white/10 bg-night-800">
      <div className="site-container site-footer">
        <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/night-racers-wordmark.webp"
              alt={SITE.name}
              width={113}
              height={18}
              className="h-[18px] w-auto"
              loading="lazy"
            />
            <span className="text-sm text-white/70">— {ar ? AR.footer.tagline : SITE.tagline}</span>
          </div>

          <div className="flex items-center gap-4 text-sm text-white/60">
            <Link href="/race" className={link}>
              {ar ? AR.footer.play : "Play"}
            </Link>
            <Link href="/game" className={link}>
              {ar ? AR.footer.game : "The Game"}
            </Link>
            <Link href={ar ? "/ar/about" : "/about"} className={link}>
              {ar ? AR.footer.about : "About"}
            </Link>
          </div>
        </div>

        <p className="mt-8 text-center text-xs text-white/70">
          {ar ? (
            <span dir="rtl" lang="ar">
              © {new Date().getFullYear()} {SITE.nameAr}. {AR.footer.rights}. {AR.footer.madeIn} 🇰🇼
            </span>
          ) : (
            <>{copyrightLine()} Made with ❤️ in Kuwait 🇰🇼</>
          )}
        </p>
      </div>
    </footer>
  );
}
