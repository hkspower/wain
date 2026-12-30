// Where a rear wing goes on a car, worked out from the car.
//
// There is no table of mounting points. Nine bodies are finished models and
// nine are drawn by the game, any of them can be remade, and a table would be
// wrong the day one was. So the tail itself is asked: is there a boot lid, a
// load bed or only a roof; where does it end; where does the glass start; and
// where along it is there room for a foot. The wing is then built onto the
// answer part by part (tools/blender/wings_shape.py says what the parts are):
//
//   feet    laid on the panel, turned to its slope, every point of the base
//           brought to the skin under it, so there is no gap to see
//   legs    stand on the bolts in the feet, and grow a little if the blade
//           would otherwise come too near the body
//   blade   as wide as the car allows and never wider than it
//   lip     the ducktail: bent to the tail's edge from above and from behind
//
// No three.js and no DOM in here: arrays in, arrays out, so tests/wings.mjs
// can put every wing on every car without a browser. Metres throughout, the
// car's own frame: x to the side, y up, z towards the nose.

/** What a triangle of the body is, as far as a bolt is concerned. */
export const BODY = 0, GLASS = 1, LAMP = 2;
/** Gloss black. On most cars it is the windows; on a pickup it is the bed. */
export const DARK = 3;
/** A surface seen only from below: part of the car's size, not of its skin. */
export const UNDER = 4;

/** Which of those a surface is, by its material's name in a finished model
 *  (tools/blender/import_blend_cars.py names them) and whether it faces up. */
export function surfaceKind(material: string, up: boolean): number {
  if (!up) return UNDER;
  const n = material.split(".")[0];
  if (n === "headlamp-lens" || n === "taillamp-lens" || n === "glass" || n === "indicator") return LAMP;
  return n === "Screens" ? DARK : BODY;
}

/** Is this a wing the car came with? Its node in the file is called just that. */
export const isWingNode = (name: string): boolean => /^wing[\s_]*$/i.test(name);

/** Uprights that are part of the body in the file, not of the wing: with the
 *  wing gone they would be left holding nothing. [x, half its thickness, lowest y, furthest forward z]. */
export const LEFT_BEHIND: Readonly<Record<string, readonly [number, number, number, number]>> = {
  "whole-demon": [0.4, 0.02, 0.86, -1.46],
};

export type Place = "boot" | "roof" | "bed";

/** The foot's bolt above the panel (wings_shape.py, BOLT). */
const BOLT = 0.045;
/** Half the foot's rubber seat, along and across. */
const FOOT_L = 0.078, FOOT_W = 0.032;
/** The blade, its plates and its legs keep at least this far off the body. */
const CLEAR = 0.022;
/** How far behind the bumper a wing may reach. */
const OVERHANG = 0.05;

/** A body seen from above: the highest skin at any point. `top` is exact and
 *  is asked where metal meets paint; `at` reads a map drawn once at 1 cm, for
 *  the many thousand questions of the search. */
export class Skin {
  readonly tri: Float32Array;
  readonly kind: Uint8Array;
  private readonly cells = new Map<number, number[]>();
  private static readonly CELL = 0.05;
  private static readonly GRID = 0.01;
  private readonly nx: number;
  private readonly nz: number;
  private readonly map: Float32Array;
  private readonly what: Uint8Array;
  /** The same map with every edge drawn in: a fin a few millimetres thick falls between the centimetres. */
  private readonly peaks: Float32Array;
  /** What the last top() or at() landed on. */
  hit = BODY;
  tail = Infinity;
  /** Half the width of the back of the car, without mirrors. */
  half = 0;

