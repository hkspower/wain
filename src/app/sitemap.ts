import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";
import { places } from "@/lib/places";

// Every public page in both languages. The game pages are English only.
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/about", "/explore", "/game", "/race", "/hub"];
  const arPages = ["/ar", "/ar/about", "/ar/explore"];
  const placePaths = places.flatMap((p) => [`/places/${p.slug}`, `/ar/places/${p.slug}`]);
  return [...pages, ...arPages, ...placePaths].map((path) => ({
    url: `${SITE.url}${path || "/"}`,
    changeFrequency: "weekly" as const,
    priority: path === "" || path === "/ar" ? 1 : 0.6,
  }));
}
