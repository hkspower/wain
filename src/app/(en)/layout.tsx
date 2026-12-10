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
};

export default function EnglishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootShell lang="en" dir="ltr">
      {children}
    </RootShell>
  );
}
