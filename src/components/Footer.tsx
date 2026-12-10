import Link from "next/link";
import { SITE, copyrightLine } from "@/lib/site";

export default function Footer() {
  return (
    <footer className="border-t border-white/10 bg-night-800">
      <div className="site-container site-footer">
        <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-base text-white">
              🏁
            </span>
            <span className="font-bold text-white">
              Night<span className="text-brand-400">Racers</span>
            </span>
            <span className="text-sm text-white/70">— {SITE.tagline}</span>
          </div>

          <div className="flex items-center gap-4 text-sm text-white/60">
            <Link href="/explore" className="inline-flex min-h-8 items-center transition hover:text-brand-400">
              Explore
            </Link>
            <Link href="/game" className="inline-flex min-h-8 items-center transition hover:text-brand-400">
              Night Racers
            </Link>
            <Link href="/about" className="inline-flex min-h-8 items-center transition hover:text-brand-400">
              About
            </Link>
          </div>
        </div>

        <p className="mt-8 text-center text-xs text-white/70">
          {copyrightLine()} Made with ❤️ in Kuwait 🇰🇼
        </p>
      </div>
    </footer>
  );
}
