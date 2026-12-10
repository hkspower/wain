import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { RootShell } from "@/app/root-shell";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: `${SITE.nameAr} — الكويت بعد منتصف الليل`,
    template: `%s | ${SITE.nameAr}`,
  },
  description: "متسابقو الليل: لعبة سباق شوارع على شارع الخليج في الكويت، تُلعب في المتصفح.",
  creator: SITE.name,
  publisher: SITE.name,
};

export default function ArabicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootShell lang="ar" dir="rtl">
      {children}
    </RootShell>
  );
}
