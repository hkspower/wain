import { preload } from "react-dom";

/*
 * The drawing's units are 2.5 cm of road, with the badge's centre at 0,0. The frame
 * is 640 x 694 of them and is fitted inside the hero whole, so on a phone it is the
 * width that fits and on a desktop the height; everything that should reach the
 * hero's edges is drawn far past the frame and the hero clips it.
 */
const LANE = 145; // 3.6 m
const BADGE = 400; // the badge's diameter
const BADGE_IMAGE = BADGE;
// How far the lines run past the middle.
const FAR = 2627;
// The dashed lines start this far above and below the middle and run outwards. The badge's
// rim is 187.5 out, so it crosses a dashed line 119 up and down: the first dash starts
// past it and no dash pokes out from under the badge.
const CLEAR = 142;

/**
 * The homepage hero: a black street seen from straight above, with white lane lines
 * running up the page, and the game's mark large in the middle. The name is kept as a
 * heading for search and screen readers, and is not drawn.
 */
export default function StreetHero({ name }: { name: string }) {
  // From the site's own origin, like the mark in the navbar: the page's first picture
  // should not depend on where the game's assets are hosted.
  const badge = "/images/brand/night-racers-mark.svg";
  // The badge is the largest thing on the page and sits inside the SVG, where the
  // browser's preload scanner does not look.
  preload(badge, { as: "image", fetchPriority: "high" });
  return (
    <section className="street-hero">
      <svg
        aria-hidden="true"
        viewBox="-320 -347 640 694"
        preserveAspectRatio="xMidYMid meet"
        className="street-hero__art"
      >
        {/* the street: two edges, a double centre line and a dashed line each side.
            Straight lines, so they are snapped to whole pixels and stay sharp. */}
        <g stroke="#fff" fill="none" shapeRendering="crispEdges">
          <path d={`M${-2 * LANE} ${-FAR}V${FAR}M${2 * LANE} ${-FAR}V${FAR}`} strokeWidth="8" />
          <path d={`M-6 ${-FAR}V${FAR}M6 ${-FAR}V${FAR}`} strokeWidth="4" />
          <path
            d={[-LANE, LANE].map((x) => `M${x} ${-CLEAR}V${-FAR}M${x} ${CLEAR}V${FAR}`).join("")}
            strokeWidth="6"
            strokeDasharray="54 46"
          />
        </g>

        <image
          href={badge}
          x={-BADGE_IMAGE / 2}
          y={-BADGE_IMAGE / 2}
          width={BADGE_IMAGE}
          height={BADGE_IMAGE}
        />
      </svg>
      <h1 className="sr-only">{name}</h1>
    </section>
  );
}
