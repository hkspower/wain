"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import GeneratedPicture, { StandInFlag } from "@/components/GeneratedPicture";
import IllustrativeTag from "@/components/IllustrativeTag";
import { IconGo, IconPause, IconPinSolid, IconPlay } from "@/components/icons";
import { LANDMARK_SLIDES } from "@/lib/landmark-slides.g";
import { toArabicDigits } from "@/lib/place-kit";

const slides = LANDMARK_SLIDES;
const n = slides.length;

// The list's column, as HomeHero's. A phone's box is taller than the picture, so
// there the picture is a quarter wider than the box that cuts it.
const SIZES =
  "(min-width: 1152px) 664px, (min-width: 1024px) calc(100vw - 488px), (min-width: 768px) 736px, (min-width: 640px) calc(100vw - 32px), calc(125vw - 25px)";

/**
 * «معالم الكويت» — one landmark at a time, on the home page.
 *
 * Direction A, «القصة», the owner's pick on the 3 October canvas: the picture
 * edge to edge, a row of progress bars across its top that are also the way to
 * jump, and the name over a dark fade at its foot. It replaced a CSS loop whose
 * dots could not be tapped, whose pause button said nothing, and whose fixed
 * 330px box cut every picture differently at every width.
 *
 * It stands in the list, after the first six places (WainApp), a row of its own
 * from edge to edge: as wide and as round as the home picture. On a phone its
 * box is 6:5, taller than the picture, so that the words have their foot of it,
 * and from `sm` 16:9, the widest that keeps every tower's top.
 *
 * **The clock is the progress bar.** The bar of the slide on screen fills over
 * six seconds as a CSS animation, and its `animationend` moves the show on — so
 * holding the show is pausing that one animation, and the bar shows exactly
 * how long is left. Held while the visitor has pressed «وقّف», while a mouse
 * rests on it, and while it is off the screen or the tab is in the background
 * (each slide is a picture a phone pays for); stopped for good when
 * keyboard focus comes inside (WAI's carousel pattern), except on the
 * rotation button itself, or pressing «كمّل» would stop what it had started.
 * Under reduced motion there is no animation, so nothing ever moves on — the
 * first landmark simply stays, and the bars and a swipe still work.
 *
 * Only the slide on screen can be tapped or tabbed to: the others are `inert`.
 * The words sit on a fade that audit:home-hero measures on each picture.
 *
 * Its rows are a file of its own with the names written out, never the
 * catalogue: importing places.ts here would put all 52 records into the script.
 */
