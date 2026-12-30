#!/usr/bin/env python3
"""Demon Hunter: the Black Demon rebuilt at the quality of the new cars, still on three wheels.

    python3.13 tools/blender/build_demon_hunter.py --wheels <black-demon.glb> --out <dir> --clay     # shape only, five views
    python3.13 tools/blender/build_demon_hunter.py --wheels <black-demon.glb> --game public/models/whole-demon.glb   # the car the game loads
    python3.13 tools/blender/render_flagship.py --dir <dir> --only demon-hunter                      # the pictures (it calls build() here)

An original body: one giant wheel in the nose, two cheeks with horn-shaped lamps either side of
it, a low glass cabin, and wide hips over the big rear tyres. The wheels are the game's own, at the
places and sizes the game gives them (exported by tools/shots/export-cars.mjs --only black-demon).

HOW THE BODY IS MADE. It is a field: a function of space that is negative inside the car. Volumes
(tub, cabin, cheeks, hips) are joined with smooth minimums, which is what puts a real radius where
they meet; arches, the wheel slot and the intakes are cut out with smooth maximums. The surface is
taken off a grid (surface nets), each point is then walked onto the exact surface, and the shading
normals are the field's own gradient, so a reflection runs over the body without a ripple whatever
the grid. Glass, lamps, grilles and trim are cut out of that skin along exact lines.

Frame: studio.py's. Metres, Z up, nose toward -Y, the car's left is +X.
"""
import argparse, math, os, sys, time

import bpy
import numpy as np
from mathutils import Matrix, Vector

RES = 0.008      # grid spacing in metres for the finished car
ap = argparse.ArgumentParser()
ap.add_argument("--wheels", required=True, help="the game's Black Demon as a GLB: its wheels are used, nothing else")
ap.add_argument("--out", default=".")
ap.add_argument("--game", default="", help="write the light version the game loads to this .glb (src/game/wholecar.ts reads it)")
ap.add_argument("--res", type=float, default=0.008, help="grid spacing in metres")
ap.add_argument("--clay", action="store_true", help="the bare shape in clay from five sides, at a coarse grid")
ap.add_argument("--views", default="hero,side,front,rear,top")
args = None
T0 = time.time()


def log(*a):
    print("[hunter]", *a, flush=True)


# ---- The wheels the body has to fit (metres, from the game's own export) --------------------------
FRONT = dict(y=-2.053, z=0.583, r=0.583, half=0.206)
TAIL_RAKE = 0.07      # how far the tail leans back per metre of height; more, and it faces the ground and stays black
REAR = dict(x=0.988, y=1.205, z=0.475, r=0.475, half=0.168)


# ---- Small mathematics ---------------------------------------------------------------------------
class Curve:
    """A smooth line through points (natural cubic spline: its curvature is continuous)."""

    def __init__(self, *pts):
        self.x = np.array([p[0] for p in pts], np.float64); self.y = np.array([p[1] for p in pts], np.float64)
        n = len(self.x); h = np.diff(self.x)
        A = np.zeros((n, n)); b = np.zeros(n); A[0, 0] = A[-1, -1] = 1.0
        for i in range(1, n - 1):
            A[i, i - 1], A[i, i], A[i, i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
            b[i] = 6 * ((self.y[i + 1] - self.y[i]) / h[i] - (self.y[i] - self.y[i - 1]) / h[i - 1])
        self.m = np.linalg.solve(A, b); self.h = h

    def __call__(self, t):
        t = np.clip(t, self.x[0], self.x[-1]); i = np.clip(np.searchsorted(self.x, t) - 1, 0, len(self.h) - 1)
        h, a, c = self.h[i], self.x[i + 1] - t, t - self.x[i]
        return ((self.m[i] * a ** 3 + self.m[i + 1] * c ** 3) / (6 * h) + (self.y[i] / h - self.m[i] * h / 6) * a
                + (self.y[i + 1] / h - self.m[i + 1] * h / 6) * c).astype(np.float32)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * h * k / 6.0


def smax(a, b, k):
    return -smin(-a, -b, k)


def section(u, v, n):
    """Distance to a superellipse, given |x|/halfwidth etc. as (value, half size) pairs."""
    (x, w), (z, h) = u, v
    A, B = np.abs(x) / w + 1e-6, np.abs(z) / h + 1e-6
    q = (A ** n + B ** n) ** (1.0 / n)
    g = q ** (1.0 - n) * np.sqrt((A ** (n - 1) / w) ** 2 + (B ** (n - 1) / h) ** 2)
    return (q - 1.0) / np.maximum(g, 1e-3)


def cylinder_x(y, z, cy, cz, r):
    return np.sqrt((y - cy) ** 2 + (z - cz) ** 2) - r


# ---- The body ------------------------------------------------------------------------------------
TUB_W = Curve((-1.75, 0.64), (-1.35, 0.76), (-0.9, 0.845), (-0.4, 0.875), (0.1, 0.885), (0.6, 0.90), (1.2, 0.93), (1.8, 0.90), (2.3, 0.84))
TUB_TOP = Curve((-1.75, 0.655), (-1.45, 0.735), (-1.1, 0.805), (-0.7, 0.845), (-0.2, 0.860), (0.4, 0.885), (1.0, 0.930), (1.6, 0.925), (2.3, 0.865))
TUB_BOTTOM = Curve((-1.75, 0.15), (-1.0, 0.13), (0.0, 0.125), (1.2, 0.135), (1.75, 0.19), (2.3, 0.38))
CAB_TOP = Curve((-1.20, 0.72), (-0.95, 0.835), (-0.60, 0.995), (-0.30, 1.100), (0.0, 1.158), (0.30, 1.172), (0.65, 1.145), (1.05, 1.075), (1.45, 0.985), (1.90, 0.860))
CAB_W = Curve((-1.20, 0.48), (-0.80, 0.62), (-0.40, 0.70), (0.05, 0.72), (0.50, 0.695), (0.95, 0.605), (1.40, 0.475), (1.90, 0.32))
CHEEK_X = Curve((-2.1, 0.570), (-1.7, 0.580), (-1.2, 0.60), (-0.5, 0.62))
CHEEK_W = Curve((-2.1, 0.270), (-1.8, 0.292), (-1.4, 0.305), (-0.9, 0.290), (-0.4, 0.26))
CHEEK_TOP = Curve((-2.1, 0.68), (-1.9, 0.745), (-1.65, 0.80), (-1.3, 0.835), (-0.9, 0.845), (-0.4, 0.85))
CHEEK_BOTTOM = Curve((-2.1, 0.17), (-1.7, 0.150), (-1.2, 0.14), (-0.4, 0.14))
# The shoulder line: where the top of the body meets its side in a crisp edge, from the lamp to the tail.
EDGE_X = Curve((-2.1, 0.800), (-1.7, 0.880), (-1.2, 0.905), (-0.6, 0.890), (0.0, 0.895), (0.45, 0.970), (0.85, 1.100), (1.25, 1.165), (1.7, 1.150), (2.3, 1.030))
EDGE_Z = Curve((-2.1, 0.625), (-1.8, 0.715), (-1.5, 0.765), (-1.1, 0.765), (-0.6, 0.735), (0.0, 0.745), (0.45, 0.835), (0.85, 0.985), (1.25, 1.078), (1.7, 1.024), (2.3, 0.858))
EDGE_SLOPE = Curve((-2.1, -0.48), (-1.75, -0.42), (-1.40, -0.08), (-1.0, 0.24), (-0.5, 0.40), (0.0, 0.44), (0.8, 0.27), (1.3, 0.22), (2.3, 0.22))


def body_parts(x, y, z):
    """Every volume and cut on its own: the surface knows by these which of them it belongs to."""
    ax = np.abs(x)
    # Tub: the length of the car, widest at mid height.
    top, bot = TUB_TOP(y), TUB_BOTTOM(y)
    tub = section((ax, TUB_W(y)), (z - (top + bot) / 2, (top - bot) / 2), 3.4)
    tub = smax(tub, -1.62 - y, 0.10)
    # Cabin: a teardrop that leans in toward the roof.
    t = np.clip((z - 0.72) / 0.45, 0.0, 1.0); lean = 1.0 - 0.27 * t * t * (3 - 2 * t)
    ct = CAB_TOP(y)
    cab = section((ax, CAB_W(y) * lean), (z - 0.58, np.maximum(ct - 0.58, 0.05)), 2.8)
    cab = smax(cab, np.maximum(-1.22 - y, y - 1.92), 0.10)
    # Cheeks: either side of the front wheel, their faces raked back and outward.
    ctop, cbot = CHEEK_TOP(y), CHEEK_BOTTOM(y)
    cx = CHEEK_X(y) - 0.10 * (z - 0.5)
    cheek = section((ax - cx, CHEEK_W(y)), (z - (ctop + cbot) / 2, (ctop - cbot) / 2), 3.6)
    face = (-2.02 + 0.50 * np.clip(ax - 0.34, 0, 1) + 0.46 * np.clip(z - 0.24, 0, 1)) - y      # the raked front plane
    cheek = smax(cheek, face * 0.80, 0.055)
    cheek = smax(cheek, y + 0.35, 0.3)
    # Hips: over the rear tyres, swelling out of the doors.
    hx, hy, hz = (ax - 0.870) / 0.345, (y - 1.20) / 1.08, (z - 0.58) / 0.566
    q = (np.abs(hx) ** 2.8 + np.abs(hy) ** 2.3 + np.abs(hz) ** 2.8 + 1e-9) ** (1 / 2.6)
    hip = (q - 1.0) * 0.35
    low = smin(smin(tub, cheek, 0.14), hip, 0.22)
    # The shoulder line, and the side turning under below it.
    ez, ex, m = EDGE_Z(y), EDGE_X(y), EDGE_SLOPE(y)
    # Ahead of the windscreen the slope turns over: the fenders are highest at their outer edge, so
    # from the front they stand up as two horns, with the wheel in the valley between them.
    low = smax(low, (z + m * np.maximum(ax, 0.30) - (ez + m * ex)) / np.sqrt(1 + m * m), 0.026)
    under = 0.30 * np.clip((0.46 - z) / 0.34, 0, 1) ** 1.5
    low = smax(low, ax - (ex + 0.004) + 0.30 * under, 0.035)
    # The doors are hollowed, and the hollow runs back into the intake.
    hollow = np.sqrt(((ax - 1.105) / 0.255) ** 2 + ((y + 0.16) / 0.80) ** 2 + ((z - 0.47 - 0.10 * (y + 0.16)) / 0.170) ** 2) - 1.0
    low = smax(low, -hollow * 0.19, 0.045)
    solid = smin(low, cab, 0.050)
    # The tail: cut off short, leaning back to a lip.
    tail = y - (2.12 + TAIL_RAKE * (z - 0.55))
    solid = smax(solid, tail, 0.030)
    solid = smax(solid, 0.128 - z, 0.03)
    # Cuts.
    # The slot widens behind the axle: at the game's full lock (27 degrees) the back of the tyre
    # swings 45 cm out from the centreline, and the cheeks have to be clear of it.
    back = np.clip(y - FRONT["y"], 0.0, 0.43)
    slot = smax(cylinder_x(y, z, FRONT["y"], FRONT["z"], 0.655), (ax - (0.283 + 0.485 * back)) * 0.90, 0.03)
    # Taller than it is long: leaning and squatting together, the game's springs bring the fender
    # 82 mm down over the tyre.
    arch = smax(cylinder_x(y, REAR["z"] + (z - REAR["z"]) / np.where(z > REAR["z"], 1.064, 1.0), REAR["y"], REAR["z"], 0.530), 0.745 - ax, 0.03)
    s, c = math.sin(0.34), math.cos(0.34)
    iy, iz = (y - 0.43) * c + (z - 0.57) * s, -(y - 0.43) * s + (z - 0.57) * c
    q3 = np.sqrt(np.maximum(np.abs(iy) - 0.055, 0) ** 2 + np.maximum(np.abs(iz) - 0.150, 0) ** 2) - 0.040
    intake = smax(q3, 0.835 - ax, 0.02)
    # The diffuser's tunnel.
    tunnel = np.maximum(ax - 0.62, z - (0.17 + 0.52 * np.clip(y - 1.62, 0, 1)))
    return dict(solid=solid, slot=slot, arch=arch, intake=intake, tunnel=tunnel, cab=cab, low=low)


def field(x, y, z):
    p = body_parts(x, y, z)
    # A lip needs a radius the grid can carry (two cells or more), or its edge comes out ragged.
    d = smax(p["solid"], -p["slot"], 0.040)
    d = smax(d, -p["arch"], 0.040)
    d = smax(d, -p["intake"], 0.045)
    return smax(d, -p["tunnel"], 0.030)


def gradient(fn, P, e=0.0012):
    g = np.empty_like(P)
    for k in range(3):
        a, b = P.copy(), P.copy(); a[:, k] += e; b[:, k] -= e
        g[:, k] = (fn(a[:, 0], a[:, 1], a[:, 2]) - fn(b[:, 0], b[:, 1], b[:, 2])) / (2 * e)
    return g


# ---- Field to surface ----------------------------------------------------------------------------
def surface(fn, lo, hi, h):
    """Surface nets: one point per cell the surface passes through, one quad per grid edge it cuts,
    then every point walked onto the exact surface. Returns points, quads (outward), unit normals."""
    half = np.arange(h / 2, hi[0] + h, h, dtype=np.float32)      # the car is the same left and right: work out one side
    ax = [np.concatenate([-half[::-1], half])] + [np.arange(lo[k], hi[k] + h, h, dtype=np.float32) for k in (1, 2)]
    X, Y, Z = np.meshgrid(half, ax[1], ax[2], indexing="ij")
    f = np.empty(X.shape, np.float32)
    for i in range(0, X.shape[1], 24):      # in slices, to keep memory low
        f[:, i:i + 24] = fn(X[:, i:i + 24], Y[:, i:i + 24], Z[:, i:i + 24])
    f = np.concatenate([f[::-1], f]); del X, Y, Z
    n = np.array(f.shape) - 1; inside = f < 0
    count = np.zeros(n, np.int8); acc = np.zeros((*n, 3), np.float32)
    base = [slice(0, m) for m in n]
    for axis in range(3):
        o = [a for a in range(3) if a != axis]
        for d0 in (0, 1):
            for d1 in (0, 1):
                s = [None] * 3; e = [None] * 3
                s[axis], e[axis] = slice(0, n[axis]), slice(1, n[axis] + 1)
                for a, d in zip(o, (d0, d1)):
                    s[a] = e[a] = slice(d, n[a] + d)
                fa, fb = f[tuple(s)], f[tuple(e)]
                cut = inside[tuple(s)] != inside[tuple(e)]
                t = np.where(cut, fa / np.where(cut, fa - fb, 1.0), 0.0)
                count += cut
                acc[..., axis] += t * cut
                acc[..., o[0]] += d0 * cut; acc[..., o[1]] += d1 * cut
    live = count > 0
    idx = np.full(n, -1, np.int64); idx[live] = np.arange(int(live.sum()))
    cell = np.argwhere(live).astype(np.float32)
    P = (cell + acc[live] / count[live][:, None]) * h + np.array([ax[0][0], ax[1][0], ax[2][0]], np.float32)
    quads = []
    for axis in range(3):
        o = [a for a in range(3) if a != axis]
        s = [slice(1, m) for m in n]; s[axis] = slice(0, n[axis]); e = list(s); e[axis] = slice(1, n[axis] + 1)
        a, b = inside[tuple(s)], inside[tuple(e)]; cut = np.argwhere(a != b); flip = a[a != b]
        cut[:, o[0]] += 1; cut[:, o[1]] += 1
        ring = []
        for d0, d1 in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
            c = cut.copy(); c[:, o[0]] += d0; c[:, o[1]] += d1; ring.append(idx[c[:, 0], c[:, 1], c[:, 2]])
        q = np.stack(ring, 1)
        turn = flip if axis != 1 else ~flip
        q[~turn] = q[~turn][:, ::-1]
        quads.append(q)
    Q = np.concatenate(quads); P = P.astype(np.float64)
    for _ in range(8):
        g = gradient(fn, P); d = fn(P[:, 0], P[:, 1], P[:, 2]).astype(np.float64)
        step = d[:, None] * g / np.maximum((g * g).sum(1), 0.05)[:, None]
        P -= np.clip(step, -0.6 * h, 0.6 * h)
    g = gradient(fn, P); N = g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]
    return P, Q, N


