import type { Metadata } from "next";
import PageStart from "@/components/PageStart";

export const metadata: Metadata = {
  title: "بحث",
  description: "دوّر في كل أماكن وين — معالم، مطاعم، قهوة، شواطئ، أسواق ومناطق الكويت.",
  alternates: { canonical: "/search/" },
};

/** A search, one view of the one-screen app (components/app/AppFrame). */
export default function SearchPage() {
  return (
    <>
      {/* The results map's basemap comes from a third party, so its connection
          is built from scratch — DNS, TCP, TLS — before a byte of map arrives.
          Opening it while the page is still parsing takes that off the iframe's
          critical path. */}
      <link rel="preconnect" href="https://www.openstreetmap.org" />
      <PageStart />
    </>
  );
}
