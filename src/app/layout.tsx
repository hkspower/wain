import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import AppFrame from "@/components/app/AppFrame";
import AppShell from "@/components/AppShell";
import SiteFooter from "@/components/SiteFooter";
import AppTabBar from "@/components/AppTabBar";
import { LiveTray } from "@/components/OrdersLink";
import RouteTransitions from "@/components/RouteTransitions";
import ScrollMemory from "@/components/ScrollMemory";
import { NavDepth } from "@/components/BackButton";
import WainAi from "@/components/WainAi";
import { OG_BASE, OG_DEFAULT_IMAGE } from "@/lib/site-meta";
import { SHOW_STANDINS } from "@/lib/landmark-gate";
import { LANDMARKS } from "@/lib/landmarks.g";
import { liveTrends } from "@/lib/trends";
import "./globals.css";

/**
 * A preview build that shows drawn stand-ins says so on every page, in a way
 * a test and deploy:plan can read without guessing from pictures: the marker
 * is what refuses such an export. Absent from every normal build, and from a
 * preview build once every picture is real.
 */
const PREVIEW = SHOW_STANDINS && LANDMARKS.some((l) => l.source !== "ai") ? "stand-ins" : undefined;

/**
 * Is this the installed app — decided before the first paint, not after it.
 *
 * What only the installed app does (the tab bar on a wide screen too, the room
 * under the page for it) keys off `display-mode: standalone` and off
 * <html data-standalone>, which AppShell sets in an effect, i.e. after
 * hydration. On an iPhone the media query never matches: an installed web app
 * whose manifest says `standalone` reports `display-mode: fullscreen` instead
 * (WebKit bug 264218; BCD says so). So every launch from the home screen
 * painted the WEBSITE first, and the app's own parts arrived once the
 * JavaScript had run (8 October). `navigator.standalone` is iOS's own answer and is there from
 * the first byte, so this reads it, with AppShell's other two signals, while
 * the <head> is still being parsed. A constant string, nothing of the
 * visitor's in it; AppShell keeps the attribute in step afterwards.
 *
 * And whether the address asks for something. The HTML of the list is the same
 * whatever is asked, so 52 places flashed in front of the four a shared search
 * is for; globals.css hides them until the app has read the address (WainApp
 * takes the mark off).
 */
const STANDALONE_BEFORE_PAINT =
  'try{var a=navigator.standalone===true||matchMedia("(display-mode: standalone)").matches||' +
  'window.Capacitor?.isNativePlatform?.()===true;' +
  'document.documentElement.setAttribute("data-standalone",a?"true":"false")}catch(e){}' +
  'if(/[?&](q|category)=./.test(location.search))document.documentElement.setAttribute("data-asking","");';

/**
 * One family for the whole site: Rubik (23 December, «use new font»).
 *
 * Its letters are thick and rounded the way the logo's «وين» is, so a heading
 * and the logo look like one hand. It was picked over Readex Pro and
 * Alexandria on the real pages at 390px: both are wider, and pushed her
 * answer's buttons onto a second line where Rubik kept every line that IBM
 * Plex Sans Arabic, the family before it, had. The two
 * files are 68KB, against Plex's 146KB. Hierarchy still comes from weight alone.
 *
 * The files are in the project (src/fonts, with the font's licence) and not
 * fetched from Google while building. On 23 December Google began answering
 * about one request in six with a new kind of address, which Next's loader
 * cannot read: the build stopped, at random, on a page nobody had touched. Two
 * files, one variable font each, all the weights in it; the other four Google
 * hands out (Hebrew, Cyrillic, the rest of Latin) draw nothing on this site.
 *
 * Keep the Latin file even though no Latin *word* is ever set here. Its range
 * covers U+0000–00FF, which includes the space character, so Arabic text asks
 * for it regardless. (The loader reads these values without running them: each
 * has to be one literal, long line and all.)
 */
