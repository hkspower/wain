#!/usr/bin/env python3
"""Model the game's graphics in Blender and export game-ready glTF.

    pip install -r requirements-blender.txt   # bpy 5.1 or 5.2, on Python 3.13
    node scripts/export-car-profiles.mjs        # refresh profiles.json
    python3 tools/blender/build_assets.py --out public/models

Produces, at the chosen quality (default `max`):

  car-{sedan,zx,gtr,rx7,hatch,pony,pickup,super,suv}.glb   body shells: Body, Canopy, Roof
  wheel-{5,6}.glb              hero wheel: Tire, Barrel, Alloy, Rotor, Lugs
  driver.glb                   the driver at the wheel: Helmet, Visor,
                               Glove, Wheel, Pedal

Every one of these replaces the *geometry* of meshes the game already
builds procedurally (src/game/models.ts), so materials, anchors, physics
and the low-detail traffic fleet are untouched, and a missing file just
leaves the procedural version standing.

Fidelity is the whole point. The car loft reproduces what
THREE.ExtrudeGeometry does with the same profiles in src/game/cars.ts —
a Catmull-Rom spline through the top run, straight rocker, and a
quarter-circle side bevel that bulges the mid-section outward by the
bevel radius. Every anchored detail (pop-up doors, tail garnish, wipers)
was positioned against that bulged surface, so the authored shells must
land on it exactly — just far smoother. The wheel is modelled rather
than lofted, but it holds the same envelope the runtime mesh occupies: a 0.36 m tire radius, a 0.26 m section width, a 0.2 m rotor.
Break those and the car sits at the wrong ride height.

Axes: built in Blender coordinates (X = width, -Y = nose, Z = up); the
glTF exporter's Y-up conversion turns that into the game's frame
(X = width, Y = up, +Z = nose). The wheel spins about X in both.
"""

import argparse
import atexit
import hashlib
import json
import math
import os
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import version  # noqa: E402

version.require()

import bpy  # noqa: E402
import bmesh  # noqa: E402
import numpy as np  # noqa: E402  (a dependency of bpy itself)
from mathutils import Vector  # noqa: E402
from mathutils.geometry import delaunay_2d_cdt  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))

# The game's crown in plain Python. tools/max/test_core.py holds it to
# crownShell (src/game/cars.ts) vertex by vertex, which is why the flank
# fit below is checked against it rather than trusted on its own.
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "max"))
from nightracer import core as game_core  # noqa: E402

# Quality presets. The runtime SplineCurve resolves to ~31 samples per
# span and five bevel steps; everything here is far past that. The bevel
# count is the one that matters most on a car — the side roll-over is
# where every specular line on the flank lives, and steps read as facets
# under a moving streetlight.
#
#   samples/span, bevel steps, tire radial segs, tire profile segs,
#   alloy radial segs, palm leaflet pairs (no longer read: the palm is
#   built in src/game/palm.ts — kept so a manifest's recorded settings
#   still match and a partial rebuild is not refused)
#
# IS `max` ALREADY ENOUGH? YES — MEASURED
#
# `ultra` exists because the question gets asked, and it is kept so the
# next person does not have to spend an afternoon answering it again.
# Do not ship it.
#
# It doubles the spans and the bevel steps: 363,768 triangles per car
# against max's 156,472, and 7.6 MB per file against 2.75 MB. Rendered
# side by side at the showroom camera, with the same car and the same
# light:
#
#   share of the car's pixels that changed by more than 8 of 255
#     re-rendering max twice (the noise floor)   2.11%
#     max -> ultra                               6.40%
#
# which looks like a difference until you look at the pictures: the
# extra pixels are the antialiased silhouette shifting, not a surface
# getting smoother. Zoomed to the wheel arch and the shoulder — the two
# places a facet would show first — the two are indistinguishable.
#
# The arithmetic agrees, and it is the part worth remembering. The body
# bevel is 26 mm across 28 steps, so one step subtends about 0.93 mm of
# arc. At the chase camera, 8 m back through a 62-degree lens on a
# 1600-pixel frame, a pixel covers about 5.4 mm. The step is a sixth of
# a pixel. Even in the showroom shot, where the car fills the frame, it
# is a quarter of one. Geometry finer than a pixel cannot be seen, and
# more of it is a bigger download for the same picture.
#
# If this ever needs revisiting it will be because the CAMERA changed —
# a much closer view, or a much higher resolution — not because someone
# wants the cars to look nicer.
QUALITY = {
    "ultra": dict(spans=144, bevel=44, tire_r=224, tire_p=44, alloy=144, leaflets=18, driver=144),
    "max": dict(spans=96, bevel=28, tire_r=160, tire_p=30, alloy=96, leaflets=13, driver=96),
    "high": dict(spans=64, bevel=20, tire_r=96, tire_p=22, alloy=64, leaflets=10, driver=64),
    "draft": dict(spans=40, bevel=12, tire_r=48, tire_p=14, alloy=32, leaflets=7, driver=28),
}
Q = QUALITY["max"]

SAMPLES_PER_SPAN = Q["spans"]
BEVEL_STEPS = Q["bevel"]


def catmull_rom_chain(points, samples_per_span):
    """Uniform Catmull-Rom through all points, clamped ends —
    the interpolation THREE.SplineCurve applies under splineThru."""
    if len(points) == 2:
        return [points[0], points[1]]
    out = []
    n = len(points)
    for i in range(n - 1):
        p0 = points[max(i - 1, 0)]
        p1 = points[i]
        p2 = points[i + 1]
        p3 = points[min(i + 2, n - 1)]
        for k in range(samples_per_span):
            t = k / samples_per_span
            t2, t3 = t * t, t * t * t
            out.append(tuple(
                0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t
                       + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2
                       + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)
                for c in (0, 1)
            ))
    out.append(points[-1])
    return out


def profile_contour(geo):
    """Closed 2-D contour (x = length, y = height) of one profile:
    splined top run, straight bottom run — mirroring extrudeProfile."""
    pts = [tuple(p) for p in geo["points"]]
    bottom = int(geo.get("bottom", 2))
    top = pts[: len(pts) - bottom] if bottom else pts
    contour = catmull_rom_chain(top, SAMPLES_PER_SPAN)
    for i in range(len(pts) - bottom, len(pts)):
        if bottom:
            contour.append(pts[i])
    # closePath: the wrap edge from last back to first is implicit
    return contour


def force_clockwise(contour):
    """THREE.ExtrudeGeometry reverses shapes to clockwise before beveling;
    the bevel vectors below assume the same winding."""
    n = len(contour)
    area = sum(
        contour[i][0] * contour[(i + 1) % n][1] - contour[(i + 1) % n][0] * contour[i][1]
        for i in range(n)
    )
    return list(reversed(contour)) if area > 0 else contour