def mesh_object(name, P, faces, N=None, mats=()):
    me = bpy.data.meshes.new(name)
    faces = np.asarray(faces)
    me.from_pydata(P.tolist() if hasattr(P, "tolist") else P, [], faces.tolist())
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    if N is not None:
        me.normals_split_custom_set_from_vertices(N.tolist())
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


# ---- The game's wheels ---------------------------------------------------------------------------
def wheels(glb):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb, import_pack_images=True, merge_vertices=False, import_shading="NORMALS")
    bpy.context.view_layer.update()
    kept = []
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type != "MESH":
            continue
        ps = [o.matrix_world @ Vector(c) for c in o.bound_box]
        lo, hi = Vector(map(min, *ps)), Vector(map(max, *ps)); c = (lo + hi) / 2
        names = [m.name.split(".")[0] if m else "" for m in o.data.materials]
        wheel = any(n.startswith(("tire", "rim", "disc", "caliper")) for n in names)
        front = abs(c.x) < 0.35 and abs(c.y - FRONT["y"]) < 0.35 and hi.y - lo.y < 1.25
        rear = abs(c.x) > 0.6 and abs(c.y - REAR["y"]) < 0.35 and hi.y - lo.y < 1.05
        if wheel and (front or rear):
            m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m; kept.append(o)
    for o in [o for o in bpy.data.objects if o not in before and o not in kept]:
        bpy.data.objects.remove(o, do_unlink=True)
    log(f"wheels: {len(kept)} parts")
    return kept


# ---- Cutting the skin ------------------------------------------------------------------------------
# A piece of skin is (points, normals, triangles). Everything on the car that is not paint is cut
# out of it along a line g = 0, so an edge is exact and the two sides still share their normals.
def cut(piece, g):
    """Split a piece where g(points, normals) changes sign: (where g > 0, where g <= 0)."""
    P, N, T = piece
    if not len(T):
        return piece, piece
    v = np.asarray(g(P, N), np.float64); v = np.where(np.abs(v) < 1e-9, 1e-9, v)
    up = v > 0; k = up[T].sum(1)
    pos, neg, mix = T[k == 3], T[k == 0], T[(k == 1) | (k == 2)]
    if len(mix):
        lone = np.where(up[mix].sum(1)[:, None] == 1, up[mix], ~up[mix]).argmax(1); r = np.arange(len(mix))
        a, b, c = mix[r, lone], mix[r, (lone + 1) % 3], mix[r, (lone + 2) % 3]
        M = len(P)
        key = np.concatenate([np.minimum(a, b) * M + np.maximum(a, b), np.minimum(a, c) * M + np.maximum(a, c)])
        uniq, inv = np.unique(key, return_inverse=True); i, j = uniq // M, uniq % M
        t = (v[i] / (v[i] - v[j]))[:, None]
        Q = P[i] + (P[j] - P[i]) * t; R = N[i] + (N[j] - N[i]) * t; R /= np.linalg.norm(R, axis=1)[:, None]
        P, N = np.concatenate([P, Q]), np.concatenate([N, R])
        ab, ac = inv[:len(mix)] + M, inv[len(mix):] + M
        one = np.stack([a, ab, ac], 1); two = np.concatenate([np.stack([ab, b, c], 1), np.stack([ab, c, ac], 1)])
        lone_up = up[a]
        pos = np.concatenate([pos, one[lone_up], two[np.tile(~lone_up, 2)]]); neg = np.concatenate([neg, one[~lone_up], two[np.tile(lone_up, 2)]])
    return (P, N, pos), (P, N, neg)


