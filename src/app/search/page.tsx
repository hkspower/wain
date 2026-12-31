import type { Metadata } from "next";
import PageStart from "@/components/PageStart";
import { STILL_TILE_ORIGIN } from "@/lib/map-tiles";

export const metadata: Metadata = {
  title: "بحث",
  description: "دوّر بدليل وين — معالم، مطاعم، قهوة، شواطئ، أسواق ومناطق الكويت.",
  alternates: { canonical: "/search/" },
};

/** A search, one view of the one-screen app (components/app/AppFrame). */
export default function SearchPage() {
  return (
    <>
      {/* The results map's basemap comes from a third party, so its connection
          is built from scratch — DNS, TCP, TLS — before a byte of map arrives.
          Opening it while the page is still parsing takes that off the pictures'
          critical path. */}
      {STILL_TILE_ORIGIN && <link rel="preconnect" href={STILL_TILE_ORIGIN} crossOrigin="anonymous" />}
      <PageStart />
    </>
  );
}
