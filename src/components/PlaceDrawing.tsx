import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import CategoryIcon from "@/components/CategoryIcon";
import { Art } from "@/components/PlaceIcon";

/**
 * The place's own drawing at the top of its page, standing on a line that runs
 * the width of the header (the owner's pick, 22 December).
 *
 * It is the drawing its card shows. The page used to draw something else:
 * thirteen places had a scene of their own and the other thirty-nine borrowed
 * one per category, so برج التحرير, برج الحمرا and قصر السيف all opened under
 * أبراج الكويت. The borrowed scenes were 160 units tall in a band that shows
 * 111, too, so towers lost their heads and stood on nothing. `audit:hero`
 * passed all along: it sampled two places, both with a scene of their own.
 *
 * The line is the drawing's own ground or sea, carried past its edges at the
 * same height, weight and wave, so there is no join to line up. A drawing with
 * neither (a diamond, a dishdasha) stands on the ground.
 *
 * A server component: none of this is shipped as JavaScript.
 */

/** How far past each edge the line is drawn, in the drawing's own 48 units.
 *  The widest the header gets is 225 of them. A multiple of 16, one wave. */
const REACH = 240;

type Line = ReactElement<{ d: string; opacity?: number }>;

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

export default function PlaceDrawing({ slug, icon }: { slug: string; icon: string }) {
  const art = Art({ slug });
  // A place added after its drawing: what kind of place it is, as on its card.
  if (!art) return <CategoryIcon name={icon} className="size-full p-[17%]" />;

  const parts = Children.toArray((art as ReactElement<{ children: ReactNode }>).props.children);
  const line = parts.find(isLine);
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      // --w2 is the drawing's detail weight, as PlaceIcon sets it; both come
      // down on a computer, where the drawing is half as big again.
      className="size-full overflow-visible [--w2:1.3] [stroke-width:1.42] sm:[--w2:1.15] sm:[stroke-width:1.25]"
      aria-hidden="true"
      focusable="false"
      data-drawing={slug}
    >
      <path d={across(line)} opacity={line?.props.opacity ?? 0.45} data-ground-line="" />
      {parts.filter((n) => n !== line)}
    </svg>
  );
}
