import type { CSSProperties, RefObject } from "react";

/**
 * The race HUD's two drawn instruments: the nitrous bottle beside the rev
 * counter, and the race strip across the top.
 *
 * Both are refs all the way down, like the cluster: RaceClient writes to
 * them from the HUD feed sixty times a second and React never re-renders.
 */

/** The liquid's centreline inside the bottle, bottom to top. */
const LEVEL = "M 32 139 L 32 47";

/**
 * The nitrous bottle.
 *
 * It was an arc on the dial's flank, four units wide, in the same place
 * and the same shape as the fuel: a player reported not knowing the car
 * had nitrous. It is a bottle now, because a bottle is the thing you buy
 * and the thing that runs out. The level is still one stroke drawn by its
 * dash offset (pathLength 1), with the twelve-segment rule on the track
 * and not on the fill, so an emptying bottle gives up a segment at a time.
 */
export function NosBottle({
  trackRef,
  fillRef,
  wrapRef,
  readoutRef,
  keyHint,
}: {
  trackRef: RefObject<SVGGElement | null>;
  fillRef: RefObject<SVGPathElement | null>;
  wrapRef: RefObject<SVGGElement | null>;
  readoutRef: RefObject<SVGTextElement | null>;
  /** The key that fires it, or null on a touch screen, where it has a button. */
  keyHint: string | null;
}) {
  return (
    <div className="nos-bottle" role="group" aria-label="Nitrous">
      <svg viewBox="0 0 64 178" className="size-full overflow-visible">
        <defs>
          <linearGradient id="nos-shell" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#0a1c6e" />
            <stop offset="0.2" stopColor="#2f62ff" />
            <stop offset="0.36" stopColor="#7fa6ff" />
            <stop offset="0.52" stopColor="#1f49dc" />
            <stop offset="1" stopColor="#060f3d" />
          </linearGradient>
          <linearGradient id="nos-brass" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#7c5a1c" />
            <stop offset="0.38" stopColor="#ffe3a0" />
            <stop offset="1" stopColor="#6b4a12" />
          </linearGradient>
          <linearGradient id="nos-liquid" x1="0" y1="139" x2="0" y2="47" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#1d6bff" />
            <stop offset="0.6" stopColor="#38c9ff" />
            <stop offset="1" stopColor="#d8fbff" />
          </linearGradient>
          <clipPath id="nos-window">
            <rect x="21.5" y="45" width="21" height="96" rx="9" />
          </clipPath>
        </defs>
        <g ref={wrapRef} data-gauge="nos">
          <g ref={trackRef} className="nos-meter" data-state="charged" aria-hidden="true">
            {/* The jet, out of the valve while the bottle is open. */}
            <g className="nos-jet">
              <path d="M32 14C20 2 24 -12 32 -34C40 -12 44 2 32 14Z" fill="#2f8bff" />
              <path d="M32 13C25 3 28 -6 32 -20C36 -6 39 3 32 13Z" fill="#e8fdff" />
            </g>
            <ellipse className="nos-halo" cx="32" cy="92" rx="34" ry="66" fill="#38a8ff" />
            {/* Valve, neck, shell, foot. */}
            <rect x="18" y="9" width="28" height="6" rx="3" fill="url(#nos-brass)" />
            <rect x="28" y="12" width="8" height="12" fill="url(#nos-brass)" />
            <rect x="23.5" y="20" width="17" height="8" rx="1.6" fill="#c9ced6" />
            <path
              d="M24 27H40C52 30 57 38 57 50V136C57 146 51 152 41 152H23C13 152 7 146 7 136V50C7 38 12 30 24 27Z"
              fill="url(#nos-shell)"
              stroke="#040a24"
              strokeWidth="2"
            />
            <path d="M15 52C15 43 18 38 24 35" fill="none" stroke="#dbe6ff" strokeWidth="2.4" strokeLinecap="round" opacity="0.8" />
            {/* The sight glass. */}
            <rect x="20" y="43.5" width="24" height="99" rx="10.5" fill="#050a1c" stroke="#9db4e8" strokeWidth="1.4" />
            <g clipPath="url(#nos-window)">
              <path className="meter-track" d={LEVEL} fill="none" strokeWidth="21" strokeLinecap="butt" />
              <path
                ref={fillRef}
                className="nos-fill"
                d={LEVEL}
                pathLength={1}
                fill="none"
                strokeWidth="21"
                strokeLinecap="butt"
                strokeDasharray="1 1"
                strokeDashoffset="0"
              />
              <path
                className="meter-rule"
                d={LEVEL}
                pathLength={12}
                fill="none"
                strokeWidth="21"
                strokeLinecap="butt"
                strokeDasharray="0.09 0.91"
                strokeDashoffset="0.045"
              />
              <rect x="24" y="45" width="4.5" height="96" fill="#fff" opacity="0.2" />
            </g>
            <path className="nos-frost" d="M8 118q6 -7 11 0t12 -1t13 1t12 -2V136C56 146 50 151 41 151H23C14 151 8 146 8 136Z" fill="#e9fbff" />
          </g>
          <rect aria-hidden="true" x="3" y="156" width="58" height="19" rx="4" fill="rgba(5,7,10,0.86)" stroke="rgba(150,190,255,0.35)" />
          <text
            ref={readoutRef}
            data-gauge-readout="nos"
            className="gauge-readout nos-readout"
            x="32"
            y="170.4"
            textAnchor="middle"
            fontFamily="var(--font-display)"
            fontSize="14"
            fontWeight="700"
            style={{ fontVariantNumeric: "tabular-nums", fontFeatureSettings: '"tnum" 1' }}
          >
            100%
          </text>
        </g>
      </svg>
      <span className="nos-tag" aria-hidden="true">
        NOS{keyHint ? <kbd>{keyHint}</kbd> : null}
      </span>
    </div>
  );
}

