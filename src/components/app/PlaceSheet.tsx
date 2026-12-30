"use client";

import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { IconClose } from "@/components/icons";

/**
 * A place, slid up over the list or the map it was opened from.
 *
 * Its content is the place's own page, the one a shared link opens, so nothing
 * is written twice; globals.css takes that page's back button and logo off here
 * (`data-place-sheet`), because this bar has the way out: ×, a drag down, Esc,
 * the dark edge above it, or the phone's Back. It stops at the tab bar, which
 * stays in reach.
 *
 * `children` is null from the tap until the place has arrived, and the sheet is
 * up all the same with the name that was tapped.
 */
const CLOSE_AT = 90;

export default function PlaceSheet({
  name,
  path,
  onClose,
  children,
}: {
  name?: string;
  /** The place's address: a new one starts again from its top. */
  path: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);

  // Focus goes into the sheet and back to the card it came from. On the sheet
  // itself, not on its ×: a screen reader starts at the place, not at the exit.
  useEffect(() => {
    const from = document.activeElement;
    sheet.current?.focus({ preventScroll: true });
    return () => {
      if (from instanceof HTMLElement && from !== document.body) from.focus({ preventScroll: true });
    };
  }, []);

  const close = useRef(onClose);
  close.current = onClose;
  const leaving = useRef(false);
  const leave = () => {
    if (leaving.current) return;
    leaving.current = true;
    const el = sheet.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || calm) return close.current();
    // Down from wherever a drag left it, then the address follows.
    el.animate([{ transform: el.style.transform || "none" }, { transform: "translateY(100%)" }], {
      duration: 180,
      easing: "cubic-bezier(0.4, 0, 1, 1)",
      fill: "forwards",
    }).onfinish = () => close.current();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A call over the page takes Esc for itself, and so does an open menu.
      if (e.key !== "Escape" || e.defaultPrevented || document.documentElement.hasAttribute("data-call-open")) return;
      leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* The bar drags. Only the bar: the place under it scrolls, and a sheet that
     closed when a scroll reached the top would close by accident.

     The page is kept from scrolling under the finger by refusing its touchmove,
     not with `touch-action: none`: after a drag on an element that has that,
     Chrome drops the next tap wherever it lands, so the first card tapped once
     the sheet was gone did nothing (measured on a bare page too). React's own
     onTouchMove is passive and cannot refuse. */
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    const hold = (e: TouchEvent) => e.preventDefault();
    el?.addEventListener("touchmove", hold, { passive: false });
    return () => el?.removeEventListener("touchmove", hold);
  }, []);
  const start = useRef<number | null>(null);
  const moved = (e: PointerEvent) => (start.current === null ? 0 : Math.max(0, e.clientY - start.current));
  const drop = (e: PointerEvent) => {
    const by = moved(e);
    start.current = null;
    if (by > CLOSE_AT) return leave();
    if (sheet.current) sheet.current.style.transform = "";
  };

  return (
    <div data-place-sheet="" className="fixed inset-x-0 bottom-(--tabbar) top-0 z-40">
      {/* The list's own edge: a tap on it goes back to it. Named by the ×. */}
      <div aria-hidden="true" onClick={leave} className="animate-dim-in absolute inset-0 bg-ink-900/45" />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label={name || "المكان"}
        tabIndex={-1}
        className="animate-sheet-in absolute inset-x-0 bottom-0 top-[calc(0.75rem+env(safe-area-inset-top))] mx-auto flex max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-sand-50 shadow-2xl outline-none lg:top-8"
      >
        <div
          ref={bar}
          data-sheet-bar=""
          onPointerDown={(e) => {
            if ((e.target as Element).closest("button")) return;
            start.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (start.current !== null && sheet.current) sheet.current.style.transform = `translateY(${moved(e)}px)`;
          }}
          onPointerUp={drop}
          onPointerCancel={drop}
          className="relative flex h-12 shrink-0 items-center justify-center"
        >
          <span aria-hidden="true" className="h-1 w-10 rounded-full bg-sand-300" />
          <button
            type="button"
            onClick={leave}
            aria-label="سكّر"
            className="absolute start-2.5 top-1 grid size-10 place-items-center rounded-full bg-white text-ink-900 border border-line transition hover:bg-sand-100"
          >
            <IconClose className="size-5" />
          </button>
        </div>
        <div key={path} data-sheet-body="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {children ?? <Waiting name={name} />}
        </div>
      </div>
    </div>
  );
}

/** The place's own shape, before the place. */
function Waiting({ name }: { name?: string }) {
  return (
    <div aria-busy="true" className="mx-auto max-w-3xl gutter pb-6">
      <div className="overflow-hidden rounded-3xl">
        <div className="flex h-38 items-center bg-sun-100 px-5">
          <p className="font-display text-3xl font-bold text-ink-900">{name}</p>
        </div>
        <div className="h-36 border-t-[3px] border-ink-900 bg-sea-400" />
      </div>
      <div className="mt-4 space-y-2.5" aria-hidden="true">
        <div className="h-4 rounded-full bg-sand-200" />
        <div className="h-4 rounded-full bg-sand-200" />
        <div className="h-4 w-2/3 rounded-full bg-sand-200" />
      </div>
    </div>
  );
}
