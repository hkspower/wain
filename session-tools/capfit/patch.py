import sys
p = sys.argv[1]
s = open(p).read()

old_head = s[s.index("export function crownShell(geo: THREE.BufferGeometry, c: CrownSpec): THREE.BufferGeometry {"):s.index("/**\n * Extrude a side profile (x = length, y = height)")]

new_block = r'''/** What crownShell measures on a shell before it moves anything: 32
 *  stations along the length, each with its half-width, top and bottom.
 *  Split out so a point that is NOT a vertex can be asked where the crown
 *  would put it (fitFlankToCrown) with the arithmetic crownShell itself
 *  uses, rather than a second copy of it. */
interface CrownStations {
  z0: number;
  span: number;
  halfW: Float32Array;
  topY: Float32Array;
  botY: Float32Array;
}
const CROWN_STATIONS = 32;

function crownStations(geo: THREE.BufferGeometry): CrownStations | null {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  if (!n) return null;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const z0 = bb.min.z;
  const z1 = bb.max.z;
  const span = z1 - z0;
  if (!(span > 1e-4)) return null;

  // Thirty-two stations along the car: fine enough that a windscreen
  // base and a roof do not share one, coarse enough that a single stray
  // vertex cannot define a station on its own.
  const N = CROWN_STATIONS;
  const maxX = new Float32Array(N).fill(1e-4);
  const maxY = new Float32Array(N).fill(-1e9);
  const minY = new Float32Array(N).fill(1e9);
  const station = (z: number) =>
    Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / span) * N)));

  for (let i = 0; i < n; i++) {
    const k = station(pos.getZ(i));
    const ax = Math.abs(pos.getX(i));
    if (ax > maxX[k]) maxX[k] = ax;
    const y = pos.getY(i);
    if (y > maxY[k]) maxY[k] = y;
    if (y < minY[k]) minY[k] = y;
  }
  // Smooth the station profile. A station that happened to catch only
  // the inside of a wheel arch reports a half-width of nothing, and an
  // unsmoothed pass would pinch the car\'s waist there.
  const sm = (a: Float32Array, fill: number) => {
    const out = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      let sum = 0;
      let w = 0;
      for (let d = -1; d <= 1; d++) {
        const j = k + d;
        if (j < 0 || j >= N) continue;
        if (!Number.isFinite(a[j]) || a[j] === fill) continue;
        sum += a[j];
        w++;
      }
      out[k] = w ? sum / w : a[k];
    }
    return out;
  };
  return { z0, span, halfW: sm(maxX, 1e-4), topY: sm(maxY, -1e9), botY: sm(minY, 1e9) };
}

/** Where the crown puts the point (x, y, z): writes x and y into `out`,
 *  and returns false (out = the point unmoved) where the station is too
 *  thin or too narrow to crown. */
function crownPoint(
  st: CrownStations,
  c: CrownSpec,
  x: number,
  y: number,
  z: number,
  out: [number, number]
): boolean {
  const N = CROWN_STATIONS;
  const { z0, span, halfW, topY, botY } = st;
  out[0] = x;
  out[1] = y;
  // Stations are measured in buckets either way; `smooth` decides
  // whether they are APPLIED as a step or as a ramp.
  let k0: number, k1: number, kt: number;
  if (c.smooth) {
    const f = Math.min(N - 1, Math.max(0, ((z - z0) / span) * N - 0.5));
    k0 = Math.floor(f);
    k1 = Math.min(N - 1, k0 + 1);
    kt = f - k0;
  } else {
    k0 = k1 = Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / span) * N)));
    kt = 0;
  }
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const hw = lerp(halfW[k0], halfW[k1], kt);
  const hi = lerp(topY[k0], topY[k1], kt);
  const lo = lerp(botY[k0], botY[k1], kt);
  if (!(hw > 1e-3) || !(hi - lo > 1e-3)) return false;

  const u = Math.min(1, Math.abs(x) / hw);                  // across
  const t = Math.min(1, Math.max(0, (y - lo) / (hi - lo))); // up

  // Flank: full width at the shoulder, pulled in above and below it.
  const d = (t - c.shoulder) / (t >= c.shoulder ? 1 - c.shoulder : c.shoulder || 1);
  const pull = c.tuck * (1 - Math.cos(Math.min(1, Math.abs(d)) * Math.PI)) * 0.5;

  // Plan taper: zero across the hold band.
  const zf = (z - z0) / span;
  const past = Math.max(0, Math.abs(zf - 0.5) - PLAN_HOLD);
  const nip =
    (c.plan ?? 0) *
    (1 - Math.cos(Math.min(1, past / (0.5 - PLAN_HOLD)) * Math.PI)) *
    0.5;
  out[0] = x * (1 - pull) * (1 - nip);

  // Top surface: dome it.
  if (t > 0.5) {
    const w = (t - 0.5) / 0.5;
    out[1] = y - c.roof * u * u * w * w;
  }
  return true;
}

export function crownShell(geo: THREE.BufferGeometry, c: CrownSpec): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const st = crownStations(geo);
  if (!st) return geo;
  const out: [number, number] = [0, 0];
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    if (!crownPoint(st, c, pos.getX(i), y, pos.getZ(i), out)) continue;
    pos.setX(i, out[0]);
    if (out[1] !== y) pos.setY(i, out[1]);
  }
  pos.needsUpdate = true;
  smoothNormals(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Cut an extruded BODY's two flank caps the way tools/blender/build_assets.py
 * cuts the authored ones (flank_triangles: constrained Delaunay, then
 * _fit_to_crown), touching the INDEX BUFFER ONLY.
 *
 * The flank of an extrusion is its cap: earcut of the outline, n - 2
 * triangles on n outline points and none inside, the rocker one straight
 * edge with no vertex along it. A crown moves only vertices, so once it has
 * run the flank IS whatever those triangles span — and earcut joins bonnet
 * points to nose and tail points four and five metres away, which carry
 * the plan taper and the full tuck. Crowned, those slivers lean the door
 * 30 to 60 degrees for several centimetres under the shoulder, which is
 * what check:caredges measured (stand-in sedan 82, pony 272, suv 225 mm
 * against 16 to 23 mm on the loft that replaces it).
 *
 * Same outline, same vertices, same count: the stations crownShell
 * measures, every vertex it moves, the bounding box, flankX and every
 * anchor hung off them are bit-for-bit what they were. Only which outline
 * points each flank triangle joins changes, to the cut whose crowned
 * facets sit closest to the crowned surface — the cut the loft already
 * ships. Run on the merged, rotated, UNCROWNED shell, just before
 * crownShell. Anything unexpected leaves earcut's cut in place.
 */
const FLANK_THIN = 1e-6;   // m: no swap may make a triangle lower than this
const FLANK_SAMPLE = 0.05; // m: lattice step a candidate triangle is costed at
const flankLattices = new Map<number, Float64Array>();
function flankLattice(m: number): Float64Array {
  let l = flankLattices.get(m);
  if (!l) {
    const a: number[] = [];
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) a.push(i / m, j / m, (m - i - j) / m);
    l = new Float64Array(a);
    flankLattices.set(m, l);
  }
  return l;
}

function fitFlankToCrown(geo: THREE.BufferGeometry, c: CrownSpec): boolean {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const index = geo.index;
  if (!index) return false;
  const st = crownStations(geo);
  if (!st) return false;

  // Both caps: every triangle whose three corners lie on the widest plane.
  let capx = 0;
  for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const ON = 1e-5;
  const slotsR: number[] = [], slotsL: number[] = [];
  const triCount = index.count / 3;
  for (let t = 0; t < triCount; t++) {
    const a = index.getX(3 * t), b = index.getX(3 * t + 1), d = index.getX(3 * t + 2);
    const xa = pos.getX(a), xb = pos.getX(b), xd = pos.getX(d);
    if (xa > capx - ON && xb > capx - ON && xd > capx - ON) slotsR.push(t);
    else if (xa < ON - capx && xb < ON - capx && xd < ON - capx) slotsL.push(t);
  }
  const verts: number[] = [];
  const local = new Map<number, number>();
  for (const t of slotsR)
    for (let k = 0; k < 3; k++) {
      const v = index.getX(3 * t + k);
      if (!local.has(v)) { local.set(v, verts.length); verts.push(v); }
    }
  const n = verts.length;
  if (n < 4 || slotsR.length !== n - 2 || slotsL.length !== slotsR.length) return false;

  // The left cap is the right one mirrored: pair its vertices by (y, z).
  const yz = (v: number) => `${Math.round(pos.getY(v) * 1e6)},${Math.round(pos.getZ(v) * 1e6)}`;
  const leftAt = new Map<string, number>();
  for (const t of slotsL) for (let k = 0; k < 3; k++) { const v = index.getX(3 * t + k); leftAt.set(yz(v), v); }
  const mirror = verts.map((v) => leftAt.get(yz(v)));
  if (mirror.some((v) => v === undefined) || leftAt.size !== n) return false;

  const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n);
  const CX = new Float64Array(n), CY = new Float64Array(n);
  const cp: [number, number] = [0, 0];
  verts.forEach((v, i) => {
    X[i] = pos.getX(v); Y[i] = pos.getY(v); Z[i] = pos.getZ(v);
    crownPoint(st, c, X[i], Y[i], Z[i], cp);
    CX[i] = cp[0]; CY[i] = cp[1];
  });
  // In the cap's own plane: (z, y).
  const turn = (p: number, q: number, r: number) =>
    (Z[q] - Z[p]) * (Y[r] - Y[p]) - (Y[q] - Y[p]) * (Z[r] - Z[p]);
  let tris = slotsR.map((t) => [0, 1, 2].map((k) => local.get(index.getX(3 * t + k))!));

  /** Lawson: re-cut strictly convex quads along their other diagonal for
   *  as long as `better` says so. Every swap lowers a bounded total, so it
   *  stops; the pass cap is a guard, not a budget. */
  const lawson = (better: (a: number, b: number, cc: number, d: number, t1: number[], t2: number[]) => boolean) => {
    for (let pass = 0; pass < 4000; pass++) {
      const edges = new Map<number, number[]>();
      tris.forEach((t, ti) => {
        for (let k = 0; k < 3; k++) {
          const i = t[k], j = t[(k + 1) % 3];
          const key = i < j ? i * n + j : j * n + i;
          const e = edges.get(key);
          if (e) e.push(ti); else edges.set(key, [ti]);
        }
      });
      const used = new Uint8Array(tris.length);
      let swaps = 0;
      for (const [key, ts] of edges) {
        if (ts.length !== 2 || used[ts[0]] || used[ts[1]]) continue;
        let a = Math.floor(key / n), b = key % n;
        const t1 = tris[ts[0]], t2 = tris[ts[1]];
        const cc = t1.find((v) => v !== a && v !== b)!, d = t2.find((v) => v !== a && v !== b)!;
        if (turn(a, b, cc) < 0) [a, b] = [b, a];
        if (turn(cc, a, d) <= 0 || turn(d, b, cc) <= 0) continue; // only a strictly convex quad
        if (!better(a, b, cc, d, t1, t2)) continue;
        tris[ts[0]] = [cc, a, d];
        tris[ts[1]] = [cc, d, b];
        used[ts[0]] = used[ts[1]] = 1;
        swaps++;
      }
      if (!swaps) return true;
    }
    return false;
  };

  // 1. Constrained Delaunay, by flips from earcut's cut: the outline edges
  //    are never interior, so they are never flipped.
  const inCircle = (a: number, b: number, cc: number, d: number) => {
    const adx = Z[a] - Z[d], ady = Y[a] - Y[d], bdx = Z[b] - Z[d], bdy = Y[b] - Y[d];
    const cdx = Z[cc] - Z[d], cdy = Y[cc] - Y[d];
    return (adx * adx + ady * ady) * (bdx * cdy - cdx * bdy) -
      (bdx * bdx + bdy * bdy) * (adx * cdy - cdx * ady) +
      (cdx * cdx + cdy * cdy) * (adx * bdy - bdx * ady);
  };
  if (!lawson((a, b, cc, d) => inCircle(cc, a, b, d) > 1e-18)) return false;

  // 2. Toward the crown. A triangle's cost is how far its facet (the plane
  //    through its three crowned corners) sits from the crowned surface,
  //    squared, over its area — build_assets.py's _fit_to_crown.
  const memo = new Map<number, [number, number]>();
  const cost = (a: number, b: number, cc: number): [number, number] => {
    const s0 = Math.min(a, b, cc), s2 = Math.max(a, b, cc), s1 = a + b + cc - s0 - s2;
    const key = (s0 * n + s1) * n + s2;
    const hit = memo.get(key);
    if (hit) return hit;
    const L = (p: number, q: number) => Math.hypot(X[p] - X[q], Y[p] - Y[q], Z[p] - Z[q]);
    const edge = Math.max(L(a, b), L(b, cc), L(cc, a));
    const area = 0.5 * Math.abs(turn(a, b, cc));
    const lat = flankLattice(Math.min(40, Math.max(2, Math.ceil(edge / FLANK_SAMPLE))));
    let sum = 0;
    for (let i = 0; i < lat.length; i += 3) {
      const l0 = lat[i], l1 = lat[i + 1], l2 = lat[i + 2];
      crownPoint(st, c,
        l0 * X[a] + l1 * X[b] + l2 * X[cc],
        l0 * Y[a] + l1 * Y[b] + l2 * Y[cc],
        l0 * Z[a] + l1 * Z[b] + l2 * Z[cc], cp);
      const gx = cp[0] - (l0 * CX[a] + l1 * CX[b] + l2 * CX[cc]);
      const gy = cp[1] - (l0 * CY[a] + l1 * CY[b] + l2 * CY[cc]);
      sum += gx * gx + gy * gy;
    }
    const out: [number, number] = [area * sum / (lat.length / 3), (2 * area) / Math.max(edge, 1e-12)];
    memo.set(key, out);
    return out;
  };
  if (!lawson((a, b, cc, d, t1, t2) => {
    const n1 = cost(cc, a, d), n2 = cost(cc, d, b);
    if (n1[1] < FLANK_THIN || n2[1] < FLANK_THIN) return false;
    const was = cost(t1[0], t1[1], t1[2])[0] + cost(t2[0], t2[1], t2[2])[0];
    return n1[0] + n2[0] < was * (1 - 1e-6) - 1e-15;
  })) return false;

  // 3. Back into the same slots: the right flank faces +x, the left is the
  //    same triangles mirrored and turned over, so the two stay twins.
  const arr = index.array as Uint16Array | Uint32Array;
  tris.forEach(([a, b, cc], i) => {
    // +x facing: the (y, z) cross product of the cap triangle.
    const nx = (Y[b] - Y[a]) * (Z[cc] - Z[a]) - (Z[b] - Z[a]) * (Y[cc] - Y[a]);
    if (nx < 0) [b, cc] = [cc, b];
    const r = slotsR[i], l = slotsL[i];
    arr[3 * r] = verts[a]; arr[3 * r + 1] = verts[b]; arr[3 * r + 2] = verts[cc];
    arr[3 * l] = mirror[a]!; arr[3 * l + 1] = mirror[cc]!; arr[3 * l + 2] = mirror[b]!;
  });
  index.needsUpdate = true;
  return true;
}

/** The crowns whose shells get fitFlankToCrown: the nine bodies. A canopy's
 *  and a roof's flanks are left as earcut cut them. */
const FIT_FLANK = new Set<CrownSpec>(Object.values(CROWN_BY_STYLE).map((s) => s.body));

'''
s = s.replace(old_head, new_block)
s = s.replace("""  geo.rotateY(-Math.PI / 2);
  if (crown) crownShell(geo, crown);""", """  geo.rotateY(-Math.PI / 2);
  if (crown && FIT_FLANK.has(crown)) geo.userData.flankFit = fitFlankToCrown(geo, crown);
  if (crown) crownShell(geo, crown);""")
open(p, 'w').write(s)
print("ok")