/**
 * What the screen does while the bottle is open: cold light at the edges
 * and, on a desktop, streaks. `box` is the race letterbox: the light lies on
 * the edges of the picture, not on the black bars beside it. `zoom` is the
 * HUD root's own, which the box is not measured in.
 */
export function NosRush({
  rushRef,
  box,
  zoom,
}: {
  rushRef: RefObject<HTMLDivElement | null>;
  box: { w: number; h: number } | null;
  zoom: number;
}) {
  const style: CSSProperties | undefined = box
    ? { width: box.w / zoom, height: box.h / zoom, margin: "auto" }
    : undefined;
  return <div ref={rushRef} className="nos-rush" data-on="false" aria-hidden="true" style={style} />;
}

export interface NosRefs {
  wrap: RefObject<SVGGElement | null>;
  track: RefObject<SVGGElement | null>;
  fill: RefObject<SVGPathElement | null>;
  readout: RefObject<SVGTextElement | null>;
  rush: RefObject<HTMLDivElement | null>;
  /** The touch button, whichever layout is on screen. */
  button: RefObject<HTMLButtonElement | null>;
  /** True from the moment the bottle runs dry until it holds a real press again. */
  dry: { current: boolean };
}

/** Enough in the bottle, after it has run dry, to call it usable again. */
const NOS_BACK_AT = 0.06;

/** One frame of the bottle. Every write is made only when it changes something. */
export function paintNos(r: NosRefs, nos: { charge: number; firing: boolean; ready: boolean } | null): void {
  const set = (el: HTMLElement | SVGElement | null, k: string, v: string) => {
    if (el && el.dataset[k] !== v) el.dataset[k] = v;
  };
  if (r.wrap.current) {
    const d = nos ? "" : "none";
    if (r.wrap.current.style.display !== d) r.wrap.current.style.display = d;
  }
  // Held at the bottom, the engine fires a frame, refills a frame and fires
  // again. Drawn raw, the whole screen strobed. Dry stays dry until the
  // bottle holds enough to be worth pressing for.
  if (nos) {
    if (!nos.ready) r.dry.current = true;
    else if (nos.charge > NOS_BACK_AT) r.dry.current = false;
  }
  const firing = !!nos?.firing && !r.dry.current;
  set(r.rush.current, "on", String(firing));
  const pct = nos ? Math.round(Math.min(1, Math.max(0, nos.charge)) * 100) : 0;
  const b = r.button.current;
  if (b) {
    if (b.style.getPropertyValue("--nos") !== `${pct}%`) b.style.setProperty("--nos", `${pct}%`);
    set(b, "fitted", String(nos !== null));
  }
  if (!nos) return;
  if (r.fill.current) r.fill.current.style.strokeDashoffset = (1 - Math.min(1, Math.max(0, nos.charge))).toFixed(4);
  set(r.track.current, "state", firing ? "firing" : r.dry.current ? "spent" : "charged");
  // Sub-1% is not "0%" while the bottle can still fire, and it is not "1%"
  // once it cannot: the readout has to agree with the button.
  const label = r.dry.current ? "EMPTY" : `${Math.max(1, pct)}%`;
  if (r.readout.current && r.readout.current.textContent !== label) r.readout.current.textContent = label;
}

export interface RaceStripRefs {
  root: RefObject<HTMLDivElement | null>;
  place: RefObject<HTMLDivElement | null>;
  you: RefObject<HTMLDivElement | null>;
  them: RefObject<HTMLDivElement | null>;
  nameAr: RefObject<HTMLSpanElement | null>;
  nameEn: RefObject<HTMLSpanElement | null>;
  gap: RefObject<HTMLDivElement | null>;
  left: RefObject<HTMLDivElement | null>;
  youDot: RefObject<HTMLElement | null>;
  themDot: RefObject<HTMLElement | null>;
  rail: RefObject<HTMLDivElement | null>;
}

export interface StripState {
  mode: "race" | "duel";
  you: number;
  them: number;
  nameAr: string;
  nameEn: string;
  /** Metres the PLAYER is in front; negative when behind, null while the rival is not placed. */
  ahead: number | null;
  /** Share of the race done, 0..1, and its length. A duel has neither. */
  done: number;
  lenM: number;
  leftKm: number | null;
}

/** Inside this the cars overlap and neither side is losing SP (engine and hub both drain past 4 m). */
const LEVEL_M = 4;