  /** `tri`: nine numbers to a triangle. `kind`: one a triangle. */
  constructor(tri: Float32Array, kind: Uint8Array) {
    this.tri = tri;
    this.kind = kind;
    const n = kind.length;
    for (let i = 0; i < n * 9; i += 3) this.tail = Math.min(this.tail, tri[i + 2]);
    const front = this.tail + 2;
    const C = Skin.CELL, G = Skin.GRID;
    for (let t = 0; t < n; t++) {
      const o = t * 9;
      const z0 = Math.min(tri[o + 2], tri[o + 5], tri[o + 8]);
      if (z0 < this.tail + 0.9) this.half = Math.max(this.half, Math.abs(tri[o]), Math.abs(tri[o + 3]), Math.abs(tri[o + 6]));
    }
    this.nx = 2 * Math.ceil(this.half / G) + 2;
    this.nz = Math.ceil(2 / G) + 1;
    this.map = new Float32Array(this.nx * this.nz).fill(NaN);
    this.what = new Uint8Array(this.nx * this.nz);
    this.peaks = new Float32Array(this.nx * this.nz).fill(NaN);
    for (let t = 0; t < n; t++) {
      const o = t * 9;
      const z0 = Math.min(tri[o + 2], tri[o + 5], tri[o + 8]);
      if (z0 > front || kind[t] === UNDER) continue;
      const z1 = Math.min(front, Math.max(tri[o + 2], tri[o + 5], tri[o + 8]));
      const x0 = Math.min(tri[o], tri[o + 3], tri[o + 6]), x1 = Math.max(tri[o], tri[o + 3], tri[o + 6]);
      for (let a = Math.floor(x0 / C); a <= Math.floor(x1 / C); a++) {
        for (let b = Math.floor(z0 / C); b <= Math.floor(z1 / C); b++) {
          const key = a * 4096 + b;
          const cell = this.cells.get(key);
          if (cell) cell.push(o);
          else this.cells.set(key, [o]);
        }
      }
      for (let e = 0; e < 3; e++) {
        const p = o + e * 3, q = o + ((e + 1) % 3) * 3;
        const dx = tri[q] - tri[p], dz = tri[q + 2] - tri[p + 2];
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / G));
        for (let s = 0; s < steps; s++) {
          const f = s / steps;
          const c = this.cellAt(tri[p] + dx * f, tri[p + 2] + dz * f);
          const y = tri[p + 1] + (tri[q + 1] - tri[p + 1]) * f;
          if (c >= 0 && !(y <= this.peaks[c])) this.peaks[c] = y;
        }
      }
      // The map: every centimetre this triangle covers, if it is the highest there.
      const ax = tri[o], az = tri[o + 2];
      const bx = tri[o + 3] - ax, bz = tri[o + 5] - az, cx = tri[o + 6] - ax, cz = tri[o + 8] - az;
      const d = bx * cz - cx * bz;
      if (Math.abs(d) < 1e-10) continue;
      const i0 = Math.max(0, Math.ceil(x0 / G + this.nx / 2 - 0.5)), i1 = Math.min(this.nx - 1, Math.floor(x1 / G + this.nx / 2 - 0.5));
      const j0 = Math.max(0, Math.ceil((z0 - this.tail) / G - 0.5)), j1 = Math.min(this.nz - 1, Math.floor((z1 - this.tail) / G - 0.5));
      for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5 - this.nx / 2) * G - ax;
        for (let j = j0; j <= j1; j++) {
          const pz = this.tail + (j + 0.5) * G - az;
          const u = (px * cz - cx * pz) / d, v = (bx * pz - px * bz) / d;
          if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
          const y = tri[o + 1] + u * (tri[o + 4] - tri[o + 1]) + v * (tri[o + 7] - tri[o + 1]);
          const c = i * this.nz + j;
          if (!(y <= this.map[c])) {
            this.map[c] = y;
            this.what[c] = kind[t];
          }
        }
      }
    }
  }

  private cellAt(x: number, z: number): number {
    const i = Math.floor(x / Skin.GRID + this.nx / 2), j = Math.floor((z - this.tail) / Skin.GRID);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : i * this.nz + j;
  }

  /** The body's height at the nearest centimetre, or NaN. */
  at(x: number, z: number): number {
    const c = this.cellAt(x, z);
    if (c < 0) return NaN;
    this.hit = this.what[c];
    return this.map[c];
  }

  /** The highest thing anywhere in that centimetre, fins and all, or NaN. */
  peak(x: number, z: number): number {
    const c = this.cellAt(x, z);
    if (c < 0) return NaN;
    const a = this.map[c], b = this.peaks[c];
    return a >= b || Number.isNaN(b) ? a : b;
  }

  /** The highest point of the body above (x, z), or NaN where there is none. */
  top(x: number, z: number): number {
    const cell = this.cells.get(Math.floor(x / Skin.CELL) * 4096 + Math.floor(z / Skin.CELL));
    let best = NaN;
    if (!cell) return best;
    const t = this.tri;
    for (const o of cell) {
      const ax = t[o], az = t[o + 2];
      const bx = t[o + 3] - ax, bz = t[o + 5] - az, cx = t[o + 6] - ax, cz = t[o + 8] - az;
      const d = bx * cz - cx * bz;
      if (Math.abs(d) < 1e-10) continue;
      const u = ((x - ax) * cz - cx * (z - az)) / d;
      const v = (bx * (z - az) - (x - ax) * bz) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const y = t[o + 1] + u * (t[o + 4] - t[o + 1]) + v * (t[o + 7] - t[o + 1]);
      if (!(y <= best)) {
        best = y;
        this.hit = this.kind[o / 9];
      }
    }
    return best;
  }
}

