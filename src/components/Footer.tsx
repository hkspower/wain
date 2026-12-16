import Link from "next/link";
import { SITE, copyrightLine } from "@/lib/site";
import { AR } from "@/lib/i18n";
import SiteIcon from "@/components/SiteIcon";

export default function Footer({ lang }: { lang: "en" | "ar" }) {
  const ar = lang === "ar";
  const link = "inline-flex min-h-11 min-w-11 items-center justify-center transition hover:text-accent-400";
  return (
    <footer className="border-t border-white/10 bg-night-800">
      <div className="site-container site-footer">
        <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/brand/night-racers-mark.svg" alt="" width={22} height={22} className="site-brand-mark site-brand-mark-sm" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/brand/night-racers-wordmark.webp"
              alt={SITE.name}
              width={113}
              height={18}
              className="h-[18px] w-auto"
              loading="lazy"
            />
            <span className="text-sm text-white/85">— {ar ? AR.footer.tagline : SITE.tagline}</span>
          </div>

          <div className="flex items-center gap-4 text-sm text-white/75">
            <Link href="/race" className={link}>
              {ar ? AR.footer.play : "Play"}
            </Link>
            <Link href="/game" className={link}>
              {ar ? AR.footer.game : "The Game"}
            </Link>
            <Link href={ar ? "/about" : "/en/about"} className={link}>
              {ar ? AR.footer.about : "About"}
            </Link>
          </div>
        </div>

        <p className="mt-8 text-center text-xs text-white/85">
          {ar ? (
            <span dir="rtl" lang="ar">
              © {new Date().getFullYear()} {SITE.nameAr}. {AR.footer.rights}. {AR.footer.madeIn} <SiteIcon name="flag-kw" className="size-4" />
            </span>
          ) : (
            <>
              {copyrightLine()} Made with <SiteIcon name="heart" className="size-3.5 text-accent-400" label="love" /> in Kuwait{" "}
              <SiteIcon name="flag-kw" className="size-4" label="Kuwait" />
            </>
          )}
        </p>
      </div>
    </footer>
  );
}
