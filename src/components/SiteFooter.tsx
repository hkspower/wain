import Link from "next/link";
import WainLogo from "@/components/WainLogo";

/**
 * The site's one footer: the three pages nothing else on the home page led to.
 * It was missing since the top bar went (see the note in layout.tsx), so About,
 * Privacy and «سجّل مكانك» could be reached only from inside other pages.
 *
 * A server component on purpose — it adds no JavaScript to any route, and
 * /callcenter sits 37 bytes under its budget. globals.css hides it on the two
 * pages that are a full screen of their own (/find's dark end, /salem's chat).
 */
const LINKS = [
  { href: "/about/", label: "عن وين" },
  { href: "/privacy/", label: "الخصوصية" },
  { href: "/add/", label: "سجّل مكانك" },
] as const;

export default function SiteFooter() {
  return (
    // The space above it is here, once: every page ends 8px under its last
    // card, and /explore's stood on this line.
    <footer className="site-footer mx-auto mt-6 w-full max-w-6xl border-t border-line px-2.5 py-3 sm:px-4">
      <WainLogo className="mx-auto mb-1.5 mt-1 h-8.5 w-auto" />
      <nav aria-label="روابط الموقع">
        <ul role="list" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="inline-flex min-h-tap min-w-tap items-center justify-center px-1 text-ink-700 underline-offset-4 hover:text-ink-900 hover:underline"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
