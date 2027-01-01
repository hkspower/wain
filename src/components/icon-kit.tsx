import type { SVGProps } from "react";

/** What every icon is drawn with (icons.tsx says why these numbers). */
export type IconProps = SVGProps<SVGSVGElement> & { className?: string };

export function base(props: IconProps) {
  const { className = "size-5", ...rest } = props;
  return {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
    ...rest,
  };
}

/** A dot. Zero-length path plus a round cap, so it matches the stroke weight
 *  everywhere instead of being sized independently. */
export const dot = (x: number, y: number) => `M${x} ${y}h.01`;

/* The second half of the set (22 December) is one path each, through this one
   component: the same picture as separate shapes, in less code. The PURE marks
   on its calls let the bundler drop the icons no page uses yet. `solid` fills it,
   for the few marks that are read by their fill (icons.tsx says which). */
export const line = (d: string, solid?: "solid") =>
  function LineIcon(props: IconProps) {
    return (
      <svg {...base(props)}>
        <path fill={solid && "currentColor"} d={d} />
      </svg>
    );
  };

/**
 * The two colours a drawing may have beside its line, and what lies on them: always
 * black, because the fill under it does not change with the chip and white on the
 * sun is 1.5:1. icons-category.tsx has the rule in full.
 *
 * Styles and not `fill-sun-300`, as in PlaceIcon: the phone app and the Figma sheet
 * take these out of a page that has no stylesheet.
 */
export const SUN = { fill: "var(--art-sun, var(--color-sun-300))" };
/** The second fill. The site makes it a lighter red than its water, so the black line shows
 *  on it (cards-and-icons.css); the app and the Figma sheet keep the sea. */
export const SEA = { fill: "var(--art-mark, var(--color-sea-400))" };
export const INK = { stroke: "var(--color-ink-900)" };

/** The handset, and the two arcs of a call: drawn in outline (icons.tsx), solid on
 *  the tab bar (icons-tabs.tsx) and with other things in its corner (icons-rare). */
export const HANDSET =
  "M5 4h4l1.8 4.2-2.2 1.9a12.5 12.5 0 0 0 5.3 5.3l1.9-2.2L20 15v4a1.5 1.5 0 0 1-1.6 1.5C10.4 20 4 13.6 3.5 5.6A1.5 1.5 0 0 1 5 4Z";
export const WAVES = "M13.5 7a3.5 3.5 0 0 1 3.5 3.5M13.5 3.5a7 7 0 0 1 7 7";