const latin = localFont({
  src: "../fonts/rubik-latin.woff2",
  weight: "400 700",
  variable: "--font-arabic",
  declarations: [
    { prop: "font-family", value: "Rubik" },
    {
      prop: "unicode-range",
      value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

/** The same family, for the Arabic letters. It names the same variable with the
 *  same value, so it does not matter which of the two rules comes last. */
const arabic = localFont({
  src: "../fonts/rubik-arabic.woff2",
  weight: "400 700",
  variable: "--font-arabic",
  adjustFontFallback: false,
  fallback: ["'Rubik Fallback'"],
  declarations: [
    { prop: "font-family", value: "Rubik" },
    {
      prop: "unicode-range",
      value: "U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC",
    },
  ],
});

/**
 * What is on in Kuwait, for the home screen's row (NowRail). Chosen here because
 * the one-screen app is drawn from the layout: only what can be opened, soonest
 * to end first, and only the words a card shows. The records stay on the server.
 */
const NOW = liveTrends()
  .filter((t) => t.placeSlug || t.url || t.instagram)
  .slice(0, 8)
  .map((t) => ({ id: t.id, title: t.titleAr, where: t.whereAr, when: t.whenAr, from: t.from, until: t.until }));

export const metadata: Metadata = {
  metadataBase: new URL("https://www.wainkw.com"),
  title: {
    default: "وين؟ — وين الطلعة اليوم؟",
    template: "%s | وين؟",
  },
  // It said «أقرب الأماكن حواليك» here, in the share text and in the
  // manifest, long after the dial stopped ranking places by distance. Only
  // «موقعي» on the map reads a position, and only when it is pressed.
  description:
    "«وين» يجاوب على سؤال الطلعة: أحلى الأماكن في الكويت — معالم، مطاعم، قهوة، شواطئ وأسواق.",
  keywords: ["الكويت", "وين", "طلعة", "مطاعم الكويت", "أماكن", "معالم الكويت", "Kuwait"],
  alternates: { canonical: "/" },
  openGraph: {
    ...OG_BASE,
    title: "وين؟ — وين الطلعة اليوم؟",
    description: "أحلى الأماكن في الكويت — معالم، مطاعم، قهوة، شواطئ وأسواق.",
    url: "/",
    type: "website",
    images: [OG_DEFAULT_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "وين؟ — وين الطلعة اليوم؟",
    description: "أحلى الأماكن في الكويت.",
    images: ["/og.jpg"],
  },
  // The home-screen icon is the PNG, never the SVG: iOS has no SVG support for
  // apple-touch-icon, so «Add to Home Screen» on an iPhone was given a file it
  // cannot draw and fell back to a screenshot of the page (8 October). 180×180
  // and opaque — iOS fills transparency with black. audit:assets holds both.
  // The tab icon has a PNG before the SVG for the same browser: Safari reads
  // SVG favicons only from 26, so 16.4–18 showed a blank letter tile. Listed
  // PNG first and typed, so a browser that can use the SVG still takes it.
  icons: {
    icon: [
      { url: "/brand/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
  },
  appleWebApp: { capable: true, title: "وين؟", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
  // The app draws its own background behind the status bar area; without this
  // iOS reserves an opaque bar and the launch reads as a web view.
  viewportFit: "cover",
  // The keyboard shrinks the page on Android instead of sliding over it, so a
  // chat's box stays above it (/salem). iOS ignores this; /salem follows the
  // visual viewport itself there.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The font variable belongs on <html>, not <body>. @theme declares
  // --font-sans and --font-display on :root as var(--font-arabic), … — and a
  // custom property that references an undefined variable is invalid at
  // computed-value time, so defining --font-arabic any lower left both of them
  // empty on :root, body inherited the invalid value, and every
  // font-sans/font-display element silently fell back to the default
  // ui-sans-serif stack with the webfont never requested at all.
  return (
    // suppressHydrationWarning: the script below writes data-standalone onto
    // this element before React sees it, on purpose.
    <html
      lang="ar"
      dir="rtl"
      className={`${latin.variable} ${arabic.variable}`}
      suppressHydrationWarning
      {...(PREVIEW ? { "data-preview": PREVIEW } : {})}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: STANDALONE_BEFORE_PAINT }} />
      </head>
      <body className="flex min-h-screen flex-col font-sans">
        {/* This link is NOT why the home page used to scroll sideways, however
            much it looked like it. `audit:mobile` names every element sitting
            past the viewport edge, and an `sr-only` element pinned to the
            inline start of an already-too-wide document is the first row in
            that list — a passenger, printed above the driver. Hiding it left
            the document exactly as wide; hiding <main> fixed it. The cause was
            a scroll rail on the home page bleeding 16px into a 10px gutter.
            Left as it was, so the next reader does not re-fix it. */}
        <a
          href="#main-content"
          // Its own surface, so what it reads against is never the page's
          // business: over a page that ended dark the clipped link measured
          // 1.10:1 to audit:color. Focused, it is white on ink-900.
          className="sr-only bg-white text-ink-900 focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-coral-600 focus:px-4 focus:py-2 focus:font-semibold focus:text-white focus:shadow-lg"
        >
          تخطَّ إلى المحتوى
        </a>
        <main id="main-content" className="flex-1">
          {/* The one-screen app stays on the page behind whatever is opened
              from it (components/app/AppFrame). */}
          <AppFrame now={NOW}>{children}</AppFrame>
        </main>
        <SiteFooter />
        {/* Renders nothing at all unless this device has a live order or
            today's ticket, which is why it is not the top bar coming back —
            see LiveTray. */}
        <LiveTray />
        {/* Above the router, offered on her call centre and in سالم's header.
            It has to outlive a route change because `open_place` is a
            route change: a call mounted by the page that offered it would be
            killed by its own tool. See WainAi. */}
        <WainAi />
        <AppTabBar />
        <AppShell />
        <RouteTransitions />
        <ScrollMemory />
        <NavDepth />
      </body>
    </html>
  );
}
