import type { Metadata } from "next";
import SampleRace from "@/demo/SampleRace";

const TITLE = "Night Racers sample race: try it in your browser";
const DESCRIPTION =
  "Two kilometres of Gulf Road against one rival, in the game's own engine. " +
  "No account, nothing saved. Keyboard or phone.";
const PAGE = "https://www.nightracergame.com/demo";
const IMAGE = "https://www.nightracergame.com/images/og/night-racers.jpg";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  robots: { index: true, follow: true, "max-image-preview": "large" },
  alternates: { canonical: PAGE, languages: { ar: "/demo/ar" } },
  openGraph: {
    type: "website",
    siteName: "Night Racers",
    url: PAGE,
    title: TITLE,
    description: DESCRIPTION,
    locale: "en_US",
    alternateLocale: "ar_KW",
    images: [{ url: IMAGE, width: 1200, height: 630, alt: "Night Racers: a car on the Arabian Gulf Street at night" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

export default function DemoPage() {
  return <SampleRace lang="en" />;
}
