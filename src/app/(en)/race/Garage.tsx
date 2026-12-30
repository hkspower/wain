"use client";

import { featuredFirst } from "@/lib/featured";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { CLOUD_SERVER_STATE, getCloudState, subscribeCloud } from "@/game/cloud";
import { assetUrl } from "@/game/cdn";
import {
  CARS,
  CLASS_LABELS,
  CarClass,
  EXCLUSIVE_CATS,
  GarageState,
  buildOf,
  clampTint,
  PAINT_COLORS,
  PARTS,
  Part,
  computeEffects,
  getCar,
  GLOW_COLORS,
  isStockPart,
  previewEffects,
  SLOT_STOCK,
  type TuneEffects,
  lockedBy,
  lockedByCar,
  rivalsBeaten,
  tradeInValue,
  onShelf,
  onShowroom,
} from "@/game/mods";
import { zeroTo100For } from "@/game/accel";
import { handlingRating } from "@/game/handlingRating";
import { getEngine, layoutTag } from "@/game/engines";
import {
  DEFAULT_LOGO,
  loadCrew,
  sanitizeTag,
  saveCrew,
  teamLogoDataUrl,
  type Crew,
} from "@/game/teams";
import CrewBuilder from "@/components/CrewBuilder";
import { haptic, HAPTIC, loadSettings } from "@/game/settings";
import { playSfx } from "@/game/sfx";
import { COVER_HEX } from "@/game/paints";
import { ICONS, type IconName } from "./Icons";
import { num } from "@/game/format";

/**
 * The garage, rebuilt as three rooms instead of one long corridor:
 *
 *   SHOWROOM     — buy machines, priced high to low
 *   PERFORMANCE  — everything that changes the handling model
 *   STYLE        — paint and underglow, zero-stat, pure identity
 *
 * A live spec panel pins the current build's four numbers to the top, so
 * every purchase visibly moves a bar the moment it is equipped — the
 * feedback loop that makes spending feel like progress.
 */

type Tab = "showroom" | "performance" | "style";

const PERFORMANCE_CATS: Array<{ cat: string; label: string; short: string }> = [
  { cat: "engine", label: "ENGINE — THE BLOCK ITSELF · المكينة", short: "ENGINE" },
  { cat: "aspiration", label: "FORCED INDUCTION · التيربو", short: "INDUCTION" },
  { cat: "intake", label: "INTAKE · الفلتر", short: "INTAKE" },
  { cat: "internals", label: "INTERNALS · القطع الداخلية", short: "INTERNALS" },
  { cat: "exhaust", label: "EXHAUST · الدبة", short: "EXHAUST" },
  { cat: "brakes", label: "BRAKES · البريكات", short: "BRAKES" },
  { cat: "tires", label: "TYRES · التواير", short: "TYRES" },
  { cat: "gearbox", label: "GEARBOX · القير", short: "GEARBOX" },
  // The diff left the chassis section and became a slot of its own: one
  // axle takes one differential, and a welded spool and a clutch pack
  // are opposite answers rather than two parts to own at once. Directly
  // under TIRES on purpose — what the diff does is decide how much of
  // the engine the tires get, so the two are read together.
  { cat: "diff", label: "DIFFERENTIAL · الدفرنس", short: "DIFF" },
  { cat: "chassis", label: "CHASSIS · الهيكل", short: "CHASSIS" },
  { cat: "extras", label: "EXTRAS & NOS · الإضافات", short: "EXTRAS" },
];
const STYLE_CATS: Array<{ cat: string; label: string; short: string }> = [
  { cat: "paint", label: "PAINT · الصبغ", short: "PAINT" },
  { cat: "finish", label: "FINISH · اللمعة", short: "FINISH" },
  { cat: "carbon", label: "CARBON · الكاربون", short: "CARBON" },
  { cat: "cover", label: "ENGINE COVER · غطاء المكينة", short: "COVER" },
  { cat: "lamps", label: "HEADLIGHTS · الشمعات", short: "LAMPS" },
  { cat: "grille", label: "GRILLE · الشبك", short: "GRILLE" },
  // The lens and the source are two different purchases: a smoked lens
  // dims whatever is behind it.
  { cat: "bulbs", label: "BULBS · اللمبات", short: "BULBS" },
  { cat: "glow", label: "UNDERGLOW · الليتات", short: "GLOW" },
  // Sidewall lettering sits under STYLE rather than under TYRES: the
  // compound is a performance part, and this is what the tyre says on
  // the side of it.
  { cat: "sidewall", label: "TYRE LETTERING · حروف التواير", short: "LETTERING" },
  // The roll, above the slider that cuts it. Buying a film is what lets
  // the car be tinted at all; how dark stays free, because darkness is
  // a continuum and a shop is not.
  { cat: "film", label: "WINDOW FILM · فيلم الزجاج", short: "FILM" },
];

/**
 * What a drivetrain means, in the two sentences a shop gets.
 *
 * Not decoration. Acceleration is capped by what the DRIVEN wheels can
 * put down, and that is 0.92 of the car's grip on all-wheel drive
 * against 0.62 on a front-driver — half again as much, and the
 * difference between a car that hooks up and one that scrabbles. A
 * player comparing two cars could not see it anywhere before this,
 * because until DRIVE_SHARE it did not cost anything.
 */
const DRIVE_COPY: Record<string, { tag: string; what: string }> = {
  awd: {
    tag: "all four wheels",
    what: "four contact patches share the torque, so it puts its power down where the others are still spinning — and it is the hardest of the three to make slide.",
  },
  rwd: {
    tag: "rear wheels",
    what: "accelerating presses the driven axle into the road, so it finds grip as it squats — and hangs the tail out when it runs out.",
  },
  fwd: {
    tag: "front wheels",
    what: "that same weight transfer UNLOADS the axle doing the pulling, so it fights itself off the line and pushes wide instead of stepping out.",
  },
};

/** Spec bar ranges: min hides the floor, max is the best build in the
 *  game — measured, not guessed. The Zeta 300 GTR as it is delivered
 *  reads 3.15x on boost, 445 km/h, 46.4 braking and 23.9 grip, and a bar
 *  that pins at 100% two thirds of the way up the range stops being a
 *  comparison. */