def bevel_vec(prev, pt, nxt):
    """Direct port of THREE.ExtrudeGeometry's getBevelVec: a true miter
    (intersection of the two offset edge lines) with the same collinear
    fallback and the same clamp that stops sharp tips from spiking. The
    runtime extrusion offsets by exactly these vectors, so using anything
    else here would pull the authored shells off the runtime surface."""
    eps = 1e-10
    ix, iy = pt
    vpx, vpy = ix - prev[0], iy - prev[1]
    vnx, vny = nxt[0] - ix, nxt[1] - iy
    vp_lensq = vpx * vpx + vpy * vpy
    collinear = vpx * vny - vpy * vnx

    if abs(collinear) > eps * math.sqrt(vp_lensq * (vnx * vnx + vny * vny)):
        vp_len = math.sqrt(vp_lensq)
        vn_len = math.hypot(vnx, vny)
        # Each edge shifted one unit along its left normal…
        psx, psy = prev[0] - vpy / vp_len, prev[1] + vpx / vp_len
        nsx, nsy = nxt[0] - vny / vn_len, nxt[1] + vnx / vn_len
        # …and the miter is where the shifted lines meet
        sf = ((nsx - psx) * vny - (nsy - psy) * vnx) / (vpx * vny - vpy * vnx)
        tx = psx + vpx * sf - ix
        ty = psy + vpy * sf - iy
        lensq = tx * tx + ty * ty
        if lensq <= 2:
            return (tx, ty)
        shrink = math.sqrt(lensq / 2)
    else:
        # Collinear edges: same direction → plain perpendicular; a
        # 180° spike → fold along the edge, shrunk like three does
        same_dir = (
            (vpx > eps and vnx > eps)
            or (vpx < -eps and vnx < -eps)
            or (abs(vpx) <= eps and math.copysign(1, vpy) == math.copysign(1, vny))
        )
        if same_dir:
            tx, ty = -vpy, vpx
            shrink = math.sqrt(vp_lensq)
        else:
            tx, ty = vpx, vpy
            shrink = math.sqrt(vp_lensq / 2)
    return (tx / shrink, ty / shrink)


def contour_bevels(contour):
    n = len(contour)
    return [
        bevel_vec(contour[i - 1], contour[i], contour[(i + 1) % n])
        for i in range(n)
    ]


class Crown:
    """crownShell (src/game/cars.ts) for any points, with the stations
    measured once on the shell they belong to.

    The game crowns a shell after it loads: the nose and tail are drawn
    in, the flanks pulled in above and below the shoulder, the top domed.
    It measures the shell in 32 stations along its length and displaces
    every vertex against them. This is that arithmetic, vectorised, with
    the stations kept so that points which are NOT vertices can be asked
    the same question: where would the game put this, if it were one?

    That is what a flank needs (see flank_triangles), and it is the only
    reason a second copy of the crown exists. It is not trusted:
    loft_shell runs it against game_core.crown on every vertex of every
    shell and stops the build if the two differ, and tools/max/
    test_core.py holds game_core.crown to the game itself.

    Positions are float32 in a BufferGeometry and the stations are
    Float32Arrays, so both are rounded here the way the game rounds them.
    """

    def __init__(self, shell, spec):
        self.spec = spec
        shell = np.asarray(shell, dtype=np.float32).astype(np.float64)
        n = game_core.N_STATIONS
        z = shell[:, 2]
        self.z0 = float(z.min())
        self.span = float(z.max()) - self.z0
        if not self.span > 1e-4:
            sys.exit("Crown: the shell has no length")
        k = np.clip(np.floor((z - self.z0) / self.span * n).astype(int), 0, n - 1)
        f32 = lambda v: float(np.float32(v))  # noqa: E731
        max_x = np.full(n, f32(1e-4))
        max_y = np.full(n, f32(-1e9))
        min_y = np.full(n, f32(1e9))
        np.maximum.at(max_x, k, np.abs(shell[:, 0]))
        np.maximum.at(max_y, k, shell[:, 1])
        np.minimum.at(min_y, k, shell[:, 1])

        def smooth(a, fill):
            # The fill is compared as the double the game wrote in its
            # source, against the float32 it stored: equal for +-1e9, not
            # for 1e-4 — so an empty half-width station is NOT skipped.
            out = np.zeros(n)
            for i in range(n):
                near = [a[j] for j in (i - 1, i, i + 1)
                        if 0 <= j < n and math.isfinite(a[j]) and a[j] != fill]
                out[i] = f32(sum(near) / len(near)) if near else a[i]
            return out

        self.half_w = smooth(max_x, 1e-4)
        self.top_y = smooth(max_y, -1e9)
        self.bot_y = smooth(min_y, 1e9)

    def __call__(self, pts):
        """Where the game puts these points (an (m, 3) array, game frame)."""
        c = self.spec
        n = game_core.N_STATIONS
        out = np.array(pts, dtype=np.float64)
        x, y, z = out[:, 0].copy(), out[:, 1].copy(), out[:, 2]
        if c.get("smooth"):
            f = np.clip((z - self.z0) / self.span * n - 0.5, 0, n - 1)
            k0 = np.floor(f).astype(int)
            k1 = np.minimum(n - 1, k0 + 1)
            kt = f - k0
        else:
            k0 = k1 = np.clip(np.floor((z - self.z0) / self.span * n).astype(int), 0, n - 1)
            kt = 0.0
        hw = self.half_w[k0] + (self.half_w[k1] - self.half_w[k0]) * kt
        hi = self.top_y[k0] + (self.top_y[k1] - self.top_y[k0]) * kt
        lo = self.bot_y[k0] + (self.bot_y[k1] - self.bot_y[k0]) * kt
        live = (hw > 1e-3) & (hi - lo > 1e-3)
        hw = np.where(live, hw, 1.0)
        height = np.where(live, hi - lo, 1.0)
        u = np.minimum(1.0, np.abs(x) / hw)
        t = np.clip((y - lo) / height, 0.0, 1.0)
        shoulder = c["shoulder"]
        d = (t - shoulder) / np.where(t >= shoulder, 1 - shoulder, shoulder or 1)
        pull = c["tuck"] * (1 - np.cos(np.minimum(1.0, np.abs(d)) * math.pi)) * 0.5
        past = np.maximum(0.0, np.abs((z - self.z0) / self.span - 0.5) - game_core.PLAN_HOLD)
        nip = (c.get("plan") or 0.0) * (
            1 - np.cos(np.minimum(1.0, past / (0.5 - game_core.PLAN_HOLD)) * math.pi)) * 0.5
        w = np.where(t > 0.5, (t - 0.5) / 0.5, 0.0)
        out[:, 0] = np.where(live, x * (1 - pull) * (1 - nip), x)
        out[:, 1] = np.where(live, y - c["roof"] * u * u * w * w, y)
        return out

    def drift_from_game(self, shell):
        """Largest distance, in metres, between this crown and
        game_core.crown over every vertex of the shell."""
        shell = np.asarray(shell, dtype=np.float32).astype(np.float64)
        ref = game_core.crown([float(v) for v in shell.ravel()], self.spec)
        return float(np.abs(self(shell) - np.array(ref).reshape(-1, 3)).max())


