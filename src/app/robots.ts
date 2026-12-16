import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// Static, so the `output: export` builds (mobile, Steam, the VPS tarball)
// can write it: a metadata route is dynamic unless it says otherwise.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dev/", "/api/"] },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
