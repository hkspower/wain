import type { Metadata } from "next";
import Link from "next/link";
import { IconCompass, IconGo } from "@/components/icons";
import PageTop from "@/components/PageTop";

// A missing page has no address of its own to name, and the layout's «/»
// beside «noindex» told a crawler the home page was this one.
export const metadata: Metadata = { alternates: { canonical: null } };

export default function NotFound() {
  return (
    <>
      <PageTop />
      <div className="mx-auto flex max-w-2xl flex-col items-center gutter py-8 text-center">
        <span
          className="grid size-24 place-items-center rounded-3xl bg-sun-300 text-ink-900"
          aria-hidden="true"
        >
          <IconCompass className="size-12" />
        </span>
        <h1 className="mt-6 font-display text-3xl font-bold text-ink-900 sm:text-4xl">
          وين رايح؟
        </h1>
        <p className="mt-3 text-balance text-ink-500">
          الصفحة هذي ما هي موجودة — بس فيه وايد أماكن حلوة موجودة.
        </p>
        <Link
          href="/explore"
          className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-ink-900 px-6 font-display text-lg font-semibold text-white transition hover:bg-ink-700 active:scale-[0.98]"
        >
          دوّر على مكان
          <IconGo className="size-5" />
        </Link>
      </div>
    </>
  );
}
