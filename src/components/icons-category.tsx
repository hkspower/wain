/**
 * The kinds of place, in two colours: what CategoryIcon draws, and nothing else
 * does.
 *
 * The owner asked for better icons four times. What he liked was the drawings on
 * the cards (PlaceIcon): a black line, the sun, one part in the sea's blue. The
 * signs over them were thin and colourless and could have been any site's, so
 * these speak the drawings' language on the interface's own grid (icon-kit).
 *
 * ## Which part takes which colour
 *
 * The outline is `currentColor`, because the same picture stands on a white chip
 * and, once chosen, on a red one, where it turns white. The fills are the sun's
 * and the second's, and no other colour. Here they are named; the site paints
 * them pink and a lighter red (cards-and-icons.css), the app the sun and the sea.
 * A mark that lies on a fill (the seeds, a face) is always black, and lies on it
 * whole: a black mark that crosses the line cuts it in two on a dark chip.
 *
 * The chip's words may be grey; the line is not. Give these `text-ink-900` until
 * the chip is chosen, as the drawings on the cards are black.
 *
 * What is true of a place (its price, inside or outside) is drawn by the same rule
 * and stands in the same row, at the end of icons-rare.tsx.
 *
 * A file of its own because icons.tsx is downloaded whole by every page, and most
 * pages have no category on them.
 */
import { INK, SEA, SUN, base, dot, type IconProps } from "@/components/icon-kit";

/** The water's edge, a line of the sea's own blue. */
const Water = () => (
  <path
    d="M3.4 20.5c1.45 0 1.45-1.4 2.87-1.4s1.45 1.4 2.87 1.4 1.45-1.4 2.87-1.4 1.45 1.4 2.87 1.4 1.45-1.4 2.87-1.4 1.45 1.4 2.87 1.4"
    style={{ stroke: "var(--art-sea, var(--color-sea-400))" }}
  />
);

/** «الكل»: four tiles, and one of them is the sun. */
export function IconGrid(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="17" cy="7" r="3.5" style={SUN} />
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" style={SEA} />
    </svg>
  );
}

/**
 * أبراج الكويت: two spheres on the tall one, one on the second, and the third is a
 * needle with none. Everybody here counts them. The sun is a disc behind them, as on
 * their card; it was a ball beside them, the size of a sphere, and it was counted as
 * a fourth. It stays off the tall one and the needle, whose lines are white on the
 * black chip and lost on yellow. And each spire runs on above its spheres: with the
 * ball at the very top it was a lollipop.
 */
export function IconTower(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="15.2" cy="7.6" r="5.8" style={SUN} stroke="none" />
      <path d="M8.8 1.9v16.6M17.8 8.2v10.3M3 11.4v7.1" />
      <circle cx="8.8" cy="6.2" r="1.9" style={SEA} />
      <circle cx="8.8" cy="12.3" r="3.4" style={SEA} />
      <circle cx="17.8" cy="13.9" r="2.7" style={SEA} />
      <Water />
    </svg>
  );
}

/** A fork and a knife. The tines are 2 units apart, or at 16px it is a spoon, and
 *  they run down into the bowl: with a line across them it was a three-pin plug. The
 *  fork is the blue one, because yellow between white tines is gone on the black
 *  chip; the blade's edge is straight, or it is a sail. */
export function IconCutlery(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.4 6.4v3.4a4.1 4.1 0 0 0 8.2 0V6.4Z" style={SEA} stroke="none" />
      <path d="M3.4 2.8v7a4.1 4.1 0 0 0 8.2 0v-7M7.5 2.8v18.4M20.6 14.2v7" />
      <path d="M20.6 2.8a4.9 4.9 0 0 0-4.9 4.9v4.7a1.8 1.8 0 0 0 1.8 1.8h3.1Z" style={SUN} />
    </svg>
  );
}

/** The filling is a bar of blue with no line round it. Boxed in black, it made the
 *  whole half as heavy again as the fork beside it. */
export function IconBurger(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 10c0-3.8 3.4-6.3 8-6.3s8 2.5 8 6.3a.6.6 0 0 1-.6.6H4.6A.6.6 0 0 1 4 10ZM4 16.4h16v.8a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 17.2Z" style={SUN} />
      <path d={`${dot(8.6, 7.7)}${dot(12, 6.5)}${dot(15.4, 7.7)}`} style={INK} />
      <path d="M3.6 12.2h16.8a1.3 1.3 0 0 1 0 2.6H3.6a1.3 1.3 0 0 1 0-2.6Z" style={SEA} stroke="none" />
    </svg>
  );
}

/**
 * دلة: the coffee pot of the house. The spout is a beak that leaves the neck and
 * turns up, the body has a waist, and the lid comes to a point. The one before it
 * was a straight-sided jug with a line for a spout. The beak stays under the lid's
 * shoulder: any higher, and at 20px the pot is a bird. It is all line, because what
 * yellow there was room for in it was a smudge on white and gone on black.
 */
