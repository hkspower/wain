import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { RootShell } from "@/app/root-shell";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: `${SITE.name} — ${SITE.tagline}`,
    template: `%s | ${SITE.name}`,
  },
  description: SITE.description,
  creator: SITE.name,
  publisher: SITE.name,
  keywords: ["Night Racers", "racing game", "night racing", "Kuwait", "Gulf Road", "arcade racer"],
  openGraph: {
    type: "website",
    siteName: SITE.name,
    title: `${SITE.name} — ${SITE.tagline}`,
    description: SITE.description,
    locale: "en_US",
    images: [{ url: "/images/og/night-racers.jpg", width: 1200, height: 630, alt: "Night Racers: a car on the Arabian Gulf Street at night" }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.name} — ${SITE.tagline}`,
    description: SITE.description,
    images: ["/images/og/night-racers.jpg"],
  },
};

export default function EnglishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootShell lang="en" dir="ltr">
      {children}
    </RootShell>
  );
}
