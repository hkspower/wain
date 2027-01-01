import { PIN_HEAD, pinTip } from "@/lib/map-marks";

/**
 * The pin in the logo, for marking a spot on a map: the و of «وين», in the
 * logo's red. Its own file so the map a shop owner taps can draw it without the
 * 52 drawings MapPin carries.
 */

/** In the logo's own units (WainLogo.tsx, without the eye): a head 152 round
 *  (152,152), and a tail that ends at PIN_TIP (map-marks.ts). */
const SHAPE =
  "M303.63 141.4C310.89 245.29 211.31 355.66 53.6 441.95A12 12 0 0 1 36.35 427.95C60.35 348.72 60.5 279.42 35.56 249.7A152 152 0 1 1 303.63 141.4Z";

/**
 * `eye`: the logo's white eye, for a spot with no drawing to put there.
 *
 * It takes a tap only inside a pin that is a link, which says so (`--pin-hit`,
 * MapPin), and then only on the painted shape. A browser hit-tests an `svg` over
 * its whole box, and this one's is half empty: beside the tail it covered a
 * neighbour's middle, so on «قهوة» a tap on سوق الصفافير picked the coffee house
 * above it. Everywhere else the map underneath reads the finger: taking it always,
 * the shape left every pin of the big map deaf.
 */
export default function LogoPin({ size, eye = false }: { size: number; eye?: boolean }) {
  const k = size / PIN_HEAD;
  return (
    <svg
      viewBox="-14 -14 332 471"
      aria-hidden="true"
      focusable="false"
      data-pin=""
      className="pointer-events-none absolute"
      style={{ left: -14 * k, top: -14 * k, width: 332 * k, height: 471 * k }}
    >
      <path d={SHAPE} strokeWidth={22} strokeLinejoin="round" className="[pointer-events:var(--pin-hit,none)] fill-coral-600 stroke-white" style={{ paintOrder: "stroke" }} />
      {eye && <circle cx={152} cy={152} r={57} className="fill-white" />}
    </svg>
  );
}

/** Across: about the pin's own width, and wider than the head where the ring
 *  goes round the head. */
const ringSize = (size: number, approx = false) => (approx ? size + 12 : Math.round(size * 0.75));

/**
 * What a chosen pin stands on: sun, the site's colour for what is chosen, with
 * the thin black line a chosen result has. The line is what shows on a light
 * street map and on its own yellow roads.
 *
 * Round the POINT, because the point is what a pin names. A place whose
 * coordinate is only the right area has no point to stand on, so its ring goes
 * round the head. It sits behind the pin and never takes a tap.
 */
export function PinRing({ size, approx = false, pulse = false }: { size: number; approx?: boolean; pulse?: boolean }) {
  const at = approx ? { x: size / 2, y: size / 2 } : pinTip(size);
  const d = ringSize(size, approx);
  const box = { left: at.x - d / 2, top: at.y - d / 2, width: d, height: d };
  return (
    <>
      {/* The pulse finds the pin on a busy map; the ring is what stays. */}
      {pulse && (
        <span
          aria-hidden="true"
          style={box}
          className="pointer-events-none absolute animate-ping rounded-full bg-coral-200 motion-reduce:hidden"
        />
      )}
      <span
        aria-hidden="true"
        data-pin-ring=""
        style={box}
        className="pointer-events-none absolute rounded-full border-4 border-coral-600 ring-1 ring-ink-900"
      />
    </>
  );
}