def region(piece, *gs, only=None):
    """The part where every g is positive, and all the rest. `only` keeps the knife to a zone: whole
    triangles outside it are left alone, so no cut line crosses a panel where nothing is cut out."""
    rest = []
    if only is not None:
        near = (np.asarray(only(piece[0], piece[1])) > 0)[piece[2]].all(1)
        rest.append((piece[0], piece[1], piece[2][~near])); piece = (piece[0], piece[1], piece[2][near])
    for g in gs:
        piece, out = cut(piece, g); rest.append(out)
    P, N = piece[0], piece[1]                     # later points extend the earlier list, so indices still hold
    return piece, (P, N, np.concatenate([r[2] for r in rest]))


def tidy(piece):
    P, N, T = piece
    used, inv = np.unique(T, return_inverse=True)
    return P[used], N[used], inv.reshape(T.shape)


def thinned(piece, keep):
    """The same surface in fewer triangles, for the game. Flat panels thin out; lips and curves keep
    theirs; the outline is not touched, so two pieces still meet point for point. The points left are
    walked back onto the exact surface and take its exact normals."""
    P, N, T = tidy(piece)
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); key = np.sort(E, 1); u, cnt = np.unique(key[:, 0] * len(P) + key[:, 1], return_counts=True)
    edge = np.zeros(len(P), bool); lone = u[cnt == 1]; edge[lone // len(P)] = edge[lone % len(P)] = True
    if (~edge).sum() < 60:
        return P, N, T
    o = mesh_object("thin", P, T); g = o.vertex_groups.new(name="free"); g.add(np.flatnonzero(~edge).tolist(), 1.0, "REPLACE")
    m = o.modifiers.new("thin", "DECIMATE"); m.ratio = keep; m.vertex_group = "free"; m.use_collapse_triangulate = True
    bpy.context.view_layer.update(); me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    Q = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", Q); Q = Q.reshape(-1, 3); me.calc_loop_triangles(); F = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get("vertices", F); F = F.reshape(-1, 3)
    bpy.data.objects.remove(o, do_unlink=True)
    # Which points are the outline's own (float32 in the mesh, so matched to a tenth of a millimetre)?
    old = {tuple(k): i for i, k in zip(np.flatnonzero(edge), np.round(P[edge] * 1e4).astype(np.int64).tolist())}
    own = np.array([old.get(tuple(k), -1) for k in np.round(Q * 1e4).astype(np.int64).tolist()]); free = own < 0
    if np.abs(field(P[:, 0], P[:, 1], P[:, 2])).max() < 2e-3:      # not for a floor sunk below the skin
        for _ in range(8):
            G = gradient(field, Q[free]); d = field(Q[free][:, 0], Q[free][:, 1], Q[free][:, 2]).astype(np.float64); Q[free] -= np.clip(d[:, None] * G / np.maximum((G * G).sum(1), 0.05)[:, None], -0.02, 0.02)
    G = gradient(field, Q); M = G / np.maximum(np.linalg.norm(G, axis=1), 1e-9)[:, None]
    Q[~free], M[~free] = P[own[~free]], N[own[~free]]
    return Q, M, F


def sink(piece, depth):
    P, N, T = piece
    return P - N * depth, N, T


def rim_wall(piece, depth):
    """The wall round a recess: from the edge of a piece straight in."""
    P, N, T = piece
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); key = np.sort(E, 1)
    _, inv, cnt = np.unique(key[:, 0] * len(P) + key[:, 1], return_inverse=True, return_counts=True)
    E = E[cnt[inv] == 1]
    A, B = P[E[:, 0]], P[E[:, 1]]; C, D = A - N[E[:, 0]] * depth, B - N[E[:, 1]] * depth
    n = len(E); V = np.concatenate([A, B, C, D]); i = np.arange(n)
    return V, np.stack([i, i + n, i + 3 * n, i + 2 * n], 1)


# ---- Parts ---------------------------------------------------------------------------------------
LIGHT = False      # the game's version: same shapes, fewer sides, no bevels
THIN = {True: 0.30, False: 0.05}        # how much of the skin's mesh the game's version keeps: painted and glass panels, and the dark parts nobody sees a reflection in


def finish(o, angle=32, bevel=0.0):
    me = o.data
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool)); me.set_sharp_from_angle(angle=math.radians(angle))
    if bevel and not LIGHT:
        b = o.modifiers.new("edge", "BEVEL"); b.width = bevel; b.segments = 2; b.limit_method = "ANGLE"; b.angle_limit = math.radians(angle); b.harden_normals = True
    return o


def slab(name, pts, thick, put, mat, bevel=0.002):
    """A plate cut to an outline: `put` takes (u, v, height) to the car."""
    n = len(pts); V = [put(u, v, 0.0) for u, v in pts] + [put(u, v, thick) for u, v in pts]
    F = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.materials.append(mat)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return finish(o, 32, bevel)


def tube(name, pts, radius, mat, seg=14):
    if LIGHT:
        seg, keep = 5, max(1, len(pts) // 9); radius = radius if isinstance(radius, (int, float)) else list(radius)[::keep] + [list(radius)[-1]] * ((len(pts) - 1) % keep > 0)
        pts = list(pts)[::keep] + [list(pts)[-1]] * ((len(pts) - 1) % keep > 0)
    pts = [Vector(p) for p in pts]; n = len(pts); radius = [radius] * n if isinstance(radius, (int, float)) else list(radius)
    V, F = [], []; up = Vector((0, 0, 1))
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        s = d.cross(up); s = s.normalized() if s.length > 1e-4 else Vector((1, 0, 0)); u = s.cross(d)
        for k in range(seg):
            a = 2 * math.pi * k / seg; V.append(p + (s * math.cos(a) + u * math.sin(a)) * radius[i])
    for i in range(n - 1):
        for k in range(seg):
            F.append((i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k))
    F += [tuple(range(seg))[::-1], tuple(range((n - 1) * seg, n * seg))]
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return finish(o, 50)


def turned(name, profile, at, axis, mat, seg=48):
    """A round part from (radius, distance along the axis) points."""
    seg = seg if seg < 10 or not LIGHT else 14
    at, d = Vector(at), Vector(axis).normalized(); s = d.orthogonal().normalized(); u = d.cross(s); V, F = [], []
    for r, h in profile:
        for k in range(seg):
            a = 2 * math.pi * k / seg; V.append(tuple(at + d * h + (s * math.cos(a) + u * math.sin(a)) * max(r, 1e-4)))
    for i in range(len(profile) - 1):
        for k in range(seg):
            F.append((i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k))
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return finish(o, 40)


def cast_many(O, d, reach=1.0, n=260):
    """Where each of many parallel lines first meets the car (nan where one misses)."""
    O = np.asarray(O, float); d = np.array(d, float); d /= np.linalg.norm(d); t = np.linspace(0, reach, n)
    Q = (O[:, None, :] + t[None, :, None] * d).reshape(-1, 3).astype(np.float32)
    f = field(Q[:, 0], Q[:, 1], Q[:, 2]).reshape(len(O), n) < 0; i = f.argmax(1); ok = f.any(1) & (i > 0)
    a, b = t[np.maximum(i - 1, 0)], t[i]
    for _ in range(16):
        m = (a + b) / 2; q = (O + m[:, None] * d).astype(np.float32); inside = field(q[:, 0], q[:, 1], q[:, 2]) < 0
        a, b = np.where(inside, a, m), np.where(inside, m, b)
    R = O + b[:, None] * d; R[~ok] = np.nan
    return R


def cast(o, d, reach=2.0, n=900):
    """Where a line first meets the car."""
    o, d = np.array(o, float), np.array(d, float); d /= np.linalg.norm(d)
    t = np.linspace(0, reach, n); Q = (o + t[:, None] * d).astype(np.float32); f = field(Q[:, 0], Q[:, 1], Q[:, 2]); i = int(np.argmax(f < 0))
    if f[i] >= 0 or i == 0:
        return None
    a, b = t[i - 1], t[i]
    for _ in range(18):
        m = (a + b) / 2; q = (o + m * d).astype(np.float32); a, b = (a, m) if field(q[:1], q[1:2], q[2:3])[0] < 0 else (m, b)
    return o + b * d


# ---- The horned mark (the shapes of demonMarkTexture() in src/game/cars.ts, as render_emblem.py has them)
def mark_shapes():
    P = lambda x, y: ((x - 128.0) / 256.0, (128.0 - y) / 256.0)

    def quad(p0, c, p1, n=14):
        return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]) for t in (i / n for i in range(n))]
    horns = [[P(x, y) for x, y in quad((128 + s * 46, 106), (128 + s * 124, 88), (128 + s * 116, 18)) + quad((128 + s * 116, 18), (128 + s * 88, 60), (128 + s * 60, 76))] for s in (-1, 1)]
    skull = [P(x, y) for x, y in [(128, 238), (72, 160), (56, 102)] + quad((56, 102), (128, 58), (200, 102)) + [(200, 102), (184, 160)]]
    eyes = [[P(128 + s * a, b) for a, b in ((26, 114), (74, 130), (68, 152), (30, 134))] for s in (-1, 1)]
    teeth = [[P(98 + i * 10 + 0.8, 176), P(98 + i * 10 + 9.2, 176), P(98 + i * 10 + 5, 196)] for i in range(6)]
    return horns + [skull], eyes + teeth


def grown(pts, by):
    """An outline moved outward."""
    n = len(pts); area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n)); s = 1 if area > 0 else -1; out = []
    for i in range(n):
        (ax, ay), (bx, by_), (cx, cy) = pts[i - 1], pts[i], pts[(i + 1) % n]
        d1, d2 = Vector((bx - ax, by_ - ay)), Vector((cx - bx, cy - by_)); d1 = d1.normalized() if d1.length > 1e-9 else d2.normalized(); d2 = d2.normalized() if d2.length > 1e-9 else d1
        m = Vector((d1.y + d2.y, -d1.x - d2.x)) * s; k = m.length; m = m / max(k, 0.7) * min(1 / max(k / 2, 0.5), 2.0) if k > 1e-6 else Vector((0, 0))
        out.append((bx + m.x * by, by_ + m.y * by))
    return out


