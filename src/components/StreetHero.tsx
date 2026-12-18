import { preload } from "react-dom";
import { driftMarks, type DriftSpec } from "@/lib/driftMarks";

/*
 * The drawing's units are 2.5 cm of road, with the badge's centre at 0,0. The frame
 * is 640 x 694 of them and is fitted inside the hero whole, so on a phone it is the
 * width that fits and on a desktop the height; everything that should reach the
 * hero's edges is drawn far past the frame and the hero clips it.
 */
const LANE = 145; // 3.6 m
const BADGE = 400; // the badge's diameter
// The render's frame is 1.4 badges wide: tools/blender/render_logo.py, MARGIN.
const BADGE_IMAGE = BADGE * 1.4;
// How far the lines run past the middle. The odd 27 centres a dash of each dashed
// line behind the badge, which puts the badge's edge in a gap: no dash pokes out from
// under it, top or bottom.
const FAR = 2627;

// A car a little over life size, so the marks read at phone width.
const CAR = { wheelbase: 150, track: 92, ribs: [-5.2, 0, 5.2], slip: 0.6 };
// Tall screens: up the street, from the left lanes to the right. Wide screens: across
// it, from low on the left to high on the right, out into the white either side.
const ALONG: DriftSpec = { ...CAR, axis: "y", swing: 200, width: 230, length: 1300, samples: 18 };
const ACROSS: DriftSpec = { ...CAR, axis: "x", swing: 215, width: 330, length: 2200, samples: 22 };

function Marks({ spec, fade, className }: { spec: DriftSpec; fade: string; className: string }) {
  const { front, rear } = driftMarks(spec);
  return (
    <g className={className} fill="none" stroke={`url(#${fade})`} strokeLinecap="round" strokeLinejoin="round">
      <path d={front} strokeWidth="7" opacity=".3" />
      <path d={rear} strokeWidth="3.4" />
    </g>
  );
}

/**
 * The homepage hero: white, a street seen from straight above with its lines running
 * up the page in black, the marks of a drift across it, and the game's badge large in
 * the middle. The name is kept as a heading for search and screen readers, and is not
 * drawn.
 */
export default function StreetHero({ name }: { name: string }) {
  // From the site's own origin, like the mark in the navbar: the page's first picture
  // should not depend on where the game's assets are hosted.
  const badge = "/images/brand/night-racers-badge.webp";
  // The badge is the largest thing on the page and sits inside the SVG, where the
  // browser's preload scanner does not look.
  preload(badge, { as: "image", fetchPriority: "high" });
  return (
    <section className="relative min-h-[72svh] overflow-hidden bg-white">
      <svg
        aria-hidden="true"
        viewBox="-320 -347 640 694"
        preserveAspectRatio="xMidYMid meet"
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
      >
        <defs>
          {/* the marks come in from nothing and go out to nothing */}
          <linearGradient id="street-hero-fade-y" gradientUnits="userSpaceOnUse" x1="0" y1="580" x2="0" y2="-580">
            <stop offset="0" stopColor="#000" stopOpacity="0" />
            <stop offset=".2" stopColor="#000" />
            <stop offset=".8" stopColor="#000" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="street-hero-fade-x" gradientUnits="userSpaceOnUse" x1="-1040" y1="0" x2="1040" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity="0" />
            <stop offset=".3" stopColor="#000" />
            <stop offset=".7" stopColor="#000" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* the street: two edges, a double centre line and a dashed line each side.
            Straight lines, so they are snapped to whole pixels and stay sharp. */}
        <g stroke="#000" fill="none" shapeRendering="crispEdges">
          <path d={`M${-2 * LANE} ${-FAR}V${FAR}M${2 * LANE} ${-FAR}V${FAR}`} strokeWidth="8" />
          <path d={`M-6 ${-FAR}V${FAR}M6 ${-FAR}V${FAR}`} strokeWidth="4" />
          <path d={`M${-LANE} ${-FAR}V${FAR}M${LANE} ${-FAR}V${FAR}`} strokeWidth="6" strokeDasharray="54 46" />
        </g>
        <Marks spec={ALONG} fade="street-hero-fade-y" className="landscape:hidden" />
        <Marks spec={ACROSS} fade="street-hero-fade-x" className="portrait:hidden" />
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
