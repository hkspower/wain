import Link from "next/link";
import { IconCall, IconChat } from "@/components/icons";

/**
 * The four ways into the app, from `lg`, where there is no tab bar. In the
 * app's own top bar and at the top of every other page, so a computer has the
 * same way around as a phone. Links and no state: it adds nothing to a page's
 * script. The app hands it the list and the map with the question or the category
 * on them, as the tab bar has them: «الخريطة» showed every place after «قهوة».
 */
const PLAIN = "inline-flex min-h-10 items-center rounded-full px-3.5 text-sm font-semibold text-ink-800 transition hover:bg-sand-200";

export default function SiteNav({ className = "", list = "/", map = "/map/" }: { className?: string; list?: string; map?: string }) {
  return (
    <nav aria-label="أقسام وين" className={`hidden shrink-0 items-center gap-1 lg:flex ${className}`}>
      <Link href={list} className={PLAIN}>
        الأماكن
      </Link>
      <Link href={map} className={PLAIN}>
        الخريطة
      </Link>
      <Link
        href="/callcenter/"
        className="ms-1 inline-flex min-h-10 items-center gap-2 rounded-full bg-coral-600 px-4 text-sm font-semibold text-white transition hover:bg-coral-700"
      >
        <IconCall className="size-4" />
        كلّم شوق
      </Link>
      <Link
        href="/salem/"
        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line-control bg-white px-4 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
      >
        <IconChat className="size-4" />
        اكتب لسالم
      </Link>
    </nav>
  );
}