def decal(name, pts, put, mat, out):
    """A flat shape laid on the skin: `put` takes arrays (u, v) to points on it, `out` is the way it
    faces (the game draws one side of a triangle only)."""
    import bmesh
    bm = bmesh.new(); vs = [bm.verts.new((u, v, 0)) for u, v in pts]; f = bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=[f], ngon_method="EAR_CLIP")
    for _ in range(1 if LIGHT else 2):      # halve every edge twice, so a flat shape can follow a curved panel
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > (0.12 if LIGHT else 0.05)], cuts=1); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], ngon_method="EAR_CLIP")
    vs = list(bm.verts); W = put(np.array([v.co.x for v in vs]), np.array([v.co.y for v in vs]))
    for v, w in zip(vs, W):
        v.co = tuple(w)
    bm.normal_update()
    for f in [f for f in bm.faces if f.normal.dot(Vector(out)) < 0]:
        f.normal_flip()
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return finish(o, 40)


# ---- The finished car ----------------------------------------------------------------------------
# The eyes: slim at the wheel, rising to a point at the outer corner, under the brow of the fender.
EYE_TOP = Curve((0.36, 0.425), (0.45, 0.481), (0.60, 0.577), (0.72, 0.655), (0.835, 0.722))
EYE_LOW = Curve((0.36, 0.392), (0.45, 0.396), (0.60, 0.466), (0.72, 0.560), (0.835, 0.722))
CUTS = ("slot", "arch", "intake", "tunnel")


def tail_y(z, back=0.0):
    return 2.12 + TAIL_RAKE * (z - 0.55) - back


