import type { Metadata } from "next";
import RaceClient from "./RaceClient";
import StartupSplash from "./StartupSplash";

const TITLE = "Play Night Racers in Your Browser | العب متسابقو الليل";
const DESCRIPTION =
  "Start racing on Kuwait's Gulf Road: flash your headlights at a rival, agree a distance and settle it. " +
  "Keyboard, phone or gamepad, with nothing to install.";
const PAGE = "https://www.nightracergame.com/race";
const IMAGE = "https://www.nightracergame.com/images/og/night-racers.jpg";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  robots: { index: true, follow: true, "max-image-preview": "large" },
  alternates: { canonical: PAGE },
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

export default function RacePage() {
  return (
    <>
      <StartupSplash />
      <RaceClient />
    </>
  );
}
