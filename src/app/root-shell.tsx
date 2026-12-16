import { preconnect, prefetchDNS } from "react-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CookieNotice from "@/components/CookieNotice";
import { hubHintOrigin } from "@/game/net";
import { assetHintOrigin } from "@/game/cdn";
import "@/app/fonts/fonts.css";
import "@/app/globals.css";

/**
 * The page frame both languages share: the <html> element with its own
 * language and direction, the hub and asset hints, the header and the
 * footer. The English and Arabic root layouts each call this with their
 * own lang and dir, so the server sends the right ones on the first byte.
 */
export function RootShell({
  lang,
  dir,
  children,
}: Readonly<{ lang: "en" | "ar"; dir: "ltr" | "rtl"; children: React.ReactNode }>) {
  const hubOrigin = hubHintOrigin();
  // The asset host, when the build has one (cdn.ts). The first .glb is
  // requested the moment the engine boots, so its DNS/TCP/TLS should
  // already be done by then; nothing is emitted for the same-origin
  // default, for the same reason nothing is emitted for a localhost hub.
  const assetOrigin = assetHintOrigin();
  // The hints go out through React's resource-hint calls, which put the
  // <link> tags in the document <head> for us. They used to be written as
  // JSX <head> elements here, and that is not allowed to be rendered more
  // than once: with both a hub and an asset host set, the layout produced
  // two, and a build with a hub set at all failed to prerender /game in
  // the static export ("The <head> tag may only be rendered once").
  for (const origin of [hubOrigin, assetOrigin]) {
    if (!origin) continue;
    prefetchDNS(origin);
    preconnect(origin, { crossOrigin: "anonymous" });
  }
  return (
    // The font variables (--ff-*) are declared at :root by
    // src/app/fonts/fonts.css, the element the composed stacks in
    // globals.css live on: a var() that is undefined where it is
    // substituted makes the whole declaration invalid, which once
    // silently dropped every family.
    <html lang={lang} dir={dir}>
      {/*
        Resolve the hub before the player needs it.

        This is the only host the game contacts that the browser has not
        already looked up. The font families do not count: they are files
        in this repository, served from this origin, so there is no
        runtime trip to fonts.gstatic.com to warm — which is why there are
        no hints for them and should not be.

        The hub connection is made at the worst moment there is. The
        player has just pressed "race online" and is watching a spinner
        while a DNS lookup, a TCP handshake and a TLS negotiation all
        happen for the first time, in series, in front of them. Both hints
        are emitted because they do different jobs: dns-prefetch reliably
        removes the lookup, and preconnect additionally warms the socket
        where the browser will reuse it. Neither is load-bearing — the
        connection works exactly as before without them.

        Nothing is emitted when the hub is localhost, which is the default:
        a hint for a host that needs no resolution is markup that costs a
        parse and buys nothing.
      */}
      <body className="flex min-h-screen flex-col font-sans">
        <Navbar lang={lang} />
        <main className="flex-1">{children}</main>
        <Footer lang={lang} />
        <CookieNotice lang={lang} />
      </body>
    </html>
  );
}