def build(kit, glb, res=RES, light=False):
    """The finished car. `kit` is render_flagship.py's namespace: its materials, cabin and helpers.
    `light` leaves out the wheels and the cabin (the game has its own) and builds the parts plainer."""
    global LIGHT
    LIGHT = light
    new, lin_ = kit["new_mat"], kit["hex_lin"]
    paint = kit["paint_material"](lin_("#1e1c22"), "gloss")      # never under sRGB 25: a blacker black is a hole
    trim = new("hero-trim", lin_("#17171a"), 0.0, 0.24, 1.0, 0.04)
    liner = new("hero-liner", lin_("#0b0b0c"), 0.0, 0.9, spec=0.1)
    gap = new("hero-gap", (0.0008, 0.0008, 0.0009), 0.0, 1.0, spec=0.0)
    housing = new("hero-lamp-housing", lin_("#101113"), 0.0, 0.35, spec=0.2)
    chrome = new("hero-reflector", (0.55, 0.55, 0.58), 1.0, 0.16)
    steel = new("hero-arm", lin_("#3a3b40"), 1.0, 0.34)
    ember = new("hero-ember", lin_("#c4260e"), 0.0, 0.35, 1.0, 0.05)
    eb = kit["bsdf_of"](ember); eb.inputs["Emission Color"].default_value = (1.0, 0.11, 0.02, 1.0); eb.inputs["Emission Strength"].default_value = 0.22; ember.cycles.emission_sampling = "NONE"
    up1, up2, up3 = (0.0030, 0.0060, 0.0090) if light else (0.0012, 0.0026, 0.0040)      # how far a flat mark stands off the paint: the game's mesh is coarser, and its depth buffer too
    white = new("hero-mark", lin_("#efede8"), 0.0, 0.4, 1.0, 0.05); wb = kit["bsdf_of"](white)
    wb.inputs["Emission Color"].default_value = (1.0, 0.97, 0.92, 1.0); wb.inputs["Emission Strength"].default_value = 0.16; white.cycles.emission_sampling = "NONE"
    fang = new("hero-fang", lin_("#c9c6bf"), 1.0, 0.28)
    blue = new("exhaust-titanium", lin_("#a9b8ea"), 0.85, 0.38)
    soot = new("exhaust-bore", (0.004, 0.004, 0.004), 0.0, 0.9, spec=0.1)
    carbon, grille = kit["carbon_material"]("hero-carbon"), kit["grille_material"]("hero-grille")
    window = kit["glass_material"]("hero-window", (0.80, 0.88, 0.92), 0.42, 0.55)
    band = new("hero-seal", lin_("#0e0e10"), 0.0, 1.0, spec=0.0)
    cover = kit["glass_material"]("hero-lamp-cover", (0.94, 0.97, 1.0), 0.93, 0.8)
    head = kit["lamp_material"]("hero-headlamp", (1.0, 0.95, 0.87), 5.0)
    tail = kit["lamp_material"]("hero-taillamp", (1.0, 0.012, 0.006), 1.5, (0.35, 0.004, 0.004))      # brighter, a red lamp burns to orange

    P, Q, N = surface(field, (-1.30, -2.20, 0.06), (1.30, 2.36, 1.26), res)
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    log(f"skin: {len(P)} points, {len(T)} triangles, {time.time() - T0:.0f} s")
    skin, objs = (P, N, T), []

    def show(name, piece, mat):
        if len(piece[2]):
            A, B, C = thinned(piece, THIN[mat in (paint, trim, window)]) if LIGHT else tidy(piece); objs.append(mesh_object(name, A, C, B, (mat,)))

    def won_by(k):      # the part of the surface that one cut made
        def g(P, N):
            p = body_parts(P[:, 0], P[:, 1], P[:, 2]); return -p[k] - np.max([p["solid"]] + [-p[c] for c in CUTS if c != k], axis=0)
        return g
    X, Y, Z = (lambda P: np.abs(P[:, 0])), (lambda P: P[:, 1]), (lambda P: P[:, 2])
    shell = []      # everything but the canopy, for the inside
    for k, mat in (("slot", liner), ("arch", liner), ("tunnel", carbon)):
        piece, skin = region(skin, won_by(k)); show(f"well-{k}", piece, mat); shell.append(piece)
    piece, skin = region(skin, won_by("intake")); shell.append(piece)
    back, walls = region(piece, lambda P, N: 0.850 - X(P)); show("intake-mesh", back, grille); show("intake-walls", walls, carbon)

    # The cabin: one canopy, with a windscreen, side glass and a rear glass cut into it.
    def is_cab(P, N):
        p = body_parts(P[:, 0], P[:, 1], P[:, 2]); return p["low"] - p["cab"] - 0.003

    def across(P):      # 0 on the centreline, 1 at the canopy's widest
        t = np.clip((Z(P) - 0.72) / 0.45, 0, 1); return X(P) / (CAB_W(Y(P)) * (1.0 - 0.27 * t * t * (3 - 2 * t)))
    canopy, skin = region(skin, is_cab, lambda P, N: Z(P) - 0.70)
    if light:
        # The game has a view from the seat, and draws the outside of a skin only: without this the
        # driver looks through the floor. The same shell again, black, turned inwards.
        for piece in shell + [skin]:
            if len(piece[2]):
                A, B, C = thinned(piece, 0.03); objs.append(mesh_object("inside", A - B * 0.012, C[:, ::-1], -B, (liner,)))
        # And a bulkhead behind the face, or the backs of the lamps and the fangs show under the dash.
        x, z = np.linspace(-0.96, 0.96, 97), np.linspace(0.13, 0.86, 38); gx, gz = np.meshgrid(x, z); within = field(gx.ravel().astype(np.float32), np.full(gx.size, -1.32, np.float32), gz.ravel().astype(np.float32)).reshape(gx.shape) < -0.012
        V, F = [], []
        for r in range(len(z) - 1):      # one strip for every run of the row that is inside the skin
            row = np.concatenate([[False], within[r] & within[r + 1], [False]]).astype(int); d = np.diff(row)
            for a, b in zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1) - 1):
                if b > a:
                    i = len(V); V += [(x[b], -1.32, z[r]), (x[a], -1.32, z[r]), (x[a], -1.32, z[r + 1]), (x[b], -1.32, z[r + 1])]; F.append((i, i + 1, i + 2, i + 3))
        objs.append(mesh_object("inside", np.array(V), F, np.tile((0.0, 1.0, 0.0), (len(V), 1)), (liner,)))
        objs.append(tube("dash-line", [(x, -0.925 + 0.12 * x * x, 0.806 - 0.06 * x * x) for x in np.linspace(-0.42, 0.42, 15)], 0.0040, ember))      # further than the game camera's near plane
    pts = []
    for name, lines in (("screen", [(lambda P: 0.800 - across(P), 0.030), (lambda P: -0.235 - 0.05 * X(P) - Y(P), 0.016)]),
                        ("side", [(lambda P: across(P) - 0.850, 0.030), (lambda P: Y(P) + 0.80 - 0.0 * Z(P), 0.016), (lambda P: 0.80 - 0.9 * (Z(P) - 0.95) - Y(P), 0.016)]),
                        ("rear", [(lambda P: 0.780 - across(P), 0.030), (lambda P: Y(P) - 0.60, 0.016), (lambda P: 1.36 - Y(P), 0.016)])):
        pane, canopy = region(canopy, *[(lambda P, N, f=f: f(P)) for f, _ in lines])
        glass, edge = region(pane, lambda P, N: is_cab(P, N) - 0.016, *[(lambda P, N, f=f, m=m: f(P) - m) for f, m in lines])
        show(f"glass-{name}", glass, window); show(f"seal-{name}", edge, band); pts += [Vector(p) for p in tidy(glass)[0][::9]]
    show("canopy", canopy, trim)

    # The face.
    front = lambda P, N: -1.42 - Y(P)
    eye, skin = region(skin, lambda P, N: Z(P) - EYE_LOW(X(P)), lambda P, N: EYE_TOP(X(P)) - Z(P), lambda P, N: X(P) - 0.362, lambda P, N: 0.832 - X(P), only=front)
    eye = tidy(eye); show("eye-cover", eye, cover); show("eye-housing", sink(eye, 0.046), housing)
    V, F = rim_wall(eye, 0.046); objs.append(finish(mesh_object("eye-wall", V, F, None, (housing,)), 60))
    mouth, skin = region(skin, lambda P, N: X(P) - 0.392, lambda P, N: 0.800 - 0.14 * (Z(P) - 0.22) - X(P), lambda P, N: Z(P) - 0.232, lambda P, N: EYE_LOW(X(P)) - 0.060 - Z(P), only=front)
    mouth = tidy(mouth); show("mouth", sink(mouth, 0.040), grille)
    V, F = rim_wall(mouth, 0.040); objs.append(finish(mesh_object("mouth-wall", V, F, None, (liner,)), 60))

    # Carbon below, and the ember line above it.
    low, skin = region(skin, lambda P, N: 0.205 - Z(P)); show("sill", low, carbon)
    line, skin = region(skin, lambda P, N: 0.2125 - Z(P)); show("sill-line", line, ember)
    flank = lambda P, N: np.abs(N[:, 0]) - 0.35
    thin = lambda P: 0.0036 * np.clip((0.64 - Y(P)) / 0.5, 0, 1) * np.clip((Y(P) + 1.46) / 0.25, 0, 1)
    shoulder = lambda P: Z(P) - (EDGE_Z(Y(P)) - 0.050)
    line, skin = region(skin, lambda P, N: shoulder(P) + thin(P), lambda P, N: thin(P) - shoulder(P), only=lambda P, N: np.minimum(flank(P, N), np.minimum(0.44 - Y(P), Y(P) + 1.36))); show("shoulder-line", line, ember)

    # Shut lines: the doors, the front clamshell, the fuel flap.
    def door(P):
        return smax(smax(-0.80 + 0.31 * (Z(P) - 0.22) - Y(P), Y(P) - 0.215 - 0.03 * (Z(P) - 0.22), 0.05), 0.250 - Z(P), 0.05)

    def shut(name, d, *where):
        nonlocal skin
        line, skin = region(skin, lambda P, N: d(P) + 0.0023, lambda P, N: 0.0023 - d(P), only=lambda P, N: np.min([w(P, N) for w in where], axis=0)); show(name, line, gap)
    shut("shut-door", door, flank, lambda P, N: X(P) - 0.55)
    shut("shut-nose", lambda P: Y(P) + 1.27 - 0.70 * X(P) ** 2, lambda P, N: N[:, 2] - 0.30, lambda P, N: Z(P) - 0.55, lambda P, N: -0.60 - Y(P))
    shut("shut-flap", lambda P: np.sqrt((Y(P) - 0.72) ** 2 + (Z(P) - 0.865) ** 2) - 0.066, lambda P, N: P[:, 0] - 0.5, flank)
    shut("shut-tail", lambda P: Y(P) - 1.80 - 0.05 * Z(P), lambda P, N: 1.95 - Y(P), lambda P, N: Z(P) - 0.22, lambda P, N: X(P) - 0.10)
    # Louvres over the rear tyres, and the engine's grille behind the glass.
    for k in range(4):
        cut_, skin = region(skin, lambda P, N: X(P) - 0.900, lambda P, N: 1.075 - X(P), lambda P, N: 0.0125 - np.abs(Y(P) - (1.02 + 0.105 * k) - 0.35 * (X(P) - 0.99)), only=lambda P, N: np.minimum(N[:, 2] - 0.45, 0.15 - np.abs(Y(P) - (1.02 + 0.105 * k))))
        show(f"louvre-{k}", cut_, liner)
    def rounded(u, v, hu, hv, r):      # positive inside a rounded box
        return r - np.sqrt(np.maximum(np.abs(u) - hu + r, 0) ** 2 + np.maximum(np.abs(v) - hv + r, 0) ** 2)

    def recess(name, g, only, depth, floor, wall=housing):
        nonlocal skin
        piece, skin = region(skin, g, only=only); piece = tidy(piece); show(name, sink(piece, depth), floor)
        V, F = rim_wall(piece, depth); objs.append(finish(mesh_object(name + "-wall", V, F, None, (wall,)), 60))
    aft = lambda P, N: N[:, 1] - 0.5
    recess("tail-band", lambda P, N: 0.062 - np.sqrt(np.maximum(X(P) - 0.868, 0) ** 2 + (Z(P) - 0.735 - 0.05 * X(P) ** 2) ** 2), aft, 0.036, housing)
    recess("exhaust-panel", lambda P, N: rounded(X(P) - 0.470, Z(P) - 0.568, 0.148, 0.070, 0.034), aft, 0.020, carbon)
    recess("deck", lambda P, N: rounded(X(P), Y(P) - 1.80, 0.300, 0.165, 0.05), lambda P, N: N[:, 2] - 0.45, 0.045, liner, liner)
    show("body", skin, paint)
    log(f"skin cut into {len(objs)} pieces, {time.time() - T0:.0f} s")

    add = objs.append
    for s in (1, -1):
        on = lambda ax, z, off=0.0: cast((s * ax, -2.6, z), (0, 1, 0))
        # Three projectors in each eye, and the light guide: along the brow, then swept back round the
        # fender like a horn.
        for ax, r in ((0.520, 0.0275), (0.618, 0.0310), (0.708, 0.0275)):
            z = float((EYE_TOP(np.float32(ax)) + EYE_LOW(np.float32(ax))) / 2); q = on(ax, z); at = (q[0], q[1] + 0.030, q[2]); d = (s * 0.30, -0.95, 0.05)
            add(turned("projector", [(r * 1.22, -0.012), (r * 1.22, 0.012), (r * 1.10, 0.0165), (r, 0.012), (r, -0.010)], at, d, chrome))
            lens = turned("projector-lens", [(r, 0.004), (r * 0.80, 0.0095), (r * 0.5, 0.0128), (0, 0.0142)], at, d, head, 40); kit["mark_lamps"](lens, ("hero-headlamp",)); add(lens)
        brow = []
        for ax in np.linspace(0.378, 0.824, 26):
            q = on(ax, float(EYE_TOP(np.float32(ax))) - 0.0085); brow.append((q[0], q[1] + 0.010, q[2]))
        add(tube("brow-light", brow, 0.0056, head))
        sweep = []
        for y in np.linspace(-1.555, -1.02, 24):
            z = float(EDGE_Z(np.float32(y))) - 0.022 - 0.012 * (y + 1.555); q = cast((s * 1.35, y, z), (-s, 0, 0))
            if q is not None:
                sweep.append((q[0] + s * 0.0005, q[1], q[2]))
        add(tube("horn-light", sweep, [0.0056 * (1 - i / len(sweep)) ** 0.7 + 0.0008 for i in range(len(sweep))], head))
        # Fangs in the mouth.
        for ax in (0.500, 0.615, 0.715):
            top = float(EYE_LOW(np.float32(ax))) - 0.054; tip = 0.262 + 0.05 * (ax - 0.5)
            a, b, c = on(ax - 0.026, top), on(ax + 0.026, top + 0.026), on(ax + 0.004, tip)
            tri = [(a[0], a[2]), (b[0], b[2]), (c[0], c[2])]; ya = (a[1] + b[1] + c[1]) / 3; sl = (c[1] - (a[1] + b[1]) / 2) / (c[2] - (a[2] + b[2]) / 2); zc = sum(t[1] for t in tri) / 3
            add(slab("fang", tri if s > 0 else tri[::-1], 0.013, lambda u, v, h, ya=ya, sl=sl, zc=zc: (u, ya + sl * (v - zc) + 0.42 * (abs(u) - ax) + h, v), fang, 0.003))
        # Splitter, skirts, their fins, and a pair of canards.
        flat = lambda z0: (lambda u, v, h: (s * u, v, z0 + h))
        up = lambda x0: (lambda u, v, h: (s * (x0 + h), u, v))
        add(slab("splitter", [(0.315, -1.62), (0.315, -2.055), (0.40, -2.100), (0.56, -2.055), (0.74, -1.950), (0.895, -1.810), (0.965, -1.640), (0.965, -1.32), (0.84, -1.28)], 0.013, flat(0.133), carbon))
        add(slab("splitter-fin", [(-1.76, 0.135), (-1.33, 0.135), (-1.33, 0.225), (-1.45, 0.262), (-1.73, 0.158)], 0.008, up(0.958), carbon))
        add(slab("skirt", [(0.80, -1.22), (0.952, -1.16), (0.928, -0.45), (0.935, 0.10), (1.02, 0.44), (1.085, 0.655), (0.88, 0.655), (0.80, 0.30)], 0.013, flat(0.118), carbon))
        add(slab("skirt-fin", [(0.22, 0.120), (0.655, 0.120), (0.655, 0.315), (0.56, 0.300)], 0.008, up(1.072), carbon))
        for z0, y0 in ((0.335, -1.700), (0.440, -1.665)):
            add(slab("canard", [(0.80, y0 + 0.02), (0.955, y0 + 0.085), (0.965, y0 + 0.20), (0.86, y0 + 0.20)], 0.007, lambda u, v, h, z0=z0, y0=y0: (s * u, v, z0 + h + 0.16 * (v - y0)), carbon))
        # The arms that carry the front wheel, from the body to the hub.
        # They bow out: at full lock the tyre's side stands 44 cm from the centreline, 40 cm behind the hub.
        add(slab("arm", [(-1.34, 0.300), (-1.34, 0.545), (-1.62, 0.605), (-2.02, 0.645), (-2.076, 0.628), (-2.098, 0.583), (-2.076, 0.538), (-2.02, 0.521), (-1.66, 0.400)], 0.018, lambda u, v, h: (s * (max(0.275, 0.243 + 0.521 * (u - FRONT["y"])) + h), u, v), steel, 0.005))
        add(turned("axle", [(0.030, -0.150), (0.030, 0.0)], (s * 0.285, FRONT["y"], FRONT["z"]), (s, 0, 0), steel, 20))
        # A centre-lock nut, with the ember ring the rims have.
        add(turned("hub", [(0, 0.012), (0.018, 0.012), (0.020, 0.019), (0.034, 0.019), (0.037, 0.016), (0.037, -0.012)], (s * 0.293, FRONT["y"], FRONT["z"]), (s, 0, 0), steel, 6))
        bpy.ops.mesh.primitive_torus_add(major_radius=0.047, minor_radius=0.0035, major_segments=48, minor_segments=8, location=(s * 0.2935, FRONT["y"], FRONT["z"]), rotation=(0, math.pi / 2, 0))
        t = bpy.context.active_object; t.name = "game-skips-hub-ring"; t.data.materials.append(ember); add(finish(t, 180))
        # Mirrors.
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16 if light else 40, ring_count=10 if light else 24, radius=1, location=(0, 0, 0)); m = bpy.context.active_object
        for v in m.data.vertices:
            v.co = (s * 0.925 + v.co.x * 0.098, -0.640 + min(v.co.y, 0.42) * 0.078, 0.905 + v.co.z * 0.046)
        m.name = "mirror"; m.data.materials.append(carbon); add(finish(m, 40))
        add(slab("mirror-glass", [(s * 0.925 + 0.082 * math.cos(a), 0.905 + 0.036 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)], 0.001, lambda u, v, h: (u, -0.6065 + h, v), chrome, 0))
        add(tube("mirror-stalk", [(s * 0.775, -0.560, 0.838), (s * 0.835, -0.600, 0.868), (s * 0.900, -0.625, 0.893)], [0.013, 0.011, 0.012], carbon))
        # Tail lamps: a bar that hooks up at its end, the horns again, and a finer line under it.
        bar = [(s * x, tail_y(0.742 + 0.05 * x * x, 0.023), 0.742 + 0.05 * x * x) for x in np.linspace(0.165, 0.865, 22)] + [(s * x, tail_y(z, 0.022), z) for x, z in ((0.888, 0.789), (0.902, 0.803), (0.907, 0.820))]
        add(tube("tail-bar", bar, [0.0105] * 22 + [0.0095, 0.007, 0.003], tail))
        add(tube("tail-line", [(s * x, tail_y(0.699 + 0.05 * x * x, 0.026), 0.699 + 0.05 * x * x) for x in np.linspace(0.20, 0.875, 20)], 0.0042, tail))
        for x in (0.405, 0.535):
            c = (s * x, tail_y(0.568) - 0.10, 0.568)
            add(turned("exhaust", [(0.044, -0.05), (0.050, 0.0), (0.055, 0.120), (0.0575, 0.158), (0.0555, 0.163), (0.050, 0.160), (0.047, 0.120), (0.045, 0.0)], c, (0, 1, 0.02), blue)); add(turned("exhaust-bore", [(0.0485, 0.095), (0, 0.095)], c, (0, 1, 0.02), soot))
        # The horned mark on each front fender: white on an ember line, laid on the skin.
        size, yc, zc = 0.285, -1.125, 0.452

        def on_side(lift):
            def put(u, v):
                R = cast_many(np.stack([np.full(len(u), s * 1.10), yc + s * u * size, zc + v * size], 1), (-s, 0, 0), 0.4, 120)
                R[:, 0] = np.where(np.isnan(R[:, 0]), s * 0.89, R[:, 0]) + s * lift; R[:, 1], R[:, 2] = yc + s * u * size, zc + v * size
                return R
            return put
        shapes, holes = mark_shapes()
        for pts2 in shapes:
            add(decal("mark-line", grown(pts2, 0.030), on_side(up1), ember, (s, 0, 0))); add(decal("mark", pts2, on_side(up2), white, (s, 0, 0)))
        for pts2 in holes:
            add(decal("mark-eye", pts2, on_side(up3), ember, (s, 0, 0)))
        # Wing plates shaped like horns, and the necks that carry the wing.
        horn = [(1.850, 1.285), (2.200, 1.205), (2.285, 1.300), (2.318, 1.420), (2.300, 1.520), (2.245, 1.610), (2.150, 1.690), (2.205, 1.600), (2.215, 1.530), (2.175, 1.475), (2.080, 1.450), (1.900, 1.440), (1.862, 1.380)]
        add(slab("wing-plate", horn, 0.011, up(0.985), carbon))
        neck = [(1.500, 0.880), (1.560, 1.080), (1.680, 1.300), (1.800, 1.430), (1.920, 1.492), (2.030, 1.500), (2.085, 1.475), (2.060, 1.440), (1.960, 1.446), (1.865, 1.395), (1.770, 1.265), (1.725, 1.080), (1.735, 0.880)]
        add(slab("wing-neck", neck, 0.013, up(0.400), carbon))
    # The wing: a cambered section, 1.97 m across.
    c = 0.5 * (1 - np.cos(np.linspace(0, math.pi, 10 if light else 22))); th = 0.62 * (0.2969 * np.sqrt(c) - 0.126 * c - 0.3516 * c ** 2 + 0.2843 * c ** 3 - 0.1036 * c ** 4); cam = -0.045 * np.sin(math.pi * c)
    ring = np.concatenate([np.stack([c, cam + th], 1), np.stack([c, cam - th], 1)[::-1][1:-1]]); a = math.radians(9); chord = 0.285; R = []
    spans = 7 if light else 33
    for x in np.linspace(-0.985, 0.985, spans):
        for u, v in ring:
            R.append((x, 1.915 + chord * (u * math.cos(a) - v * math.sin(a)), 1.402 + chord * (u * math.sin(a) + v * math.cos(a))))
    n = len(ring); F = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(spans - 1) for k in range(n)]
    add(finish(mesh_object("wing", np.array(R), F, None, (carbon,)), 40))
    add(tube("wing-light", [(x, 1.915 + chord * math.cos(a) + 0.004, 1.402 + chord * math.sin(a)) for x in np.linspace(-0.80, 0.80, 9)], 0.0042, tail))
    # The mark on the bonnet, horns toward the nose: whoever reads it looks forward along the car.
    def on_bonnet(lift):
        def put(u, v):
            R = cast_many(np.stack([u * 0.36, -1.135 - v * 0.36, np.full(len(u), 1.30)], 1), (0, 0, -1), 0.8, 160)
            R[:, 2] += lift
            return R
        return put
    shapes, holes = mark_shapes()
    for pts2 in shapes:
        add(decal("bonnet-mark-line", grown(pts2, 0.030), on_bonnet(up1), ember, (0, 0, 1))); add(decal("bonnet-mark", pts2, on_bonnet(up2), white, (0, 0, 1)))
    for pts2 in holes:
        add(decal("bonnet-mark-eye", pts2, on_bonnet(up3), ember, (0, 0, 1)))
    # The lit mark in the middle of the tail, on a dark plate.
    on_tail = lambda lift: (lambda u, v: np.stack([u * 0.215, tail_y(0.742 + v * 0.215) + lift, 0.742 + v * 0.215], 1))
    shapes, holes = mark_shapes()
    for pts2 in shapes:
        add(decal("tail-mark-plate", grown(pts2, 0.045), on_tail(0.004), housing, (0, 1, 0))); add(decal("tail-mark", pts2, on_tail(0.008), tail, (0, 1, 0)))
    for pts2 in holes:
        add(decal("tail-mark-eye", pts2, on_tail(0.011 if light else 0.010), housing, (0, 1, 0)))
    for x in (-0.50, -0.25, 0.0, 0.25, 0.50):
        add(slab("diffuser-fin", [(1.66, 0.118), (2.150, 0.118), (2.185, 0.300), (2.110, 0.440), (1.880, 0.300), (1.680, 0.170)], 0.009, lambda u, v, h, x=x: (x + h, u, v), housing))
        add(tube("diffuser-edge", [(x + 0.0045, 2.152, 0.122), (x + 0.0045, 2.187, 0.300), (x + 0.0045, 2.112, 0.438)], 0.0032, ember))
    # Slats over the engine, each leaning back.
    for i in range(6):
        y0 = 1.665 + 0.054 * i; w = 0.296 if 0 < i < 5 else 0.262
        z0 = float(cast((0.0, y0, 1.6), (0, 0, -1), 1.2)[2])
        add(slab("deck-slat", [(y0 - 0.004, z0 - 0.004), (y0 + 0.044, z0 - 0.030), (y0 + 0.044, z0 - 0.035), (y0 - 0.004, z0 - 0.010)], 2 * w, lambda u, v, h, w=w: (h - w, u, v), trim, 0.001))
    # The plate the game gives the car.
    objs.extend(plate(glb))
    if light:
        log(f"light build: {len(objs)} pieces, {time.time() - T0:.0f} s")
        return objs
    parts = wheels(glb)
    for m in {m for o in parts for m in o.data.materials if m}:
        b, r = kit["bsdf_of"](m), kit["role"](m)
        if r == "rim-dark":
            b.inputs["Base Color"].default_value = (*lin_("#33343a"), 1); b.inputs["Metallic"].default_value = 0.2; b.inputs["Roughness"].default_value = 0.5
        elif r == "disc":
            b.inputs["Base Color"].default_value = (*lin_("#6e7076"), 1); b.inputs["Metallic"].default_value = 0.35; b.inputs["Roughness"].default_value = 0.6; b.inputs["Emission Strength"].default_value = 0.0      # seen square on it mirrors the wheel light: kept dull
        elif r.startswith("caliper"):
            b.inputs["Base Color"].default_value = (*lin_("#b3200c"), 1); b.inputs["Emission Strength"].default_value = 0.0; b.inputs["Roughness"].default_value = 0.35
    # An ember line round each rim.
    for x, y, z, r in ((0.234, FRONT["y"], FRONT["z"], 0.343), (-0.234, FRONT["y"], FRONT["z"], 0.343), (1.170, REAR["y"], REAR["z"], 0.279), (-1.170, REAR["y"], REAR["z"], 0.279)):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.0036, major_segments=96, minor_segments=10, location=(x, y, z), rotation=(0, math.pi / 2, 0))
        t = bpy.context.active_object; t.name = "rim-line"; t.data.materials.append(ember); add(finish(t, 180))
    kit["cabin"](pts, 1.172, cap=1.020, centre=True)      # one seat on the centreline: the canopy falls away at the sides
    log(f"Demon Hunter: {len(objs)} pieces and {len(parts)} wheel parts, {time.time() - T0:.0f} s")
    return objs + parts


