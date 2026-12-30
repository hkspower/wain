import type { MetadataRoute } from "next";
import { places } from "@/lib/places";

export const dynamic = "force-static";

const BASE = "https://www.wainkw.com";

// The pages a search engine should list, and how much each one matters.
// Not /find/, which is the same screen as /search/'s call button and names
// this one as its own.
const PAGES: ReadonlyArray<{ path: string; priority: number }> = [
  { path: "/", priority: 1 },
  { path: "/explore/", priority: 0.9 },
  { path: "/search/", priority: 0.6 },
  { path: "/callcenter/", priority: 0.5 },
  { path: "/salem/", priority: 0.5 },
  { path: "/add/", priority: 0.8 },
  { path: "/about/", priority: 0.5 },
  { path: "/privacy/", priority: 0.3 },
];

// One entry per place, listed after the pages above.
const PLACE_PRIORITY = 0.7;

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = PAGES.map(({ path, priority }) => ({ url: `${BASE}${path}`, priority }));
  const placePages = places.map((p) => ({
    url: `${BASE}/places/${p.slug}/`,
    priority: PLACE_PRIORITY,
  }));
  return [...pages, ...placePages].map((r) => ({
    ...r,
    changeFrequency: "monthly" as const,
  }));
}
