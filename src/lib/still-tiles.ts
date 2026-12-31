/**
 * Which of OpenStreetMap's pictures lie under a still map, and where.
 *
 * Both measures are the pins' own (`project`, map-frame.ts), so a picture and a
 * pin over it cannot disagree, whatever size the frame is drawn at.
 */
import type { MapFrame } from "@/lib/map-frame";
import { MAX_ZOOM } from "@/lib/map-tiles";

export interface StillTiles {
  /** The zoom the pictures are of. */
  z: number;
  /** West to east, then north to south: the order a grid lays them in. */
  tiles: { x: number; y: number }[];
  cols: number;
  rows: number;
  /** The whole grid's corner and size, as fractions of the frame's. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** `width` is the frame's, in CSS pixels, which its zoom is chosen for. */
export function stillTiles(f: Pick<MapFrame, "cx" | "cy" | "hx" | "hy">, width: number): StillTiles {
  // The frame is a whole zoom step for its width (`wholeStep`), so a 256px
  // picture is drawn at its own size. Rounded, for one that is not exactly.
  const z = Math.max(0, Math.min(MAX_ZOOM, Math.round(Math.log2((width * Math.PI) / (256 * f.hx)))));
  const n = 2 ** z;
  /** One picture's side, in projected units: the world is 2π across. */
  const side = (2 * Math.PI) / n;
  const west = f.cx - f.hx;
  const north = f.cy + f.hy;
  const on = (v: number) => Math.max(0, Math.min(n - 1, v));
  // A hair in from each edge, so one on a picture's own line, out by a rounding
  // error, asks for no column or row beyond it.
  const x0 = on(Math.floor((west + Math.PI) / side + 1e-9));
  const x1 = on(Math.ceil((f.cx + f.hx + Math.PI) / side - 1e-9) - 1);
  const y0 = on(Math.floor((Math.PI - north) / side + 1e-9));
  const y1 = on(Math.ceil((Math.PI - (f.cy - f.hy)) / side - 1e-9) - 1);
  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;
  return {
    z,
    cols,
    rows,
    tiles: Array.from({ length: cols * rows }, (_, i) => ({ x: x0 + (i % cols), y: y0 + Math.floor(i / cols) })),
    left: (x0 * side - Math.PI - west) / (2 * f.hx),
    top: (north - (Math.PI - y0 * side)) / (2 * f.hy),
    width: (cols * side) / (2 * f.hx),
    height: (rows * side) / (2 * f.hy),
  };
}
