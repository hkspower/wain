import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// The web app manifest: what a phone shows when the site is added to the home
// screen. Static, so the output-export builds can write it.
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: "Night Racers",
    description: SITE.tagline,
    start_url: "/",
    display: "standalone",
    background_color: "#0d0d0f",
    theme_color: "#0d0d0f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
