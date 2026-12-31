import type { MapFrame } from "@/lib/map-frame";
import { STILL_TILES, tileSrc } from "@/lib/map-tiles";
import { stillTiles } from "@/lib/still-tiles";

/**
 * The street picture of a still map: OpenStreetMap's own pictures, laid under
 * the pins by the same projection that places them.
 *
 * It was their embed page in a frame sandboxed to scripts only. A page locked
 * that way has no origin, so it sent no referrer with any request it made —
 * measured, whatever the frame's or the page's own policy said — and
 * OpenStreetMap's tile rules refuse a request that sends none (31 December).
 * Giving the frame its origin back would have given it its cookies back too.
 * So the page asks for the pictures itself, as the live map does: without
 * cookies, and naming this site and no page of it.
 */
export default function StillMap({
  frame,
  width,
  tone = true,
  credit = true,
}: {
  /** The frame the pins are placed by. */
  frame: MapFrame;
  /** The width it is drawn at, in CSS pixels. */
  width: number;
  /** Toned down under the pins (`.map-tone`); the picker shows it as it is. */
  tone?: boolean;
  /** False where the credit already stands beside the map. */
  credit?: boolean;
}) {
  const g = stillTiles(frame, width);
  const pct = (v: number) => `${v * 100}%`;
  return (
    <>
      <div
        aria-hidden="true"
        data-still-map=""
        className={`pointer-events-none absolute inset-0 overflow-hidden ${tone ? "map-tone" : ""}`}
      >
        {/* Left to right: west is on the left of a map, whatever way the page reads. */}
        <div
          dir="ltr"
          className="absolute grid"
          style={{
            left: pct(g.left),
            top: pct(g.top),
            width: pct(g.width),
            height: pct(g.height),
            gridTemplateColumns: `repeat(${g.cols}, 1fr)`,
            gridTemplateRows: `repeat(${g.rows}, 1fr)`,
          }}
        >
          {g.tiles.map(({ x, y }) => (
            // eslint-disable-next-line @next/next/no-img-element -- a map tile, sized by its cell
            <img
              key={`${g.z}/${x}/${y}`}
              // No cookies sent or kept, and the site named, never the page.
              crossOrigin="anonymous"
              referrerPolicy="strict-origin-when-cross-origin"
              src={tileSrc(STILL_TILES, g.z, x, y)}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              className="block size-full"
              // A picture that did not arrive leaves the ground, not a broken icon.
              onError={(e) => {
                e.currentTarget.style.visibility = "hidden";
              }}
            />
          ))}
        </div>
      </div>
      {credit && (
        <p
          dir="ltr"
          className="absolute bottom-1.5 right-1.5 rounded-full bg-white/90 px-2 py-0.5 text-2xs leading-tight text-ink-600"
        >
          {/* Required with the pictures, and linked, as the licence asks. Its
              press is its own: the map under it must not read it too. */}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
          >
            © OpenStreetMap
          </a>
        </p>
      )}
    </>
  );
}
