import type { Metadata } from "next";
import PageStart from "@/components/PageStart";

export const metadata: Metadata = {
  title: "الخريطة",
  description: "كل أماكن دليل وين على خريطة الكويت — معالم، مطاعم، قهوة، شواطئ وأسواق.",
  alternates: { canonical: "/map/" },
};

/** The map, one view of the one-screen app (components/app/AppFrame). */
export default function MapPage() {
  return (
    <>
      <link rel="preconnect" href="https://tile.openstreetmap.org" />
      <PageStart />
    </>
  );
}