# A swap never makes a triangle lower than this, in metres. One micron is
# four times the float32 step of a coordinate two metres from the origin,
# so a triangle that passes it keeps its facing once its corners have
# been rounded into the mesh. It is not a taste for fat triangles: the
# level edges a crowned canopy wants lie along a nearly straight roofline
# and are needles by nature — a 0.2 mm floor was tried and gave back most
# of the fit (crease per flank 44 m body, 63 m canopy, against 19 and 24).
# The 5.0 fill these shells shipped with for weeks had 396 flank
# triangles under a micron and 3,095 under ten; this leaves none and
# 1,587.
FLANK_THIN = 1e-6
# How finely a candidate triangle is sampled against the crowned surface.
FLANK_SAMPLE = 0.05
_LATTICES = {}


def _lattice(m):
    """Barycentric sample points of a triangle, m steps along each edge."""
    if m not in _LATTICES:
        _LATTICES[m] = np.array(
            [(i / m, j / m, (m - i - j) / m) for i in range(m + 1) for j in range(m + 1 - i)])
    return _LATTICES[m]


def _fit_to_crown(tris, ring, crown, label):
    """Swap diagonals until no swap brings the flank closer to its crown.

    `ring` is the flank's outline as it is built, flat, in the game frame;
    `crown(points)` says where the game will put any point of that plane.
    A triangle's cost is how far its facet — the plane through its three
    crowned corners — sits from the crowned surface, squared, summed over
    its area. Two triangles that share an edge and form a convex quad are
    re-cut along the other diagonal whenever that lowers the cost of the
    pair (Lawson's local optimisation, with a data-dependent cost in
    place of the empty circle). Every swap lowers the total, so it stops.

    src/game/cars.ts cutFlank is the same rule with the same numbers
    (FLANK_SAMPLE, the thin-triangle floor, the 1e-6 margin), run on the
    stand-in bodies; tests/standin.mjs checks every shipped flank is
    already a fixed point of it. Change one, change both.
    """
    ring = np.asarray(ring, dtype=np.float64)
    crowned = crown(ring)
    flat2d = ring[:, [2, 1]]
    memo = {}

    def cost(a, b, c):
        key = tuple(sorted((a, b, c)))
        hit = memo.get(key)
        if hit is None:
            v = ring[[a, b, c]]
            edge = max(np.linalg.norm(v[1] - v[0]), np.linalg.norm(v[2] - v[1]), np.linalg.norm(v[0] - v[2]))
            area = 0.5 * np.linalg.norm(np.cross(v[1] - v[0], v[2] - v[0]))
            bary = _lattice(int(min(40, max(2, math.ceil(edge / FLANK_SAMPLE)))))
            gap = crown(bary @ v) - bary @ crowned[[a, b, c]]
            hit = (area * float((gap * gap).sum(1).mean()), 2 * area / max(edge, 1e-12))
            memo[key] = hit
        return hit

    def turn(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])

    tris = [tuple(t) for t in tris]
    for _ in range(2000):
        edges = {}
        for ti, t in enumerate(tris):
            for k in range(3):
                i, j = t[k], t[(k + 1) % 3]
                edges.setdefault((i, j) if i < j else (j, i), []).append(ti)
        used = set()
        swaps = 0
        for (a, b), ts in edges.items():
            if len(ts) != 2 or ts[0] in used or ts[1] in used:
                continue
            t1, t2 = tris[ts[0]], tris[ts[1]]
            c = next(v for v in t1 if v != a and v != b)
            d = next(v for v in t2 if v != a and v != b)
            if turn(flat2d[a], flat2d[b], flat2d[c]) < 0:
                a, b = b, a
            # Only a strictly convex quad has another diagonal.
            if turn(flat2d[c], flat2d[a], flat2d[d]) <= 0 or turn(flat2d[d], flat2d[b], flat2d[c]) <= 0:
                continue
            n1, n2 = cost(c, a, d), cost(c, d, b)
            if n1[1] < FLANK_THIN or n2[1] < FLANK_THIN:
                continue
            if n1[0] + n2[0] < (cost(*t1)[0] + cost(*t2)[0]) * (1 - 1e-6) - 1e-15:
                tris[ts[0]] = (c, a, d)
                tris[ts[1]] = (c, d, b)
                used.update(ts)
                swaps += 1
        if not swaps:
            return tris
    sys.exit(f"{label}: the flank fit did not settle in 2000 passes")


def flank_triangles(contour, ring, crown, label):
    """One flank, as triangles over the contour's own indices.

    A flank is the flat face that closes the loft: one polygon whose only
    vertices are on its outline. The game crowns the shell after loading
    it, and a crown can only move vertices — so once the outline has
    moved, the flank is whatever its triangles span. THE TRIANGULATION IS
    THE SURFACE, and it used to be left to Blender.

    bmesh's n-gon "BEAUTY" fill did a passable job in 5.0. In 5.1 it
    returns exactly what "EAR_CLIP" returns: two fans, half the flank's
    triangles on one corner each, edges two to four metres long, some of
    them folded back over the outline. Crowned, that is fold lines raked
    across every door, and it shipped on 3 November 2026 because every
    gate then standing looked at holes and mirror twins and a fan has
    neither fault (scripts/check-shell-caps.mjs is the gate it has now).
    Measured per flank over the nine silhouettes, as metres of edge over
    0.3 m folded by more than 2 degrees once crowned:

                      5.0 fill   5.1 fill   Delaunay   this
        body              70        162        66       19
        canopy            79        123       136       24
        roof             4.4        2.0         0        0

    So the flank is cut here, in two steps that owe Blender nothing but
    an exact predicate:

      1. a constrained Delaunay triangulation of the outline — no fans,
         no overlaps, the shortest sensible edges;
      2. diagonal swaps toward the crown (_fit_to_crown), because the
         shortest edge is not the one the crown wants: a canopy leans in
         with height, so its flank is right when its edges run level, and
         Delaunay alone leaves the glass no better than the fans did.

    The result is in the contour's own winding (clockwise, see
    force_clockwise), the winding the n-gon had, and it is used for BOTH
    flanks — which is what makes them mirror images without a repair pass.
    """
    n = len(contour)
    verts, _, faces, orig, _, _ = delaunay_2d_cdt(
        [Vector(p) for p in contour], [], [list(range(n))], 1, 1e-9)
    if (len(verts) != n or len(faces) != n - 2
            or any(len(f) != 3 for f in faces) or any(len(o) != 1 for o in orig)):
        sys.exit(f"{label}: the outline of {n} points did not triangulate into {n - 2} triangles "
                 f"on its own vertices ({len(verts)} vertices, {len(faces)} faces came back)")
    tris = [tuple(orig[i][0] for i in f) for f in faces]
    if crown is not None:
        tris = _fit_to_crown(tris, ring, crown, label)

    # Which way round each triangle runs is read off the ring as the mesh
    # holds it (float32), not off the contour it was rounded from: the
    # thinnest triangles are a micron high, and that is the arithmetic
    # their facing will actually be judged in.
    flat = [(float(p[2]), float(p[1])) for p in ring]
    area = sum(flat[i][0] * flat[(i + 1) % n][1] - flat[(i + 1) % n][0] * flat[i][1]
               for i in range(n))
    out = []
    for a, b, c in tris:
        pa, pb, pc = flat[a], flat[b], flat[c]
        s = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])
        out.append((a, b, c) if (s > 0) == (area > 0) else (a, c, b))
    if {i for t in out for i in t} != set(range(n)):
        sys.exit(f"{label}: the flank does not use every point of its outline")
    return out