const SPECS = [
  { key: "power", label: "POWER", short: "PWR", min: 0.8, max: 3.2 },
  // Inverted on the bar, because less is better and a meter that grows
  // as a car gets slower is a meter read backwards. The band is the
  // roster's own: the free car is eleven and a half seconds, the
  // homologation special is two and a half.
  { key: "launch", label: "0-100", short: "0-100", min: 12, max: 2, invert: true },
  { key: "top", label: "TOP SPEED", short: "TOP", min: 170, max: 460 },
  { key: "brakes", label: "BRAKES", short: "BRK", min: 20, max: 50 },
  { key: "grip", label: "GRIP", short: "GRIP", min: 8, max: 24 },
  // 1-10, from grip, downforce, steering response and understeer.
  { key: "handling", label: "HANDLING", short: "HDL", min: 1, max: 10 },
] as const;

/**
 * What the build will actually reach. The governor is the answer now —
 * the engine solves its thrust curve so the car meets drag exactly at
 * that speed — but a build can still fall short of its own limiter if
 * it lacks the power, so this reports whichever comes first.
 */
function topSpeedKmh(power: number, governorKmh: number): number {
  const limit = governorKmh / 3.6;
  const dragAtLimit = (0.0012 * limit * limit + 1.2) * 0.35;
  const headroom = 1 - dragAtLimit / (19 * power);
  const ceiling = Math.max(115, headroom > 0.08 ? limit / headroom : limit * 12);
  let lo = 0;
  let hi = ceiling;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2;
    const thrust = 19 * power * (1 - v / ceiling);
    const drag = (0.0012 * v * v + 1.2) * 0.35;
    if (thrust > drag) lo = v;
    else hi = v;
  }
  return Math.min(lo * 3.6, governorKmh);
}

type SpecKey = (typeof SPECS)[number]["key"];

/** The five numbers the spec bars show, for any set of effects — the
 *  build as it stands, or the build with a part on it that has not
 *  been bought yet. */
function specsOf(fx: TuneEffects): Record<SpecKey, number> {
  // Effective power counts the blower at full boost — what you feel
  const power = fx.accelMult * (1 + fx.boostMult);
  return {
    power,
    // What THIS build does to a hundred, not what the card says. The card
    // is the stock car; the point of a garage is that the number moves.
    launch: zeroTo100For(fx),
    top: topSpeedKmh(power, fx.topSpeedKmh),
    brakes: fx.brakeForce,
    grip: fx.gripAccel,
    handling: handlingRating(fx),
  };
}

const SPEC_FMT: Record<SpecKey, (v: number) => string> = {
  power: (v) => `${v.toFixed(2)}×`,
  launch: (v) => `${v.toFixed(1)}s`,
  top: (v) => `${Math.round(v)} km/h`,
  brakes: (v) => String(Math.round(v)),
  grip: (v) => v.toFixed(1),
  handling: (v) => v.toFixed(1),
};
const SPEC_DELTA: Record<SpecKey, (v: number) => string> = {
  power: (v) => v.toFixed(2),
  launch: (v) => `${v.toFixed(1)}s`,
  top: (v) => String(Math.round(v)),
  brakes: (v) => String(Math.round(v)),
  grip: (v) => v.toFixed(1),
  handling: (v) => v.toFixed(1),
};

const frac = (v: number, min: number, max: number) =>
  Math.min(1, Math.max(0, (v - min) / (max - min)));

function StatBar({
  label,
  short,
  value,
  display,
  min,
  max,
  next,
  delta,
}: {
  label: string;
  short?: string;
  value: number;
  display: string;
  min: number;
  max: number;
  /** A preview: what the bar would read with the selected part. */
  next?: number;
  delta?: string;
}) {
  const pct = Math.round(frac(value, min, max) * 100);
  const nextPct = next === undefined ? pct : Math.round(frac(next, min, max) * 100);
  const better = next !== undefined && frac(next, min, max) > frac(value, min, max);
  const lo = Math.min(pct, nextPct);
  return (
    <div className="min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between sm:gap-1">
        <span className="grn-label truncate text-2xs">
          {short ? (
            <>
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{label}</span>
            </>
          ) : (
            label
          )}
        </span>
        <span className="grn-display tnum truncate text-2xs text-white/85 sm:text-xs">
          {display}
          {delta && (
            <span className={`ms-1 ${better ? "text-emerald-300" : "text-red-300"}`}>{delta}</span>
          )}
        </span>
      </div>
      <div className="grn-meter relative mt-0.5 h-2">
        <div
          className="xp-fill absolute inset-y-0 start-0 bg-gradient-to-r from-sodium-500 to-sodium-400"
          style={{ width: `${lo}%` }}
        />
        {nextPct !== pct && (
          <div
            className={`absolute inset-y-0 ${better ? "bg-emerald-400/70" : "bg-red-400/60"}`}
            style={{ insetInlineStart: `${lo}%`, width: `${Math.abs(nextPct - pct)}%` }}
          />
        )}
      </div>
    </div>
  );
}

/** What a category looks like when its part has no picture yet. */
const CAT_ICON: Record<string, IconName> = {
  engine: "gear",
  internals: "gear",
  gearbox: "gear",
  aspiration: "flash",
  extras: "flash",
  exhaust: "streak",
  paint: "paint",
  finish: "paint",
  carbon: "paint",
  cover: "paint",
  film: "paint",
  sidewall: "paint",
  lamps: "star",
  bulbs: "star",
  glow: "star",
};

/**
 * The picture at the top of a part card. /parts/<id>.webp when there is
 * one; until it has loaded — or if there is none — a colour swatch for
 * the parts that are a colour, and the category's icon for the rest. The
 * fallback is drawn first and the picture only covers it once it has
 * actually arrived, so a missing file is never a broken image.
 */
function PartThumb({ p, swatch, big }: { p: Part; swatch?: number; big?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true);
  }, []);
  const Ico = ICONS[CAT_ICON[p.cat] ?? "wrench"];
  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden rounded-lg bg-gradient-to-b from-white/[0.06] to-transparent ${
        big ? "aspect-[5/1] sm:aspect-[16/9]" : "aspect-[3/1]"
      }`}
      aria-hidden
    >
      {!loaded &&
        (swatch !== undefined ? (
          <span
            className={`rounded-full border border-white/40 shadow-[0_0_24px_-4px_rgba(255,255,255,0.25)] ${big ? "size-14 sm:size-20" : "size-10"}`}
            style={{ backgroundColor: `#${swatch.toString(16).padStart(6, "0")}` }}
          />
        ) : (
          <Ico size={big ? 44 : 28} className="text-white/35" />
        ))}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={assetUrl(`/images/parts/${p.id}.webp`)}
        alt=""
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={`absolute inset-0 size-full object-contain ${loaded ? "" : "invisible"}`}
      />
    </div>
  );
}