export function IconDallah(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path fill="currentColor" d="M9 13.2C6 12.8 4 11 3.3 7.4c1.7 1.7 3.6 2.6 5.9 2.9Z" />
      <path d="M7.9 9.3h8.6l-1.6 3.5c0 2.3 2.6 3.1 2.6 6.2a1.8 1.8 0 0 1-1.8 1.8h-7A1.8 1.8 0 0 1 6.9 19c0-3.1 2.6-3.9 2.6-6.2Z" style={SUN} />
      <path d="M7.9 9.3C7.3 4.9 11.4 5.5 12.2 1.9c.8 3.6 4.9 3 4.3 7.4Z" style={SEA} />
      <path d="M15.6 10.8c2.9-.6 5 .7 5 3.2 0 1.9-1.3 3.2-3.3 3.7" />
    </svg>
  );
}

/** A palm on its own bit of sand, the sun behind it and the sea in front. The sand
 *  has no line round it: with one it was a black lens with a slit of yellow in it. */
export function IconPalm(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="17.4" cy="6.6" r="4" style={SUN} stroke="none" />
      <path d="M3.6 18c1.2-2.6 4.4-4.1 8.2-4.1s7 1.5 8.2 4.1Z" style={SUN} stroke="none" />
      <path d="M10 7.5C8 4.8 5.1 4.5 3.1 6.4M10 7.5c2-2.7 4.9-3 6.9-1.1M10 7.5C9.4 4.6 7.3 2.9 5 2.9M10 7.5c.6-2.9 2.7-4.6 5-4.6M10 7.5c-2.3-.2-4.1 1-4.7 3.2M10 7.5c2.3-.2 4.1 1 4.7 3.2M10 7.7c1 2.3 1.5 4.2 1.5 6.8" />
      <Water />
    </svg>
  );
}

/** Two bags, because it is a day of shopping and not one thing. The blue one is in
 *  front: the masks stand beside these in the row, yellow in front of blue, and the
 *  two pairs were the most alike of the nine. */
export function IconBags(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12.5 6.3h7.3l.9 9.2a1.6 1.6 0 0 1-1.6 1.8H12" style={SUN} />
      <path d="M13.9 6.3v-1a2.3 2.3 0 0 1 4.6 0v1" />
      <path d="M3.8 9.9h10l.9 8.5a2.1 2.1 0 0 1-2.1 2.4H5a2.1 2.1 0 0 1-2.1-2.4Z" style={SEA} />
      <path d="M6.2 9.9V8.4a2.6 2.6 0 0 1 5.2 0v1.5" />
    </svg>
  );
}

/** Comedy in front, tragedy behind. The mouths are what tell them apart, so they
 *  are shapes and not lines: a line that short is flat at 16px. */
export function IconMasks(props: IconProps) {
  const mouth = { fill: INK.stroke, stroke: "none" };
  return (
    <svg {...base(props)}>
      <path d="M12.2 3.3h6.7a1.8 1.8 0 0 1 1.8 1.8v4.4a5.15 5.15 0 0 1-10.3 0V5.1a1.8 1.8 0 0 1 1.8-1.8Z" style={SEA} />
      <path d={`${dot(14.8, 6.8)}${dot(18.1, 6.8)}`} style={INK} />
      <path d="M15.1 11.8a2 2 0 0 1 3.8 0Z" style={mouth} />
      <path d="M5.1 8.7h7a1.8 1.8 0 0 1 1.8 1.8v4.9a5.3 5.3 0 0 1-10.6 0v-4.9a1.8 1.8 0 0 1 1.8-1.8Z" style={SUN} />
      <path d={`${dot(6.6, 12.3)}${dot(10.6, 12.3)}`} style={INK} />
      <path d="M6.2 15.2h4.8a2.4 2.4 0 0 1-4.8 0Z" style={mouth} />
    </svg>
  );
}

/**
 * A parent and a child. It was a Ferris wheel: with its cars in two colours that is
 * a ring of beads on legs at 20px, and it says «theme park» where the word beside it
 * says «عائلة». There was a sun over the child as well, and a yellow ball over a
 * child is a ball, or a third head: the yellow is the child.
 */
export function IconFamily(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.9 6.6a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0ZM14.1 10.2a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z" />
      <path d="M4.4 20.5A1.4 1.4 0 0 1 3 19.1V18a5.1 5.1 0 0 1 10.2 0v2.5Z" style={SEA} />
      <path d="M12.4 20.5v-1.2a4.3 4.3 0 0 1 8.6 0v.3a.9.9 0 0 1-.9.9Z" style={SUN} />
    </svg>
  );
}
