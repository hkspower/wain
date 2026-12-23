#!/usr/bin/env node
/**
 * The app icons that are not the site's own files:   npm run icon:app
 *
 *   ios-config/app-icon-1024.png               the store icon of the iOS wrapper
 *   flutter_app/assets/img/app-icon-1024.png   the Flutter app's, for the stores
 *   flutter_app/ios/…/AppIcon.appiconset       that, and its dark and tinted twins
 *   flutter_app/assets/img/splash-mark.png     the pin of the launch screens, and
 *   the launch pictures cut from it (Android, iOS, web), each at its own size
 *   flutter_app/web/icons, favicon.png         the app in a browser
 *
 * Drawn at each size from the pin in src/app/icon.svg — the owner's file, 22
 * December — and never resampled from a smaller picture: the store icon is the
 * most looked-at picture an app has, and nothing fails when it is soft.
 *
 * TWO APPLE RULES ARE STRUCTURAL, not taste, and both are asserted below:
 *
 *   1. No alpha channel. An icon with transparency is rejected at upload — not
 *      at review, at upload — and the message names neither the file nor the
 *      reason clearly.
 *   2. Square, and no rounded corners of our own. iOS applies its own mask;
 *      corners baked into the artwork get masked twice and show as a fringe.
 *
 * Android's icons are the set's own files and are not drawn here: the adaptive
 * icon is a vector (res/drawable/ic_launcher_foreground.xml), so it is sharp on
 * every screen, and a phone with themed icons gets the one-colour version.
 *
 * The store icon LIVES IN ios-config/, NOT public/: everything under public/
 * ships to the web docroot, and the site references that file from nowhere.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP = join(ROOT, "flutter_app");

let sharp;
try {
  ({ default: sharp } = await import("sharp"));
} catch {
  console.error(
    "gen-app-icon needs sharp, which this project does not depend on.\n" +
    "  npm i -D sharp\n" +
    "The icons are committed, so a normal build and deploy needs it never.",
  );
  process.exit(1);
}

/* ── the icon, read out of the owner's file ───────────────────────────────── */

const ICON = readFileSync(join(ROOT, "src/app/icon.svg"), "utf8");
const grab = (re, what) => {
  const m = ICON.match(re);
  if (!m) throw new Error(`gen-app-icon: could not find ${what} in src/app/icon.svg`);
  return m[1];
};
const PIN = grab(/<path d="([^"]+)"/, "the pin");
const RED = grab(/<rect[^>]*fill="([^"]+)"/, "the red");
/** The icon's canvas, and where the pin stands on it. */
const SIDE = 1024;
const BOX = { x: 232, y: 103.6, w: 560, h: 816.8 };
/** On black, his lighter red with a white eye (AppIcon-1024-dark in his set). */
const ON_DARK = "#e8192f";
const EYE = { cx: 512, cy: 383.6, r: 105 };

/** The pin on a square: `height` is its share of the square. 0.712 is his store
 *  icon's, where the phone cuts the corners; icon.svg's own tile stands taller. */