interface Props {
  garage: GarageState;
  onClose(): void;
  onBuyCar(id: string): void;
  /** Sell an owned car back to the dealer — see sellCar in mods.ts for
   *  the rules; the shop only draws them. */
  onSellCar(id: string): void;
  /** Buy a part (it is fitted as it is bought). Only called for a part
   *  not owned yet: the shop selects first, then buys. */
  onBuyPart(p: Part, carId: string): void;
  /** Fit or take off a part already owned. Never spends. */
  onFitPart(p: Part, carId: string, on: boolean): void;
  /** Window tint for one car, 0-100. Free and instant: it is a slider,
   *  not a purchase, so it does not go through onBuyPart. */
  onTint(carId: string, pct: number): void;
}

export default function Garage({ garage, onClose, onBuyCar, onSellCar, onBuyPart, onFitPart, onTint }: Props) {
  // Cars the shop has switched off (admin panel); empty unless the data center is on.
  const cloud = useSyncExternalStore(subscribeCloud, getCloudState, () => CLOUD_SERVER_STATE);
  const [tab, setTab] = useState<Tab>("showroom");
  // Selling is the one destructive act in this shop, so it takes two
  // taps: the first arms the button and shows the money, the second is
  // the sale. Anything else — another card, another tab — disarms it.
  const [selling, setSelling] = useState<string | null>(null);
  useEffect(() => {
    if (!selling) return;
    // Eight seconds, because the armed label is a question — "SELL FOR
    // 14,880 KD — sure?" — and a player actually weighing it needs time
    // to read the number and think. Four was tested and it disarmed
    // under an honest hesitation.
    const t = setTimeout(() => setSelling(null), 8000);
    return () => clearTimeout(t);
  }, [selling]);
  // The machine on the ramp. Parts are bought FOR a car, so the shop has
  // to say which one — and let you build a car you are not driving,
  // which is the whole reason to own more than one.
  const [ramp, setRamp] = useState<string>(garage.car);
  useEffect(() => {
    if (!garage.cars.includes(ramp)) setRamp(garage.car);
  }, [garage.cars, garage.car, ramp]);

  // The part in the detail panel. Selecting is free; buying is the
  // second action, on the panel or on the same card again.
  const [sel, setSel] = useState<string | null>(null);
  const selRef = useRef<string | null>(null);
  useEffect(() => {
    selRef.current = sel;
  }, [sel]);
  useEffect(() => setSel(null), [ramp, tab]);

  // Escape / Back closes the panel first, then the garage.
  const back = useCallback(() => {
    if (selRef.current) setSel(null);
    else onClose();
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back]);

  // Gamepad: the D-pad and stick move focus the way the arrow keys do,
  // A presses what has focus, B is Back. Polled only while the garage is
  // open, with edge detection so a held button is one press.
  useEffect(() => {
    let raf = 0;
    const prev: Record<string, boolean> = {};
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads ?? []).find((g) => g && g.connected);
      if (!pad) return;
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const now: Record<string, boolean> = {
        ArrowUp: b(12) || ay < -0.6,
        ArrowDown: b(13) || ay > 0.6,
        ArrowLeft: b(14) || ax < -0.6,
        ArrowRight: b(15) || ax > 0.6,
        a: b(0),
        b: b(1),
      };
      for (const k of Object.keys(now)) {
        if (now[k] && !prev[k]) {
          const el = document.activeElement as HTMLElement | null;
          if (k === "b") back();
          else if (k === "a") {
            if (el && el !== document.body) el.click();
          } else if (!el?.closest(".garage-backdrop")) {
            // Nothing in the garage has focus yet: it is still on the button that opened it.
            document.querySelector<HTMLElement>("[data-garage-tab][aria-selected='true']")?.focus();
          } else {
            el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
          }
        }
        prev[k] = now[k];
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [back]);

  // The crew this save flies. Read after mount, not during render: it
  // lives in localStorage and the garage is server-rendered first.
  // Career progress, read after mount for the same reason the crew is.
  const [beaten, setBeaten] = useState(0);
  const [crew, setCrew] = useState<Crew | null>(null);
  const [draft, setDraft] = useState<Crew | null>(null);
  useEffect(() => {
    setCrew(loadCrew());
    setBeaten(rivalsBeaten());
  }, []);

  const fx = useMemo(() => computeEffects(garage, ramp), [garage, ramp]);
  const car = getCar(ramp);
  const build = buildOf(garage, ramp);
  // Is there anything on the glass to cut? The darkness slider below is
  // free, and a free slider with no film behind it was the whole reason
  // tint never cost anybody anything.
  const filmOn = !!build.equipped.film;
  const stockEngine = getEngine(car.engine);
  const specValues = specsOf(fx);

  const selPart = sel ? PARTS.find((p) => p.id === sel) ?? null : null;
  const selOwned = !!selPart && build.owned.includes(selPart.id);
  const selExclusive = !!selPart && EXCLUSIVE_CATS.has(selPart.cat);
  const selEquipped =
    !!selPart && selExclusive && build.equipped[selPart.cat as keyof typeof build.equipped] === selPart.id;
  // Before/after: with the part on if it is not on, or off if it is —
  // the same computeEffects the race runs, on a copy of the build.
  const preview = useMemo(() => {
    if (!selPart) return null;
    if (selEquipped && isStockPart(selPart.id)) return null;
    if (selOwned && !selExclusive) return null;
    return specsOf(previewEffects(garage, ramp, selPart, !selEquipped));
  }, [garage, ramp, selPart, selEquipped, selOwned, selExclusive]);

  const pick = (t: Tab) => {
    haptic(HAPTIC.tap, loadSettings().haptics);
    // No sound here: the focus this moves makes it (useMenuSounds.ts), and two calls were two sounds.
    setSelling(null);
    setTab(t);
  };

  const TABS = ["showroom", "performance", "style"] as const;
  // Arrow keys over the card grid: left/right walk the cards in reading
  // order (mirrored in RTL), up/down jump to the nearest card in the row
  // above or below, measured on screen so it follows the real columns.
  const scrollRef = useRef<HTMLDivElement>(null);
  const onTabKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const i = TABS.indexOf(tab);
    let next: Tab | null = null;
    if (e.key === "ArrowRight") next = TABS[(i + (rtl ? -1 : 1) + 3) % 3];
    else if (e.key === "ArrowLeft") next = TABS[(i + (rtl ? 1 : -1) + 3) % 3];
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      scrollRef.current?.querySelector<HTMLElement>("[data-part], button")?.focus();
      return;
    }
    if (!next) return;
    e.preventDefault();
    pick(next);
    const to = next;
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-garage-tab='${to}']`)?.focus()
    );
  };

  const onGridKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const from = e.target as HTMLElement;
    if (!from.dataset?.part || !e.key.startsWith("Arrow")) return;
    const cards = Array.from(
      scrollRef.current?.querySelectorAll<HTMLElement>("[data-part]") ?? []
    );
    const i = cards.indexOf(from);
    if (i < 0) return;
    let target: HTMLElement | undefined;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const rtl = getComputedStyle(from).direction === "rtl";
      target = cards[i + ((e.key === "ArrowRight") !== rtl ? 1 : -1)];
    } else {
      const r = from.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const down = e.key === "ArrowDown";
      let best = Infinity;
      for (const c of cards) {
        const cr = c.getBoundingClientRect();
        if (down ? cr.top < r.bottom - 2 : cr.bottom > r.top + 2) continue;
        const score = Math.abs(cr.top - r.top) * 4 + Math.abs(cr.left + cr.width / 2 - cx);
        if (score < best) {
          best = score;
          target = c;
        }
      }
      if (!target && !down) {
        e.preventDefault();
        document.querySelector<HTMLElement>("[data-garage-tab][aria-selected='true']")?.focus();
        return;
      }
    }
    if (!target) return;
    e.preventDefault();
    target.focus();
    target.scrollIntoView({ block: "nearest" });
  };

  /** The second action on a part: buy it, or fit the one you own. */
  const commit = (p: Part) => {
    const owned = build.owned.includes(p.id);
    if (!owned) {
      if (garage.kd < p.price) { playSfx("ui-refuse"); return; }
      haptic(HAPTIC.reward, loadSettings().haptics);
      playSfx("ui-confirm", 0.6);
      onBuyPart(p, ramp);
    } else if (EXCLUSIVE_CATS.has(p.cat)) {
      haptic(HAPTIC.tap, loadSettings().haptics);
      playSfx("ui-confirm", 0.5);
      onFitPart(p, ramp, true);
    }
  };
  const remove = (p: Part) => {
    haptic(HAPTIC.tap, loadSettings().haptics);
    playSfx("ui-tap", 0.5);
    onFitPart(p, ramp, false);
  };

  /** Is this slot running something other than what the car came with? */
  const slotModified = (cat: string) => {
    if (EXCLUSIVE_CATS.has(cat)) {
      const id = build.equipped[cat as keyof typeof build.equipped];
      return !!id && !isStockPart(id) && !id.endsWith("-none");
    }
    return PARTS.some((p) => p.cat === cat && build.owned.includes(p.id));
  };


  /**
   * Which machine the parts are going on.
   *
   * A build belongs to a car, so the shop cannot just quietly use
   * whichever one you last drove — it has to name it, and it has to let
   * you work on a car you are not sitting in. Cars you do not own yet
   * are not here; buy them in the showroom first.
   */
  const rampPicker = (
    <div className="grn-panel mb-4 p-3">
      <div className="grn-label text-2xs">
        Working on <span className="text-sodium-400">{car.name}</span> · parts are
        bought for this car
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {CARS.filter((c) => garage.cars.includes(c.id)).map((c) => (
          <button
            key={c.id}
            onClick={() => {
              haptic(HAPTIC.tap, loadSettings().haptics);
              playSfx("ui-tap", 0.5);
              setRamp(c.id);
            }}
            className={`grn-btn tap px-2.5 py-1.5 text-xs ${
              ramp === c.id
                ? "grn-btn-primary"
                : "border border-white/15 text-white/65 hover:bg-white/10"
            }`}
          >
            {c.name}
            {garage.car === c.id && <span className="ms-1 text-2xs opacity-70">· driving</span>}
          </button>
        ))}
      </div>
    </div>
  );

  const swatchOf = (p: Part): number | undefined =>
    p.cat === "paint"
      ? p.id === "paint-white"
        ? car.color // factory finish: whatever this machine left the lot in
        : PAINT_COLORS[p.id]
      : p.cat === "glow"
        ? GLOW_COLORS[p.id]
        : p.cat === "cover"
          ? COVER_HEX[p.id]
          : undefined;

  const partCard = (p: Part) => {
    const owned = build.owned.includes(p.id);
    const exclusive = EXCLUSIVE_CATS.has(p.cat);
    const equipped =
      exclusive && build.equipped[p.cat as keyof typeof build.equipped] === p.id;
    const affordable = garage.kd >= p.price;
    const selected = sel === p.id;
    const status = equipped
      ? "equipped"
      : owned
        ? exclusive
          ? "owned"
          : "installed"
        : affordable
          ? `${num(p.price)} KD`
          : `${num(p.price)} KD, need ${num(p.price - garage.kd)} more`;
    return (
      <button
        key={p.id}
        data-part={p.id}
        onClick={() => {
          if (selected) commit(p);
          else {
            haptic(HAPTIC.tap, loadSettings().haptics);
            playSfx("ui-tap", 0.4);
            setSel(p.id);
            // On a phone the sheet covers the lower half of the screen:
            // bring the card above it so a second tap can reach it.
            const el = document.querySelector<HTMLElement>(`[data-part='${p.id}']`);
            if (el && window.innerWidth < 640 && el.getBoundingClientRect().bottom > window.innerHeight * 0.4) {
              requestAnimationFrame(() => el.scrollIntoView({ block: "start", behavior: "smooth" }));
            }
          }
        }}
        aria-disabled={!owned && !affordable ? true : undefined}
        aria-pressed={selected}
        aria-label={`${p.name}, ${status}`}
        className={`grn-panel tap scroll-mt-14 p-3 text-start transition focus-visible:outline-2 focus-visible:outline-gulf-300 ${
          selected ? "ring-2 ring-gulf-300/80 " : ""
        }${
          equipped
            ? "border-sodium-400/80 bg-sodium-500/10 shadow-[0_0_30px_-10px_rgba(245,165,36,0.7)]"
            : owned
              ? "border-emerald-400/45 hover:border-emerald-400/70"
              : affordable
                ? "hover:border-white/30 hover:bg-white/[0.09]"
                : "border-white/5"
        }`}
      >
        <PartThumb p={p} swatch={swatchOf(p)} />
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <span className="grn-display text-lg leading-tight">{p.name}</span>
          <span className="grn-ar text-sm text-white/75" lang="ar">{p.ar}</span>
        </div>
        {p.desc && <div className="mt-1 line-clamp-2 text-xs leading-5 text-white/75">{p.desc}</div>}
        <div className="grn-label mt-2 text-2xs">
          {equipped ? (
            <span className="text-sodium-400">Equipped ✓</span>
          ) : owned ? (
            <span className="text-emerald-300">{exclusive ? "Owned" : "Installed ✓"}</span>
          ) : affordable ? (
            <span className="grn-display text-base tracking-normal text-gulf-300">
              {num(p.price)} KD
            </span>
          ) : (
            <span className="text-white/85">
              {num(p.price)} KD · need{" "}
              <span className="tnum">{num(p.price - garage.kd)}</span> more
            </span>
          )}
          {selected && !equipped && (owned ? exclusive : affordable) && (
            <span className="ms-2 text-gulf-300">· tap again to {owned ? "equip" : "buy"}</span>
          )}
        </div>
      </button>
    );
  };

  /** Sticky chips to jump between the sections of a long room. A dot
   *  marks a slot running something other than what the car came with. */
  const chipBar = (cats: Array<{ cat: string; short: string }>) => (
    <nav
      aria-label="Categories"
      className="grn-scroll sticky top-0 z-10 -mx-4 flex gap-1.5 overflow-x-auto border-b border-white/15 bg-white/[0.07] px-4 py-2 backdrop-blur-xl sm:-mx-6 sm:px-6"
    >
      {cats.map(({ cat, short }) => {
        const mod = slotModified(cat);
        return (
          <button
            key={cat}
            onClick={() =>
              document
                .getElementById(`gcat-${cat}`)
                ?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
            aria-label={mod ? `${short}, modified` : short}
            className="grn-btn tap relative shrink-0 border border-white/15 px-2.5 py-1.5 text-2xs text-white/75 hover:bg-white/10"
          >
            {short}
            {mod && (
              <span className="absolute end-0.5 top-0.5 size-1.5 rounded-full bg-sodium-400" />
            )}
          </button>
        );
      })}
    </nav>
  );

  const section = ({ cat, label }: { cat: string; label: string }) => (
    <div key={cat} id={`gcat-${cat}`} className="mt-5 scroll-mt-14">
      <h3 className="grn-label border-b border-white/10 pb-2 text-xs">{label}</h3>
      {cat === "engine" && (
        // Every other slot is empty until you buy something.
        // This one never is — the car arrived with an engine
        // in it — so the shop has to say which, or a player
        // cannot tell what they are being offered instead of.
        <p className="mt-2 text-xs leading-5 text-white/74">
          {car.name} came with the{" "}
          <span className="text-white/80">
            {stockEngine.name.endsWith(layoutTag(stockEngine)) ? stockEngine.name : `${stockEngine.name} · ${layoutTag(stockEngine)}`}
          </span>{" "}
          — {stockEngine.cylinders} cylinders,{" "}
          {num(stockEngine.redlineRpm)} rpm. Buy
          nothing here and that is what you race. Every engine
          makes the same power on average; where it makes it is
          the whole decision.
        </p>
      )}
      {cat === "diff" && (
        // Which wheels drive was never printed anywhere in this game,
        // and it is the single biggest thing deciding whether a car can
        // use its engine — see DRIVE_SHARE. Here rather than beside the
        // engine, because a differential and a drivetrain are one
        // conversation: what actually reaches the road.
        <p className="mt-2 text-xs leading-5 text-white/74">
          {car.name} drives its{" "}
          <span className="text-white/80">{DRIVE_COPY[fx.drive].tag}</span> —{" "}
          {DRIVE_COPY[fx.drive].what} Nothing in this section changes that;
          what it changes is how much of the engine those wheels can take.
        </p>
      )}
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {PARTS.filter((p) => p.cat === cat && onShelf(p, build.owned)).map(partCard)}
      </div>
    </div>
  );

  /** The detail panel: a bottom sheet on a phone, a side panel wider. */
  const detail = selPart && (() => {
    const p = selPart;
    const affordable = garage.kd >= p.price;
    const stockId = SLOT_STOCK[p.cat as keyof typeof SLOT_STOCK];
    const stockName =
      stockId && stockId !== p.id ? PARTS.find((x) => x.id === stockId)?.name : undefined;
    const changed =
      !!preview && SPECS.some((sp) => Math.abs(preview[sp.key] - specValues[sp.key]) > 1e-3);
    return (
      <div
        role="dialog"
        aria-label={p.name}
        className="absolute inset-x-0 bottom-0 z-30 max-h-[58vh] overflow-y-auto rounded-t-2xl border-t border-white/25 bg-white/[0.1] p-4 pb-[calc(var(--safe-b)+1rem)] text-start shadow-[0_-20px_40px_-10px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:inset-y-0 sm:start-auto sm:end-0 sm:max-h-none sm:w-96 sm:rounded-none sm:border-s sm:border-t-0"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="grn-label text-2xs text-gulf-400">
              {[...PERFORMANCE_CATS, ...STYLE_CATS].find((c) => c.cat === p.cat)?.short ?? p.cat}
            </div>
            <div className="grn-display text-2xl leading-tight">{p.name}</div>
            <div className="grn-ar text-sm text-white/75" lang="ar">{p.ar}</div>
          </div>
          <button
            onClick={() => setSel(null)}
            aria-label="Close"
            className="grn-btn tap shrink-0 border border-white/15 px-3 py-1.5 text-xs text-white/75 hover:bg-white/10"
          >
            ✕
          </button>
        </div>
        <div className="mt-3">
          <PartThumb key={p.id} p={p} swatch={swatchOf(p)} big />
        </div>
        {p.desc && <p className="mt-3 text-sm leading-6 text-white/74">{p.desc}</p>}
        {preview && changed && (
          <div className="mt-3 rounded-lg border border-white/15 bg-white/[0.05] p-3 backdrop-blur-md">
            <div className="grn-label mb-2 text-2xs text-white/66">
              {selEquipped
                ? `If removed${stockName ? ` (back to ${stockName})` : ""}`
                : "With this part fitted"}
            </div>
            <div className="grid gap-y-2">
              {SPECS.map((sp) => {
                const a = specValues[sp.key];
                const b = preview[sp.key];
                const d = b - a;
                const shown = SPEC_DELTA[sp.key](Math.abs(d)) !== SPEC_DELTA[sp.key](0);
                // Only the numbers this part moves: five bars where one
                // changes buries the one.
                if (!shown) return null;
                return (
                  <StatBar
                    key={sp.key}
                    label={sp.label}
                    value={a}
                    next={b}
                    display={`${SPEC_FMT[sp.key](a)}${shown ? ` → ${SPEC_FMT[sp.key](b)}` : ""}`}
                    delta={shown ? `${d > 0 ? "+" : "−"}${SPEC_DELTA[sp.key](Math.abs(d))}` : undefined}
                    min={sp.min}
                    max={sp.max}
                  />
                );
              })}
            </div>
          </div>
        )}
        {preview && !changed && (
          <p className="mt-3 text-xs leading-5 text-white/66">
            No change to the five numbers: this one is about looks or feel.
          </p>
        )}
        <div className="sticky -bottom-4 -mx-4 mt-4 flex flex-wrap items-center gap-2 bg-white/[0.08] backdrop-blur-xl px-4 py-2 sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:py-0">
          {!selOwned ? (
            <button
              onClick={() => commit(p)}
              aria-disabled={!affordable ? true : undefined}
              className={`grn-btn tap flex-1 px-5 py-2.5 text-sm ${
                affordable
                  ? "grn-btn-primary"
                  : "cursor-not-allowed border border-white/15 text-white/75"
              }`}
            >
              {affordable ? `BUY — ${num(p.price)} KD` : `NEED ${num(p.price - garage.kd)} MORE KD`}
            </button>
          ) : selExclusive && !selEquipped ? (
            <button
              onClick={() => commit(p)}
              className="grn-btn grn-btn-primary tap flex-1 px-5 py-2.5 text-sm"
            >
              EQUIP
            </button>
          ) : selEquipped && !isStockPart(p.id) ? (
            <button
              onClick={() => remove(p)}
              className="grn-btn tap flex-1 border border-red-400/50 px-5 py-2.5 text-sm text-red-200 hover:bg-red-500/15"
            >
              REMOVE{stockName ? ` — back to ${stockName}` : ""}
            </button>
          ) : selEquipped ? (
            <p className="flex-1 text-xs leading-5 text-white/66">
              Came with the car: it cannot come off, only be replaced by
              another part in this slot.
            </p>
          ) : (
            <p className="flex-1 text-xs leading-5 text-emerald-300">Installed ✓ — always on.</p>
          )}
          <button
            onClick={() => setSel(null)}
            className="grn-btn tap border border-white/15 px-4 py-2.5 text-sm text-white/65 hover:bg-white/10"
          >
            BACK
          </button>
        </div>
      </div>
    );
  })();

  return (
    <div className="screen-in garage-backdrop absolute inset-0 z-20 flex flex-col">
      {/* Sticky header: identity, money, exit — never scrolls away */}
      <div className="safe-pad shrink-0 border-b border-white/15 bg-white/[0.07] !pb-2.5 !pt-[calc(var(--safe-t)+0.6rem)] backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="grn-label text-2xs tracking-[0.4em] text-gulf-400">
              The Garage
            </div>
            <h2 className="grn-display truncate text-2xl italic leading-tight">
              <span className="grn-ar" lang="ar">الكراج</span>{" "}
              <span className="text-sodium-400">TUNING</span>
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <div className="text-end">
              <div className="grn-label text-2xs">Balance</div>
              <div className="grn-display tnum text-xl italic leading-tight text-sodium-400 [text-shadow:0_0_18px_rgba(245,165,36,0.5)]">
                {num(garage.kd)} KD
              </div>
            </div>
            <button
              onClick={onClose}
              className="grn-btn grn-btn-primary tap px-5 py-2.5 text-sm"
            >
              DONE — <span className="grn-ar" lang="ar">يلا</span>
            </button>
          </div>
        </div>

        {/* Current build spec — every purchase moves a bar right here */}
        <div className="mx-auto mt-2.5 w-full max-w-4xl">
          <div className="grn-panel px-4 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="size-4 shrink-0 rounded-full border border-white/40"
                  style={{ backgroundColor: `#${fx.paint.toString(16).padStart(6, "0")}` }}
                />
                <span className="grn-display truncate text-base leading-tight">
                  {car.name} <span className="grn-ar text-white/55" lang="ar">{car.ar}</span>
                </span>
              </div>
              <span className="grn-label shrink-0 text-2xs text-white/85">
                {ramp === garage.car ? (
                  <>
                    {CLASS_LABELS[car.cls].en} ·{" "}
                    <span className="grn-ar" lang="ar">
                      {CLASS_LABELS[car.cls].ar}
                    </span>
                  </>
                ) : (
                  "ON THE RAMP"
                )}
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-x-2 gap-y-2 sm:mt-2 sm:grid-cols-6 sm:gap-x-3">
              {SPECS.map((sp) => (
                <StatBar
                  key={sp.key}
                  label={sp.label}
                  short={sp.short}
                  value={specValues[sp.key]}
                  display={SPEC_FMT[sp.key](specValues[sp.key])}
                  min={sp.min}
                  max={sp.max}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Rooms */}
        <div className="mx-auto mt-2.5 flex w-full max-w-4xl gap-1.5" role="tablist" onKeyDown={onTabKey}>
          {(
            [
              ["showroom", "SHOWROOM", "car"],
              ["performance", "PERFORMANCE", "wrench"],
              ["style", "STYLE", "paint"],
            ] as const
          ).map(([t, label, icon]) => (
            <button
              key={t}
              role="tab"
              data-garage-tab={t}
              aria-selected={tab === t}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => pick(t)}
              className={`grn-btn tap flex-1 px-2 py-2.5 text-xs tracking-[0.08em] ${
                tab === t
                  ? "grn-btn-primary"
                  : "border border-white/15 text-white/65 hover:bg-white/10"
              }`}
            >
              <span className="inline-flex items-center justify-center gap-1.5">
                {(() => {
                  const Ico = ICONS[icon];
                  return <Ico size={16} />;
                })()}
                {label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Scrolling room content, and the detail panel over it */}
      <div className="relative flex min-h-0 flex-1">
      <div
        key={tab}
        ref={scrollRef}
        onKeyDown={onGridKey}
        className={`grn-scroll min-h-0 w-full flex-1 overflow-y-auto px-4 sm:px-6 ${
          tab === "showroom" ? "pt-4" : "pt-0"
        } ${
          selPart
            ? "pb-[60vh] sm:pe-[25rem] sm:pb-[calc(var(--safe-b)+1.5rem)]"
            : "pb-[calc(var(--safe-b)+1.5rem)]"
        }`}
      >
        <div className="mx-auto w-full max-w-4xl">
          {tab === "showroom" && (
            <div key="showroom" className="reveal">
              <p className="max-w-2xl text-sm leading-6 text-white/74">
                Priced high to low. Buying a machine puts you straight behind the
                wheel; tap an owned one to drive it — or trade it back in. The
                dealer pays 62% on the car and 40% on the parts, and the build
                goes with it.
              </p>
              {(["supercar", "sport", "normal"] as CarClass[]).map((cls) => (
                <div key={cls} className="mt-5">
                  <h3 className="grn-label border-b border-white/10 pb-2 text-xs">
                    {CLASS_LABELS[cls].en} ·{" "}
                    <span className="grn-ar" lang="ar">
                      {CLASS_LABELS[cls].ar}
                    </span>
                  </h3>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {featuredFirst(CARS.filter((c) => c.cls === cls && onShowroom(c, garage.cars)).sort((x, y) => x.price - y.price)).map((c) => {
                      const owned = garage.cars.includes(c.id);
                      const driving = garage.car === c.id;
                      const affordable = garage.kd >= c.price;
                      // Legends still standing between the player and
                      // this machine. Shown rather than hidden: a car
                      // you cannot see is not rare, it is absent.
                      const toGo = owned ? 0 : lockedBy(c, beaten);
                      // The second key. A car can be past every legend
                      // and still not be for sale, and a card that only
                      // ever says "beat N more legends" would tell a
                      // player who has beaten all of them nothing at
                      // all — it would just be a greyed-out card with a
                      // price on it and no way to find out why.
                      const needsCar = owned ? null : lockedByCar(c, garage.cars);
                      const off = !owned && cloud.unavailable.includes(c.id);
                      const shut = toGo > 0 || !!needsCar || off;
                      const quote = owned ? tradeInValue(garage, c.id) : 0;
                      const lastCar = garage.cars.length <= 1;
                      return (
                        <div key={c.id}>
                        <button
                          onClick={() => {
                            setSelling(null);
                            playSfx(owned ? "ui-tap" : "ui-confirm");
                            onBuyCar(c.id);
                          }}
                          disabled={!owned && (!affordable || shut)}
                          className={`grn-panel tap p-3.5 text-start transition ${
                            driving
                              ? "border-sodium-400/80 bg-sodium-500/10 shadow-[0_0_30px_-10px_rgba(245,165,36,0.7)]"
                              : owned
                                ? "border-emerald-400/45 hover:border-emerald-400/70"
                                : shut
                                  ? "cursor-not-allowed border-sodium-400/35 bg-sodium-500/[0.06] opacity-80"
                                  : affordable
                                    ? "hover:border-white/30 hover:bg-white/[0.09]"
                                    : "cursor-not-allowed opacity-45"
                          }`}
                        >
                          {/* The car itself, on the card that sells it.
                              These are the game's own showroom renders —
                              the menu's turntable, its lighting, its
                              paint — so the picture and the machine
                              cannot disagree. A shop that described
                              fifteen cars and showed none of them was
                              asking players to buy on adjectives.

                              Locked cars are shown dimmed and greyed
                              rather than hidden: a car you cannot see is
                              not rare, it is absent — the same argument
                              the locked-card comment above makes. */}
                          <div
                            className="-mx-1 mb-2 overflow-hidden rounded-lg bg-gradient-to-b from-white/[0.06] to-transparent"
                            aria-hidden
                          >
                            <img
                              src={assetUrl(`/images/cars/${c.id}.webp`)}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              width={480}
                              height={180}
                              className={`aspect-[8/3] w-full object-contain transition duration-200 ${
                                shut ? "opacity-40 grayscale" : ""
                              } ${owned || affordable ? "group-hover:scale-[1.02]" : ""}`}
                            />
                          </div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="grn-display text-lg leading-tight">{c.name}</div>
                              <div className="grn-ar text-xs text-white/55" lang="ar">{c.ar}</div>
                            </div>
                            <span
                              className="mt-1 size-5 shrink-0 rounded-full border border-white/40"
                              style={{
                                backgroundColor: `#${c.color.toString(16).padStart(6, "0")}`,
                              }}
                            />
                          </div>
                          <div className="mt-2 text-xs leading-5 text-white/55">
                            {c.desc}
                          </div>
                          <div className="mt-2.5 grid grid-cols-3 gap-1 border-t border-white/10 pt-2 text-center sm:grid-cols-6">
                            {(
                              [
                                // What is under the bonnet, on the card,
                                // next to the numbers it explains.
                                ["ENGINE", layoutTag(getEngine(c.engine))],
                                // How long the car actually is. It is a
                                // real measurement now rather than a
                                // scale factor nobody could read, and it
                                // is the fastest way to tell a pickup
                                // from a supermini on a card.
                                ["LENGTH", c.lengthM.toFixed(2) + " m"],
                                ["PWR", c.power.toFixed(2) + "×"],
                                ["GRIP", c.grip.toFixed(1)],
                                ["HDL", handlingRating(computeEffects(garage, c.id)).toFixed(1)],
                                ["BRK", String(c.brake)],
                              ] as const
                            ).map(([k, v]) => (
                              <div key={k}>
                                <div className="grn-label text-2xs">{k}</div>
                                <div className="grn-display tnum text-sm text-white/85">{v}</div>
                              </div>
                            ))}
                          </div>
                          <div className="grn-label mt-2.5 text-2xs">
                            {driving ? (
                              <span className="text-sodium-400">Driving now ✓</span>
                            ) : owned ? (
                              <span className="text-emerald-300">Owned — tap to drive</span>
                            ) : off ? (
                              <span className="text-sodium-300">Not for sale right now</span>
                            ) : toGo > 0 ? (
                              <span className="text-sodium-300">
                                Not for sale — beat{" "}
                                <span className="tnum">{toGo}</span> more{" "}
                                {toGo === 1 ? "legend" : "legends"}
                              </span>
                            ) : needsCar ? (
                              <span className="text-sodium-300">
                                Not for sale — own the {needsCar.name} first
                              </span>
                            ) : affordable ? (
                              <span className="grn-display text-base tracking-normal text-gulf-300">
                                {num(c.price)} KD
                              </span>
                            ) : (
                              <span className="text-white/85">
                                {num(c.price)} KD · need{" "}
                                <span className="tnum">
                                  {num(c.price - garage.kd)}
                                </span>{" "}
                                more
                              </span>
                            )}
                          </div>
                        </button>
                        {/* The other half of a dealership. A sibling of
                            the card rather than a child, because the
                            card is itself a button and a button inside
                            a button is not markup, it is a fight. */}
                        {owned && (
                          <div className="mt-1 flex items-center justify-between gap-2 px-1">
                            <span className="grn-label text-2xs text-white/85">
                              Trade-in{" "}
                              <span className="grn-display tnum text-sm tracking-normal text-emerald-300">
                                {num(quote)} KD
                              </span>
                            </span>
                            {lastCar ? (
                              <span className="grn-label text-2xs text-white/62">
                                your last car — not for sale
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  haptic(HAPTIC.tap, loadSettings().haptics);
                                  if (selling === c.id) {
                                    setSelling(null);
                                    playSfx("ui-confirm", 0.6);
                                    onSellCar(c.id);
                                  } else {
                                    playSfx("ui-tap", 0.5);
                                    setSelling(c.id);
                                  }
                                }}
                                className={`grn-btn tap px-3 py-1 text-xs ${
                                  selling === c.id
                                    ? "border-red-400/70 bg-red-500/20 text-red-200"
                                    : "border border-white/15 text-white/75 hover:bg-white/10"
                                }`}
                              >
                                {selling === c.id
                                  ? `SELL FOR ${num(quote)} KD — sure?`
                                  : "SELL"}
                              </button>
                            )}
                          </div>
                        )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "performance" && (
            <div key="performance" className="reveal">
              {chipBar(PERFORMANCE_CATS)}
              <div className="pt-3">{rampPicker}</div>
              <p className="max-w-2xl text-sm leading-6 text-white/74">
                Parts here change how the car drives. Tap a part to see what
                it does to the numbers before you pay; tap it again, or use
                the panel, to buy or fit it.
              </p>
              {PERFORMANCE_CATS.map(section)}
            </div>
          )}

          {tab === "style" && (
            <div key="style" className="reveal">
              {chipBar(STYLE_CATS)}
              <div className="pt-3">{rampPicker}</div>
              <p className="max-w-2xl text-sm leading-6 text-white/74">
                Zero horsepower, maximum presence. Paint and glow apply the
                moment you equip them.
              </p>

              {/* CREW — the one thing here that is not bought.
                  It costs nothing and it is not per-car: found a crew and
                  every machine you own carries its colours on the roof. */}
              <div className="mt-5">
                <h3 className="grn-label border-b border-white/10 pb-2 text-xs">
                  CREW · <span className="grn-ar" lang="ar">الفريق</span>
                </h3>
                {draft ? (
                  <div className="mt-3">
                    <CrewBuilder value={draft} onChange={setDraft} size={112} />
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        onClick={() => {
                          const next: Crew = {
                            name: draft.name.trim().slice(0, 24),
                            tag: sanitizeTag(draft.tag),
                            logo: draft.logo,
                          };
                          if (!next.name || !next.tag) return;
                          saveCrew(next);
                          setCrew(next);
                          setDraft(null);
                          haptic(HAPTIC.reward, loadSettings().haptics);
                          playSfx("ui-confirm");
                        }}
                        disabled={!draft.name.trim() || !sanitizeTag(draft.tag)}
                        className="grn-btn grn-btn-primary tap px-6 py-2.5 text-sm disabled:opacity-40"
                      >
                        {crew ? "SAVE COLOURS" : "FOUND THE CREW"} —{" "}
                        <span className="grn-ar" lang="ar">أسس فريقك</span>
                      </button>
                      <button
                        onClick={() => setDraft(null)}
                        className="grn-btn tap border border-white/15 px-5 py-2.5 text-sm text-white/65 hover:bg-white/10"
                      >
                        CANCEL
                      </button>
                    </div>
                    <p className="mt-2 max-w-2xl text-xs leading-5 text-white/66">
                      The emblem goes on the roof of whatever you are driving,
                      with the crew&apos;s name under it. A crew car has no
                      sunroof — the panel is not big enough for both.
                    </p>
                  </div>
                ) : crew ? (
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={teamLogoDataUrl(crew.logo, 160, crew.tag)}
                      alt={`${crew.name} emblem`}
                      className="size-20 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="grn-display truncate text-2xl italic leading-none">
                        {crew.name}
                      </div>
                      <div className="grn-label mt-1 text-2xs text-sodium-400">
                        [{crew.tag}] · on the roof of every car you own
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setDraft(crew)}
                        className="grn-btn tap border border-white/15 px-4 py-2 text-xs text-white/75 hover:bg-white/10"
                      >
                        EDIT COLOURS
                      </button>
                      <button
                        onClick={() => {
                          saveCrew(null);
                          setCrew(null);
                          haptic(HAPTIC.tap, loadSettings().haptics);
                        }}
                        className="grn-btn tap border border-white/15 px-4 py-2 text-xs text-white/55 hover:bg-white/10"
                      >
                        RACE SOLO
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <p className="max-w-md flex-1 text-sm leading-6 text-white/74">
                      Racing for nobody. Found a crew and its emblem and name
                      go on the roof of every car in this garage — and the
                      same colours are what the lobby publishes when you take
                      it online.
                    </p>
                    <button
                      onClick={() =>
                        setDraft({ name: "", tag: "", logo: { ...DEFAULT_LOGO } })
                      }
                      className="grn-btn grn-btn-primary tap px-6 py-2.5 text-sm"
                    >
                      FOUND A CREW
                    </button>
                  </div>
                )}
              </div>

              {STYLE_CATS.map(section)}

              {/* Window tint — a slider under a shelf.
                  The FILM is the purchase, on the shelf above; this is
                  how dark it gets cut, and that is free. Tint is a
                  continuum and everybody has a number they want, so
                  three purchasable steps would be a worse answer to
                  that half of the question — but a tint job is
                  something every car on the corniche has paid for, and
                  a slider alone was giving it away. Saved with the car,
                  because tint is bodywork. */}
              <div className="mt-5">
                <h3 className="grn-label border-b border-white/10 pb-2 text-xs">
                  WINDOW TINT · <span className="grn-ar" lang="ar">تظليل</span>
                </h3>
                <div className="mt-3 rounded-lg border border-white/15 bg-white/[0.05] p-4 backdrop-blur-md">
                  <div className="flex items-baseline justify-between">
                    <span className="grn-label text-2xs text-white/55">
                      Darkness
                    </span>
                    <span className="grn-display tnum text-xl text-sodium-400">
                      {filmOn ? `${clampTint(garage.builds[ramp]?.tint)}%` : "—"}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={clampTint(garage.builds[ramp]?.tint)}
                    onChange={(ev) => onTint(ramp, Number(ev.target.value))}
                    disabled={!filmOn}
                    aria-label="Window tint percentage"
                    className="mt-3 w-full accent-sodium-400 disabled:opacity-40"
                  />
                  {/* Say WHY it is dead, not just that it is. A greyed
                      slider with no reason beside it reads as a bug. */}
                  {filmOn ? (
                    <div className="mt-2 flex justify-between text-2xs text-white/66">
                      <span>0% · factory glass</span>
                      <span>50% · street legal-ish</span>
                      <span>100% · limo</span>
                    </div>
                  ) : (
                    <p className="mt-2 text-2xs text-white/66">
                      Fit a film above first — the roll is the purchase, the
                      darkness is free.{" "}
                      <span className="grn-ar" lang="ar">
                        ركّب فيلم أول
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {detail}
      </div>
    </div>
  );
}