/** The part of the tail a wing can stand on. */
export interface Seat {
  place: Place;
  /** Where the panel ends, from behind, at x. */
  edge(x: number): number;
  /** Where the glass (or the open bed) begins, at x. */
  front(x: number): number;
  /** The furthest out the panel's edge can be followed. */
  reach: number;
  /** Nothing lower than this is the panel. */
  floor: number;
  /** Is this surface something a wing may be bolted to here? */
  solid(kind: number): boolean;
}

const STEP = 0.01;
/** Steeper than this is the back of the car, not the top of it. */
const STEEP = Math.tan((27 * Math.PI) / 180);

/** Find the boot lid, the bed or the roof edge. */
export function findSeat(skin: Skin): Seat {
  const column = (x: number, z0: number, z1: number) => {
    const out: Array<{ z: number; y: number; kind: number; slope: number }> = [];
    for (let z = z0; z < z1; z += STEP) {
      const y = skin.at(x, z);
      if (Number.isNaN(y)) continue;
      out.push({ z, y, kind: skin.hit, slope: 0 });
    }
    // The slope over four centimetres, so one small facet is not a cliff.
    for (let i = 0; i < out.length; i++) {
      const a = out[Math.max(0, i - 2)], b = out[Math.min(out.length - 1, i + 2)];
      out[i].slope = (b.y - a.y) / Math.max(1e-6, b.z - a.z);
    }
    return out;
  };
  const mid = column(0.26, skin.tail + 0.005, skin.tail + 1.9);
  const roof = Math.max(...mid.map((p) => p.y));

  // A pickup: behind the cab the top of the tail falls into a box and stays down.
  let place = "boot" as Place;
  for (let i = 0; i < mid.length && mid[i].z < skin.tail + 0.45; i++) {
    const later = mid.filter((p) => p.z > mid[i].z + 0.12 && p.z < mid[i].z + 0.6);
    if (mid[i].y > 0.6 && later.length > 30 && later.every((p) => p.y < mid[i].y - 0.1)) place = "bed";
  }
  const solid = (kind: number) => kind === BODY || (place === "bed" && kind === DARK);
  // The cap of a tailgate is short and falls away to the back, so a bed may be steeper and shorter.
  const steep = place === "bed" ? 0.62 : STEEP, least = place === "bed" ? 0.05 : 0.08;
  const flat = (p: { slope: number; kind: number }) => Math.abs(p.slope) < steep && solid(p.kind);
  if (place === "boot") {
    // A boot lid is a flat run of bodywork, well under the roof, before any glass.
    let run = 0, best = 0;
    for (const p of mid) {
      run = flat(p) && p.y < roof - 0.12 ? run + STEP : 0;
      best = Math.max(best, run);
      if (p.y > roof - 0.05) break;
    }
    if (best < 0.13) place = "roof";
  }

  // The lowest the panel can be: a little under the roof, or under the bed's rim.
  const rim = Math.max(...mid.filter((p) => p.z < skin.tail + 0.4).map((p) => p.y));
  const floor = place === "roof" ? roof - 0.13 : place === "bed" ? rim - 0.07 : 0.5;
  /** The first long enough flat run in a column, from behind: [its back, its front]. */
  const run = (x: number): [number, number] | null => {
    const col = column(x, skin.tail + 0.005, skin.tail + (place === "bed" ? 0.45 : 1.9));
    let from = -1;
    for (let i = 0; i <= col.length; i++) {
      const ok = i < col.length && flat(col[i]) && col[i].y > floor && (i === 0 || from < 0 || Math.abs(col[i].y - col[i - 1].y) < 0.03);
      if (ok && from < 0) from = i;
      if (!ok && from >= 0) {
        if (col[i - 1].z - col[from].z > least) return [col[from].z, col[i - 1].z];
        from = -1;
      }
    }
    return null;
  };

  // The edge as one smooth even curve through what every column says.
  const xs: number[] = [], zs: number[] = [], fronts: number[] = [];
  let last = NaN;
  for (let x = 0.02; x < skin.half - 0.02; x += 0.03) {
    const r = run(x);
    if (!r || (!Number.isNaN(last) && Math.abs(r[0] - last) > 0.07)) {
      if (xs.length > 6) break;
      if (!r) continue;
      xs.length = zs.length = fronts.length = 0;
    }
    last = r[0];
    xs.push(x);
    zs.push(r[0]);
    fronts.push(r[1]);
  }
  const k = fitEven(xs, zs);
  const reach = xs.length ? xs[xs.length - 1] : 0;
  return {
    place,
    edge: (x) => {
      const q = Math.min(Math.abs(x), reach) ** 2;
      return k[0] + k[1] * q + k[2] * q * q;
    },
    front: (x) => {
      const a = Math.abs(x);
      let best = 0;
      for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - a) < Math.abs(xs[best] - a)) best = i;
      return fronts[best] ?? skin.tail;
    },
    reach,
    floor,
    solid,
  };
}

