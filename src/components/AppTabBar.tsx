"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconBag, IconCall, IconChat, IconClock, IconHome, IconMap } from "@/components/icons";
import { useOrderCount, useTicketCount } from "@/components/OrdersLink";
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
  { href: "/", label: "الأماكن", icon: IconHome, on: /^\/(explore|search|places)?(\/|$)/ },
  { href: "/map/", label: "الخريطة", icon: IconMap, on: /^\/map(\/|$)/ },
  { href: "/callcenter/", label: "شوق", icon: IconCall, on: /^\/(callcenter|find)(\/|$)/ },
  { href: "/salem/", label: "سالم", icon: IconChat, on: /^\/salem(\/|$)/ },
];

const ORDERS_TAB = { href: "/orders/", label: "طلباتي", icon: IconBag, on: /^\/orders(\/|$)/ };
const QUEUE_TAB = { href: "/queue/", label: "دوري", icon: IconClock, on: /^\/queue(\/|$)/ };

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
 * the app's top bar carries the same ways (components/app/TopBar.tsx).
 *
 * Its height is `--tabbar` in globals.css, which everything that leaves room
 * for it reads; that file also takes it away while a phone's keyboard is up.
 */
export default function AppTabBar() {
  const pathname = usePathname();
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
        {tabs.map(({ href, label, icon: Icon, on }) => {
          const active = on.test(pathname);
          return (
            <Link
              onClick={() => haptic("tap")}
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 pb-2 pt-1.5 text-2xs font-semibold transition ${
                active ? "text-ink-900" : "text-ink-500 hover:text-ink-700"
              }`}
            >
              {/* The sun behind the tab you are on: the same «this one» the
                  chips, the pins and the picked place use. Decorative — the
                  state a screen reader needs is on aria-current above. */}
              <span className={`grid h-8 w-14 place-items-center rounded-full transition duration-200 ease-out ${active ? "bg-sun-300" : ""}`}>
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
