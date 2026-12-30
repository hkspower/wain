"use client";

import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode,
} from "react";
import { assetUrl } from "@/game/cdn";
import {
  EXCLUSIVE_CATS, GLOW_COLORS, PAINT_COLORS, PARTS, SLOT_STOCK, buildOf, computeEffects, getCar,
  isStockPart, onShelf, previewEffects, type CarBuild, type GarageState, type Part,
} from "@/game/mods";
import { SLOT_DEFAULT } from "@/game/shopParts";
import { getEngine, layoutTag } from "@/game/engines";
import { defaultHorn, previewHorn, type HornId } from "@/game/horns";
import { COVER_HEX } from "@/game/paints";
import { num } from "@/game/format";
import { haptic, HAPTIC, loadSettings } from "@/game/settings";
import { playSfx } from "@/game/sfx";
import { PartIcon } from "./PartIcons";
import { LOOKS_ONLY, PERFORMANCE_CATS, STYLE_CATS } from "./shopCats";
import {
  EXTRA, FMT, SPECS, WEIGHT, changes, frac, gainOf, specsOf, type Change, type SpecValues,
} from "./shopSpecs";
import s from "./modshop.module.css";

/**
 * The mod shop: three things side by side that never move.
 *
 *   the rail     every shelf, with how much is on it and a dot where the car
 *                is running something it did not come with
 *   the shelf    big cards: picture, name in both languages, what it does,
 *                a bar for each number it moves, and one state
 *   the counter  the chosen part, the car's numbers before and after it, and
 *                the one button that buys or fits
 *
 * There is always a chosen part, so the counter is never empty and choosing
 * one never changes the layout. Tapping a card chooses it and nothing more:
 * money only ever moves on the button.
 */

const pad2 = (hex: number) => `#${hex.toString(16).padStart(6, "0")}`;
const ALL_SPECS = [...SPECS, WEIGHT];

type State = "fitted" | "owned" | "buy" | "short";
type Filter = "all" | "owned" | "afford" | "best";
const FILTERS: Array<{ id: Filter; label: string; ar: string }> = [
  { id: "all", label: "All", ar: "الكل" },
  { id: "owned", label: "Owned", ar: "عندك" },
  { id: "afford", label: "Can afford", ar: "على قدك" },
  { id: "best", label: "Best for this car", ar: "الأفضل لسيارتك" },
];

/** What a drivetrain means, in the sentence a shop gets. */
const DRIVE_COPY: Record<string, string> = {
  awd: "drives all four wheels: it puts its power down where the others still spin, and is the hardest to make slide.",
  rwd: "drives its rear wheels: it finds grip as it squats, and hangs the tail out when it runs out.",
  fwd: "drives its front wheels: pulling away takes weight off them, so it scrabbles first and pushes wide.",
};

function swatchOf(p: Part, factory: number): number | undefined {
  if (p.cat === "paint") return p.id === "paint-white" ? factory : PAINT_COLORS[p.id];
  if (p.cat === "glow") return GLOW_COLORS[p.id];
  if (p.cat === "cover") return COVER_HEX[p.id];
  return undefined;
}

/** Wheels with no picture yet: the icon in the wheel's own colour tells them apart. */
const RIM_TINT: Record<string, string> = {
  "rims-steel": "#7f868e", "rims-silver": "#e3e8ec", "rims-bronze": "#c08a45", "rims-black": "#4a4d55", "rims-white": "#ffffff", "rims-red": "#d8363b",
};

/**
 * A part's picture. The shelf's icon (or the colour itself, for a part that
 * is a colour) is drawn first at the same size, and the picture only covers
 * it once it has arrived, so a part whose picture does not exist yet is
 * never a broken image and never changes the card's height.
 */
function PartArt({ p, swatch, big }: { p: Part; swatch?: number; big?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true);
  }, []);
  return (
    <span className={s.art} aria-hidden>
      {!loaded &&
        (swatch !== undefined ? (
          <span className={s.chip} style={{ "--chip": pad2(swatch) } as CSSProperties} />
        ) : (
          <span className={s.artIcon} style={RIM_TINT[p.id] ? { color: RIM_TINT[p.id] } : undefined}>
            <PartIcon cat={p.cat} size={big ? 76 : 46} />
          </span>
        ))}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={assetUrl(`/images/parts/${p.id}.webp`)}
        alt=""
        loading={big ? "eager" : "lazy"}
        decoding="async"
        onLoad={() => setLoaded(true)}
        style={loaded ? undefined : { visibility: "hidden" }}
      />
    </span>
  );
}