def plate(glb):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb, import_pack_images=True, merge_vertices=False, import_shading="NORMALS"); bpy.context.view_layer.update()
    fresh = [o for o in bpy.data.objects if o not in before]; kept = []
    for o in fresh:
        if o.type == "MESH" and any(m and m.name.split(".")[0] == "plate" for m in o.data.materials):
            m = o.matrix_world.copy(); o.parent = None; o.matrix_world = Matrix.Identity(4)
            C = sum((m @ Vector(c) for c in o.bound_box), Vector()) / 8
            tilt = Matrix.Translation((0, tail_y(0.568) + 0.012, 0.568)) @ Matrix.Rotation(-math.atan(TAIL_RAKE), 4, "X") @ Matrix.Translation(-C)
            o.data.transform(tilt @ m); kept.append(o)
    for o in fresh:
        if o not in kept:
            bpy.data.objects.remove(o, do_unlink=True)
    return kept


# ---- The game's file ------------------------------------------------------------------------------
# What each surface is called in the game (src/game/wholecar.ts gives paint, glass, tire and the two
# lamp lenses their own materials by name; the rest keep what is written here), and how it looks:
# base colour (linear), metalness, roughness, glow colour and strength.
GAME_NAME = {"hero-paint": "paint", "hero-trim": "Screens", "hero-window": "Screens", "hero-liner": "well", "hero-gap": "well", "hero-lamp-housing": "well", "hero-seal": "well",
             "exhaust-bore": "well", "hero-reflector": "rim-dark", "hero-arm": "arm", "hero-fang": "steel", "hero-ember": "ember", "hero-mark": "mark", "exhaust-titanium": "exhaust-tip-titanium",
             "hero-carbon": "carbon", "hero-grille": "grille-mesh", "hero-lamp-cover": "glass", "hero-headlamp": "headlamp-lens", "hero-taillamp": "taillamp-lens", "plate": "plate"}
