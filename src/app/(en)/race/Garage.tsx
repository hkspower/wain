"use client";

import { featuredFirst } from "@/lib/featured";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { CLOUD_SERVER_STATE, getCloudState, subscribeCloud } from "@/game/cloud";
import { assetUrl } from "@/game/cdn";
import {
  CARS,
  CLASS_LABELS,
  CarClass,
  GarageState,
  buildOf,
  clampTint,
  Part,
  computeEffects,
  getCar,
  lockedBy,
  lockedByCar,
  rivalsBeaten,
  tradeInValue,
  onShowroom,
} from "@/game/mods";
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
import { ICONS } from "./Icons";
import { num } from "@/game/format";
import ModShop from "./ModShop";
import { FMT, SPECS, specsOf } from "./shopSpecs";

/**
 * The garage, rebuilt as three rooms instead of one long corridor:
 *
 *   SHOWROOM     — buy machines, priced high to low (here)
 *   PERFORMANCE  — everything that changes how the car drives (ModShop.tsx)
 *   STYLE        — paint, wheels, glow and horns, pure identity (ModShop.tsx)
 */

type Tab = "showroom" | "performance" | "style";

function StatBar({
  label,
  short,
  value,
  display,
  min,
  max,
}: {
  label: string;
  short?: string;
  value: number;
  display: string;
  min: number;
  max: number;
}) {
  const pct = Math.round(Math.min(1, Math.max(0, (value - min) / (max - min))) * 100);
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
        </span>
      </div>
      <div className="grn-meter relative mt-0.5 h-2">
        <div
          className="xp-fill absolute inset-y-0 start-0 bg-gradient-to-r from-sodium-500 to-sodium-400"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** How this car pulls, in one line, when its record has one (mods.ts). */
function PullLine({ car }: { car: { pulls?: string; pullsAr?: string } }) {
  if (!car.pulls) return null;
  return (
    <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xs leading-5">
      <span className="font-semibold text-gulf-300">{car.pulls}</span>
      {car.pullsAr && <span className="grn-ar shrink-0 text-white/74" lang="ar">{car.pullsAr}</span>}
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

  // Escape / Back: from the counter to the card it is about, then out.
  const back = useCallback(() => {
    const at = document.activeElement as HTMLElement | null;
    const card = at?.closest("[data-zone='counter']")
      ? document.querySelector<HTMLElement>("[data-part][aria-pressed='true']")
      : null;
    if (card) card.focus({ preventScroll: true });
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
  // A presses what has focus, B is Back, the shoulders change room. Polled only while the garage is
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
        lb: b(4),
        rb: b(5),
      };
      for (const k of Object.keys(now)) {
        if (now[k] && !prev[k]) {
          const el = document.activeElement as HTMLElement | null;
          if (k === "b") back();
          else if (k === "lb" || k === "rb") roomRef.current(k === "rb" ? 1 : -1);
          else if (k === "a") {
            if (el && el !== document.body) el.click();
          } else if (!el?.closest(".garage-backdrop")) {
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
  // Is there anything on the glass to cut? The darkness slider below is
  // free, and a free slider with no film behind it was the whole reason
  // tint never cost anybody anything.
  const filmOn = !!buildOf(garage, ramp).equipped.film;
  const specValues = specsOf(fx);

  const pick = (t: Tab) => {
    haptic(HAPTIC.tap, loadSettings().haptics);
    playSfx("ui-tap", 0.5);
    setSelling(null);
    setTab(t);
  };

  const TABS = ["showroom", "performance", "style"] as const;
  const roomRef = useRef<(d: number) => void>(() => {});
  useEffect(() => {
    roomRef.current = (d) => {
      const to = TABS[(TABS.indexOf(tab) + d + 3) % 3];
      pick(to);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-garage-tab='${to}']`)?.focus());
    };
  });
  const onTabKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const i = TABS.indexOf(tab);
    let next: Tab | null = null;
    if (e.key === "ArrowRight") next = TABS[(i + (rtl ? -1 : 1) + 3) % 3];
    else if (e.key === "ArrowLeft") next = TABS[(i + (rtl ? 1 : -1) + 3) % 3];
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      (
        document.querySelector<HTMLElement>("[data-part][aria-pressed='true']") ??
        document.querySelector<HTMLElement>("[data-garage-room] button")
      )?.focus();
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

  // CREW — the one thing here that is not bought. It costs nothing and it is
  // not per-car: found a crew and every machine you own carries its colours.
  const crewPanel = (
              <div className="pb-4">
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
  );

  // Window tint — the film is the purchase, on the shelf under this; how dark
  // it gets cut is free, because darkness is a continuum and a shop is not.
  // Saved with the car, because tint is bodywork.
  const tintPanel = (
              <div className="mb-4">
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
  );

  return (
    <div className="screen-in garage-backdrop absolute inset-0 z-20 flex flex-col">
      {/* Sticky header: identity, money, exit — never scrolls away */}
      <div className="safe-pad shrink-0 border-b border-white/15 bg-white/[0.07] !pb-2.5 !pt-[calc(var(--safe-t)+0.6rem)] backdrop-blur-xl">
        <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0 max-sm:flex-1">
            <div className="grn-label text-2xs tracking-[0.4em] text-gulf-400 [@media(max-height:540px)]:hidden">
              The Garage
            </div>
            <h2 className="grn-display truncate text-2xl italic leading-tight [@media(max-height:540px)]:hidden">
              <span className="grn-ar" lang="ar">الكراج</span>{" "}
              <span className="text-sodium-400">TUNING</span>
            </h2>
          </div>
        {/* Rooms */}
        <div className="order-3 flex w-full gap-1.5 sm:order-none sm:w-auto sm:max-w-[34rem] sm:flex-1" role="tablist" onKeyDown={onTabKey}>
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
              className={`grn-btn tap inline-flex flex-1 items-center justify-center px-2 py-2 text-xs tracking-[0.06em] ${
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

        {/* The car being driven, in the showroom only: the shop has its own counter for the numbers */}
        {tab === "showroom" && (
        <div className="mx-auto mt-2.5 w-full max-w-4xl [@media(max-height:540px)]:hidden">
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
                  display={FMT[sp.key](specValues[sp.key])}
                  min={sp.min}
                  max={sp.max}
                />
              ))}
            </div>
          </div>
        </div>
        )}

      </div>

      {/* Scrolling room content, and the detail panel over it */}
      <div data-garage-room className="relative flex min-h-0 flex-1">
      {tab === "showroom" ? (
      <div className="grn-scroll min-h-0 w-full flex-1 overflow-y-auto px-4 pb-[calc(var(--safe-b)+1.5rem)] pt-4 sm:px-6">
        <div className="mx-auto w-full max-w-4xl">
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
                          <PullLine car={c} />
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
        </div>
      </div>
      ) : (
        <ModShop
          key={tab}
          room={tab}
          garage={garage}
          ramp={ramp}
          onRamp={setRamp}
          onBuyPart={onBuyPart}
          onFitPart={onFitPart}
          tint={tintPanel}
          crew={crewPanel}
        />
      )}
      </div>
    </div>
  );
}
