import { Suspense } from "react";
import type { Metadata } from "next";
import ExploreClient from "./ExploreClient";

export const metadata: Metadata = {
  alternates: { languages: { en: "/en/explore", ar: "/explore" } },
  title: "Places",
  description: "The places along the Gulf Road: where to go in Kuwait before or after the race.",
};

export default function ExplorePage() {
  return (
    <Suspense>
      <ExploreClient />
    </Suspense>
  );
}