GAME_LOOK = {"paint": ((0.0033, 0.0030, 0.0040), 0.35, 0.25), "Screens": ((0.012, 0.012, 0.014), 0.0, 0.16), "well": ((0.0035, 0.0035, 0.004), 0.0, 0.95), "rim-dark": ((0.55, 0.55, 0.58), 0.9, 0.3),
             "steel": ((0.42, 0.42, 0.44), 0.9, 0.34), "ember": ((0.30, 0.018, 0.004), 0.0, 0.4, (1.0, 0.10, 0.018), 0.65), "mark": ((0.86, 0.85, 0.82), 0.0, 0.45, (1.0, 0.97, 0.92), 0.12),
             "exhaust-tip-titanium": ((0.40, 0.47, 0.80), 0.85, 0.36), "arm": ((0.045, 0.045, 0.05), 0.6, 0.42), "carbon": ((0.011, 0.011, 0.013), 0.0, 0.62), "grille-mesh": ((1.0, 1.0, 1.0), 0.3, 0.5), "glass": ((0.01, 0.012, 0.015), 0.0, 0.08),
             "headlamp-lens": ((0.95, 0.9, 0.75), 0.0, 0.1), "taillamp-lens": ((0.35, 0.004, 0.004), 0.0, 0.2), "plate": ((1.0, 1.0, 1.0), 0.0, 0.5), "tire": ((0.02, 0.02, 0.021), 0.0, 0.7)}
SOLID = {"axle", "dash-line", "wing", "wing-light", "tail-bar", "tail-line", "diffuser-edge", "mirror-stalk", "hub", "brow-light", "horn-light", "projector", "projector-lens", "projector-rim", "exhaust", "deck-slat"}
SHEEN = {"carbon": 0.22, "well": 0.15}      # under a street lamp a flat black plate seen edge-on glares white: these are satin
WING, PIVOT = {"wing", "wing-light", "wing-plate"}, (0.0, 1.990, 1.420)      # what tilts as an airbrake, about the top of the necks
MESH_X, MESH_Z = 0.026, 0.0208      # one diamond of the grille's texture, in metres


def png(rgb):
    """A small PNG from an array (height, width, 3)."""
    import struct, zlib
    h, w, _ = rgb.shape; raw = b"".join(b"\0" + rgb[y].astype(np.uint8).tobytes() for y in range(h))
    part = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress(raw, 9)) + part(b"IEND", b"")


