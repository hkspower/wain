"use client";

import dynamic from "next/dynamic";
import { usePathname, useSelectedLayoutSegment } from "next/navigation";
import { Component, useState, type ComponentType, type ReactNode } from "react";
import type { NowCard } from "@/components/app/NowRail";
import { IconRetry } from "@/components/icons";
import { viewOf } from "@/lib/app-view";
import { useLate } from "@/lib/useLate";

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
const load = () => import("@/components/app/WainApp");
type App = Awaited<ReturnType<typeof load>>["default"];
/** On one of its own addresses the app is in the HTML, which only this can do.
 *  The import is written out again because the page names the script it needs
 *  only when it is: handed `load`, the app waited for the rest to run first. */
const InPage = dynamic(() => import("@/components/app/WainApp")) as App;

export default function AppFrame({ now, children }: { now: readonly NowCard[]; children: ReactNode }) {
  const view = viewOf(usePathname());
  const tree = useSelectedLayoutSegment();
  // The loaded page is the app's own (its words for a visitor with no script,
  // and the home page's lower sections), or it belongs to an address the app
  // has already moved on from and must not be drawn under it. With no signal
  // the service worker answers every address with the home page, and that is the
  // app too, whatever the address says.
  const own = tree === null || tree === "explore" || tree === "search" || tree === "map";
  const here = view === "list" || view === "map" || own;
  const [first] = useState(here);
  const [opened, setOpened] = useState(here);
  if (here && !opened) setOpened(true);
  const late = useLate(load, opened && !first);
  const [broken, setBroken] = useState(false);

  if (!opened) return children;
  const sheet = view === "place" && tree === "places";
  const away = !here && !sheet;
  const WainApp: ComponentType<Parameters<App>[0]> | undefined = broken ? undefined : first ? InPage : late.got?.default;
  // With no app to stand over, a place is the page it was before there was one.
  const bare = away || (sheet && !WainApp);
  return (
    <>
      {WainApp ? (
        <Caught onFail={() => setBroken(true)}>
          <WainApp now={now} home={tree === null} away={away} place={sheet ? children : null}>
            {here && own ? children : null}
          </WainApp>
        </Caught>
      ) : (
        !bare && (broken || late.failed) && <Missing again={broken ? () => location.reload() : late.again} />
      )}
      {bare && children}
    </>
  );
}

/**
 * The app sits in the root layout, outside the site's error page. Its script
 * not arriving, or a fault while drawing it, replaced every page with Next's
 * English «Application error», the tab bar and an open call with it.
 */
class Caught extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The words of the site's own error page (app/error.tsx). */
function Missing({ again }: { again: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-2xl gutter py-16 text-center">
      <p className="font-display text-3xl font-bold text-ink-900">صار خلل بهالصفحة</p>
      <button
        type="button"
        data-again=""
        onClick={again}
        className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-coral-600 px-6 font-display text-lg font-semibold text-white transition hover:bg-coral-700"
      >
        <IconRetry className="size-5" />
        جرّب مرة ثانية
      </button>
    </div>
  );
}
