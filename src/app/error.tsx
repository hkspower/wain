"use client";

import Link from "next/link";
import { IconCompass, IconGo, IconRetry } from "@/components/icons";

/**
 * What a page shows when it throws — inside the layout, not instead of it.
 *
 * There was none, so one exception anywhere under the root replaced the WHOLE
 * tree with Next's bare «Application error»: the tabs, the search box, and
 * any open شوق call with them, since her sheet lives in the root layout too.
 * The live map did exactly that on /search, from 20 September to 1 October,
 * whenever a query found more places while it was open.
 *
 * Errors in the root layout itself are not caught here — that would need a
 * global-error file with its own <html> — but no page's bug can take the
 * call, the tab bar or the way out down with it any more.
 */
export default function RouteError({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center gutter py-8 text-center">
      <span
        className="grid size-24 place-items-center rounded-3xl bg-coral-100 text-coral-700"
        aria-hidden="true"
      >
        <IconCompass className="size-12" />
      </span>
      <h1 className="mt-6 font-display text-3xl font-bold text-ink-900 sm:text-4xl">صار خلل بهالصفحة</h1>
      <p className="mt-3 text-balance text-ink-500">جرّب مرة ثانية، وإذا ما ضبطت شوف كل الأماكن.</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-coral-600 px-6 font-display text-lg font-semibold text-white transition hover:bg-coral-700 active:scale-[0.98]"
        >
          <IconRetry className="size-5" />
          جرّب مرة ثانية
        </button>
        <Link
          href="/explore"
          className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-line-control bg-white px-6 font-display text-lg font-semibold text-ink-900 transition hover:border-ink-900"
        >
          شوف كل الأماكن
          <IconGo className="size-5" />
        </Link>
      </div>
    </div>
  );
}
