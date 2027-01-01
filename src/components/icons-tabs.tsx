/**
 * The tab you are on, solid. AppTabBar draws these and nothing else does.
 *
 * The bar said «this one» with a sun behind a line drawing and black for grey,
 * which is one difference and a faint one: held at arm's length all four tabs
 * looked alike. The one you are on is filled now, and the rest are outlines.
 *
 * Each is its outline twin's own shape (icons.tsx), filled, so nothing moves when
 * one turns into the other. What was drawn inside it is cut out in the colour of
 * the sun it stands on, and that is why these are for the tab bar alone: on any
 * other ground the cut would be a yellow line. It stays inside the shape: the pill
 * takes 200ms to turn yellow, and a door and two folds painted past the edge hung
 * out of it until it had.
 */
import { HANDSET, WAVES, base, dot, type IconProps } from "@/components/icon-kit";

/** `shape` is filled, `cut` is taken out of it (`width` units wide), and `lines`
 *  stay lines: a handle, a sound. */
const solid = (shape: string, cut?: string, width?: number, lines?: string) =>
  function SolidIcon(props: IconProps) {
    return (
      <svg {...base(props)}>
        {lines && <path d={lines} />}
        <path fill="currentColor" d={shape} />
        {cut && <path strokeWidth={width} style={{ stroke: "var(--art-cut, var(--color-sun-300))" }} d={cut} />}
      </svg>
    );
  };

/** The door is left out of the shape: it is open at the foot, and a cut there would
 *  run past the edge. */
export const IconHomeSolid = /* @__PURE__ */ solid(
  "M3.7 10.3 12 3.5l8.3 6.8v8.2a2 2 0 0 1-2 2h-3.1v-4.3a3.2 3.2 0 0 0-6.4 0v4.3H5.7a2 2 0 0 1-2-2Z"
);

/** Two folds that stop inside the paper. Cut from edge to edge they left three books
 *  on a shelf, and short and thick they are a pause. */
export const IconMapSolid = /* @__PURE__ */ solid(
  "M9 4 4.4 5.8a1 1 0 0 0-.65.94V19.3a.7.7 0 0 0 .96.65L9 18.3l6 1.9 4.6-1.8a1 1 0 0 0 .65-.94V5.4a.7.7 0 0 0-.96-.65L15 6.4 9 4Z",
  "M9 6v10.4M15 8.4v9.8",
  1.4
);

export const IconCallSolid = /* @__PURE__ */ solid(HANDSET, undefined, undefined, WAVES);

export const IconChatSolid = /* @__PURE__ */ solid(
  "M6 4.2h12a2.5 2.5 0 0 1 2.5 2.5v6.9a2.5 2.5 0 0 1-2.5 2.5h-5.6l-4.6 3.8v-3.8H6a2.5 2.5 0 0 1-2.5-2.5V6.7A2.5 2.5 0 0 1 6 4.2Z",
  `${dot(8.2, 10.1)}${dot(12, 10.1)}${dot(15.8, 10.1)}`,
  2.4
);

/** The handle in front hangs down over the bag. */
export const IconBagSolid = /* @__PURE__ */ solid("M5.8 8.5h12.4l.9 10.2a2 2 0 0 1-2 2.3H6.9a2 2 0 0 1-2-2.3Z", "M9 11.5a3 3 0 0 0 6 0", 2, "M9 8.5v-2a3 3 0 0 1 6 0v2");

export const IconClockSolid = /* @__PURE__ */ solid("M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0Z", "M12 7.5V12l3 2");