/** Least squares for a + b x² + c x⁴. */
function fitEven(xs: number[], ys: number[]): [number, number, number] {
  const r = lsq(xs.map((x) => [1, x * x, x ** 4]), ys);
  return [r[0], r[1], r[2]];
}

/** Least squares by the normal equations; small systems, a touch of damping. */
function lsq(rows: number[][], y: number[]): number[] {
  const n = rows[0]?.length ?? 3;
  const A = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  rows.forEach((r, i) => {
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) A[a][b] += r[a] * r[b];
      A[a][n] += r[a] * y[i];
    }
  });
  for (let a = 0; a < n; a++) A[a][a] += 1e-9 * (rows.length + 1);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-14) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let j = c; j <= n; j++) A[r][j] -= f * A[c][j];
    }
  }
  return A.map((row, i) => (Math.abs(row[i]) < 1e-14 ? 0 : row[n] / row[i]));
}

// ---------------------------------------------------------------- the wing

export interface WingPart {
  role: "span" | "tip" | "leg" | "foot" | "pad" | "cross" | "lip";
  material: string;
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  index: ArrayLike<number>;
}

/** One wing as the file has it: its measurements and its parts. */
export interface WingModel {
  name: string;
  /** Half its span on a car 1.86 m wide. */
  hs: number;
  /** How far out its legs stand. */
  legX?: number;
  /** The pivot above and behind the foot's bolt. */
  pivot?: [number, number];
  /** It turns about the pivot (aero.ts). */
  tilt?: boolean;
  depth?: number;
  parts: WingPart[];
}

