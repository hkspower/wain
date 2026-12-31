/**
 * Where the maps' pictures come from.
 *
 * Both maps ask OpenStreetMap's tile servers for images directly: the live one
 * (LiveMap) and the still one (StillMap). The still one was their embed page in
 * a sandboxed frame until 31 December, and a frame locked that way sends no
 * referrer, without which the tile servers refuse to serve. The tile usage
 * policy comes with the images, and its two obligations are met here:
 *
 *   1. **Attribution on screen.** Every map carries it, or has it beside it.
 *   2. **Modest use.** A still map asks for the handful of pictures it shows,
 *      when it comes near the screen (`loading="lazy"`), as the embed did. The
 *      live one asks for nothing until a visitor moves a map or opens «الخريطة».
 *
 * **If this site ever gets real traffic, move off these tiles.** That is what
 * `NEXT_PUBLIC_WAIN_TILES` is for: point it at a provider with a plan (and one
 * that allows CORS) and both maps follow, with no code change. «none» takes the
 * live map away and leaves the still ones on OpenStreetMap's. The variable is read the way every
 * other switch in this repository is — `||` rather than `??`, because an unset
 * GitHub Actions variable expands to `""` and `??` passes the empty string
 * through as the value (`wain-ai.ts` has the measurement).
 *
 * NOTHING HERE MAY IMPORT THE CATALOGUE — same rule as `place-kit.ts`. This is
 * reachable from the search map, which is on a route `audit:js` watches.
 */

/**
 * The default tile template.
 *
 * No `{s}` subdomain placeholder: OSM asked people to stop using a, b and c
 * years ago — one host, HTTP/2, and a browser multiplexes the requests over a
 * single connection rather than opening three. A template carrying `{s}` also
 * has to be added to the CSP three times.
 */
const DEFAULT_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

const CONFIGURED = process.env.NEXT_PUBLIC_WAIN_TILES || DEFAULT_TILES;

/** Empty when the live map is switched off, which every caller treats as «stay static». */
export const TILE_URL = CONFIGURED.trim().toLowerCase() === "none" ? "" : CONFIGURED;

/** Whether a live map can be offered at all. */
export const liveMapEnabled = TILE_URL.length > 0;

/** The still maps' pictures: the live map's, or OpenStreetMap's with no live map. */
export const STILL_TILES = TILE_URL || DEFAULT_TILES;

/** A tile's address. `{s}` and `{r}` are Leaflet's; one host and one size here. */
export const tileSrc = (template: string, z: number, x: number, y: number): string =>
  template
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y))
    .replace("{s}", "a")
    .replace("{r}", "");

/**
 * Shown on the map itself, in Arabic, beside the © the data requires.
 *
 * Leaflet's own attribution control is not used: it renders an English string
 * with a Leaflet backlink in a corner box, laid out for a language that reads
 * the other way, on a page that is `dir="rtl"` throughout. The obligation is
 * to credit the data, and that is done in the site's own voice and its own
 * direction. (The phrasing avoids the hyphenated «left-…» spelling on
 * purpose: `audit:css` matches physical direction utilities line by line and
 * does not know a comment from code, so prose can fail it.)
 */
export const ATTRIBUTION_AR = "بيانات الخريطة © المساهمين في OpenStreetMap";

/**
 * How far in the live map may be zoomed.
 *
 * 19 is as deep as OSM renders; asking for 20 does not fail, it serves a
 * blurry upscale of 19 and looks like a broken tile server. The floor is the
 * whole country and a little sea — there is nothing below it worth panning to
 * on a site about one place to go tonight.
 */
export const MAX_ZOOM = 19;
export const MIN_ZOOM = 7;

/**
 * The tile host, for a preconnect. Empty when the live map is off, and empty
 * rather than throwing for a template that is not a URL — a malformed
 * `NEXT_PUBLIC_WAIN_TILES` should cost the warm-up, not the page.
 */
const originOf = (url: string): string => {
  if (!url) return "";
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
};
export const TILE_ORIGIN = originOf(TILE_URL);
/** The still maps' host, preconnected with `crossorigin` as they ask. */
export const STILL_TILE_ORIGIN = originOf(STILL_TILES);

let warmed = false;

/**
 * Open the connection to the tile host before a tile is asked for.
 *
 * Leaflet asks for its pictures with cookies allowed, and the still maps ask
 * without them, so a browser keeps a separate connection for each: the still
 * maps' warm-up is no use to it, and without this its DNS, TCP and TLS all
 * began at the moment Leaflet asked for its first image. Measured on the built export: the first
 * tile `<img>` is requested in the same millisecond the map container appears,
 * which is the good news — Leaflet wastes nothing — and it is also why a cold
 * handshake there is dead time in front of the first thing that looks like a
 * map. Started on approach instead, it overlaps the ~300ms Leaflet spends
 * parsing and initialising.
 *
 * **No `crossorigin`.** Tiles arrive on a plain `<img>`, which is a no-CORS
 * request, and a preconnect carrying `crossorigin` warms a connection pool
 * entry the image cannot use — the same mistake `warmCall` records for the
 * widget's `<script>`, which is the other place on this site where a warm-up
 * could be silently useless.
 *
 * THE PAINTED RESULT OF THIS IS NOT MEASURABLE HERE. `tile.openstreetmap.org`
 * is refused by the sandbox gateway, so what can be proved is that the link is
 * emitted, once, with the right href and without `crossorigin`. Whether it
 * saves a handshake is a claim about a network this session cannot reach.
 */
export function warmTiles(): void {
  if (warmed || !TILE_ORIGIN || typeof document === "undefined") return;
  warmed = true;
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = TILE_ORIGIN;
  document.head.appendChild(link);
}
