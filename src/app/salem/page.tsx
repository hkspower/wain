import type { Metadata } from "next";
import Link from "next/link";
import SalemChat from "@/app/salem/SalemChat";
import SiteNav from "@/components/SiteNav";
import WainLogo from "@/components/WainLogo";

export const metadata: Metadata = {
  title: "سالم",
  description: "اكتب لسالم وش تبي — قهوة، بحر، أو طلعة عيال — ويدوّر لك وين تطلع بالكويت.",
  alternates: { canonical: "/salem" },
};

/**
 * سالم's typed chat — see `SalemChat.tsx`'s own header comment for the
 * full, three-part history of what this page has claimed and why.
 */
export default function SalemPage() {
  return (
    <>
      {/* From `lg`, where no page has a tab bar, the same row PageTop gives the
          others: the logo and the four ways in. Without PageTop itself, whose
          back button would be a second one beside the chat's. */}
      <div className="mx-auto hidden h-13 max-w-6xl items-center justify-between gutter lg:flex">
        <Link href="/" aria-label="وين — الصفحة الرئيسية" className="inline-flex min-h-tap items-center px-2">
          <WainLogo className="h-11 w-auto" />
        </Link>
        <SiteNav />
      </div>
      <SalemChat />
    </>
  );
}
