"use client";

import { useLayoutEffect, useRef, useState } from "react";
import ShouqCallButton from "@/components/ShouqCallButton";
import Link from "next/link";

/**
 * «مركز الاتصال»: شوق and سالم on one page, one tab each. شوق's tab is her
 * call button (the same launcher as /find and the header, so the call runs
 * the same way); سالم's tab is his typed chat, mounted inline (SalemChat's
 * `inline` mode), so the two never sit on top of each other.
 */
type Tab = "shouq" | "salem";

const LINK = "inline-flex min-h-tap items-center px-4 text-sm font-semibold text-ink-900 underline";
const TABS: readonly { id: Tab; label: string }[] = [
  { id: "shouq", label: "شوق" },
  { id: "salem", label: "سالم" },
];

export default function CallCenter() {
  const [tab, setTab] = useState<Tab>("shouq");
  /* His chat is mounted the first time his tab is chosen, and then kept. The
     panels used to render only while chosen, so leaving his tab unmounted the
     chat: its line closed, every return opened a new conversation, and the
     transcript and a half-typed message went with it (2 December's scan, C1).
     A visitor who never opens his tab still opens no line. */
  const [salemOpened, setSalemOpened] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  /* The tab is in the address as #salem, replaced rather than pushed, so Back
     from a place or /explore comes back to his tab and not to hers with his
     chat hidden (C22). A hash, not ?tab=: useSearchParams suspends in a static
     export. history.state is passed on, which Next's router leaves alone. */
  const select = (id: Tab) => {
    setTab(id);
    if (id === "salem") setSalemOpened(true);
    window.history.replaceState(
      window.history.state,
      "",
      id === "salem" ? "#salem" : `${window.location.pathname}${window.location.search}`
    );
  };
  // Before paint, so a Back to #salem shows no frame of her tab first.
  useLayoutEffect(() => {
    if (window.location.hash !== "#salem") return;
    setTab("salem");
    setSalemOpened(true);
  }, []);

  /* The tab pattern: one Tab stop for the tablist (the chosen tab), arrows to
     move between tabs, Home and End to the ends. Both tabs were Tab stops and
     the arrows did nothing, under a screen reader's «tab 1 of 2» (C44). The
     page is right to left: ArrowLeft is the next tab. Counted from the tab
     that has the focus, which a screen reader can rest on without choosing
     it; and not with Alt, Ctrl or Meta, which are the browser's (Alt+← is
     Back) — the first version stopped those too. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const at = TABS.findIndex((t) => `cc-tab-${t.id}` === (e.target as HTMLElement).id);
    if (at < 0) return;
    const to = ({ ArrowLeft: at + 1, ArrowRight: at - 1, Home: 0, End: TABS.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const i = (to + TABS.length) % TABS.length;
    select(TABS[i].id);
    tabRefs.current[i]?.focus();
  };

  return (
    <div className="mx-auto max-w-2xl gutter pb-6 pt-4">
      {/* The page's own heading, for a screen reader: the default tab had none,
          and the one on his tab was his name (C43). Nothing on screen moves. */}
      <h1 className="sr-only">مركز الاتصال</h1>
      <div role="tablist" aria-label="مركز الاتصال" onKeyDown={onKeyDown} className="flex gap-2 rounded-2xl bg-white p-1 shadow-xs">
        {TABS.map((t, i) => {
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`cc-tab-${t.id}`}
              aria-selected={on}
              aria-controls={`cc-panel-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => select(t.id)}
              className={`min-h-tap flex-1 rounded-xl px-4 py-2 font-display text-lg font-semibold transition ${
                on ? "bg-ink-900 text-white" : "text-ink-700 hover:bg-sand-100"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Both panels are always on the page, the one not chosen `hidden`, so
          each tab's aria-controls names a panel that exists. Her panel's
          content is drawn only while it is chosen: her call button, kept
          behind his tab, came before his in the page, and a closing call
          sheet gives the focus to the first call button there is — hers,
          hidden, which cannot take it, so the focus fell to the body (UX
          survey M15 again; the review of the C1 change). She keeps nothing a
          switch could lose. */}
      <div
        role="tabpanel"
        id="cc-panel-shouq"
        aria-labelledby="cc-tab-shouq"
        hidden={tab !== "shouq"}
        className="mt-4 flex flex-col items-center gap-6 rounded-3xl bg-white p-4 text-center shadow-xs sm:p-5"
      >
        {tab === "shouq" && (
          <>
            <h2 className="font-display text-2xl font-bold text-ink-900">شوق — دليلتك في الكويت</h2>
            <p className="text-ink-600">كلّمها، وتدوّر لك وين تطلع.</p>
            <ShouqCallButton size="call" />
            <Link href="/search" className={LINK}>
              أو ابحث بالكتابة
            </Link>
          </>
        )}
      </div>

      <div role="tabpanel" id="cc-panel-salem" aria-labelledby="cc-tab-salem" hidden={tab !== "salem"} className="mt-4">
        {salemOpened && (
          <Link href="/salem/" className={LINK}>
            اكتب لسالم
          </Link>
        )}
      </div>

      <div className="mt-6 text-center">
        <Link href="/explore" className={LINK}>
          تصفّح كل الأماكن
        </Link>
      </div>
    </div>
  );
}