def _check_flanks(bm, n, label):
    """Stop the build on a flank that is not a closed, outward skin.

    The signed volume below cannot see this: a flank wound inside out
    leaves the volume positive, only smaller. So each flank is asked
    directly — n - 2 triangles, every one facing away from the car, every
    edge shared with exactly one neighbour that agrees about its
    direction.
    """
    capx = max(v.co.x for v in bm.verts)
    for sign, side in ((1, "right"), (-1, "left")):
        faces = [f for f in bm.faces if all(sign * v.co.x > capx - 1e-5 for v in f.verts)]
        if len(faces) != n - 2:
            sys.exit(f"{label}: the {side} flank has {len(faces)} triangles, not {n - 2}")
        inward = [f for f in faces if f.calc_area() > 1e-12 and f.normal.x * sign < 0.5]
        if inward:
            sys.exit(f"{label}: {len(inward)} triangle(s) of the {side} flank face into the car")
        for e in {e for f in faces for e in f.edges}:
            if len(e.link_faces) != 2 or not e.is_contiguous:
                sys.exit(f"{label}: the {side} flank is not closed along one of its edges")


def loft_shell(name, geo):
    """Solid shell: contour lofted across the width with the same
    quarter-circle bevel THREE.ExtrudeGeometry applies — original
    profile at the outer faces, bulged out by `bevel` mid-body."""
    contour = force_clockwise(profile_contour(geo))
    bevels = contour_bevels(contour)
    width, bevel = geo["width"], geo["bevel"]
    half_depth = (width - 2 * bevel) / 2

    sections = []  # (w, offset) across the width
    for k in range(BEVEL_STEPS + 1):
        a = (math.pi / 2) * (1 - k / BEVEL_STEPS)
        sections.append((-(half_depth + bevel * math.sin(a)), bevel * math.cos(a)))
    for k in range(BEVEL_STEPS + 1):
        a = (math.pi / 2) * (k / BEVEL_STEPS)
        sections.append((half_depth + bevel * math.sin(a), bevel * math.cos(a)))

    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    rings = []
    for w, off in sections:
        ring = []
        for (px, py), (bx, by) in zip(contour, bevels):
            x, y = px + bx * off, py + by * off
            # Blender frame: X width, -Y nose, Z up
            ring.append(bm.verts.new((w, -x, y)))
        rings.append(ring)
    bm.verts.ensure_lookup_table()

    n = len(contour)
    walls = []
    for r in range(len(rings) - 1):
        a, b = rings[r], rings[r + 1]
        for i in range(n):
            j = (i + 1) % n
            walls.append(bm.faces.new((a[i], a[j], b[j], b[i])))

    # Side panels: the flat faces at the original profile, cut into
    # triangles here rather than left as two n-gons — flank_triangles says
    # why. The game frame is (x, z, -y) of Blender's, and the crown is
    # measured on the whole shell, so it is built from every vertex the
    # walls have just made; the flanks add none.
    label = f"{name} ({len(contour)} outline points)"
    to_game = lambda v: (v.co.x, v.co.z, -v.co.y)  # noqa: E731
    crown = None
    if geo.get("crown"):
        shell = np.array([to_game(v) for v in bm.verts])
        crown = Crown(shell, geo["crown"])
        drift = crown.drift_from_game(shell)
        if drift > 1e-6:
            sys.exit(f"{label}: the builder's crown is {drift * 1000:.4f} mm from the game's "
                     "(tools/max/nightracer/core.py) — bring Crown back in line before lofting")
    flank = flank_triangles(contour, [to_game(v) for v in rings[-1]], crown, label)
    # With the clockwise contour the wall quads above face outward, and a
    # flank in the contour's own winding agrees with them on the right;
    # the left one is the same triangles turned over — the wrong pairing
    # makes the doors vanish under backface culling.
    left, right = rings[0], rings[-1]
    for a, b, c in flank:
        bm.faces.new((left[c], left[b], left[a]))
        bm.faces.new((right[a], right[b], right[c]))

    # Orientation is decided, not guessed: the construction above is
    # uniformly wound (walls and caps agree), so the whole solid is either
    # entirely outward or entirely inward — the sign of the enclosed
    # volume says which. recalc_face_normals is deliberately NOT used;
    # its raycast heuristic mis-orients the thin canopy/roof shells where
    # the offset rings self-touch at the sharp tips.
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)

    # Triangulate the walls HERE, by the shorter diagonal, rather than
    # leaving the quads for the exporter. (The flanks are triangles
    # already, and stay as they were cut.)
    #
    # The exporter splits every quad on the same index diagonal, and the
    # rings run from one flank to the other — so on the right half that
    # diagonal goes (inner ring, i) -> (outer ring, j) and on the left it
    # goes (outer, i) -> (inner, j): the OTHER diagonal, in space. On a
    # flat quad nobody can tell. On the bevel the quads are not flat, and
    # the two diagonals are two different surfaces: measured off the
    # shipped sedan, the left flank sat up to 40 mm from the right at the
    # rear shoulder, on a mesh whose vertices are mirrored to the micron
    # (scripts/check-shell-mirror.mjs — 1% of triangles had a mirrored
    # twin). Every lamp and every trim piece is hung symmetrically off
    # the centreline, so a body that is not symmetric makes all of them
    # look crooked.
    #
    # The shorter diagonal is a property of the quad's own shape, which
    # IS mirrored, so the split comes out mirrored too — in exact
    # arithmetic. In floats the two diagonals of a mirrored pair differ
    # in the last bit, and which one "wins" flipped between Blender 5.0
    # and 5.1 on about 2% of the quads: the vertices stayed mirrored to
    # the micron while the triangulation did not, and the mirror gate
    # fell from 100% to 98%. So the ties are not left standing: after the
    # triangulator has run, every -x quad whose diagonal disagrees with
    # its +x twin has that diagonal rotated (_mirror_triangulation) — no
    # vertex moves, no vertex is added, only the split of those quads.
    cut = bmesh.ops.triangulate(bm, faces=walls, quad_method="SHORT_EDGE",
                                ngon_method="BEAUTY")
    _mirror_triangulation(bm, cut["edges"])
    _check_flanks(bm, n, label)

    bm.to_mesh(mesh)
    bm.free()

    # Fully smooth, like mergeVertices + computeVertexNormals at runtime
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()
    return obj


