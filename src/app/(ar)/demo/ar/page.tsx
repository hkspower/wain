import type { Metadata } from "next";
import SampleRace from "@/demo/SampleRace";

const TITLE = "متسابقو الليل: سباق تجريبي في المتصفح";
const DESCRIPTION =
  "كيلومترين من شارع الخليج ضد منافس واحد، بمحرك اللعبة نفسه. بدون حساب، وما يتحفظ شي. كيبورد أو جوال.";
const PAGE = "https://www.nightracergame.com/demo/ar";
const IMAGE = "https://www.nightracergame.com/images/og/night-racers.jpg";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  robots: { index: true, follow: true, "max-image-preview": "large" },
  alternates: { canonical: PAGE, languages: { en: "/demo" } },
  openGraph: {
    type: "website",
    siteName: "متسابقو الليل",
    url: PAGE,
    title: TITLE,
    description: DESCRIPTION,
    locale: "ar_KW",
    alternateLocale: "en_US",
    images: [{ url: IMAGE, width: 1200, height: 630, alt: "متسابقو الليل: سيارة على شارع الخليج ليلا" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

export default function ArabicDemoPage() {
  return <SampleRace lang="ar" />;
}