/** One change on a card: right of the line is better, left is worse. The
 *  side, the sign and the colour all say it, so no one of them has to. */
function EffectBar({ c }: { c: Change }) {
  const w = Math.max(6, Math.min(50, c.size * 260));
  return (
    <span className={s.effect} data-better={c.better}>
      <span className={s.effectName}>
        <span className={s.effectLong}>{c.spec.label}</span>
        <span className={s.effectShort}>{c.spec.short}</span>
      </span>
      <span className={s.effectTrack}>
        <i style={c.better ? { insetInlineStart: "50%", width: `${w}%` } : { insetInlineEnd: "50%", width: `${w}%` }} />
      </span>
      <span className={s.effectText}>{c.text}</span>
    </span>
  );
}

const STATE_WORD: Record<"fitted" | "owned", [string, string]> = {
  fitted: ["Fitted", "مركّبة"],
  owned: ["Owned", "عندك"],
};
function Tick() {
  return (
    <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 6.4 4.9 9.2 10 3.2" />
    </svg>
  );
}

interface Props {
  room: "performance" | "style";
  garage: GarageState;
  ramp: string;
  onRamp(id: string): void;
  onBuyPart(p: Part, carId: string): void;
  onFitPart(p: Part, carId: string, on: boolean): void;
  /** The film's darkness slider, shown with the film. */
  tint: ReactNode;
  /** The crew's colours: the one thing here that is not bought. */
  crew: ReactNode;
}

