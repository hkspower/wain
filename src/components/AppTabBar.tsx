"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { IconBag, IconCall, IconChat, IconClock, IconHome, IconMap } from "@/components/icons";
import {
  IconBagSolid,
  IconCallSolid,
  IconChatSolid,
  IconClockSolid,
  IconHomeSolid,
  IconMapSolid,
} from "@/components/icons-tabs";
import { useOrderCount, useTicketCount } from "@/components/OrdersLink";
import { at, moveInApp, viewOf } from "@/lib/app-view";
import { haptic } from "@/lib/haptics";

/**
 * The app's four ways in, and which addresses each one is.
 *
 * «الأماكن» is the list and everything the list does — the home page, a
 * category, a search, a place opened from it. They were three tabs (home,
 * explore, search) over three pages that listed the same places; they are one
 * screen since 23 December.
 */
const TABS = [
  { href: "/", label: "الأماكن", icon: IconHome, solid: IconHomeSolid, on: /^\/(explore|search|places)?(\/|$)/ },
  { href: "/map/", label: "الخريطة", icon: IconMap, solid: IconMapSolid, on: /^\/map(\/|$)/ },
  { href: "/callcenter/", label: "شوق", icon: IconCall, solid: IconCallSolid, on: /^\/(callcenter|find)(\/|$)/ },
  { href: "/salem/", label: "سالم", icon: IconChat, solid: IconChatSolid, on: /^\/salem(\/|$)/ },
];

const ORDERS_TAB = { href: "/orders/", label: "طلباتي", icon: IconBag, solid: IconBagSolid, on: /^\/orders(\/|$)/ };
const QUEUE_TAB = { href: "/queue/", label: "دوري", icon: IconClock, solid: IconClockSolid, on: /^\/queue(\/|$)/ };

// Written out rather than interpolated: Tailwind reads these class names out of
// the source at build time, so `grid-cols-${n}` would produce no CSS at all.
const COLUMNS: Record<number, string> = {
  4: "grid-cols-4",
  5: "grid-cols-5",
  6: "grid-cols-6",
};

/**
 * The app's bottom navigation, on every page below `lg`.
 *
 * In a browser and installed alike: it was the installed app's alone until
 * 25 November, then a phone's, and it is every small screen's now. From `lg`
 * the app's top bar carries the same ways (SiteNav.tsx).
 *
 * Its height is `--tabbar` in globals.css, which everything that leaves room
 * for it reads; that file also takes it away while a phone's keyboard is up.
 */
export default function AppTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  /**
   * A tab goes back to where it was left: the list with its question and its
   * scroll, the map with the same question on it. The one you are already on
   * goes to its start, as a phone's own tabs do, and from an open place back to
   * the list it was opened from. The links keep their plain addresses for a long
   * press, a new tab and a page with no script.
   */
  const go = (e: React.MouseEvent, href: string, active: boolean) => {
    haptic("tap");
    const left = href === "/" ? at.list : href === "/map/" ? at.map : null;
    if (!left || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const to = active && viewOf(pathname) !== "place" ? href : left;
    if (!moveInApp(to)) router.push(to);
  };
  // These two exist only while this device has something live to look at, so
  // the bar is four tabs for most people and grows for someone mid-errand.
  const orderCount = useOrderCount();
  const ticketCount = useTicketCount();
  const tabs = [
    ...TABS,
    ...(orderCount > 0 ? [ORDERS_TAB] : []),
    ...(ticketCount > 0 ? [QUEUE_TAB] : []),
  ];

  return (
    <nav
      aria-label="تنقّل التطبيق"
      className="app-chrome fixed inset-x-0 bottom-0 z-50 border-t border-line bg-sand-50 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:hidden"
    >
      <div className={`mx-auto grid max-w-md ${COLUMNS[tabs.length]}`}>
        {tabs.map(({ href, label, icon, solid, on }) => {
          const active = on.test(pathname);
          const Icon = active ? solid : icon;
          return (
            <Link
              onClick={(e) => go(e, href, active)}
              data-no-view-transition={href === "/" || href === "/map/" ? "" : undefined}
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 pb-2 pt-1.5 text-2xs font-semibold transition ${
                active ? "text-ink-900" : "text-ink-500 hover:text-ink-700"
              }`}
            >
              {/* The sun behind the tab you are on, and its icon solid. A
                  picked place has the sun round it too; a chosen chip is black.
                  Decorative — the state a screen reader needs is on
                  aria-current above. */}
              <span className={`grid h-8 w-14 max-w-full place-items-center rounded-full transition duration-200 ease-out ${active ? "bg-sun-300" : ""}`}>
                <Icon className="icon-pop size-6" />
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