export interface FittedPart {
  material: string;
  /** Turns with the wing: its points are measured from the pivot. */
  moving: boolean;
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  index: Uint32Array;
}

export interface Fit {
  place: Place;
  /** Half the span it was built to. */
  hs: number;
  /** Where it turns. */
  pivot: [number, number, number];
  /** The feet's centres on the skin, and the panel's slope there (radians, nose up). */
  feet: Array<{ x: number; y: number; z: number; pitch: number }>;
  /** How much the legs grew to clear the body. */
  lift: number;
  /** What was done to the +x foot and its leg, for a tool that builds the same wing finer. */
  how?: { hs: number; x: number; y: number; z: number; slope: number; shear: number; dh: number };
  parts: FittedPart[];
}

/** The body width the wings are drawn for, halved. */
const DRAWN_HALF = 0.93;

/** The largest angle the moving wing reaches either way (handling.ts wingAirbrakeRad, wingTrimRad). */
const SWEEP = [0, 0.5, -0.1];
const ONCE = [1], ALONG = [1, 0.75, 0.5, 0.25, 0];

export function fitWing(model: WingModel, skin: Skin, seat: Seat = findSeat(skin)): Fit | null {
  if (seat.reach < 0.3) return null;
  const width = Math.min(1.12, Math.max(0.86, skin.half / DRAWN_HALF));
  if (model.parts.some((p) => p.role === "lip")) return fitLip(model, skin, seat, width);

  const [H0, drawnLean] = model.pivot ?? [0.2, 0];
  let thick = 0, behind = 0;
  for (const p of model.parts) {
    if (p.role === "tip") for (let i = 0; i < p.position.length; i += 3) thick = Math.max(thick, p.position[i]);
    if (p.role === "tip" || p.role === "span") for (let i = 2; i < p.position.length; i += 3) behind = Math.min(behind, p.position[i]);
  }
  // On a pickup it stands on the tailgate, and is as wide as the bed behind it.
  const hs = Math.min(seat.place === "bed" ? Math.max(model.hs * width, skin.half * 0.95) : model.hs * width, skin.half - 0.02 - thick);
  const k = hs / model.hs;

  // ---- The feet
  const spot = findFoot(skin, seat, model, hs, drawnLean + behind);
  if (!spot) return null;
  const { x: footX, z: footZ, y: footY, slope, shear } = spot;
  const lean = drawnLean + shear;
  const short = seat.place === "bed" ? BED_FOOT : 1;
  const pitch = Math.atan(slope);
  const bolt = [footY + BOLT * Math.cos(pitch), footZ - BOLT * Math.sin(pitch)];

  // ---- The height: as drawn on a boot, lower on a roof, and up from there until everything clears
  const H1 = seat.place === "roof" ? Math.max(0.06, H0 * 0.62) : H0;
  const gaps = (lift: number) => {
    let need = 0;
    for (const p of model.parts) {
      if (p.role === "foot") continue;
      const moves = p.role !== "leg" && p.role !== "cross";
      for (const a of model.tilt && moves ? SWEEP : [0]) {
        for (let i = 0; i < p.position.length; i += 3) {
          const q = place(p, i, a, H1 + lift - H0);
          if (p.role === "leg" && p.position[i + 1] < 0.05) continue; // in its own foot
          // A straight blade has points at its ends only, and a roof is highest in the middle.
          for (const f of p.role === "span" ? ALONG : ONCE) {
            const y = skin.peak(q[0] * f, q[2]);
            if (!Number.isNaN(y)) need = Math.max(need, y + CLEAR - q[1]);
          }
        }
      }
    }
    return need;
  };
  /** A point of a part, on the +x side, in the car's frame. `dh` is how much the legs have grown. */
  function place(p: WingPart, i: number, a: number, dh: number): [number, number, number] {
    const [x, y, z] = [p.position[i], p.position[i + 1], p.position[i + 2]];
    const y0 = bolt[0], z0 = bolt[1];
    const up = Math.min(1, Math.max(0, y / H0));
    if (p.role === "leg") return [footX + x, y0 + y + dh * up, z0 + z + shear * up];
    if (p.role === "cross") return [x * footX, y0 + y * (1 + dh / H0), z0 + z + shear * up];
    const [ry, rz] = a ? [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)] : [y, z];
    const px = p.role === "span" ? x * k : p.role === "tip" ? hs + x : footX + padX(p, x);
    return [px, y0 + H0 + dh + ry, z0 + lean + rz];
  }
  /** A pad drawn at its leg's own place along the blade, measured from the leg. */
  function padX(p: WingPart, x: number): number {
    return x - (padCentre(p) > 0.2 ? (model.legX ?? 0) : 0);
  }
  let lift = 0;
  for (let n = 0; n < 4; n++) {
    const more = gaps(lift);
    if (more < 1e-4) break;
    lift += more;
  }
  if (lift > 0.22) return null;
  const dh = H1 + lift - H0;

  // ---- Build it
  const pivot: [number, number, number] = [0, bolt[0] + H0 + dh, bolt[1] + lean];
  const parts: FittedPart[] = [];
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  for (const p of model.parts) {
    const n = p.position.length / 3;
    const moving = !!model.tilt && (p.role === "span" || p.role === "tip" || p.role === "pad");
    const sides = p.role === "span" || p.role === "cross" ? [1] : [1, -1];
    for (const side of sides) {
      const position = new Float32Array(n * 3), normal = new Float32Array(p.normal), uv = new Float32Array(p.uv);
      for (let i = 0; i < n * 3; i += 3) {
        let q: [number, number, number];
        if (p.role === "foot") {
          // Turned about the bolt to the panel's slope. The base is then laid on the panel:
          // each of its points is moved by what the skin under it is off the flat.
          const [x, y, z] = [p.position[i], p.position[i + 1], p.position[i + 2] * short];
          const ry = y * cp + z * sp, rz = z * cp - y * sp;
          q = [footX + x, bolt[0] + ry, bolt[1] + rz];
          const [ny, nz] = [normal[i + 1], normal[i + 2]];
          normal[i + 1] = ny * cp + nz * sp;
          normal[i + 2] = nz * cp - ny * sp;
          if (y < -BOLT + 0.013) {
            const skinY = skin.top(side * q[0], q[2]);
            const flatY = footY + (q[2] - footZ) * slope;
            if (!Number.isNaN(skinY)) q[1] += Math.max(-0.02, Math.min(0.02, skinY - flatY));
          }
        } else {
          q = place(p, i, 0, dh);
        }
        position[i] = side * q[0];
        position[i + 1] = q[1] - (moving ? pivot[1] : 0);
        position[i + 2] = q[2] - (moving ? pivot[2] : 0);
        if (side < 0) normal[i] = -normal[i];
      }
      // The cloth is not stretched with the blade: a longer blade is more cloth.
      if (p.role === "span") for (let i = 0; i < n; i++) uv[i * 2] *= k;
      parts.push({ material: p.material, moving, position, normal, uv, index: wound(p.index, side < 0) });
    }
  }
  return {
    place: seat.place, hs, pivot, lift: Math.max(0, lift),
    feet: [1, -1].map((s) => ({ x: s * footX, y: footY, z: footZ, pitch })),
    how: { hs, x: footX, y: footY, z: footZ, slope, shear, dh },
    parts,
  };
}