export default function ModShop({ room, garage, ramp, onRamp, onBuyPart, onFitPart, tint, crew }: Props) {
  const cats = room === "performance" ? PERFORMANCE_CATS : STYLE_CATS;
  const [cat, setCat] = useState<string>(cats[0].cat);
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<string>("");
  const root = useRef<HTMLDivElement>(null);
  const shelf = useRef<HTMLDivElement>(null);

  const car = getCar(ramp);
  const build = buildOf(garage, ramp);
  const fx = useMemo(() => computeEffects(garage, ramp), [garage, ramp]);
  const now = useMemo(() => specsOf(fx), [fx]);

  /** What an empty slot is running: the free pads, the horn it came with, and
   *  the car's own engine, which nobody should be sold a second time. */
  const defaultOf = useCallback((c: string) => (c === "engine" ? `engine-${car.engine}` : SLOT_DEFAULT[c]), [car.engine]);
  const isDefault = (p: Part) => defaultOf(p.cat) === p.id;
  const fittedIn = useCallback(
    (p: Part) => {
      if (!EXCLUSIVE_CATS.has(p.cat)) return build.owned.includes(p.id);
      const slot = p.cat as keyof CarBuild["equipped"];
      return (build.equipped[slot] ?? defaultOf(slot)) === p.id;
    },
    [build, defaultOf]
  );
  const stateOf = (p: Part): State =>
    fittedIn(p) ? "fitted" : build.owned.includes(p.id) || isDefault(p) ? "owned" : garage.kd >= p.price ? "buy" : "short";

  const room_ = useMemo(() => {
    const on = new Set(cats.map((c) => c.cat));
    const order = new Map(cats.map((c, i) => [c.cat, i]));
    const list = PARTS.filter((p) => on.has(p.cat) && onShelf(p, build.owned));
    // Shelf by shelf; the performance shelves cheapest first, the way a
    // ladder reads. Colours keep the order they were chosen in.
    return list
      .map((p, i) => ({ p, i }))
      .sort((a, b) =>
        order.get(a.p.cat)! - order.get(b.p.cat)! ||
        (LOOKS_ONLY.has(a.p.cat) ? a.i - b.i : a.p.price - b.p.price || a.i - b.i))
      .map((x) => x.p);
  }, [cats, build.owned]);

  // ------------------------------------------------------ what each part does
  //
  // Every card's bars come from the same computeEffects the race runs, on a
  // copy of this car's build. That is a millisecond or two a part, so they are
  // worked out a few at a time between frames, the open shelf first, and the
  // last answer stays on the card until the new one is ready.
  const did = useRef(new Map<string, SpecValues>());
  const [, bump] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    let stop = false;
    let id = 0;
    const queue = room_
      .filter((p) => !LOOKS_ONLY.has(p.cat))
      .sort((a, b) => Number(b.cat === cat) - Number(a.cat === cat));
    const step = () => {
      if (stop) return;
      const t = performance.now();
      while (queue.length && performance.now() - t < 7) {
        const p = queue.shift()!;
        did.current.set(p.id, fittedIn(p) ? now : specsOf(previewEffects(garage, ramp, p, true)));
      }
      bump((n) => n + 1);
      if (queue.length) id = requestAnimationFrame(step);
      else setReady(true);
    };
    id = requestAnimationFrame(step);
    return () => { stop = true; cancelAnimationFrame(id); };
    // The shelf only decides the order of the queue; it is not a reason to start again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [garage, ramp, room_]);

  // The best next parts for THIS car: how much each one moves this car's own
  // numbers, for each dinar it costs. A diff on a car that cannot spin its
  // wheels scores nothing here, which is the honest answer.
  const best = useMemo(() => {
    if (!ready) return [] as Part[];
    return room_
      .filter((p) => !LOOKS_ONLY.has(p.cat) && !fittedIn(p))
      .map((p) => ({ p, gain: gainOf(now, did.current.get(p.id) ?? now) }))
      .filter((x) => x.gain > 0.004)
      .sort((a, b) => b.gain / (b.p.price + 120) - a.gain / (a.p.price + 120))
      .slice(0, 12)
      .map((x) => x.p);
  }, [ready, room_, now, fittedIn]);
  // The tag is advice, so it only goes on what this balance can pay for.
  const bestIds = useMemo(() => new Set(best.filter((p) => garage.kd >= p.price).slice(0, 5).map((p) => p.id)), [best, garage.kd]);

  const inFilter = (p: Part, f: Filter) =>
    f === "owned" ? build.owned.includes(p.id) : f === "afford" ? !build.owned.includes(p.id) && garage.kd >= p.price : true;
  const inCat = (p: Part) => cat === "all" || p.cat === cat;
  // "Best" looks across every shelf: the answer to "what next" is not a shelf.
  const list = filter === "best" ? best : room_.filter((p) => inCat(p) && inFilter(p, filter));
  const filters = room === "style" ? FILTERS.filter((f) => f.id !== "best") : FILTERS;
  const countOf = (f: Filter) => (f === "best" ? best.length : room_.filter((p) => inCat(p) && inFilter(p, f)).length);

  // There is always a chosen part: the one in the slot, or the first card.
  const ids = list.map((p) => p.id).join();
  const home = list.find((p) => fittedIn(p) && EXCLUSIVE_CATS.has(p.cat)) ?? list[0];
  useEffect(() => {
    if (home && !list.some((p) => p.id === sel)) setSel(home.id);
    // Only a different set of cards may move the choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  const part = room_.find((p) => p.id === sel) ?? home ?? room_[0];
  const state = stateOf(part);
  const exclusive = EXCLUSIVE_CATS.has(part.cat);
  const stock = isStockPart(part.id) || isDefault(part);
  const canTakeOff = state === "fitted" && exclusive && !stock;

  // Before and after: with the part on, or, for one that is on, without it.
  const after = useMemo(() => {
    if (state === "fitted" && !canTakeOff) return now;
    // The free pads go "on" by the bought ones coming off.
    const on = isDefault(part) ? PARTS.find((p) => p.cat === part.cat && fittedIn(p)) : undefined;
    return specsOf(on ? previewEffects(garage, ramp, on, false) : previewEffects(garage, ramp, part, state !== "fitted"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [garage, ramp, part, state, canTakeOff, now]);
  const extra = useMemo(() => changes(now, after, EXTRA), [now, after]);
  const moved = useMemo(() => new Map(changes(now, after, ALL_SPECS).map((c) => [c.spec.key, c])), [now, after]);

  // What is on the car, in one line.
  const onCar = PARTS.filter((p) => fittedIn(p) && !isDefault(p) && !isStockPart(p.id) && p.price > 0);
  const worth = onCar.reduce((kd, p) => kd + p.price, 0);

  const tapSound = (v = 0.45) => {
    haptic(HAPTIC.tap, loadSettings().haptics);
    playSfx("ui-tap", v);
  };
  const openCat = (c: string) => {
    if (c === cat && filter !== "best") return;
    tapSound(0.4);
    if (filter === "best") setFilter("all");
    setCat(c);
  };
  useLayoutEffect(() => { shelf.current?.scrollTo({ top: 0 }); }, [cat, filter, room]);
  useEffect(() => {
    root.current?.querySelector(`[data-cat='${cat}']`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [cat]);

  const toCard = (id = part.id) =>
    root.current?.querySelector<HTMLElement>(`[data-part='${id}']`)?.focus({ preventScroll: true });

  /** The button. The only thing in the shop that spends. */
  const commit = (fromKeys: boolean) => {
    if (state === "buy") {
      haptic(HAPTIC.reward, loadSettings().haptics);
      playSfx("ui-confirm", 0.6);
      onBuyPart(part, ramp);
    } else if (state === "owned") {
      haptic(HAPTIC.tap, loadSettings().haptics);
      playSfx("ui-confirm", 0.5);
      // Back to what the car came with is the other set coming off, not a part to buy.
      const on = PARTS.find((p) => p.cat === part.cat && fittedIn(p));
      if (isDefault(part) && on) onFitPart(on, ramp, false);
      else onFitPart(part, ramp, true);
    } else return;
    // Back to the card it came from, so a second press cannot take it off again.
    if (fromKeys) requestAnimationFrame(() => toCard());
  };

  const cars = garage.cars.filter((id) => getCar(id).id === id);
  const turn = (d: number) => {
    if (cars.length < 2) return;
    tapSound();
    onRamp(cars[(cars.indexOf(ramp) + d + cars.length) % cars.length]);
  };

  // ------------------------------------------------------------- the arrow keys
  //
  // One rule for every layout: the nearest control in that direction, first
  // inside the same panel, then in the others. Measured on screen, so it is
  // right in both reading directions and on a phone, where the rail is on top.
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!e.key.startsWith("Arrow")) return;
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-nav], input, textarea, button");
    if (!from) return;
    const input = from.tagName === "INPUT" || from.tagName === "TEXTAREA";
    if (input && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
    const dir = e.key.slice(5) as "Up" | "Down" | "Left" | "Right";
    const a = from.getBoundingClientRect();
    const zone = from.closest("[data-zone]");
    const horizontal = dir === "Left" || dir === "Right";
    const search = (els: HTMLElement[], sameZone: boolean) => {
      let hit: HTMLElement | null = null;
      let low = Infinity;
      for (const el of els) {
        if (el === from || (el as HTMLButtonElement).disabled) continue;
        const b = el.getBoundingClientRect();
        if (!b.width) continue;
        if (!sameZone) {
          // Only what can be seen of another panel is reachable from this one.
          const box = el.closest("[data-zone]")!.getBoundingClientRect();
          if (b.bottom < box.top + 4 || b.top > box.bottom - 4 || b.right < box.left + 4 || b.left > box.right - 4) continue;
        }
        const ahead =
          dir === "Left" ? a.left - b.right : dir === "Right" ? b.left - a.right : dir === "Up" ? a.top - b.bottom : b.top - a.bottom;
        if (ahead < -6) continue;
        const off = horizontal
          ? Math.max(0, b.top - a.bottom, a.top - b.bottom) * 4 + Math.abs((b.top + b.bottom - a.top - a.bottom) / 2) * 0.4
          : Math.max(0, b.left - a.right, a.left - b.right) * 4 + Math.abs((b.left + b.right - a.left - a.right) / 2) * 0.4;
        // In one panel, sideways stays on the row.
        if (sameZone && horizontal && (b.top > a.bottom - 6 || b.bottom < a.top + 6)) continue;
        if (ahead + off < low) { low = ahead + off; hit = el; }
      }
      return hit;
    };
    const every = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-nav], input, textarea") ?? []);
    let to = zone ? search(every.filter((el) => zone.contains(el)), true) : null;
    if (!to) {
      to = search(every.filter((el) => !zone?.contains(el)), false);
      // Into a panel, land on what is chosen there rather than on its nearest corner.
      const into = to?.closest("[data-zone]")?.getAttribute("data-zone");
      if (into === "rail") to = root.current!.querySelector(`[data-cat='${cat}']`) ?? to;
      if (into === "shelf") to = root.current!.querySelector(`[data-part='${part.id}']`) ?? to;
    }
    e.preventDefault();
    if (!to) {
      if (dir === "Up") document.querySelector<HTMLElement>("[data-garage-tab][aria-selected='true']")?.focus();
      return;
    }
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const stockEngine = getEngine(car.engine);
  const stockId = SLOT_STOCK[part.cat as keyof typeof SLOT_STOCK] ?? defaultOf(part.cat);
  const stockName = stockId && stockId !== part.id ? PARTS.find((x) => x.id === stockId)?.name : undefined;
  const shelfName = cats.find((c) => c.cat === cat);
  const slotOn = (c: string) => room_.some((p) => p.cat === c && fittedIn(p) && !isDefault(p) && !isStockPart(p.id) && !p.id.endsWith("-none") && p.price > 0);

  const card = (p: Part) => {
    const st = stateOf(p);
    const then = did.current.get(p.id);
    const moves = then && !LOOKS_ONLY.has(p.cat) && st !== "fitted" ? changes(now, then, [...ALL_SPECS, ...EXTRA]).slice(0, 3) : [];
    const word =
      st === "fitted" ? "fitted" : st === "owned" ? "owned" : st === "buy" ? `${num(p.price)} KD` : `${num(p.price)} KD, need ${num(p.price - garage.kd)} more`;
    return (
      <button
        key={p.id}
        type="button"
        data-nav
        data-part={p.id}
        data-state={st}
        aria-pressed={part.id === p.id}
        aria-label={`${p.name}, ${word}`}
        className={s.card}
        onFocus={() => setSel(p.id)}
        onClick={(e) => {
          if (sel !== p.id && p.cat !== "horn") tapSound(0.4);
          // A horn is chosen by ear. On the press, not on opening the shelf.
          if (p.cat === "horn") previewHorn(p.id === "horn-stock" ? defaultHorn(car) : (p.id.slice(5) as HornId), car.lengthM);
          setSel(p.id);
          // Enter, or A on a pad: on to the button, which is the next thing to press.
          if (e.detail === 0) root.current?.querySelector<HTMLElement>("[data-buy]")?.focus({ preventScroll: true });
        }}
      >
        <PartArt p={p} swatch={swatchOf(p, car.color)} />
        {(st === "fitted" || st === "owned") && (
          <span className={s.badge} data-state={st}>
            {st === "fitted" && <Tick />}
            {STATE_WORD[st][0]}
          </span>
        )}
        {bestIds.has(p.id) && st !== "owned" && <span className={s.bestTag}>Best buy</span>}
        <span className={s.cardName}>
          <b className="grn-display">{p.name}</b>
          <span className="grn-ar" lang="ar">{p.ar}</span>
        </span>
        <span className={s.cardDesc}>{p.desc}</span>
        {LOOKS_ONLY.has(p.cat) ? null : (
          <span className={s.effects}>
            {moves.length
              ? moves.map((c) => <EffectBar key={c.spec.key} c={c} />)
              : <span className={s.quiet}>{st === "fitted" ? "On the car now" : then ? "Nothing to gain on this build yet" : ""}</span>}
          </span>
        )}
        <span className={s.price} data-state={st}>
          {st === "fitted" || st === "owned" ? (
            <span className="grn-ar" lang="ar">{STATE_WORD[st][1]}</span>
          ) : (
            <>
              <b className="grn-display tnum">{p.price ? `${num(p.price)} KD` : "FREE"}</b>
              {st === "short" && <span className={`${s.need} tnum`}>need {num(p.price - garage.kd)} more</span>}
            </>
          )}
        </span>
      </button>
    );
  };

  return (
    <div ref={root} className={s.shop} onKeyDown={onKey} data-room={room}>
      <nav className={`${s.rail} grn-scroll`} data-zone="rail" aria-label="Shelves">
        {[{ cat: "all", label: "ALL", ar: "الكل" }, ...cats, ...(room === "style" ? [{ cat: "crew", label: "CREW", ar: "الفريق" }] : [])].map((c) => {
          const n = c.cat === "all" ? room_.length : room_.filter((p) => p.cat === c.cat).length;
          if (!n && c.cat !== "crew") return null; // a shelf nobody has stocked yet
          const on = c.cat !== "all" && slotOn(c.cat);
          const open = cat === c.cat && filter !== "best";
          return (
            <button
              key={c.cat}
              type="button"
              data-nav
              data-cat={c.cat}
              aria-current={open || undefined}
              aria-label={`${c.label}${n ? `, ${n} parts` : ""}${on ? ", modified" : ""}`}
              className={s.tile}
              onClick={() => openCat(c.cat)}
            >
              <PartIcon cat={c.cat} size={22} />
              <span className={s.tileName}>
                <b className="grn-display">{c.label}</b>
                <span className="grn-ar" lang="ar">{c.ar}</span>
              </span>
              {n > 0 && <span className={`${s.tileCount} tnum`}>{n}</span>}
              {on && <span className={s.dot} />}
            </button>
          );
        })}
      </nav>

      <div className={s.middle}>
        <div className={s.bar} data-zone="bar">
          <div className={s.car}>
            <button type="button" data-nav className={s.turn} disabled={cars.length < 2} aria-label="Previous car" onClick={() => turn(-1)}>
              <span aria-hidden>‹</span>
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={assetUrl(`/images/cars/${ramp}.webp`)} alt="" width={96} height={36} />
            <div className={s.carText}>
              <b className="grn-display">
                {car.name} <span className="grn-ar" lang="ar">{car.ar}</span>
              </b>
              <span className="tnum" aria-live="polite">
                {onCar.length} fitted · {num(worth)} KD
              </span>
            </div>
            <button type="button" data-nav className={s.turn} disabled={cars.length < 2} aria-label="Next car" onClick={() => turn(1)}>
              <span aria-hidden>›</span>
            </button>
          </div>
          <div className={`${s.filters} grn-scroll`} role="group" aria-label="Show">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                data-nav
                data-filter={f.id}
                aria-pressed={filter === f.id}
                className={s.filter}
                onClick={() => { if (filter !== f.id) { tapSound(0.4); setFilter(f.id); } }}
              >
                {f.label} <span className="tnum">{f.id === "best" && !ready ? "…" : countOf(f.id)}</span>
              </button>
            ))}
          </div>
        </div>

        <div ref={shelf} className={`${s.shelf} grn-scroll`} data-zone="shelf">
          {cat === "crew" && filter !== "best" ? (
            <div className={s.note}>{crew}</div>
          ) : (
            <>
              <h3 className={s.shelfName}>
                <span className="grn-display">
                  {filter === "best" ? "BEST FOR THIS CAR" : shelfName ? shelfName.label : room === "style" ? "ALL STYLE" : "ALL PARTS"}
                </span>
                <span className="grn-ar" lang="ar">{filter === "best" ? "الأفضل لسيارتك" : shelfName ? shelfName.ar : "الكل"}</span>
              </h3>
              {filter === "best" ? (
                <p className={s.note}>The most improvement for each dinar, worked out on {car.name} as it stands now.</p>
              ) : cat === "engine" ? (
                // The one slot that is never empty: the shop has to say what is in it.
                <p className={s.note}>
                  {car.name} came with the{" "}
                  {stockEngine.name.endsWith(layoutTag(stockEngine)) ? stockEngine.name : `${stockEngine.name} · ${layoutTag(stockEngine)}`}:{" "}
                  {stockEngine.cylinders} cylinders, {num(stockEngine.redlineRpm)} rpm. That one is free to go back to.
                </p>
              ) : cat === "diff" ? (
                <p className={s.note}>{car.name} {DRIVE_COPY[fx.drive]} A diff changes how much of the engine those wheels can take.</p>
              ) : null}
              {cat === "film" && filter !== "best" && tint}
              {list.length ? (
                <div className={s.grid}>{list.map(card)}</div>
              ) : (
                <p className={s.empty}>
                  {filter === "best" && !ready
                    ? "Working out what this car needs…"
                    : filter === "owned"
                      ? "Nothing owned on this shelf yet."
                      : filter === "afford"
                        ? "Nothing here for your balance yet. Win a race and come back."
                        : filter === "best"
                          ? "Nothing in the shop makes this car better. It is finished."
                          : "This shelf is empty."}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <section className={s.counter} data-zone="counter" aria-label={part.name}>
        <div className={`${s.counterBody} grn-scroll`}>
          <div className={s.hero}>
            <PartArt key={part.id} p={part} swatch={swatchOf(part, car.color)} big />
            {(state === "fitted" || state === "owned") && (
              <span className={s.badge} data-state={state}>
                {state === "fitted" && <Tick />}
                {STATE_WORD[state][0]}
              </span>
            )}
          </div>
          <div className={s.title}>
            <b className="grn-display">{part.name}</b>
            <span className="grn-ar" lang="ar">{part.ar}</span>
          </div>
          <p className={s.desc}>{part.desc}</p>
          <div className={s.numbers} role="table" aria-label={state === "fitted" ? "Now, and without this part" : "Now, and with this part"}>
            <div className={s.numbersHead} aria-hidden>
              <span>{car.name}</span>
              <span>{canTakeOff ? "now → without it" : state === "fitted" ? "now" : "now → with it"}</span>
            </div>
            {ALL_SPECS.map((sp) => {
              const c = moved.get(sp.key);
              const a = frac(now[sp.key], sp) * 100;
              const b = frac(after[sp.key], sp) * 100;
              return (
                <div key={sp.key} className={s.row} role="row" data-move={c ? (c.better ? "up" : "down") : undefined}>
                  <span className={s.rowName}>{sp.label}</span>
                  <span className={s.meter} aria-hidden>
                    <i style={{ width: `${Math.min(a, b)}%` }} />
                    {c && <i className={s.meterMove} style={{ insetInlineStart: `${Math.min(a, b)}%`, width: `${Math.max(1.5, Math.abs(b - a))}%` }} />}
                  </span>
                  <span className={`${s.rowText} tnum`}>
                    {FMT[sp.key](now[sp.key])}
                    {c && <b> → {FMT[sp.key](after[sp.key])}</b>}
                  </span>
                </div>
              );
            })}
            <div className={s.also}>
              {extra.length
                ? extra.slice(0, 4).map((c) => (
                    <span key={c.spec.key} data-better={c.better}>{c.spec.label} {c.text}</span>
                  ))
                : LOOKS_ONLY.has(part.cat) ? (part.cat === "horn" ? "Sound only: no number changes." : "Looks only: no number changes.") : ""}
            </div>
          </div>
        </div>
        <div className={s.actions}>
          {state === "buy" || state === "owned" ? (
            <button type="button" data-nav data-buy onClick={(e) => commit(e.detail === 0)} className={`grn-btn grn-btn-primary ${s.main}`}>
              {state === "owned" ? "FIT IT" : part.price ? `BUY & FIT — ${num(part.price)} KD` : "FIT IT — FREE"}{" "}
              <span className="grn-ar" lang="ar">{state === "owned" ? "ركّبها" : "اشترها"}</span>
            </button>
          ) : state === "short" ? (
            <button type="button" data-nav data-buy aria-disabled className={`grn-btn ${s.main} ${s.mainOff}`}>
              NEED {num(part.price - garage.kd)} MORE KD
            </button>
          ) : (
            <button type="button" data-nav data-buy aria-disabled className={`grn-btn ${s.main} ${s.mainOn}`}>
              <Tick /> FITTED{stock ? " · CAME WITH THE CAR" : exclusive ? "" : " · ALWAYS ON"}
            </button>
          )}
          {canTakeOff && (
            <button
              type="button"
              data-nav
              className={`grn-btn ${s.off}`}
              title={stockName ? `Back to ${stockName}` : undefined}
              onClick={(e) => {
                tapSound(0.5);
                onFitPart(part, ramp, false);
                if (e.detail === 0) requestAnimationFrame(() => toCard());
              }}
            >
              TAKE OFF
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
