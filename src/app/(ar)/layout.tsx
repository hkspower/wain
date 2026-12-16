import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { RootShell } from "@/app/root-shell";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: `${SITE.nameAr} — الكويت بعد منتصف الليل`,
    template: `%s | ${SITE.nameAr}`,
  },
  description: "متسابقو الليل: لعبة سباق شوارع على شارع الخليج في الكويت، تلعب في المتصفح.",
  creator: SITE.name,
  publisher: SITE.name,
  openGraph: {
    type: "website",
    siteName: SITE.nameAr,
    title: `${SITE.nameAr} — الكويت بعد منتصف الليل`,
    description: "متسابقو الليل: لعبة سباق شوارع على شارع الخليج في الكويت، تلعب في المتصفح.",
    locale: "ar_KW",
    images: [{ url: "/images/og/night-racers.jpg", width: 1200, height: 630, alt: "متسابقو الليل: سيارة على شارع الخليج ليلا" }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.nameAr} — الكويت بعد منتصف الليل`,
    images: ["/images/og/night-racers.jpg"],
  },
};

export default function ArabicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootShell lang="ar" dir="rtl">
      {children}
    </RootShell>
  );
}
