import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * A build id that is the same for the same source, instead of a fresh random
 * string every time.
 *
 * Next defaults to a random id, and it ends up in the path
 * `/_next/static/<buildId>/_buildManifest.js`. gen-sw.mjs precaches that path
 * and derives the service worker's VERSION from a hash of the precache list —
 * so a random id meant `sw.js` differed between two builds of the *same
 * commit*, and `build.json`'s digest with it. Two things came of that:
 *
 *  - make-release.mjs documents "two builds of the same commit produce the
 *    same digest", and it was not true. Measured: 20fb841ae1cf2c18 →
 *    7b2b7d01b225fcd6 with nothing but docs changed between them.
 *  - every deploy bumped the service worker version even when not one byte
 *    of the site had changed, so every installed visitor re-downloaded the
 *    shell for nothing.
 *
 * The commit sha fixes both. It is only used when the tree is CLEAN, and that
 * condition is the point rather than tidiness: `.htaccess` caches everything
 * under /_next/static/ as immutable for a year, so two different builds must
 * never share a build id. A dirty tree can produce different output at the
 * same sha, so it falls back to null — which is Next's documented way of
 * asking for the random id, exactly the behaviour this replaces. CI always
 * builds clean, which is where reproducibility is worth having.
 */
function buildIdFromGit(): string | null {
  // No `as const` on stdio: it makes the tuple readonly, and execSync's
  // StdioOptions is a mutable array, so the config stops type-checking while
  // still working at runtime — the sort of mismatch that only shows up in
  // `tsc`, because Next compiles this file with SWC and never type-checks it.
  const run = (cmd: string) =>
    execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    if (run("git status --porcelain") !== "") return null;
    return run("git rev-parse HEAD") || null;
  } catch {
    return null;
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  generateBuildId: buildIdFromGit,
  // Emit a fully static site into `out/` for upload to static hosting (Hostinger).
  output: "export",
  // Apache serves /explore/ -> out/explore/index.html cleanly with trailing slashes.
  trailingSlash: true,
  // No Node image optimizer exists on a static host.
  images: { unoptimized: true },
  // The preview switch for the drawn stand-ins of «معالم الكويت», defined in
  // every build so it is always inlined as a literal: a normal build reads "0",
  // the minifier folds every `=== "1"` on it away, and the stand-ins' entries
  // in landmark-cards.g.ts never reach the browser — a bundle naming files the
  // export does not ship is what audit:assets refused (landmark-gate.ts).
  //
  // Whether this export carries the recorded clips at all (voice.ts). They are
  // generated only where ElevenLabs can be reached, and no build of the live
  // site ever has been, so every page that could speak asked for
  // /voice/manifest.json and got a 404 — on every visit, for nothing.
  env: {
    NEXT_PUBLIC_SHOW_STANDINS: process.env.NEXT_PUBLIC_SHOW_STANDINS === "1" ? "1" : "0",
    NEXT_PUBLIC_WAIN_VOICE_CLIPS: existsSync(join(process.cwd(), "public/voice/manifest.json")) ? "1" : "0",
  },
  // The icons every page draws are one file, whatever their size. webpack makes a
  // shared file only past 20K of source, and copies anything smaller into each
  // file that asks for it. icons.tsx had been just over that, and the day it got
  // lighter (23 December) a page's own script, the layout's and the error page's
  // each had a copy: 1.9K more on every page, from taking 3K out.
  webpack(config, { isServer }) {
    const groups = !isServer && config.optimization?.splitChunks?.cacheGroups;
    if (groups) {
      groups.icons = {
        name: "icons",
        test: (m: { nameForCondition?: () => string | null }) =>
          /[\\/]components[\\/]icon(s|s-tabs|-kit)\.tsx$/.test(m.nameForCondition?.() ?? ""),
        priority: 35,
        enforce: true,
      };
    }
    return config;
  },
};

export default nextConfig;
