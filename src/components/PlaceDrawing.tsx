import { Children, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from "react";
import CategoryIcon from "@/components/CategoryIcon";
import { Art, IN_COLOUR, Sun } from "@/components/PlaceIcon";

/**
 * The place's own drawing at the top of its page: in front of the sun, standing
 * on a line that runs the width of the header, with the sea under it (the
 * owner's pick, 23 December, after the home page's own picture). Its card is
 * the same in small (1 January).
 *
 * The page used to draw something else: thirteen places had a scene of their
 * own and the other thirty-nine borrowed one per category, so برج التحرير,
 * برج الحمرا and قصر السيف all opened under أبراج الكويت. `audit:hero` holds
 * all 52 to their own.
 *
 * The line is the drawing's own ground, carried past its edges at the same
 * height and weight, so there is no join to line up. A drawing that stands in
 * water has its lowest wave there instead, and the sea begins at that wave.
 *
 * A server component on a place's page; the one-page app draws the same thing
 * in the browser, where PlaceIcon already is.
 */

/** How far past each edge the line is drawn, in the drawing's own 48 units.
 *  The widest the header gets is 225 of them, and a card 232 («أماكن ثانية» on
 *  a computer, with letters at 200%). A multiple of 16, one wave. */
const REACH = 240;
/** And how far down the sea goes: past the end of the tallest header. */
const DEEP = 400;

/**
 * How far down a drawing comes to stand in the sea. As an icon these have a line
 * or two of water under them and air between; here the sea itself is under
 * them, and they floated over it. Their upper wave goes too, for the same
 * reason. A wall, a dome and a hull go below the lowest of the wave, which the
 * sea covers; an island's shore and a cup rest on the top of it.
 */
const LOWER: Record<string, number> = {
  "souq-sharq": 10.5,
  "marina-beach": 4,
  "messilah-beach": 7,
  "marina-crescent": 14.5,
  "sabah-al-ahmad-sea-city": 6,
  "failaka-island": 8,
  "green-island": 10,
  "gulf-road-cafes": 3,
  khiran: 7,
};
const isWave = (n: ReactNode) => isValidElement<{ d?: string }>(n) && /^M\d+ [\d.]+c4 0 4 /.test(n.props.d ?? "");

type Line = ReactElement<{ d: string }>;

/** «M6 40h36» (GROUND), or the lowest wave of a drawing that stands in water. */
const isLine = (n: ReactNode): n is Line =>
  isValidElement<{ d?: string }>(n) &&
  n.type === "path" &&
  /^M[4-6] (39|4[01])(h(36|40)$|c4 0 4 )/.test(n.props.d ?? "");

function across(line: Line | undefined): string {
  const wave = /^M(\d+) (\d+)c4 0 4 ([\d.]+) 8 /.exec(line?.props.d ?? "");
  if (!wave) return `M${-REACH} 40h${2 * REACH + 48}`;
  const [, x, y, a] = wave;
  return `M${Number(x) - REACH} ${y}c4 0 4 ${a} 8 ${a}s4-${a} 8-${a}${` 4 ${a} 8 ${a} 4-${a} 8-${a}`.repeat((2 * REACH) / 16 + 2)}`;
}

export default function PlaceDrawing({ slug, icon, card = false }: { slug: string; icon: string; card?: boolean }) {
  const art = Art({ slug });
  // A place added after its drawing: what kind of place it is.
  if (!art) return <CategoryIcon name={icon} className="size-full p-[17%]" />;

  const parts = Children.toArray((art as ReactElement<{ children: ReactNode }>).props.children);
  const line = parts.find(isLine);
  const d = across(line);
  const down = LOWER[slug];
  // Over the drawing where it stands in water: painted under it, a flat foot
  // left sand showing in the hollows of the wave.
  const wet = d.includes("c");
  const sea = (
    <>
      <path d={`${d}V${DEEP}H${-REACH}Z`} data-sea="" style={{ fill: "var(--sea)", stroke: "none" }} />
      <path d={d} data-ground-line="" />
    </>
  );
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={IN_COLOUR as CSSProperties}
      // --w2 is the drawing's detail weight, as PlaceIcon sets it; both come
      // down on a computer, where the drawing is half as big again, and go up
      // on a card, where it is 56px.
      className={`size-full overflow-visible ${card ? "[--w2:1.85] [stroke-width:2]" : "[--w2:1.5] [stroke-width:1.65] sm:[--w2:1.25] sm:[stroke-width:1.4]"}`}
      aria-hidden="true"
      focusable="false"
      data-drawing={slug}
      data-colour=""
    >
      <Sun cy={21} r={17.5} />
      {!wet && sea}
      <g transform={down ? `translate(0 ${down})` : undefined}>
        {parts.filter((n) => n !== line && !(down && isWave(n)))}
      </g>
      {wet && sea}
    </svg>
  );
}
