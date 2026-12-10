import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";
import { places } from "@/lib/places";

// Every public page in both languages. The game pages are English only.
export default function sitemap(): MetadataRoute.Sitemap {
  // Arabic is at the root; English is under /en. The game pages are shared.
  const pages = ["", "/about", "/explore", "/en", "/en/about", "/en/explore", "/game", "/race", "/hub"];
  const placePaths = places.flatMap((p) => [`/places/${p.slug}`, `/en/places/${p.slug}`]);
  return [...pages, ...placePaths].map((path) => ({
    url: `${SITE.url}${path || "/"}`,
    changeFrequency: "weekly" as const,
    priority: path === "" || path === "/en" ? 1 : 0.6,
  }));
}