function icon(size, { ground = RED, pin = "#ffffff", height = 0.712, eye = null } = {}) {
  const k = (size * height) / BOX.h;
  const x = (size - BOX.w * k) / 2 - BOX.x * k;
  const y = (size - BOX.h * k) / 2 - BOX.y * k;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  ${ground ? `<rect width="${size}" height="${size}" fill="${ground}"/>` : ""}
  <g transform="translate(${x} ${y}) scale(${k})">
    ${eye ? `<circle cx="${EYE.cx}" cy="${EYE.cy}" r="${EYE.r + 1}" fill="${eye}"/>` : ""}
    <path d="${PIN}" fill="${pin}" fill-rule="evenodd"/>
  </g>
</svg>`);
}
const png = (svg, solid) => {
  const s = sharp(svg);
  return (solid ? s.flatten({ background: solid }) : s).png({ compressionLevel: 9 }).toBuffer();
};
const wrote = [];
async function put(file, buf) {
  writeFileSync(join(ROOT, file), buf);
  wrote.push(file);
}

/* ── the stores, and the iPhone ───────────────────────────────────────────── */

const store = await png(icon(SIDE), RED);
const SET = "flutter_app/ios/Runner/Assets.xcassets/AppIcon.appiconset";
await put("ios-config/app-icon-1024.png", store);
await put("flutter_app/assets/img/app-icon-1024.png", store);
// One size is enough since Xcode 14, which cuts the rest itself; the dark and
// the tinted are for an iPhone whose owner has asked for dark or tinted icons.
await put(`${SET}/AppIcon-1024.png`, store);
await put(`${SET}/AppIcon-1024-dark.png`, await png(icon(SIDE, { ground: "#14120f", pin: ON_DARK, eye: "#ffffff" }), "#14120f"));
await put(`${SET}/AppIcon-1024-tinted.png`, await png(icon(SIDE, { ground: "#000000" }), "#000000"));

// The site's own two, for the app to carry the same.
for (const f of ["app-icon-512.png", "app-icon-maskable-512.png"]) {
  await put(`flutter_app/assets/img/${f}`, readFileSync(join(ROOT, "public/brand", f)));
}

/* ── the launch screens ───────────────────────────────────────────────────── */

// The red pin alone, over the cream the app opens on. Android 12 and later show
// the middle two thirds of it in a circle, so the pin is half the square high,
// inside that circle; the same file serves iOS and older Android, centred.
const launch = (size) => png(icon(size, { ground: null, pin: RED, height: 0.5 }));
await put("flutter_app/assets/img/splash-mark.png", await launch(1152));
// flutter_native_splash cuts these from that file, and running it again also
// rewrites the Android manifest and Info.plist, dropping the portrait lock. So
// the pictures it made are redrawn in place, each at the size it already has.
const RES = "flutter_app/android/app/src/main/res";
const LAUNCH = "flutter_app/ios/Runner/Assets.xcassets/LaunchImage.imageset";
const cut = [
  ...readdirSync(join(ROOT, RES)).flatMap((d) => ["splash.png", "android12splash.png"].map((f) => `${RES}/${d}/${f}`)),
  ...readdirSync(join(ROOT, LAUNCH)).filter((f) => f.endsWith(".png")).map((f) => `${LAUNCH}/${f}`),
  ...(existsSync(join(APP, "web/splash/img")) ? readdirSync(join(APP, "web/splash/img")).filter((f) => f.endsWith(".png")).map((f) => `flutter_app/web/splash/img/${f}`) : []),
].filter((f) => existsSync(join(ROOT, f)));
for (const f of cut) await put(f, await launch((await sharp(join(ROOT, f)).metadata()).width));

/* ── the app in a browser ─────────────────────────────────────────────────── */

for (const [f, size, height] of [["icons/Icon-192.png", 192], ["icons/Icon-512.png", 512],
  // A maskable icon may lose everything outside its middle 80%.
  ["icons/Icon-maskable-192.png", 192, 0.66], ["icons/Icon-maskable-512.png", 512, 0.66], ["favicon.png", 32, 0.86]]) {
  if (existsSync(join(APP, "web", f))) await put(`flutter_app/web/${f}`, await png(icon(size, height ? { height } : {}), RED));
}

/* ── prove it, rather than assume it ──────────────────────────────────────── */

const problems = [];
for (const f of wrote.filter((f) => /AppIcon-1024|app-icon-1024/.test(f))) {
  const m = await sharp(join(ROOT, f)).metadata();
  if (m.width !== SIDE || m.height !== SIDE) problems.push(`${f} is ${m.width}×${m.height}, not ${SIDE}×${SIDE}`);
  if (m.hasAlpha || m.channels !== 3) problems.push(`${f} has an alpha channel (channels=${m.channels})`);
}
if (problems.length) {
  console.error(`gen-app-icon: not submittable — ${problems.join("; ")}`);
  process.exit(1);
}
console.log(`gen-app-icon: ${wrote.length} pictures drawn (${cut.length} of them launch screens); the store icons are 1024×1024 with no alpha ✓`);