def build_style(style, parts):
    objs = []
    for part, geo in parts.items():
        objs.append(loft_shell(part.capitalize(), geo))
    return objs


# --------------------------------------------------------------- helpers

def mesh_from_quads(name, rings, close_rings=True, close_loop=False, cap=False):
    """Surface through a list of equal-length vertex rings.

    close_rings joins the last vertex of each ring back to the first (a
    tube); close_loop joins the last ring back to the first (a torus);
    cap closes the two ends of a tube with n-gons.

    Orientation is decided by the sign of the enclosed volume, which is
    only meaningful for a closed mesh — so anything whose facing matters
    must be closed here. An open tube comes out facing whichever way the
    heuristic guesses, and a spoke facing inward is a spoke the camera
    cannot see."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    verts = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rings[0])
    last = len(rings) if close_loop else len(rings) - 1
    for r in range(last):
        a, b = verts[r], verts[(r + 1) % len(rings)]
        span = n if close_rings else n - 1
        for i in range(span):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap and not close_loop:
        # Same pairing the car loft uses: the first ring reversed, the
        # last as built, which is what agrees with the wall winding.
        bm.faces.new(reversed(verts[0]))
        bm.faces.new(verts[-1])
    bm.normal_update()
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()
    return obj


def revolve(name, profile, segments, sharp_edges=(), closed=True):
    """Revolve a 2-D profile — (axial x, radius) pairs — about the X axis.

    Points whose index is in sharp_edges keep a hard crease by being
    emitted twice, so a tread groove has an edge instead of a smear.

    `closed` joins the profile's last point back to its first, making the
    result a solid ring rather than an open shell. Leave it on for
    anything the camera can see the edge of: an open tire is a hole
    straight into the carcass at the bead."""
    rings = []
    for k in range(segments):
        a = (k / segments) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for i, (x, r) in enumerate(profile):
            ring.append((x, r * ca, r * sa))
            if i in sharp_edges:
                ring.append((x, r * ca, r * sa))
        rings.append(ring)
    # A revolve is a tube around the axis: the angular direction always
    # closes, the profile direction closes only for a solid ring.
    return mesh_from_quads(name, rings, close_rings=closed, close_loop=True)


def join(name, objs):
    """Merge objects into one mesh — the game swaps one geometry per
    material slot, so each exported part must arrive as a single mesh."""
    bm = bmesh.new()
    for o in objs:
        bm.from_mesh(o.data)
        bpy.data.objects.remove(o, do_unlink=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


# ------------------------------------------------------------------ wheel
# Envelope the runtime meshes occupy, and which physics and every wheel
# arch, brake glow and skid effect is positioned against (src/game/cars.ts):
TIRE_R = 0.36        # rolling radius — changing it changes the ride height
TIRE_HALF_W = 0.13
BEAD_R = 0.205       # where the tire meets the rim barrel
ROTOR_R = 0.2
HUB_R = 0.06


def build_tire():
    """A tire section, not a puck: a bead seat, a rim-protector rib, a
    sidewall that bulges and then tucks into a rounded shoulder, a crown
    and four circumferential grooves round a wide centre rib.

    The sidewall used to be four points on a near-vertical wall, widest
    at the bead, so there was nothing for a highlight to travel along
    and no rib to catch one; at 4K it read as a flat black disc. The
    widest point is now the bulge, at TIRE_HALF_W exactly, which is the
    contract the arch fitment is dimensioned against."""
    grooves = []
    # Inboard side, bead outward. The rib stands at the full half width
    # and steps in to a shallow valley before the bulge.
    side = [
        (-TIRE_HALF_W, BEAD_R),
        (-TIRE_HALF_W, 0.222),                    # rim-protector rib
        (-0.1255, 0.2300), (-0.1215, 0.2385),     # ...and its step down
        (-0.1245, 0.2600), (-0.1285, 0.2800),
        (-TIRE_HALF_W, 0.3000),                   # the bulge
        (-0.1262, 0.3250), (-0.1160, 0.3450),     # sidewall tucks in
        (-0.1030, 0.3535), (-0.0940, 0.3568),     # shoulder
        (-0.0840, TIRE_R - 0.0030),
    ]
    profile = list(side)
    # Tread: 17 points across 150 mm, grooves at 3, 6, 10 and 13 so the
    # centre rib is the widest block, as on a performance tyre. The
    # texture (cars.ts tireSurface) draws its own grooves at the same x.
    tread = []
    for i in range(17):
        x = -0.075 + i * (0.15 / 16)
        deep = i in (3, 6, 10, 13)
        tread.append((x, TIRE_R - (0.011 if deep else 0.0)))
        if deep:
            grooves.append(len(profile) + len(tread) - 1)
    profile += tread
    profile += [(-x, r) for x, r in reversed(side)]
    return revolve("Tire", profile, Q["tire_r"], sharp_edges=set(grooves))


def build_alloy(spokes):
    """Rim barrel, machined outer lip, N tapered spokes and the hub. The
    barrel is exported separately because the game paints it a darker
    metal than the spoke face."""
    barrel = revolve(
        "Barrel",
        [(-0.135, BEAD_R), (-0.135, 0.19), (-0.06, 0.176), (0.06, 0.176),
         (0.135, 0.19), (0.135, BEAD_R)],
        Q["alloy"],
    )

    parts = []
    # Outer lip: a rolled edge at the face of the rim
    parts.append(revolve(
        "Lip",
        [(0.108, 0.181), (0.128, 0.187), (0.142, 0.196), (0.145, 0.2035),
         (0.138, 0.2085), (0.124, 0.206), (0.112, 0.197)],
        Q["alloy"],
    ))
    # Hub: dished centre with a raised cap
    parts.append(revolve(
        "Hub",
        [(-0.145, 0.0), (-0.145, HUB_R), (0.06, HUB_R), (0.10, 0.058),
         (0.118, 0.05), (0.126, 0.03), (0.128, 0.0)],
        max(24, Q["alloy"] // 3),
    ))

    # Spokes: each is a lofted bar running hub → lip, tapering in width
    # and dishing outward, with rounded flanks so the highlight travels
    # along the spoke instead of flashing on and off a flat face.
    for s in range(spokes):
        base = (s / spokes) * math.tau
        rings = []
        steps = 16
        for k in range(steps + 1):
            t = k / steps
            r = 0.052 + t * 0.152                     # hub out to the lip
            half_w = math.radians(15.5 - 7.0 * t)     # angular half-width
            x = 0.104 + 0.030 * (t ** 1.6)            # dish toward the face
            depth = 0.030 - 0.011 * t                 # thickness
            ring = []
            # Rounded cross-section: 10 points around the bar
            for i in range(10):
                a = (i / 10) * math.tau
                # width around the wheel axis, thickness along it
                da = math.sin(a) * half_w
                dx = math.cos(a) * depth
                ang = base + da
                rr = r + abs(math.cos(a)) * 0.0 + 0.0
                ring.append((x + dx, rr * math.cos(ang), rr * math.sin(ang)))
            rings.append(ring)
        parts.append(mesh_from_quads(f"Spoke{s}", rings, close_rings=True, cap=True))

    return barrel, join("Alloy", parts)


def build_rotor():
    """A vented two-plate rotor with radial vanes between the faces —
    the vanes are what the camera sees through the spokes."""
    parts = []
    # Two solid plates with a gap between them — each closed in section,
    # so there is no open edge for the camera to see into.
    for x0, x1 in ((-0.011, -0.0035), (0.0035, 0.011)):
        parts.append(revolve(
            "Plate",
            [(x0, 0.09), (x0, ROTOR_R - 0.004), ((x0 + x1) / 2, ROTOR_R),
             (x1, ROTOR_R - 0.004), (x1, 0.09)],
            Q["alloy"],
        ))
    # The hat the wheel bolts to, standing proud of the outer plate
    parts.append(revolve(
        "Hat",
        [(-0.011, 0.055), (-0.011, 0.094), (0.011, 0.094), (0.020, 0.086),
         (0.020, 0.055)],
        max(24, Q["alloy"] // 3),
    ))
    # Vanes: radial webs bridging the plates, seen through the edge gap
    for i in range(28):
        a = (i / 28) * math.tau
        rings = []
        for r in (0.1, ROTOR_R - 0.004):
            ring = []
            for dx, dw in ((-0.0035, -0.0035), (-0.0035, 0.0035),
                           (0.0035, 0.0035), (0.0035, -0.0035)):
                ang = a + dw
                ring.append((dx, r * math.cos(ang), r * math.sin(ang)))
            rings.append(ring)
        parts.append(mesh_from_quads(f"Vane{i}", rings, close_rings=True, cap=True))
    return join("Rotor", parts)


def build_lugs():
    """Five chamfered hex nuts on the outer face."""
    parts = []
    for i in range(5):
        a = (i / 5) * math.tau + 0.3
        cy, cz = math.cos(a) * 0.058, math.sin(a) * 0.058
        rings = []
        for x, r in ((0.120, 0.0), (0.122, 0.010), (0.128, 0.016),
                     (0.146, 0.016), (0.150, 0.011), (0.150, 0.0)):
            ring = []
            for k in range(6):
                t = (k / 6) * math.tau
                ring.append((x, cy + r * math.cos(t), cz + r * math.sin(t)))
            rings.append(ring)
        parts.append(mesh_from_quads(f"Lug{i}", rings, close_rings=True, cap=True))
    obj = join("Lugs", parts)
    obj.data.polygons.foreach_set("use_smooth", [False] * len(obj.data.polygons))
    obj.data.update()
    return obj


def build_wheel(spokes):
    barrel, alloy = build_alloy(spokes)
    return [build_tire(), barrel, alloy, build_rotor(), build_lugs()]


# ------------------------------------------------------------------- palm
# The date palm is not built here any more. Its crown is alpha-tested
# leaflet cards with a UV layer and a coverage-preserving mip chain, its
# trunk and bark come with it, and the same crown serves the corniche,
# Green Island and the plaza: src/game/palm.ts, guarded by
# tests/palms.mjs. There is no palm.glb, and nothing here can make one.


# ----------------------------------------------------------------- police
def build_police():
    """A patrol car's roof bar: a low-profile LED strip, not a beacon.

    The shape is what dates a police car. A pair of rotating domes is
    nineteen-eighty; what a patrol car carries now is a slim extruded
    housing running nearly the whole roof width, moulded ends, and a row
    of individual LED modules behind a flush lens. The runtime fallback
    in cars.ts is the same silhouette in fewer triangles, so the car does
    not change shape when this lands.

    Three parts, because the game drives two of them: Bar is the housing
    and the feet, LampL and LampR are the two lens banks that alternate.
    Blender is Z-up and the exporter is yup, so Blender X is across the
    car, Y is fore and aft, and Z is height.
    """
    HALF = 0.62     # half the bar's width
    H = 0.085       # housing height
    D = 0.17        # housing depth, fore and aft
    LIFT = 0.028    # how far the feet hold it off the roof
    parts = []

    # --- the housing, lofted along X with moulded ends
    rings = []
    STEPS = 44
    SEG = 14
    for i in range(STEPS + 1):
        t = i / STEPS
        x = -HALF + 2 * HALF * t
        # The end caps: the last eighth of each end pulls in and down,
        # which is what stops an extruded bar reading as a cut length of
        # gutter.
        k = min(1.0, min(t, 1 - t) / 0.125) ** 0.55
        d = D * (0.40 + 0.60 * k)
        h = H * (0.42 + 0.58 * k)
        ring = []
        for j in range(SEG):
            a = (j / SEG) * math.tau
            cy, cz = math.cos(a), math.sin(a)
            # A squared-off section: the exponent is what turns a circle
            # into a rounded rectangle without a second loft.
            sy = math.copysign(abs(cy) ** 0.5, cy)
            sz = math.copysign(abs(cz) ** 0.5, cz)
            ring.append((x, (d / 2) * sy, LIFT + h / 2 + (h / 2) * sz))
        rings.append(ring)
    parts.append(mesh_from_quads("Bar", rings, close_rings=True, cap=True))

    # --- the feet, which are what make it sit ON something
    for sx in (-1, 1):
        foot = []
        for v in (0, 1):
            foot.append([
                (sx * HALF * 0.52 - 0.05, -D * 0.28, v * LIFT),
                (sx * HALF * 0.52 + 0.05, -D * 0.28, v * LIFT),
                (sx * HALF * 0.52 + 0.05, D * 0.28, v * LIFT),
                (sx * HALF * 0.52 - 0.05, D * 0.28, v * LIFT),
            ])
        parts.append(mesh_from_quads(f"Foot{'L' if sx < 0 else 'R'}", foot,
                                     close_rings=True, cap=True))
    # The feet belong to the housing: the game colours Bar dark and drives
    # the two lens banks, and a foot is not a lamp.
    housing = join("Bar", parts)

    # --- the lens banks: five modules a side, flush in the front face
    out = [housing]
    MODULES = 5
    for side, name in ((-1, "LampL"), (1, "LampR")):
        mods = []
        span = HALF * 0.86
        for m in range(MODULES):
            u = (m + 0.5) / MODULES
            cx = side * (HALF * 0.07 + span * u)
            w = (span / MODULES) * 0.78
            rings = []
            for v in (0, 1):
                y = -D * 0.5 - 0.004 + v * (D + 0.008)
                rings.append([
                    (cx - w / 2, y, LIFT + H * 0.30),
                    (cx + w / 2, y, LIFT + H * 0.30),
                    (cx + w / 2, y, LIFT + H * 0.80),
                    (cx - w / 2, y, LIFT + H * 0.80),
                ])
            mods.append(mesh_from_quads(f"{name}M{m}", rings,
                                        close_rings=True, cap=True))
        out.append(join(name, mods))
    for o in out:
        o.location = (0, 0, 0)
    bpy.context.view_layer.update()
    return out


# ----------------------------------------------------------------- driver
# The seated driver's authored parts. Everything here is dimensioned from
# the rig block in profiles.json — the same numbers src/game/rig.ts hands
# to the runtime and to the UE5 header — because these meshes hang off
# joints an IK solver is moving. Author a helmet at the wrong radius and
# it clips the roof; author the rim at the wrong radius and the solved
# hands float beside it. Nothing here may be a hand-copied constant.
#
# Parts are authored in the joint's OWN local frame, not the car's: the
# game swaps geometry into meshes that are already children of the
# shoulder, wrist, column and pedal joints, so a part that bakes in a
# joint's position would be applied twice.


def build_driver(rig):
    d = rig["driver"]
    segs = Q["driver"]
    objs = []

    # Helmet: a sphere with a brow line, sat on the head joint's origin.
    helmet_r = 0.135
    prof = []
    n = segs // 2
    for i in range(n + 1):
        a = math.pi * (i / n)
        prof.append((math.cos(a) * helmet_r, max(1e-4, math.sin(a) * helmet_r)))
    helmet = revolve("Helmet", prof, segs, closed=False)
    # Revolve runs about X; the helmet's pole belongs up (+Z in Blender).
    helmet.rotation_euler = (0.0, math.radians(90.0), 0.0)
    objs.append(helmet)

    # Visor: a band of a slightly larger sphere across the front. Built
    # as its own shell so the game can keep its smoked glass material.
    visor_r = helmet_r + 0.008
    rings = []
    for i in range(segs // 3 + 1):
        # Vertical sweep across the eye line
        pitch = math.radians(-26.0) + math.radians(38.0) * (i / (segs // 3))
        ring = []
        for k in range(segs // 2 + 1):
            yaw = math.radians(-58.0) + math.radians(116.0) * (k / (segs // 2))
            cp, sp = math.cos(pitch), math.sin(pitch)
            ring.append((math.sin(yaw) * cp * visor_r, math.cos(yaw) * cp * visor_r, sp * visor_r))
        rings.append(ring)
    objs.append(mesh_from_quads("Visor", rings, close_rings=False, close_loop=False))

    # Glove: a closed fist, at the wrist joint's origin. Slightly ovoid
    # and rolled toward the rim, which is how a hand on a wheel reads.
    grip_r = 0.052
    prof = []
    for i in range(segs // 2 + 1):
        a = math.pi * (i / (segs // 2))
        prof.append((math.cos(a) * grip_r * 1.25, max(1e-4, math.sin(a) * grip_r)))
    glove = revolve("Glove", prof, segs, closed=False)
    glove.rotation_euler = (0.0, math.radians(90.0), 0.0)
    objs.append(glove)

    # Steering wheel rim: a torus at the authored radius, in the column
    # joint's frame (the rim lies in that joint's own plane).
    rim_r = d["wheelRadius"]
    tube_r = 0.019
    rings = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for k in range(segs // 3):
            b = (k / (segs // 3)) * math.tau
            rr = rim_r + math.cos(b) * tube_r
            ring.append((ca * rr, sa * rr, math.sin(b) * tube_r))
        rings.append(ring)
    objs.append(mesh_from_quads("Wheel", rings, close_rings=True, close_loop=True))

    # Pedal face: a dished plate with a lip, in the pedal joint's frame.
    # It travels with the press, so it is authored about its own origin.
    pw, ph, pt = 0.035, 0.055, 0.008
    rings = []
    steps = max(6, segs // 8)
    for i in range(steps + 1):
        v = -1.0 + 2.0 * (i / steps)
        # A shallow dish: the middle stands slightly proud of the edges
        dish = (1.0 - v * v) * 0.006
        rings.append([
            (-pw, v * ph, pt + dish),
            (pw, v * ph, pt + dish),
            (pw, v * ph, -pt),
            (-pw, v * ph, -pt),
        ])
    objs.append(mesh_from_quads("Pedal", rings, close_rings=True, close_loop=False))

    return objs


def _mirror_triangulation(bm, diagonals):
    """Make the -x half's wall diagonals the mirror of the +x half's.

    `diagonals` are the edges the wall triangulation has just made — one
    per quad, and nothing else. Mirrored vertices negate x exactly (the
    loft builds them so), so (|x|, y, z) is an exact — not rounded —
    canonical key, and a quad and its mirror have the same four keys.
    Where the -x quad's diagonal differs from the +x one's,
    bmesh.ops.rotate_edges flips it.

    It is handed the diagonals rather than left to find them, because
    "two triangles that share four vertices" is not only a wall quad. A
    flank ear sitting on a wall triangle shares its four vertices with the
    two wall triangles beside it, so the pairs collide on one key, the
    later overwrites the earlier, and the edge that then gets rotated is
    the rim of the flank. Measured on the 27 shells: 2 of them.

    The flanks themselves need nothing here. They used to: the two caps
    were n-gons filled by Blender, the left fill stopped mirroring the
    right in 5.1, and this function ended by deleting the left cap and
    rebuilding it from the right (leaving some 800 loose edges a shell
    behind it). flank_triangles cuts one flank and uses it twice.
    """
    canon = {}
    cid = {}
    for v in bm.verts:
        k = (abs(v.co.x), v.co.y, v.co.z)
        cid[v] = canon.setdefault(k, len(canon))
    plus = {}   # frozenset of 4 canon ids -> frozenset of the diagonal's 2 ids
    minus = []  # (edge, quad key, diagonal key) on the -x side
    for e in diagonals:
        if not e.is_valid or len(e.link_faces) != 2:
            continue
        f1, f2 = e.link_faces
        quad = set(f1.verts) | set(f2.verts)
        if len(quad) != 4:
            continue
        xs = [v.co.x for v in quad]
        if all(x > 1e-9 for x in xs):
            plus[frozenset(cid[v] for v in quad)] = frozenset(cid[v] for v in e.verts)
        elif all(x < -1e-9 for x in xs):
            minus.append((e, frozenset(cid[v] for v in quad), frozenset(cid[v] for v in e.verts)))
    flip = [e for e, qk, dk in minus if qk in plus and plus[qk] != dk]
    if flip:
        bmesh.ops.rotate_edges(bm, edges=flip, use_ccw=False)


def export_glb(path, objects):
    for o in bpy.context.scene.objects:
        o.select_set(o in objects)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="NONE",  # the game owns paint and glass
        export_yup=True,
    )


def triangle_count(objs):
    deps = bpy.context.evaluated_depsgraph_get()
    tris = 0
    for o in objs:
        mesh = o.evaluated_get(deps).to_mesh()
        mesh.calc_loop_triangles()
        tris += len(mesh.loop_triangles)
        o.evaluated_get(deps).to_mesh_clear()
    return tris


def file_hash(path):
    """build.json's `hash` for one file: the first 16 hex digits of its
    SHA-256 (scripts/lib/model-hash.mjs is the same sum for the node side).

    The game fingerprints build.json and puts the result in every model's
    URL (src/game/models.ts), and the files are served immutable for a
    year — so build.json has to change whenever a file's bytes do. With
    only a triangle count and a size in it, it did not: re-cutting the
    flanks keeps both to the byte, the manifest would have come out
    identical, and every browser that had the folded shells would have
    kept them. A sum of the file cannot miss a change.
    """
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()[:16]


def emit(out, name, objs, report):
    path = os.path.join(out, f"{name}.glb")
    tris = triangle_count(objs)
    export_glb(path, objs)
    kb = os.path.getsize(path) / 1024
    report[name] = {"tris": tris, "kb": round(kb, 1),
                    "parts": sorted(o.name for o in objs),
                    "hash": file_hash(path)}
    print(f"{name}.glb  {kb:.0f} KB  ~{tris} tris  [{', '.join(sorted(o.name for o in objs))}]")


def main():
    global Q, SAMPLES_PER_SPAN, BEVEL_STEPS
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="public/models")
    # All eight silhouettes the fleet uses (src/game/cars.ts BodyStyle),
    # not just the four that were already shipped. profiles.json now
    # carries all eight (scripts/export-car-profiles.mjs) and build_style()
    # is generic over any of them, so the only thing that was limiting
    # this to four was this default.
    ap.add_argument("--styles", default="sedan,zx,gtr,rx7,hatch,pony,pickup,super,suv")
    ap.add_argument("--quality", default="max", choices=sorted(QUALITY))
    ap.add_argument("--only", default="cars,wheels,police,driver",
                    help="comma-separated subset of cars,wheels,police,driver")
    ap.add_argument("--overwrite-max", action="store_true",
                    help="rebuild car shells that were modelled in 3ds Max (tools/max) too")
    args = ap.parse_args(sys.argv[1:])

    Q = QUALITY[args.quality]
    SAMPLES_PER_SPAN = Q["spans"]
    BEVEL_STEPS = Q["bevel"]
    only = set(args.only.split(","))

    with open(os.path.join(HERE, "profiles.json")) as f:
        profiles = json.load(f)

    os.makedirs(args.out, exist_ok=True)
    # Everything is exported beside its destination and moved in at the
    # very end, with the manifest. A build that stops halfway — and the
    # flank checks are there to stop it — must not leave half the fleet
    # rewritten under a manifest, and so a cache key, that still
    # describes the old files.
    stage = tempfile.mkdtemp(prefix=".building-", dir=args.out)
    atexit.register(shutil.rmtree, stage, ignore_errors=True)
    report = {}
    print(f"quality: {args.quality}  {Q}")

    # A shell that came back from 3ds Max (tools/max/import.mjs) is
    # hand-modelled, and a re-loft from profiles.json would quietly throw
    # that work away. build.json marks them; leave them alone unless told.
    manifest_path = os.path.join(args.out, "build.json")
    kept_max = {}
    if os.path.exists(manifest_path) and not args.overwrite_max:
        with open(manifest_path) as f:
            kept_max = {k: v for k, v in json.load(f).get("assets", {}).items()
                        if v.get("source") == "3ds Max"}
    if "cars" in only:
        for style in args.styles.split(","):
            if f"car-{style}" in kept_max:
                print(f"car-{style}.glb  skipped: modelled in 3ds Max (--overwrite-max to re-loft it)")
                continue
            bpy.ops.wm.read_factory_settings(use_empty=True)
            emit(stage, f"car-{style}", build_style(style, profiles[style]), report)

    if "wheels" in only:
        # Two variants because the street cast runs five spokes and the
        # forged bronze six — the game picks by wheel finish.
        for spokes in (5, 6):
            bpy.ops.wm.read_factory_settings(use_empty=True)
            emit(stage, f"wheel-{spokes}", build_wheel(spokes), report)

    if "police" in only:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        emit(stage, "police", build_police(), report)
    if "driver" in only:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        emit(stage, "driver", build_driver(profiles["rig"]), report)

    total = sum(v["tris"] for v in report.values())
    print(f"\n{len(report)} files, ~{total} tris authored at quality={args.quality}")
    # A partial rebuild (--only driver) must not rewrite the manifest as
    # if the driver were the only file: tests/assets.mjs reads build.json
    # to decide which files SHIP authored, and a manifest listing one
    # asset says the other six are procedural. Merge into the existing
    # manifest when the quality matches; refuse when it does not, since
    # a manifest mixing two qualities would describe no build at all.
    manifest = {"quality": args.quality, "settings": Q, "assets": dict(kept_max)}
    # ALL of them, from one place. This set was written out by hand and
    # went stale the moment "police" was added: a --only police build was
    # no longer a strict subset, so the merge was skipped and the whole
    # manifest was replaced by a single entry. That is not a cosmetic
    # loss — models.ts's shipped() treats build.json as the list of what
    # exists, and parts() returns null for anything not in it, so one
    # partial rebuild silently switched off every authored shell, wheel,
    # and driver in the game. Derived from the argument's own
    # default now, so adding an asset cannot leave this behind.
    ALL_ASSETS = set(ap.get_default("only").split(","))
    if os.path.exists(manifest_path) and only < ALL_ASSETS:
        with open(manifest_path) as f:
            existing = json.load(f)
        if existing.get("quality") != args.quality or existing.get("settings") != Q:
            sys.exit(
                f"build.json was built at quality={existing.get('quality')}; rebuild everything "
                f"at quality={args.quality} or run --only with the matching quality"
            )
        manifest = existing
    manifest["assets"].update(report)
    for name in report:
        os.replace(os.path.join(stage, f"{name}.glb"), os.path.join(args.out, f"{name}.glb"))
    # Every file the manifest lists carries its sum, not only the ones
    # built in this run: a partial rebuild leaves the others on disk as
    # they were, and a shell that came back from 3ds Max was never
    # exported here at all.
    for name, entry in manifest["assets"].items():
        path = os.path.join(args.out, f"{name}.glb")
        if os.path.exists(path):
            entry["hash"] = file_hash(path)
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)


if __name__ == "__main__":
    main()
