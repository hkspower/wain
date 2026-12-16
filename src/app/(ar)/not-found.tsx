import Link from "next/link";
import { RootShell } from "@/app/root-shell";
import { AR } from "@/lib/i18n";
import SiteIcon from "@/components/SiteIcon";

export default function ArabicNotFound() {
  return (
    <RootShell lang="ar" dir="rtl">
      <div dir="rtl" lang="ar" className="grn-ar mx-auto flex max-w-2xl flex-col items-center px-4 py-28 text-center">
        <p className="flex justify-center text-accent-400">
        <SiteIcon name="compass" className="size-16" />
      </p>
        <h1 className="site-h mt-6 text-3xl font-bold text-white">{AR.notFound}</h1>
        <p className="mt-3 text-white/75 site-copy">هذه الصفحة غير موجودة.</p>
        <Link href="/" className="mt-8 rounded-xl bg-accent-600 px-6 py-3 font-semibold text-accent-950 shadow-md transition hover:bg-accent-500">
          ← العودة إلى البداية
        </Link>
      </div>
    </RootShell>
  );
}
