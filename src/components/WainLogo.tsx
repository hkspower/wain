/**
 * The Wain logo: the word «وين», whose و is a map pin. The owner's own, handed
 * over on 22 December as a full set; the masters are in brand-source/logo/ and
 * the two shapes below are theirs, letter for letter. Nothing fetches those
 * files: this component IS the logo a page draws.
 *
 * The site draws the red one (1 January, «use red logo»): `tile`, white on his
 * red, as on his share picture and the app icon, with a pin's eye of red on
 * every side, the space he asks to keep clear. The other tones are for a ground
 * that is already a colour: his red on light, his lighter red on dark (#d01227
 * sinks into black), and all white on the red itself or on a picture. His rules:
 * never under 56px wide. Below that size it is the pin alone (WainPin).
 */
const LETTERS =
  "M532 -232L612 -232A12 12 0 0 1 624 -220L624 -104A104 104 0 0 1 520 0L390.15 0A26 26 0 0 0 364.63 21.05A184 184 0 0 1 184 170A184 184 0 0 1 0 -14L0 -128A12 12 0 0 1 12 -140L92 -140A12 12 0 0 1 104 -128L104 -14A80 80 0 0 0 184 66A80 80 0 0 0 264 -14L264 -18A86 86 0 0 1 350 -104L494 -104A26 26 0 0 0 520 -130L520 -220A12 12 0 0 1 532 -232ZM128 -208A56 56 0 1 1 240 -208A56 56 0 1 1 128 -208ZM388 94A49 49 0 1 1 486 94A49 49 0 1 1 388 94ZM502 94A49 49 0 1 1 600 94A49 49 0 1 1 502 94Z";
const PIN =
  "M303.63 141.4C310.89 245.29 211.31 355.66 53.6 441.95A12 12 0 0 1 36.35 427.95C60.35 348.72 60.5 279.42 35.56 249.7A152 152 0 1 1 303.63 141.4ZM95 152A57 57 0 1 0 209 152A57 57 0 1 0 95 152Z";
const INK = { light: "#14120f", dark: "#ffffff", white: "#ffffff" } as const;
const RED = { light: "#d01227", dark: "#e8192f", white: "#ffffff" } as const;
type Tone = keyof typeof RED;
/** The width of the pin's eye (PIN's circle of radius 57), in its units. */
const EYE = 114;

export default function WainLogo({ className = "h-11 w-auto", tone = "tile" }: { className?: string; tone?: Tone | "tile" }) {
  const pad = tone === "tile" ? EYE : 0;
  const on = tone === "tile" ? "white" : tone;
  const [x, y, w, h] = [-pad, -270 - pad, 974 + 2 * pad, 443.4 + 2 * pad];
  return (
    <svg viewBox={`${x} ${y} ${w} ${h}`} className={className} aria-hidden="true" focusable="false">
      {tone === "tile" && <rect x={x} y={y} width={w} height={h} rx={170} fill={RED.light} />}
      <path d={LETTERS} fill={INK[on]} />
      <path d={PIN} transform="translate(670 -270)" fill={RED[on]} fillRule="evenodd" />
    </svg>
  );
}

/** The pin alone, for a space too small for the word. */
export function WainPin({ className = "h-8 w-auto", tone = "light" }: { className?: string; tone?: Tone }) {
  return (
    <svg viewBox="0 0 304 443.4" className={className} aria-hidden="true" focusable="false">
      <path d={PIN} fill={RED[tone]} fillRule="evenodd" />
    </svg>
  );
}