def plate_image(glb):
    import json, struct
    b = open(glb, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); m = next(m for m in g["materials"] if m.get("name") == "plate")
    im = g["images"][g["textures"][m["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]; v = g["bufferViews"][im["bufferView"]]; o = 20 + n + 8 + v.get("byteOffset", 0)
    return b[o:o + v["byteLength"]], im["mimeType"]


def write_game(path, glb, res):
    """The light car as one GLB: a body with one primitive per surface, the wing as a part of its own
    (the game tilts it under braking), three marked wheels, and the facts the engine needs that cannot be read off a mesh. Positions and normals are 16-bit
    (KHR_mesh_quantization): half the bytes, and a normal that is still exact enough for lacquer."""
    import json, struct

    class Slot:      # stands in for a shader input: the light materials are names, not shaders
        def __init__(self):
            self.default_value = 0

    class Inputs(dict):
        def __missing__(self, k):
            self[k] = Slot(); return self[k]

    def named(name, *_a, **_k):
        return bpy.data.materials.new(name)
    lin1 = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    kit = dict(new_mat=named, hex_lin=lambda h: tuple(lin1(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)), paint_material=lambda *_: named("hero-paint"), carbon_material=named, grille_material=named,
               glass_material=named, lamp_material=named, mark_lamps=lambda *_: 0, bsdf_of=lambda m: type("B", (), {"inputs": Inputs()})(), role=lambda m: m.name.split(".")[0] if m else "", cabin=lambda *_a, **_k: None)
    objs = [o for o in build(kit, glb, res, light=True) if not o.name.startswith("game-skips")]
    bpy.context.view_layer.update(); by = {}
    for o in objs:
        me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
        if not n:
            continue
        L = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get("loops", L); V = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get("vertices", V)
        C = np.empty(len(me.vertices) * 3, np.float64); me.vertices.foreach_get("co", C); C = C.reshape(-1, 3)
        M = np.array(o.matrix_world); P = C[V] @ M[:3, :3].T + M[:3, 3]
        K = np.empty(len(me.loops) * 3, np.float64); me.corner_normals.foreach_get("vector", K); K = K.reshape(-1, 3)[L] @ M[:3, :3].T
        U = np.zeros((n * 3, 2))
        if me.uv_layers:
            u = np.empty(len(me.loops) * 2, np.float64); me.uv_layers[0].data.foreach_get("uv", u); U = u.reshape(-1, 2)[L]
        # The game draws the outside of a triangle only, so a solid built inside out would be a hole:
        # its volume says which way it is turned. (The skin and the flat marks already face outwards.)
        if o.name.split(".")[0] in SOLID:
            q = P.reshape(-1, 3, 3) - P.mean(0)
            if np.einsum("ij,ij->i", q[:, 0], np.cross(q[:, 1], q[:, 2])).sum() < 0:
                turn = np.arange(n * 3).reshape(-1, 3)[:, ::-1].ravel(); P, K, U = P[turn], -K[turn], U[turn]
        name = GAME_NAME[o.data.materials[0].name.split(".")[0]]
        if name == "plate":
            U = np.stack([U[:, 0], 1.0 - U[:, 1]], 1)      # glTF counts a picture's rows from the top
        if name == "grille-mesh":
            U = np.stack([P[:, 0] / MESH_X, P[:, 2] / MESH_Z], 1)
        if name in ("paint", "carbon"):      # the flat belly nobody sees
            t = K.reshape(-1, 3, 3); q = P.reshape(-1, 3, 3); keep = np.repeat(~((t[:, :, 2] < -0.9).all(1) & (q[:, :, 2] < 0.15).all(1)), 3); P, K, U = P[keep], K[keep], U[keep]
        moving = o.name.split(".")[0] in WING
        by.setdefault(("wing" if moving else "Body", name), []).append((P - PIVOT if moving else P, K, U))
    blob, views, accs, prims, mats, tris = bytearray(), [], [], {"Body": [], "wing": []}, [], 0

    def view(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), **({"target": target} if target else {})}); blob.extend(data); return len(views) - 1
    SPAN = 2.75
    textured = {}
    d = np.abs((np.add.outer(np.arange(64), np.arange(64)) / 64 % 1) - 0.5), np.abs((np.subtract.outer(np.arange(64), np.arange(64)) / 64 % 1) - 0.5)
    bar = np.clip((np.maximum(*d) - 0.36) / 0.06, 0, 1)[..., None]; textured["grille-mesh"] = (png(4 + bar * np.array([66, 67, 72])), "image/png"); textured["plate"] = plate_image(glb)
    images, textures = [], []
    for (part, name), parts in by.items():
        P, K, U = (np.concatenate([p[i] for p in parts]) for i in range(3))
        P, K = np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1), np.stack([K[:, 0], K[:, 2], -K[:, 1]], 1); K /= np.maximum(np.linalg.norm(K, axis=1), 1e-9)[:, None]
        p16, n16 = np.round(np.clip(P / SPAN, -1, 1) * 32767).astype(np.int16), np.round(K * 32767).astype(np.int16)
        uv = np.round(U * 4096).astype(np.int64) if name in textured else np.zeros((len(P), 2), np.int64)
        rows, first, inv = np.unique(np.concatenate([p16.astype(np.int64), n16.astype(np.int64) // 24, uv], 1), axis=0, return_index=True, return_inverse=True)
        idx = inv.reshape(-1, 3); idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]; p16, n16, uv32 = p16[first], n16[first], U[first].astype(np.float32); tris += len(idx)
        pad = lambda a: np.concatenate([a, np.zeros((len(a), 1), np.int16)], 1).tobytes()
        vp, vn = view(pad(p16), 34962), view(pad(n16), 34962); views[vp]["byteStride"] = views[vn]["byteStride"] = 8
        accs.append({"bufferView": vp, "componentType": 5122, "normalized": True, "count": len(p16), "type": "VEC3", "min": p16.min(0).tolist(), "max": p16.max(0).tolist()}); a0 = len(accs) - 1
        accs.append({"bufferView": vn, "componentType": 5122, "normalized": True, "count": len(n16), "type": "VEC3"}); at = {"POSITION": a0, "NORMAL": a0 + 1}
        look = GAME_LOOK[name]; m = {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [*look[0], 1.0], "metallicFactor": look[1], "roughnessFactor": look[2]}}
        if len(look) > 3:
            m["emissiveFactor"] = list(look[3]); m["extensions"] = {"KHR_materials_emissive_strength": {"emissiveStrength": look[4]}}
        if name in SHEEN:
            m.setdefault("extensions", {})["KHR_materials_specular"] = {"specularFactor": SHEEN[name]}
        if name in textured:
            accs.append({"bufferView": view(uv32.tobytes(), 34962), "componentType": 5126, "count": len(uv32), "type": "VEC2"}); at["TEXCOORD_0"] = len(accs) - 1
            data, mime = textured[name]; images.append({"bufferView": view(data), "mimeType": mime, "name": name}); textures.append({"source": len(images) - 1, "sampler": 0}); m["pbrMetallicRoughness"]["baseColorTexture"] = {"index": len(textures) - 1}
        big = len(p16) > 65535; accs.append({"bufferView": view(idx.astype(np.uint32 if big else np.uint16).tobytes(), 34963), "componentType": 5125 if big else 5123, "count": int(idx.size), "type": "SCALAR"})
        same = next((i for i, q in enumerate(mats) if q["name"] == name), None)
        if same is None:
            mats.append(m); same = len(mats) - 1
        prims[part].append({"attributes": at, "indices": len(accs) - 1, "material": same})
        log(f"  {part} {name:<22} {len(idx):6d} triangles {len(p16):6d} vertices")
    # The wheels: plain rollers that say where a tyre stands and how big it is. The game puts its own in their place.
    mats.append({"name": "tire", "pbrMetallicRoughness": {"baseColorFactor": [*GAME_LOOK["tire"][0], 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.7}}); nodes = []
    for name, x, w in (("wheel-front-centre", 0.0, FRONT), ("wheel-rear-right", -REAR["x"], REAR), ("wheel-rear-left", REAR["x"], REAR)):
        k = 24; a = np.arange(k) * 2 * math.pi / k; V = np.array([(s * w["half"], w["r"] * math.cos(t), w["r"] * math.sin(t)) for s in (-1, 1) for t in a], np.float32); Nn = V.copy(); Nn[:, 0] = 0; Nn /= np.linalg.norm(Nn, axis=1)[:, None]
        F = np.array([(i, (i + 1) % k, k + (i + 1) % k) for i in range(k)] + [(i, k + (i + 1) % k, k + i) for i in range(k)], np.uint16)
        V[0, 1], V[k, 1] = w["r"], w["r"]      # one point exactly at the radius the engine reads
        accs.append({"bufferView": view(V.tobytes(), 34962), "componentType": 5126, "count": len(V), "type": "VEC3", "min": V.min(0).tolist(), "max": V.max(0).tolist()}); accs.append({"bufferView": view(Nn.astype(np.float32).tobytes(), 34962), "componentType": 5126, "count": len(V), "type": "VEC3"})
        accs.append({"bufferView": view(F.tobytes(), 34963), "componentType": 5123, "count": int(F.size), "type": "SCALAR"}); nodes.append((name, [x, w["z"], -w["y"]], {"attributes": {"POSITION": len(accs) - 3, "NORMAL": len(accs) - 2}, "indices": len(accs) - 1, "material": len(mats) - 1}))
    tips = [[s * x, 0.568, -(tail_y(0.568) + 0.063)] for s in (-1, 1) for x in (0.405, 0.535)]
    # The beams start 40 cm ahead of the lamps: from the lenses themselves, their inner edge lights a
    # patch on the shoulder of the front tyre.
    facts = {"rimLine": 0xE0300C, "lampGlow": 2.2, "footprint": [2.06, 4.3], "viewPoints": {"bumper": [0.0, 0.44, 2.74], "bonnet": [0.0, 1.32, 0.86], "cockpit": [0.30, 1.03, 0.10]}, "exhaustTips": [[round(v, 3) for v in t] for t in tips], "lampPositions": [[-0.62, 0.53, 2.30], [0.62, 0.53, 2.30]],
             "dims": {"nose": 2.0, "tail": -2.13, "roof": [-0.28, 1.172], "noseTopY": 0.62, "grilleY": 0.33, "beltY": 0.84, "hoodY": 0.80, "tailY": 0.74, "deckY": 0.90, "mirror": [0.03, 0.905, 0.64], "dashY": 0.88, "wiperZ": 0.60, "bPillar": [0.55, 1.0, -0.30], "creaseY": 0.72}}
    j = {"asset": {"version": "2.0", "generator": "tools/blender/build_demon_hunter.py"}, "scene": 0, "scenes": [{"nodes": [0]}],
         "nodes": [{"name": "whole-demon", "children": [1, 2, 3, 4, 5], "extras": {"facts": facts}}, {"name": "Body", "mesh": 0, "scale": [SPAN, SPAN, SPAN]}, {"name": "wing", "mesh": 1, "translation": [PIVOT[0], PIVOT[2], -PIVOT[1]], "scale": [SPAN, SPAN, SPAN]}] + [{"name": n, "mesh": i + 2, "translation": [round(float(v), 4) for v in t]} for i, (n, t, _) in enumerate(nodes)],
         "meshes": [{"name": k, "primitives": v} for k, v in prims.items()] + [{"name": n, "primitives": [p]} for n, _, p in nodes], "materials": mats, "accessors": accs, "bufferViews": views, "images": images, "textures": textures, "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
         "extensionsUsed": ["KHR_materials_emissive_strength", "KHR_materials_specular", "KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"], "buffers": [{"byteLength": 0}]}
    while len(blob) % 4:
        blob.append(0)
    j["buffers"][0]["byteLength"] = len(blob); head = json.dumps(j, separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
    tmp = path + ".part"
    with open(tmp, "wb") as fh:
        fh.write(b"glTF" + struct.pack("<II", 2, 12 + 8 + len(head) + 8 + len(blob)) + struct.pack("<I", len(head)) + b"JSON" + head + struct.pack("<I", len(blob)) + b"BIN\0" + bytes(blob))
    os.replace(tmp, path)
    log(f"{path}: {tris} triangles, {os.path.getsize(path) // 1024} KB, {sum(map(len, prims.values()))} surfaces, {time.time() - T0:.0f} s")


# ---- Clay ----------------------------------------------------------------------------------------
def clay_sheet():
    sc = bpy.context.scene
    P, Q, N = surface(field, (-1.36, -2.35, 0.05), (1.36, 2.45, 1.32), args.res)
    log(f"surface: {len(P)} points, {len(Q)} faces, x to {P[:, 0].max():.2f}, y {P[:, 1].min():.2f} to {P[:, 1].max():.2f}, top {P[:, 2].max():.2f}; {time.time() - T0:.1f} s")
    clay = bpy.data.materials.new("clay"); b = clay.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.36, 0.36, 0.38, 1); b.inputs["Roughness"].default_value = 0.42
    glass = bpy.data.materials.new("clay-glass"); g = glass.node_tree.nodes["Principled BSDF"]
    g.inputs["Base Color"].default_value = (0.03, 0.035, 0.045, 1); g.inputs["Roughness"].default_value = 0.12
    body = mesh_object("body", P, Q, N, (clay, glass))
    C = P[Q].mean(1); parts = body_parts(C[:, 0], C[:, 1], C[:, 2])
    win = parts["cab"] < parts["low"] - 0.008
    body.data.polygons.foreach_set("material_index", win.astype(np.int32))
    wheels(args.wheels)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0)); fl = bpy.context.active_object
    fm = bpy.data.materials.new("floor"); fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.22, 0.22, 0.24, 1); fl.data.materials.append(fm)
    w = bpy.data.worlds.new("w"); sc.world = w; bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.55, 0.58, 0.65, 1); bg.inputs["Strength"].default_value = 0.55
    for at, size, power in (((3.5, -4.5, 5.0), 4.0, 700), ((-5, 2, 4), 4.0, 350), ((0, 1, 5.5), 5.0, 300)):
        d = bpy.data.lights.new("l", "AREA"); d.size = size; d.energy = power
        o = bpy.data.objects.new("l", d); sc.collection.objects.link(o); o.location = at
        o.rotation_euler = (Vector((0, 0, 0.5)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    sc.render.engine = "CYCLES"; cy = sc.cycles; cy.samples = 12; cy.use_denoising = True; cy.max_bounces = 3
    sc.view_settings.view_transform = "Standard"; sc.render.resolution_x, sc.render.resolution_y = 640, 360
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
    V = {"hero": ((7.0, -9.4, 0.95), (0, -0.1, 0.60), 75), "side": ((13, -0.15, 0.75), (0, -0.15, 0.62), 82), "front": ((0.0, -13, 0.9), (0, 0, 0.62), 105),
         "rear": ((-6.6, 9.2, 1.5), (0, 0.1, 0.62), 75), "top": ((0.01, -0.15, 14), (0, -0.15, 0), 85)}
    for v in args.views.split(","):
        at, to, lens = V[v]; cam.location = at; cam.data.lens = lens
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        if v == "top":
            cam.rotation_euler = (0, 0, math.radians(90))
        sc.render.filepath = os.path.abspath(f"{args.out}/clay-{v}.png"); bpy.ops.render.render(write_still=True)
    log(f"clay: {args.views} in {time.time() - T0:.0f} s")


if __name__ == "__main__":
    args = ap.parse_args()
    if args.clay and args.res == 0.008:
        args.res = 0.018
    if args.game and args.res == 0.008:
        args.res = 0.022
    os.makedirs(args.out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if args.clay:
        clay_sheet()
    if args.game:
        write_game(args.game, args.wheels, args.res)