export default function LandmarksShow() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [away, setAway] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The pictures that may load: the one on screen and the next, then every one
  // visited. Six stacked pictures would otherwise all load at once.
  const [seen, setSeen] = useState(() => new Set([0, 1 % n]));
  const press = useRef<{ x: number; y: number } | null>(null);

  const go = (k: number) => {
    const i = ((k % n) + n) % n;
    setIndex(i);
    setSeen((s) => (s.has(i) && s.has((i + 1) % n) ? s : new Set([...s, i, (i + 1) % n])));
  };

  useEffect(() => {
    const sync = () => setHidden(document.visibilityState === "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(([e]) => setAway(e.intersectionRatio < 0.25), { threshold: 0.25 });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const held = paused || hover || hidden || away;

  function onFocus(e: FocusEvent<HTMLElement>) {
    const t = e.target as HTMLElement;
    if (t.matches(":focus-visible") && !t.hasAttribute("data-rotation")) setPaused(true);
  }

  function onPointerDown(e: PointerEvent) {
    press.current = { x: e.clientX, y: e.clientY };
  }

  // A sideways swipe moves the show — on to the next landmark when the finger
  // travels right, the way an Arabic row reads — and the click after a drag is
  // eaten, so a swipe never opens the place it started on. Eaten on the
  // window, in the capture phase: RouteTransitions takes link clicks on the
  // document's capture phase to start its transition, which is before any
  // handler on the link itself could say no.
  function onPointerUp(e: PointerEvent) {
    const p = press.current;
    press.current = null;
    if (!p) return;
    const dx = e.clientX - p.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - p.y)) {
      const eat = (c: MouseEvent) => {
        c.preventDefault();
        c.stopPropagation();
      };
      window.addEventListener("click", eat, { capture: true, once: true });
      // A touch swipe is not followed by a click; do not eat the next tap.
      setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 0);
      go(dx > 0 ? index + 1 : index - 1);
    }
  }

  if (!n) return null;

  return (
    <section
      aria-labelledby="landmarks-h"
      aria-roledescription="عرض"
      onFocus={onFocus}
      className={`landmark-show col-span-full my-2 ${held ? "is-held" : ""}`}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/* As deep as a card's name: an h2 here would have had the forty cards
            after it under «معالم الكويت» in the page's outline. */}
        <h3 id="landmarks-h" className="font-display text-xl font-bold text-ink-900">
          معالم الكويت
        </h3>
        <button
          type="button"
          data-rotation
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? "كمّل العرض" : "وقّف العرض"}
          className="inline-flex min-h-tap items-center gap-1.5 rounded-full border border-line-control bg-white px-3.5 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
        >
          {paused ? <IconPlay className="size-4" /> : <IconPause className="size-4" />}
          {paused ? "كمّل" : "وقّف"}
        </button>
      </div>

      <div
        ref={box}
        data-landmark-box
        aria-live={paused ? "polite" : "off"}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(false)}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        // A picture is natively draggable, and a mouse drag that starts one
        // never sends the pointerup a swipe needs — the test that drags with
        // a mouse found it. Nothing in the box is meant to be dragged out.
        onDragStart={(e) => e.preventDefault()}
        onAnimationEnd={(e) => {
          if (e.animationName !== "landmark-fill") return;
          // The bar has no animation under reduced motion, but a browser
          // that ends one instantly must not spin the show through all six.
          if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          go(index + 1);
        }}
        // 15rem is less than a phone's box until the letters are large, and then it
        // is the room the words need: at 200% they ran over the tag and the bars.
        // w-full, or that height asked, through the box's shape, for more width than
        // a phone has, and the page went sideways.
        className="@container relative aspect-[6/5] min-h-[15rem] w-full touch-pan-y overflow-hidden rounded-3xl bg-ink-900 sm:aspect-video"
      >
        {slides.map((s, i) => {
          const on = i === index;
          return (
            <Link
              key={s.slug}
              href={`/places/${s.slug}`}
              data-landmark={s.slug}
              draggable={false}
              inert={!on}
              aria-hidden={on ? undefined : true}
              className={`landmark-slide absolute inset-0 block text-white ${on ? "is-on" : ""}`}
            >
              <span className={`landmark-drift absolute inset-0 block ${i % 2 ? "is-b" : "is-a"}`}>
                {seen.has(i) && (
                  <GeneratedPicture
                    {...s}
                    sizes={SIZES}
                    className="absolute inset-0 size-full"
                    flag={false}
                  />
                )}
              </span>
              {/* Outside the drift, which would carry it half out of the box. */}
              {s.source === "stand-in" && <StandInFlag className="end-0 top-1/3 rounded-s-lg" />}
              <IllustrativeTag className="start-4 top-12" />
              {/* The fade under the words: as light as these six pictures let it
                  be. audit:home-hero measures both lines on each of them. */}
              <span
                data-landmark-words
                className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-ink-900/75 via-ink-900/55 via-50% to-ink-900/0 px-4 pt-16 pb-4"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-display text-xl font-bold leading-snug sm:text-2xl">{s.name}</span>
                  <span className="flex items-center gap-1 text-sm">
                    <IconPinSolid className="size-3.5 shrink-0" />
                    {s.area}
                  </span>
                </span>
                {/* A cue and not the link, which is the whole picture: where the
                    letters leave no room for both, it lay on the area. */}
                <span className="hidden min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-ink-900 @[17rem]:inline-flex">
                  شوف المكان
                  <IconGo className="size-4" />
                </span>
              </span>
            </Link>
          );
        })}

        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-ink-900/55 to-ink-900/0" />
        <div role="group" aria-label="اختار معلم" className="absolute inset-x-0 top-0 flex gap-1 px-4">
          {slides.map((s, i) => (
            <button
              key={s.slug}
              type="button"
              onClick={() => go(i)}
              aria-label={`${toArabicDigits(i + 1)} من ${toArabicDigits(n)}، ${s.name}`}
              aria-current={i === index ? "true" : undefined}
              className="flex h-11 flex-1 items-center"
            >
              <span
                className={`landmark-seg block h-0.75 w-full overflow-hidden rounded-full bg-white/40 ${
                  i < index ? "is-done" : i === index ? "is-run" : ""
                }`}
              >
                <span className="block h-full bg-white" />
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
