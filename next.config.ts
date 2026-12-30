import type { NextConfig } from "next";

// NEXT_OUTPUT=export produces a fully static build in `out/`, which the
// Electron shell in `desktop/` loads for the Steam PC build.
const isExport = process.env.NEXT_OUTPUT === "export";

/**
 * Caching for everything under public/.
 *
 * Next gives its own build output (/_next/static) content-hashed names
 * and caches it for a year. public/ gets neither: it is served with
 * `Cache-Control: public, max-age=0`, so the browser has to ask
 * permission before reusing a byte of it. Measured on this repo that is
 * 11 MB of car geometry revalidated on every single page load — the
 * models are 2.8 MB each and there are four of them — plus the textures,
 * the radio beds and every sound the game ships.
 *
 * The reason it was left that way is real: the filenames are stable
 * across rebuilds, so caching `car-gtr.glb` for a year serves last
 * month's geometry to anyone who already has it. The fix is not a
 * shorter max-age, it is a key. src/game/models.ts now fingerprints
 * build.json — the manifest it already downloads — and asks for
 * `car-gtr.glb?v=<hash>`, so a rebuild changes the URL and the old entry
 * is simply never requested again.
 *
 * That makes the split below safe:
 *
 *   build.json   the index that busts everything else, so it must never
 *                be held. no-cache means "revalidate every time", not
 *                "do not store": a 304 on 4 KB is one small round trip.
 *   .glb         immutable, addressed by the fingerprint above.
 *   the rest     a day, with stale-while-revalidate so a refetch is
 *                never in front of the player. Sounds and textures are
 *                not versioned, so this is the compromise: at most a day
 *                stale, and never a blocking revalidation.
 *
 * Not applied to `output: export`. A static export has no server to send
 * headers, and Next warns rather than failing, which would leave a
 * reassuring block of configuration here doing nothing for the Steam
 * build. Whatever serves `out/` sets these itself.
 */
const publicHeaders = [
  {
    source: "/models/build.json",
    headers: [{ key: "Cache-Control", value: "public, no-cache" }],
  },
  {
    source: "/models/:file*.glb",
    headers: [
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ],
  },
  {
    source: "/:dir(audio|images|textures)/:file*",
    headers: [
      {
        key: "Cache-Control",
        value: "public, max-age=86400, stale-while-revalidate=604800",
      },
    ],
  },
];

/**
 * Security headers for every page of the website. Production only: the dev
 * server needs eval and its own socket, which this policy would block, and
 * the static export has no server to send headers at all.
 *
 * The policy is what the game and the site actually load: their own origin
 * (assets, fonts, the /api routes), the hub's WebSocket on www, and blob:
 * for the audio and the canvas textures. 'unsafe-inline' stays for scripts
 * and styles because Next's hydration and the game's inline styles are not
 * nonce-tagged yet.
 */
// The game's assets come from the www host (cdn.ts), and the apex domain's
// pages load them from there too, so that origin is named explicitly rather
// than left to 'self'.
const CDN = "https://www.nightracergame.com";
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${CDN}`,
  `font-src 'self' data: ${CDN}`,
  `media-src 'self' blob: ${CDN}`,
  // blob: is how a picture packed inside a .glb reaches the loader (it unpacks it and fetches it).
  // Without it every model's own textures were refused in production and nowhere else: blank plates.
  `connect-src 'self' blob: ${CDN} wss://www.nightracergame.com`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  {
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: CSP },
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      },
    ],
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Do not advertise the framework in every response.
  poweredByHeader: false,
  ...(isExport
    ? { output: "export" as const, images: { unoptimized: true } }
    : {
        headers: async () =>
          process.env.NODE_ENV === "production"
            ? [...publicHeaders, ...securityHeaders]
            : publicHeaders,
        // Arabic is the root now. The old /ar addresses and the old English
        // places addresses move to their new homes.
        redirects: async () => [
          { source: "/ar", destination: "/", permanent: true },
          { source: "/ar/:path*", destination: "/:path*", permanent: true },
          { source: "/places", destination: "/en/explore", permanent: true },
        ],
      }),
};

export default nextConfig;
