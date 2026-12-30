"use client";

import dynamic from "next/dynamic";
import { usePathname, useSelectedLayoutSegment } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { NowCard } from "@/components/app/NowRail";
import { viewOf } from "@/lib/app-view";

/**
 * Keeps the one-screen app on the page while a visitor moves around the site.
 *
 * It sits in the root layout, which no navigation takes down, and that is the
 * whole trick: open a place and the list is still there behind it, open سالم's
 * chat and come back and the list is where it was, with the same search. The
 * app is mounted the first time one of its own addresses is opened and never
 * before, so a page opened from a WhatsApp link (a place, the chat, /about)
 * carries none of its script.
 *
 * `tree` is the page the router has loaded, `pathname` the address. They part
 * on purpose: a move between the app's own views changes the address alone
 * (WainApp's `move`), which is why a category answers under the finger instead
 * of after a request.
 */
const WainApp = dynamic(() => import("@/components/app/WainApp"));

export default function AppFrame({ now, children }: { now: readonly NowCard[]; children: ReactNode }) {
  const view = viewOf(usePathname());
  const tree = useSelectedLayoutSegment();
  const here = view === "list" || view === "map";
  const [opened, setOpened] = useState(here);
  if (here && !opened) setOpened(true);

  if (!opened && !here) return children;
  const sheet = view === "place" && tree === "places";
  const away = !here && !sheet;
  // The loaded page is the app's own (its words for a visitor with no script,
  // and the home page's lower sections), or it belongs to an address the app
  // has already moved on from and must not be drawn under it.
  const own = tree === null || tree === "explore" || tree === "search" || tree === "map";
  return (
    <>
      <WainApp now={now} home={tree === null} away={away} place={sheet ? children : null}>
        {here && own ? children : null}
      </WainApp>
      {away && children}
    </>
  );
}