const padCentres = new WeakMap<WingPart, number>();
function padCentre(p: WingPart): number {
  let c = padCentres.get(p);
  if (c === undefined) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.position.length; i += 3) {
      lo = Math.min(lo, p.position[i]);
      hi = Math.max(hi, p.position[i]);
    }
    padCentres.set(p, (c = (lo + hi) / 2));
  }
  return c;
}

/** A mirrored triangle is turned the other way round to go on facing out. */
function wound(index: ArrayLike<number>, flip: boolean): Uint32Array {
  const out = Uint32Array.from(index);
  if (flip) for (let i = 0; i < out.length; i += 3) [out[i + 1], out[i + 2]] = [out[i + 2], out[i + 1]];
  return out;
}

/** The cap of a tailgate is short, and so is the foot that stands on it. */
const BED_FOOT = 0.8;
/** The furthest the uprights may be leant forward to keep the blade over the car. */
const SHEAR = 0.24;

interface Spot { x: number; y: number; z: number; slope: number; shear: number }

/** The best place for the +x foot: on solid bodywork, flat, alike on both
 *  sides, near where the wing was drawn to stand and near the tail. A blade
 *  that would then reach out past the bumper is carried forward by its
 *  uprights, or by a foot further in, whichever moves it less. */
function findFoot(skin: Skin, seat: Seat, model: WingModel, hs: number, behind: number): Spot | null {
  const want = ((model.legX ?? 0.42) * hs) / model.hs;
  const end = skin.tail + (seat.place === "bed" ? 0.5 : 1.7);
  for (const limit of [0.007, 0.015]) {
    let best: Spot | null = null, bestCost = Infinity;
    for (let x = 0.24; x <= hs - FOOT_W - 0.01; x += 0.02) {
      const from = seat.edge(x) - 0.02;
      for (let z = from; z < end; z += 0.01) {
        const shear = Math.max(0, skin.tail - OVERHANG - behind - z);
        const least = Math.abs(x - want) + (z - from) * 0.75;
        // Forward of the first good place nothing gets better.
        if (least > bestCost) break;
        if (shear > SHEAR || least + shear * 1.6 > bestCost) continue;
        const s = sampleFoot(skin, seat, x, z, limit);
        if (!s || s.y < seat.floor) continue;
        const cost = least + shear * 1.6 + s.off * 10 + Math.abs(s.slope) * 0.25;
        if (cost < bestCost) {
          bestCost = cost;
          best = { x, y: s.y, z, slope: s.slope, shear };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/** Can a foot stand here? The plane under it, and how far off it the skin is. */
function sampleFoot(skin: Skin, seat: Seat, x: number, z: number, limit: number): { y: number; slope: number; off: number } | null {
  const pts: Array<[number, number, number]> = [];
  const bed = seat.place === "bed";
  const long = bed ? FOOT_L * BED_FOOT : FOOT_L, margin = bed ? 0.002 : 0.012;
  for (let a = -1; a <= 1; a++) {
    for (let b = -3; b <= 3; b++) {
      const px = x + a * FOOT_W, pz = z + (b / 3) * long;
      const y = skin.at(px, pz);
      if (Number.isNaN(y) || !seat.solid(skin.hit)) return null;
      // Both sides of the car have to agree, or one foot would stand on air.
      const other = skin.at(-px, pz);
      if (Number.isNaN(other) || Math.abs(other - y) > 0.008 || !seat.solid(skin.hit)) return null;
      pts.push([px, y, pz]);
    }
  }
  // Two centimetres more all round, clear of glass, lamps and the edge.
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const y = skin.at(x + a * (FOOT_W + margin), z + b * (long + margin));
    if (Number.isNaN(y) || !seat.solid(skin.hit)) return null;
  }
  const r = lsq(pts.map((p) => [1, p[0] - x, p[2] - z]), pts.map((p) => p[1]));
  let off = 0;
  for (const p of pts) off = Math.max(off, Math.abs(r[0] + r[1] * (p[0] - x) + r[2] * (p[2] - z) - p[1]));
  // Every centimetre of it, in case a thin lip or a shut line runs between those.
  for (let pz = z - long - margin; pz <= z + long + margin; pz += 0.008) {
    for (const px of [x - FOOT_W, x, x + FOOT_W]) {
      const y = skin.peak(px, pz);
      // Anywhere in the centimetre, so what the slope alone makes of that is let off.
      if (!Number.isNaN(y)) off = Math.max(off, y - (r[0] + r[1] * (px - x) + r[2] * (pz - z)) - Math.abs(r[2]) * 0.01 - 0.002);
    }
  }
  if (off > limit || Math.abs(r[1]) > 0.3 || r[2] > 0.5 || r[2] < -0.25) return null;
  return { y: r[0], slope: r[2], off };
}

// ------------------------------------------------------------- the ducktail

/** The lip is not bolted on but bonded, so it is bent to the car: along the
 *  tail's edge as seen from above, and down on to the panel all the way. */
function fitLip(model: WingModel, skin: Skin, seat: Seat, width: number): Fit | null {
  const hs = Math.min(model.hs * width, seat.reach + 0.015, skin.half - 0.02);
  const k = hs / model.hs;
  const D = model.depth ?? 0.175;
  // Over the edge of a roof it reaches back into the air, as a roof lip does.
  const back = seat.place === "roof" ? 0.055 : -0.008;
  let room = Infinity;
  for (let x = 0; x <= hs; x += 0.05) room = Math.min(room, seat.front(x) - seat.edge(x) - 0.012);
  const depth = Math.min(1, Math.max(0.55, (room + back) / D));

  // The panel under it as one smooth sheet; what is behind the edge carries on the same way.
  const rows: number[][] = [], ys: number[] = [];
  const basis = (x: number, d: number) => {
    const q = x * x;
    return [1, q, q * q, d, d * d, d * q];
  };
  for (let x = 0; x <= hs; x += 0.03) {
    const e = seat.edge(x);
    for (let d = 0.006; d < Math.min(D * depth, room); d += 0.012) {
      const y = skin.top(x, e + d);
      if (Number.isNaN(y) || !seat.solid(skin.hit)) continue;
      rows.push(basis(x, d));
      ys.push(y);
    }
  }
  if (rows.length < 40) return null;
  const c = lsq(rows, ys);
  const sheet = (x: number, d: number) => {
    const b = basis(x, Math.max(0, d));
    let y = 0;
    for (let i = 0; i < b.length; i++) y += b[i] * c[i];
    return y + Math.min(0, d) * Math.min(0.12, Math.max(-0.05, c[3]));
  };

  const parts: FittedPart[] = [];
  for (const p of model.parts) {
    const n = p.position.length / 3;
    const position = new Float32Array(n * 3), uv = new Float32Array(p.uv);
    for (let i = 0; i < n * 3; i += 3) {
      const x = p.position[i] * k, h = p.position[i + 1], d = p.position[i + 2] * depth - back;
      const z = seat.edge(x) + d;
      let y = sheet(x, d);
      // Low down it touches the paint, so it goes to the skin itself.
      if (h < 0.02 && d > 0) {
        const real = skin.top(x, z);
        if (!Number.isNaN(real) && seat.solid(skin.hit)) y += (real - y) * Math.min(1, 1.6 * (1 - h / 0.02));
      }
      position[i] = x;
      position[i + 1] = y + h;
      position[i + 2] = z;
    }
    for (let i = 0; i < n; i++) uv[i * 2] *= k;
    parts.push({ material: p.material, moving: false, position, normal: new Float32Array(p.normal), uv, index: Uint32Array.from(p.index) });
  }
  const e0 = seat.edge(0);
  return { place: seat.place, hs, pivot: [0, sheet(0, 0), e0], feet: [], lift: 0, parts };
}
