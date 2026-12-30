import type { Metadata } from "next";
import PageStart from "@/components/PageStart";

export const metadata: Metadata = {
  title: "كل الأماكن",
  description: "كل الأماكن اللي بدليل وين — معالم، مطاعم، قهوة، شواطئ وأسواق بالكويت.",
  // Its own, or it inherits the layout's «/» and tells a search engine this
  // page is the home page.
  alternates: { canonical: "/explore/" },
};

/** The whole list, one view of the one-screen app (components/app/AppFrame). */
export default function ExplorePage() {
  return <PageStart />;
}
