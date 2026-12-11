import Link from "next/link";
import FeatureIcon from "@/components/FeatureIcon";
import type { Metadata } from "next";
import { AR } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "عن اللعبة | متسابقو الليل",
  description: "متسابقو الليل: لعبة سباق شوارع على شارع الخليج في الكويت، تُلعب في المتصفح.",
  alternates: { languages: { en: "/en/about", ar: "/about" } },
};

export default function ArabicAbout() {
  return (
    <div dir="rtl" lang="ar" className="grn-ar site-container py-16">
      <div className="max-w-3xl">
        <h1 className="site-h text-3xl font-bold tracking-tight text-white sm:text-4xl">{AR.about.title}</h1>
        <div className="mt-8 space-y-6 text-lg leading-relaxed text-white/70">
          <p>{AR.about.p1}</p>
          <p>{AR.about.p2}</p>
          <p>{AR.about.p3}</p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {AR.about.cards.map((c) => (
            <div key={c.title} className="rounded-2xl border border-white/10 bg-night-800/50 p-5">
              <FeatureIcon emoji={c.emoji} className="size-6" />
              <h2 className="site-h mt-2 font-bold text-white">{c.title}</h2>
              <p className="mt-1 site-card-text">{c.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 rounded-2xl border border-white/10 bg-night-800/50 p-5">
          <h2 className="site-h font-bold text-white">تقدّمك في اللعبة</h2>
          <p className="mt-1 site-card-text">
            عندما يكون خادم اللعبة شغّالا، يُحفظ الكراج والرصيد والمسيرة ونتائج السباقات والإعدادات واسم
            السائق في ملف ضيف على خادمنا، برمز عشوائي ودون بريد إلكتروني. وبدون الخادم يبقى كل شيء في
            هذا المتصفح. وإذا ربطت بريدك الإلكتروني فنستخدمه فقط لإرسال رموز تسجيل الدخول.
          </p>
        </div>
        <div className="mt-12">
          <Link href="/race" className="inline-block rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-md transition hover:bg-brand-700">
            {AR.about.start} ←
          </Link>
        </div>
      </div>
    </div>
  );
}
