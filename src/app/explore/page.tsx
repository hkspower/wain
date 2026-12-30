import type { Metadata } from "next";
import PageStart from "@/components/PageStart";

export const metadata: Metadata = {
  title: "استكشف",
  description: "دوّر وفلتر أحلى الأماكن في الكويت — معالم، مطاعم، قهوة، شواطئ وأسواق.",
  // Its own, or it inherits the layout's «/» and tells a search engine this
  // page is the home page.
  alternates: { canonical: "/explore/" },
};

/** The whole list, one view of the one-screen app (components/app/AppFrame). */
export default function ExplorePage() {
  return <PageStart />;
}