/** One frame of the strip, or null to put it away. */
export function paintStrip(r: RaceStripRefs, s: StripState | null, far: (m: number) => string): void {
  const root = r.root.current;
  if (!root) return;
  const text = (el: HTMLElement | null, t: string) => {
    if (el && el.textContent !== t) el.textContent = t;
  };
  const set = (el: HTMLElement | null, k: string, v: string) => {
    if (el && el.dataset[k] !== v) el.dataset[k] = v;
  };
  const was = root.dataset.on === "true";
  set(root, "on", String(s !== null));
  set(r.you.current, "low", String(!!s && s.you < 25));
  set(r.them.current, "low", String(!!s && s.them < 25));
  if (!s) return;
  set(root, "mode", s.mode);
  if (r.you.current) r.you.current.style.width = `${s.you}%`;
  if (r.them.current) r.them.current.style.width = `${s.them}%`;
  text(r.nameAr.current, s.nameAr);
  text(r.nameEn.current, s.nameEn);

  // The place keeps its last answer while the cars overlap: read off the
  // bare sign it swapped 1st and 2nd on every crossing of zero.
  const a = s.ahead ?? 0;
  const held = was && root.dataset.lead === "them" ? "them" : "you";
  const lead = a > LEVEL_M ? "you" : a < -LEVEL_M ? "them" : held;
  set(root, "lead", lead);
  const p = r.place.current;
  if (p) {
    text(p.children[0] as HTMLElement, lead === "you" ? "1" : "2");
    text(p.children[1] as HTMLElement, lead === "you" ? "ST" : "ND");
  }
  // Whole metres while they matter; the road's own rounding past a hundred.
  const m = Math.round(Math.abs(a));
  const level = Math.abs(a) <= LEVEL_M;
  set(r.gap.current, "level", String(level));
  text(r.gap.current, s.ahead === null ? "" : level ? "SIDE BY SIDE" : `${m < 100 ? `${m} m` : far(m)} ${a > 0 ? "ahead" : "behind"}`);

  const at = (v: number) => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(1)}%`;
  const rail = r.rail.current;
  if (rail && rail.style.getPropertyValue("--done") !== at(s.done)) rail.style.setProperty("--done", at(s.done));
  if (r.youDot.current) r.youDot.current.style.left = at(s.done);
  if (r.themDot.current) r.themDot.current.style.left = at(s.done - a / Math.max(1, s.lenM));

  // Whole metres under a kilometre, one decimal above: "300 m" is a number
  // you can act on and "0.3 km" is not. The last half is what decides it.
  const left = s.leftKm;
  text(r.left.current, left === null ? "DUEL" : left < 1 ? `${Math.round(left * 1000)} m left` : `${left.toFixed(1)} km left`);
  set(r.left.current, "last", String(left !== null && left < 0.5));
}

/**
 * The race strip.
 *
 * Two bars, a name and a distance stacked down the screen answered "who
 * has more SP" and left the three things a racer asks (am I first, by how
 * much, how far to go) in small type or nowhere. Place in the middle, where
 * the eye already is; both SP bars draining toward it; and the road as a
 * rail with both cars on it, so the gap is a distance you can see.
 */
export function RaceStrip({ r }: { r: RaceStripRefs }) {
  return (
    <div ref={r.root} className="race-strip" data-on="false" data-lead="you" data-mode="race">
      <div className="race-strip__bars">
        <div className="race-strip__side">
          <span className="race-strip__who">
            YOU <span className="grn-ar" lang="ar">أنت</span>
          </span>
          <div className="race-strip__bar race-strip__bar--you">
            <div ref={r.you} />
            <span className="race-strip__sp">SP</span>
          </div>
        </div>
        <div ref={r.place} className="race-strip__place">
          <b>1</b>
          <i>ST</i>
        </div>
        <div className="race-strip__side race-strip__side--them">
          <span className="race-strip__who rival-ink">
            <span ref={r.nameAr} className="grn-ar" lang="ar" /> <span ref={r.nameEn} dir="auto" />
          </span>
          <div className="race-strip__bar race-strip__bar--them">
            <div ref={r.them} className="rival-bar" />
            <span className="race-strip__sp">SP</span>
          </div>
        </div>
      </div>
      <div className="race-strip__road">
        <div ref={r.gap} className="race-strip__gap" />
        <div ref={r.rail} className="race-strip__rail">
          <i ref={r.themDot} className="race-strip__dot race-strip__dot--them" />
          <i ref={r.youDot} className="race-strip__dot race-strip__dot--you" />
          <span className="race-strip__flag" />
        </div>
        <div ref={r.left} className="race-strip__left" />
      </div>
    </div>
  );
}

/** Rivals beaten, as a mark each: eight of them is a row you can count at a glance. */
export function paintPips(el: HTMLElement, done: number, total: number): void {
  const key = `${done}/${total}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.setAttribute("aria-label", `Rivals beaten: ${done} of ${total}`);
  el.replaceChildren(
    ...Array.from({ length: total }, (_, i) => {
      const mark = document.createElement("i");
      if (i < done) mark.className = "on";
      return mark;
    }),
    `${done} / ${total}`
  );
}
