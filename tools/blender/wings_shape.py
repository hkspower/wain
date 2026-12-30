"""The shapes of the eight carbon rear wings, for the game's file and for the pictures.

    build_wings.py          writes public/models/wings.glb from the light shapes
    render_extra_wings.py   renders the fine ones

All eight are the game's own designs. One set of drawings makes both: `fine` only asks for more
points on every curve and a real radius on every edge.

FRAME. The game's: metres, x to the side, y up, z towards the nose.

ROLES. A wing is fitted to a car by moving its parts, never by stretching a finished wing
(src/game/wingfit.ts), so each part says what it is:

    span   the blades. Origin: the pivot. Made longer or shorter across the car.
    tip    one end plate, for the +x end. Origin: the pivot, at the end of the blade.
    leg    one upright, for the +x side. Origin: the bolt in its foot, one BOLT above the deck.
    foot   one foot. Origin: the same bolt. Turned to the deck's slope and laid on it.
    cross  a tie between the uprights, x from -1 to 1.
    lip    the ducktail, x across the car, z forward of the tail's edge, y above the deck.

UVs are metres along the part (span first, then round the section; along the plate, then up it),
so the weave is one size on every wing.
"""
import math

import numpy as np
from mathutils.geometry import delaunay_2d_cdt
from mathutils import Vector

BOLT = 0.045      # the foot's bolt above the deck
CARBON, ALU, DARK, LIGHT = "wing-carbon", "wing-alu", "wing-dark", "wing-light"


# ---- Small mathematics ---------------------------------------------------------------------------
def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def smooth(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def spline(pts, n):
    """A smooth line through points (centripetal Catmull-Rom), n points to a piece."""
    P = [np.array(p, float) for p in pts]; P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]; t0 = 0.0; t1 = t0 + np.linalg.norm(p1 - p0) ** .5; t2 = t1 + np.linalg.norm(p2 - p1) ** .5; t3 = t2 + np.linalg.norm(p3 - p2) ** .5
        for t in np.linspace(t1, t2, n, endpoint=False):
            a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1; a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2; a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2; b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
            out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    return [tuple(p) for p in out] + [tuple(P[-2])]


def area2(p):
    p = np.asarray(p); q = np.roll(p, -1, 0)
    return float((p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]).sum())


# ---- The kit of shapes ---------------------------------------------------------------------------
class Kit:
    """Collects the parts of one wing. `fine` is the picture's version."""

    def __init__(self, fine=False):
        self.fine = fine; self.parts = {}

    def add(self, role, mat, V, N, U, F):
        V, N, U, F = np.asarray(V, float), unit(np.asarray(N, float)), np.asarray(U, float), np.asarray(F, int).reshape(-1, 3)
        # Wind every triangle to agree with its normals.
        c = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); bad = (c * N[F].sum(1)).sum(1) < 0
        F = F.copy(); F[bad] = F[bad][:, ::-1]; F = F[np.linalg.norm(c, axis=1) > 1e-12]
        self.parts.setdefault((role, mat), []).append((V, N, U, F))

    def merged(self):
        out = {}
        for k, ps in self.parts.items():
            o = 0; Vs, Ns, Us, Fs = [], [], [], []
            for V, N, U, F in ps:
                Vs.append(V); Ns.append(N); Us.append(U); Fs.append(F + o); o += len(V)
            out[k] = tuple(np.concatenate(a) for a in (Vs, Ns, Us, Fs))
        return out

    # -- Flat things --
    def fillet(self, pts, seg=None):
        """Points (a, b, radius) to an outline with round corners."""
        P = [np.array(p[:2], float) for p in pts]; out = []
        for i, p in enumerate(pts):
            r = p[2] if len(p) > 2 else 0.004; v = P[i]; d1, d2 = P[i - 1] - v, P[(i + 1) % len(P)] - v; l1, l2 = np.linalg.norm(d1), np.linalg.norm(d2); d1, d2 = d1 / l1, d2 / l2
            ang = math.acos(max(-1, min(1, float(d1 @ d2))))
            if r <= 0 or ang > math.pi - 0.03:
                out.append(tuple(v)); continue
            k = min(r / math.tan(ang / 2), 0.48 * l1, 0.48 * l2); r = k * math.tan(ang / 2); c = v + unit(d1 + d2) * r / math.sin(ang / 2); a, b = v + d1 * k, v + d2 * k; turn = math.pi - ang
            n = seg or max(2, int(math.ceil(turn / (0.13 if self.fine else 0.62))))
            t0 = math.atan2(*(a - c)[::-1]); t1 = math.atan2(*(b - c)[::-1]); d = (t1 - t0 + math.pi) % (2 * math.pi) - math.pi
            out += [tuple(c + r * np.array((math.cos(t0 + d * j / n), math.sin(t0 + d * j / n)))) for j in range(n + 1)]
        return out

    def disc(self, a, b, r, n=None):
        n = n or (40 if self.fine else 10)
        return [(a + r * math.cos(2 * math.pi * i / n), b + r * math.sin(2 * math.pi * i / n)) for i in range(n)]

    def slot(self, p, q, r):
        """A long hole with round ends."""
        p, q = np.array(p, float), np.array(q, float); d = unit(q - p); t = math.atan2(d[1], d[0]); n = 16 if self.fine else 4
        return [tuple(q + r * np.array((math.cos(t - math.pi / 2 + math.pi * i / n), math.sin(t - math.pi / 2 + math.pi * i / n)))) for i in range(n + 1)] + \
               [tuple(p + r * np.array((math.cos(t + math.pi / 2 + math.pi * i / n), math.sin(t + math.pi / 2 + math.pi * i / n)))) for i in range(n + 1)]

    def cut(self, line, step):
        """More points on the long edges, so a plate laid on a curve can follow it."""
        out = []
        for i, p in enumerate(line):
            q = line[(i + 1) % len(line)]; n = max(1, int(math.ceil(math.dist(p, q) / step)))
            out += [(p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n) for j in range(n)]
        return out

    def plate(self, role, mat, outline, holes=(), t=0.006, at=None, edge=0.0014, uv=None):
        """A flat part `t` thick with rounded edges. `at(a, b, w)` puts a point of it in space;
        left out, a is z, b is y and w is x (a plate seen from the side of the car)."""
        at = at or (lambda a, b, w: np.stack([w, b, a], 1)); rings = []; edge = min(edge, t * 0.35)
        for k, line in enumerate([outline, *holes]):
            p = np.array(line, float)
            if np.linalg.norm(p[0] - p[-1]) < 1e-7:
                p = p[:-1]
            keep = np.linalg.norm(p - np.roll(p, 1, 0), axis=1) > 1e-6; p = p[keep]
            if (area2(p) < 0) != (k > 0):
                p = p[::-1]
            e = np.roll(p, -1, 0) - p; n = unit(np.stack([e[:, 1], -e[:, 0]], 1)); m = np.roll(n, 1, 0) + n; m = m / np.maximum(1 + (np.roll(n, 1, 0) * n).sum(1), 0.25)[:, None]; rings.append((p, m))
        inner = [p - m * edge for p, m in rings]
        # The two faces.
        flat = np.concatenate(inner); o = 0; E, L = [], []
        for p in inner:
            n = len(p); E += [(o + i, o + (i + 1) % n) for i in range(n)]; L.append(list(range(o, o + n))); o += n
        co, _, tri, orig, _, _ = delaunay_2d_cdt([Vector(p) for p in flat], E, [], 1, 1e-7); co = np.array([tuple(c) for c in co])
        c = co[np.array([list(f) for f in tri])].mean(1); inside = _inside(c, inner[0])
        for h in inner[1:]:
            inside &= ~_inside(c, h)
        tri = np.array([list(f) for f in tri])[inside]
        V, N, U, F = [], [], [], []; o = 0

        def put(P2, w, n2, nw, faces):
            nonlocal o
            a, b = P2[:, 0], P2[:, 1]; w = np.full(len(a), w); X = at(a, b, w); h = 1e-4
            fa, fb, fw = (at(a + h, b, w) - X) / h, (at(a, b + h, w) - X) / h, (at(a, b, w + h) - X) / h
            V.append(X); N.append(unit(fa) * n2[:, :1] + unit(fb) * n2[:, 1:] + unit(fw) * nw); U.append(uv(a, b) if uv else np.stack([a, b], 1)); F.append(faces + o); o += len(a)
        z2 = np.zeros((len(co), 2))
        put(co, t / 2, z2, 1.0, tri); put(co, -t / 2, z2, -1.0, tri)
        # The edge: a quarter round at each face in the pictures, one soft edge in the game.
        k = 4 if self.fine else 0
        for p, m in rings:
            n = len(p); mm = unit(m); prof = []
            if self.fine:
                prof = [(1 - math.cos(f), t / 2 - edge + edge * math.sin(f), math.cos(f), math.sin(f)) for f in np.linspace(math.pi / 2, 0, k + 1)]; prof += [(a, -w, c1, -s1) for a, w, c1, s1 in prof[::-1]]
            else:
                prof = [(1, t / 2, .75, .66), (0, t / 2 - edge * .8, 1, .12), (0, -t / 2 + edge * .8, 1, -.12), (1, -t / 2, .75, -.66)] if t > 0.0045 else [(1, t / 2, .8, .6), (0, 0, 1, 0), (1, -t / 2, .8, -.6)]
            idx = np.arange(n); nx = (idx + 1) % n
            for j, (ins, w, c1, s1) in enumerate(prof):
                quads = np.zeros((0, 3), int)
                if j + 1 < len(prof):
                    quads = np.concatenate([np.stack([idx, nx, n + nx], 1), np.stack([idx, n + nx, n + idx], 1)])
                put(p - m * edge * ins, w, mm * c1, s1, quads)
        self.add(role, mat, np.concatenate(V), np.concatenate(N), np.concatenate(U), np.concatenate(F))

    # -- Round things --
    def lathe(self, role, mat, prof, at, axis, n=None, cap=True):
        """Turn a profile [(distance along the axis, radius)] about an axis. Sharp corners stay sharp."""
        n = n or (48 if self.fine else 10); w = unit(np.array(axis, float)); u = unit(np.cross(w, (0.3, 0.9, 0.2))); v = np.cross(w, u); t = np.arange(n) * 2 * math.pi / n; R = np.outer(np.cos(t), u) + np.outer(np.sin(t), v)
        V, N, U, F = [], [], [], []; o = 0
        for (h0, r0), (h1, r1) in zip(prof, prof[1:]):
            d = np.array((h1 - h0, r1 - r0)); nn = unit(np.array((-d[1], d[0]))); nn = nn if nn[1] > 0 or (abs(nn[1]) < 1e-9 and nn[0] != 0) else nn
            nor = R * nn[1] + w * nn[0]
            for h, r in ((h0, r0), (h1, r1)):
                V.append(np.array(at) + w * h + R * r); N.append(nor); U.append(np.stack([t * 0.02, np.full(n, h)], 1))
            i = np.arange(n); j = (i + 1) % n; F += [np.stack([o + i, o + j, o + n + j], 1), np.stack([o + i, o + n + j, o + n + i], 1)]; o += 2 * n
        self.add(role, mat, np.concatenate(V), np.concatenate(N), np.concatenate(U), np.concatenate(F))

    def screw(self, role, at, axis, r=0.0052, h=0.0042):
        """A socket head screw; the picture's has its hexagon and a washer."""
        if self.fine:
            self.lathe(role, DARK, [(0.0, r * 1.6), (0.0011, r * 1.6), (0.0011, 0.0)], at, axis)
            self.lathe(role, DARK, [(0.001, r), (h - .0007, r), (h, r - .0007), (h, r * .62)], at, axis); self.lathe(role, DARK, [(h, r * .62), (h * .3, r * .58), (h * .3, 0.0)], at, axis, n=6)
        else:
            self.lathe(role, DARK, [(0.0, r), (h * .8, r), (h, r * .8), (h, 0.0)], at, axis, n=6)

    def tube(self, role, mat, path, r, n=None):
        P = np.array(path, float); n = n or (24 if self.fine else 6); T = np.gradient(P, axis=0); T = unit(T); ref = np.array((0.0, 1.0, 0.0)) if abs(T[0][1]) < .8 else np.array((0.0, 0.0, 1.0)); V, N, U = [], [], []; t = np.arange(n) * 2 * math.pi / n; s = 0.0
        for i, p in enumerate(P):
            a = unit(np.cross(T[i], ref)); b = np.cross(a, T[i]); R = np.outer(np.cos(t), a) + np.outer(np.sin(t), b); s += np.linalg.norm(p - P[i - 1]) if i else 0; V.append(p + R * r); N.append(R); U.append(np.stack([np.full(n, s), t * r], 1))
        i = np.arange(n); j = (i + 1) % n; F = [f for k in range(len(P) - 1) for f in (np.stack([k * n + i, k * n + j, (k + 1) * n + j], 1), np.stack([k * n + i, (k + 1) * n + j, (k + 1) * n + i], 1))]
        self.add(role, mat, np.concatenate(V), np.concatenate(N), np.concatenate(U), np.concatenate(F))
        for p, s in ((P[0], -1), (P[-1], 1)):
            d = T[0] if s < 0 else T[-1]; k = 0 if s < 0 else (len(P) - 1) * n; W = np.concatenate(V)[k:k + n]
            self.add(role, mat, np.concatenate([W, [p]]), np.tile(d * s, (n + 1, 1)), np.zeros((n + 1, 2)), np.stack([i, j, np.full(n, n)], 1))


def _inside(q, poly):
    x, y = q[:, 0], q[:, 1]; r = np.zeros(len(q), bool); p = np.asarray(poly)
    for a, b in zip(p, np.roll(p, -1, 0)):
        c = (a[1] > y) != (b[1] > y)
        r ^= c & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1] + 1e-300) + a[0])
    return r


# ---- Blades --------------------------------------------------------------------------------------
class Blade:
    """An upside-down aerofoil: the belly hangs down, so the air under it runs faster and the wing
    pulls the car on to the road. The chord line passes through (z0, y0) at `hold` of its length."""

    def __init__(self, chord, incidence, camber=0.075, thick=0.11, te=0.0028, hold=0.38, at=(0.0, 0.0), shape=None):
        self.c, self.a, self.cam, self.th, self.te, self.hold, self.at, self.shape = chord, math.radians(incidence), camber, thick, te, hold, at, shape

    def frame(self, x):
        """Chord, incidence, and the offset (z, y) of the section at x."""
        c, a, dz, dy = self.c, self.a, 0.0, 0.0
        if self.shape:
            k, da, dz, dy = self.shape(abs(x)); c *= k; a += math.radians(da)
        return c, a, dz, dy

    def profile(self, s, top):
        s = np.asarray(s, float); yc = -self.cam * 4 * s * (1 - s) * (1 + 0.25 * (s - .5)); q = 5 * self.th * (0.2969 * np.sqrt(np.maximum(s, 0)) - 0.126 * s - 0.3516 * s ** 2 + 0.2843 * s ** 3 - 0.1036 * s ** 4)
        return yc + (1 if top else -1) * (q + s * self.te / self.c / 2)

    def point(self, x, s, top, lift=0.0):
        c, a, dz, dy = self.frame(x); y = self.profile(s, top) * c + (lift if top else -lift); s = np.asarray(s, float); ca, sa = math.cos(a), math.sin(a); r = (s - self.hold) * c
        return np.stack([np.full(s.shape, x), self.at[1] + dy + r * sa + y * ca, self.at[0] + dz - r * ca + y * sa], -1)

    def build(self, k, role, hs, xs=None, mat=CARBON, n=None, cap=True):
        n = n or (34 if k.fine else 9); t = 0.5 * (1 - np.cos(np.linspace(0, math.pi, n))); xs = [-hs, hs] if xs is None else xs
        ring = [(s, True) for s in t[::-1]] + [(s, False) for s in t[1:]]; m = len(ring); G = np.array([[self.point(x, s, up) for s, up in ring] for x in xs])
        d = np.roll(G, -1, 1) - G; d2 = G - np.roll(G, 1, 1); along = d / np.maximum(np.linalg.norm(d, axis=2, keepdims=True), 1e-9) + d2 / np.maximum(np.linalg.norm(d2, axis=2, keepdims=True), 1e-9)
        along[:, 0] = d[:, 0]; along[:, -1] = d2[:, -1]      # the trailing edge stays an edge
        across = np.gradient(G, axis=0) if len(xs) > 2 else np.repeat((G[1] - G[0])[None], 2, 0); N = unit(np.cross(unit(across), unit(along)))
        mid = G.mean(1, keepdims=True); N[((G - mid) * N).sum((1, 2)) < 0] *= -1
        v = np.concatenate([np.zeros((len(xs), 1)), np.cumsum(np.linalg.norm(np.diff(G, axis=1), axis=2), 1)], 1); U = np.stack([np.repeat(np.array(xs)[:, None], m, 1), v], 2)
        F = []
        for i in range(len(xs) - 1):
            for j in range(m - 1):
                a, b, c, e = i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j; F += [(a, b, c), (a, c, e)]
        k.add(role, mat, G.reshape(-1, 3), N.reshape(-1, 3), U.reshape(-1, 2), F)
        # The trailing edge's own thickness, and the two ends.
        T = np.concatenate([G[:, 0], G[:, -1]]); q = len(xs); back = np.tile((0.0, 0.0, -1.0), (2 * q, 1)); k.add(role, mat, T, back, np.concatenate([U[:, 0], U[:, 0]]), [f for i in range(q - 1) for f in ((i, i + 1, q + i + 1), (i, q + i + 1, q + i))])
        if cap:
            for i, s in ((0, -1.0), (q - 1, 1.0)):
                h = n - 1; W = G[i]; fs = [(j, j + 1, m - 1 - j) for j in range(h)] + [(j + 1, m - 2 - j, m - 1 - j) for j in range(h - 1)]; k.add(role, mat, W, np.tile((s, 0, 0), (m, 1)), W[:, [2, 1]], fs)

    def gurney(self, k, role, hs, h=0.012, xs=None, mat=CARBON):
        """The small upright strip along the trailing edge."""
        xs = [-hs, hs] if xs is None else xs; t = 0.0018; G = []
        for x in xs:
            c, a, dz, dy = self.frame(x); p = self.point(x, np.array([1.0]), True)[0]; up = np.array((0, math.cos(a), math.sin(a))); bk = np.array((0, math.sin(a), -math.cos(a))); p = p - bk * t * 1.0
            G.append([p - up * .002, p + up * (h - .0008), p + up * h + bk * t * .5, p + up * (h - .0008) + bk * t * 1.4, p - up * .002 + bk * t * 1.4])
        G = np.array(G); q, m = len(xs), 5; nr = np.array([(0, 0, 1), (0, .5, .85), (0, 1, 0), (0, .5, -.85), (0, 0, -1)], float)
        U = np.stack([np.repeat(np.array(xs)[:, None], m, 1), np.repeat(np.array([0, h, h, h, 0.])[None], q, 0)], 2)
        F = [f for i in range(q - 1) for j in range(m - 1) for f in ((i * m + j, i * m + j + 1, (i + 1) * m + j + 1), (i * m + j, (i + 1) * m + j + 1, (i + 1) * m + j))]
        k.add(role, mat, G.reshape(-1, 3), np.tile(nr, (q, 1)), U.reshape(-1, 2), F)

    def saddle(self, k, role, x, s0, s1, w, top, t=0.004, screws=2, mat=ALU):
        """A pad bolted to the blade: its underside is the blade's own surface."""
        c = self.frame(x)[0]; L = (s1 - s0) * c; line = k.cut(k.fillet([(0, -w / 2, .008), (L, -w / 2, .008), (L, w / 2, .008), (0, w / 2, .008)]), 0.012 if k.fine else 0.045)

        def at(a, b, h):
            return np.concatenate([self.point(x, np.array([s0 + aa / c]), top, hh) + np.array((bb, 0, 0)) for aa, bb, hh in zip(a, b, h + t / 2 - .0006)])
        k.plate(role, mat, line, (), t, at, edge=0.0008)
        for i in range(screws):
            s = s0 + (s1 - s0) * (i + .5) / screws; p = self.point(x, np.array([s - .004, s, s + .004]), top, t - .0006); tan = unit(p[2] - p[0]); nor = np.cross(tan, (1.0, 0, 0)); nor = nor * (1 if (nor[1] > 0) == top else -1)
            for sx in (-1, 1):
                k.screw(role, p[1] + np.array((sx * w * .3, 0, 0)), nor, .0042, .0034)


# ---- Feet ----------------------------------------------------------------------------------------
def foot(k, gap, long=0.150, wide=0.058, mat=ALU, cheek=0.0065):
    """A clevis: a base laid on the boot lid over a rubber seat, two cheeks, one bolt through the
    upright. The upright turns on the bolt, so the base can take any slope the deck has."""
    ground = -BOLT
    base = k.cut(k.fillet([(-long / 2, -wide / 2, .014), (long / 2, -wide / 2, .014), (long / 2, wide / 2, .014), (-long / 2, wide / 2, .014)]), 0.012 if k.fine else 0.05)
    flat = lambda y: (lambda a, b, w: np.stack([b, y + w, a], 1))
    seat = k.cut(k.fillet([(-long / 2 - .003, -wide / 2 - .003, .016), (long / 2 + .003, -wide / 2 - .003, .016), (long / 2 + .003, wide / 2 + .003, .016), (-long / 2 - .003, wide / 2 + .003, .016)]), 0.012 if k.fine else 0.05)
    k.plate("foot", DARK, seat, (), .003, flat(ground + .0010), edge=.0008); k.plate("foot", mat, base, (), .0065, flat(ground + .0055))
    top = [(-long * .36, ground + .006, .002), (long * .36, ground + .006, .002), (long * .33, ground + .015, .010), (.022, .016, .020), (-.022, .016, .020), (-long * .33, ground + .015, .010)]
    for s in (-1, 1):
        k.plate("foot", mat, k.fillet(top), [k.disc(z, -.018, .007) for z in (-.026, .026)] if k.fine else (), cheek, lambda a, b, w, s=s: np.stack([w + s * (gap / 2 + cheek / 2 + .0005), b, a], 1))
        k.screw("foot", (s * (gap / 2 + cheek + .0005), 0, 0), (s, 0, 0), .0085, .006)
        for z in (-long * .43, long * .43):
            k.screw("foot", (s * wide * .30, ground + .0088, z), (0, 1, 0), .0050, .0042)


def bottom(w=0.030):
    """The lower end of an upright, round about its bolt."""
    return [(w * .9, -.012, .010), (w * .30, -.030, .012), (-w * .30, -.030, .012), (-w * .9, -.012, .010)]


# ---- The eight -----------------------------------------------------------------------------------
def spread(hs, fine, light=(0, .34, .62, .8, .92, 1), n=61):
    """Stations across a shaped blade, both sides."""
    r = np.linspace(0, 1, n // 2 + 1) if fine else np.array(light); r = np.unique(np.concatenate([-r, r])); return r * hs


def ducktail(k):
    """1. A lip that grows out of the boot lid: thin and flush at the front, a clean edge at the back."""
    hs, D, H = 0.80, 0.175, 0.056; xs = spread(hs, k.fine, (0, .2, .4, .58, .72, .83, .91, .96, .99, 1), 121)
    n = 26 if k.fine else 9; G, U = [], []
    for x in xs:
        u = abs(x) / hs; h = H * (1 - u ** 7) ** .75 * (1 + .16 * smooth((u - .45) / .3) * (1 - smooth((u - .86) / .14))) + .002; d = D * (1 - .42 * u ** 4); cut = .050 * smooth((u - .80) / .20) * D / .175
        front = [(d - (d - .004) * t, .0015 + (h - .0015) * (t ** 1.9 * .62 + t ** 4.5 * .38)) for t in np.linspace(0, 1, n)]      # the top, hollow like a wave
        back = [(.0012, h + .0004), (.0, h - .0016), (.0008, h - .0040), (.010, h * .45), (.016, .0), (.018, -.004)]; under = [(d * .5, -.004), (d - .002, -.004), (d + .001, -.0015)]
        ring = [(z + cut, y) for z, y in front + back + under]; G.append([(x, y, z) for z, y in ring])
        p = np.array(ring); U.append(np.stack([np.full(len(p), x), np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])], 1))
    G = np.array(G); m = G.shape[1]; d = np.roll(G, -1, 1) - np.roll(G, 1, 1); N = unit(np.cross(unit(np.gradient(G, axis=0)), unit(d))); mid = G.mean(1, keepdims=True)
    N = N * (1 if ((G - mid) * N).sum() > 0 else -1); F = []
    for i in range(len(xs) - 1):
        for j in range(m):
            a, b, c, e = i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j; F += [(a, b, c), (a, c, e)]
    k.add("lip", CARBON, G.reshape(-1, 3), N.reshape(-1, 3), np.array(U).reshape(-1, 2), F)
    return dict(hs=hs, depth=D, rise=H)


def upright(k, H, lean, lo, hi, holes, t=0.008, mat=ALU, blade=None, x=0.0):
    """A straight upright from its foot to the belly of a blade: `lo` and `hi` are how long it is, front to back, low down and at the top."""
    n = 9; s = np.linspace(.38 - hi / 2 / blade.c, .38 + hi / 2 / blade.c, n); top = blade.point(0.0, s, False)[:, [2, 1]] + np.array((lean, H)); top[:, 1] += .0025
    y0 = .052; out = [*bottom(lo / 2 * .62), (-lo / 2 + lean * y0 / H, y0, .030), *[(a, b, 0) for a, b in top[::-1]], (lo / 2 + lean * y0 / H, y0, .030)]
    k.plate("leg", mat, k.fillet(out), [k.fillet(h) if len(h) > 2 and len(h[0]) == 3 else h for h in holes], t)


def street(k):
    """2. One low blade whose ends turn down to the lamps, on two short posts."""
    hs = 0.72

    def shape(x):
        u = x / hs; e = smooth((u - .70) / .30); return 1 - .34 * e, 2.0 * e, -.012 * e, .010 * (1 - u * u) - .050 * e * e
    b = Blade(.205, 7, .070, .115, shape=shape); xs = spread(hs, k.fine, (0, .3, .55, .7, .8, .88, .95, 1)); b.build(k, "span", hs, xs, n=None); b.gurney(k, "span", hs * .74, .008, xs[np.abs(xs) <= hs * .76])
    H, lean, lx = .066, -.018, .47; dy = b.frame(lx)[3]
    s = np.linspace(.16, .62, 7); top = b.point(lx, s, False)[:, [2, 1]] + np.array((lean, H + .002)); k.plate("leg", ALU, k.fillet([*bottom(.034), *[(a, y, 0) for a, y in top[::-1]]]), [k.slot((-.010, .024), (-.034, .026), .0065)] if k.fine else [], .009)
    b.saddle(k, "span-at-leg", lx, .16, .62, .046, False); foot(k, .009, .124, .052)
    return dict(hs=hs, legX=lx, pivot=[H, lean], reach=.03)


def gt(k):
    """3. The classic: a straight blade, a Gurney strip, plates at the ends, two drilled uprights."""
    hs, H, lean = .80, .205, -.060; b = Blade(.270, 9, .080, .112); b.build(k, "span", hs); b.gurney(k, "span", hs, .013)
    lo, hi = .118, .098; mid = lambda y: lean * y / H
    tri = lambda y0, y1, w0, w1: [(mid(y0) - w0 / 2, y0, .007), (mid(y0) + w0 / 2, y0, .007), (mid(y1) + w1 / 2, y1, .007), (mid(y1) - w1 / 2, y1, .007)]
    upright(k, H, lean, lo, hi, [tri(.046, .086, .052, .064), tri(.100, .143, .064, .058)], t=.009, blade=b); b.saddle(k, "span-at-leg", 0.0, .20, .60, .050, False); foot(k, .010)
    out = [(.128, -.058, .022), (-.150, -.082, .022), (-.186, -.040, .030), (-.186, .088, .012), (-.160, .108, .018), (.010, .066, .060), (.122, .036, .026)]
    k.plate("tip", CARBON, k.fillet(out), [k.slot((-.060 - i * .034, -.056 - i * .003), (-.080 - i * .034, -.040 - i * .003), .0050) for i in range(3)], .006)
    for z, y in ((.045, -.018), (-.075, .018)):
        k.screw("tip", (.003, y, z), (1, 0, 0), .0055, .0036)
    return dict(hs=hs, legX=.44, pivot=[H, lean], reach=.09)


def ribbon(k, line, width, holes=()):
    """An outline of changing width about a curved centre line."""
    P = np.array(spline(line, 14 if k.fine else 4)); T = unit(np.gradient(P, axis=0)); n = np.stack([-T[:, 1], T[:, 0]], 1); s = np.linspace(0, 1, len(P)); w = np.interp(s, *zip(*width))[:, None] / 2; return P, n, w, s


def swan(k):
    """4. Hung from above: two necks come over the nose of the blade and hold it by its top, so
    nothing stands in the fast air under it."""
    hs, H, lean = .86, .215, -.085

    def shape(x):
        u = x / hs; m = 1 - smooth((u - .30) / .22); return 1 + .10 * m, -4.0 * m, .006 * m, .006 * m      # a longer, flatter middle, where the roof has already slowed the air
    b = Blade(.285, 11, .084, .108, shape=shape); xs = spread(hs, k.fine, (0, .28, .36, .44, .54, 1)); b.build(k, "span", hs, xs); b.gurney(k, "span", hs, .012, xs)
    # The neck, in the upright's frame: from its bolt, forward and up, over the nose, down on to the top.
    lx = .40; a, z = b.point(lx, np.array([.30, .62]), True)[:, [2, 1]] + np.array((lean, H))
    line = [(0, 0), (.030, .075), (.052, .150), (.050, .222), (.012, .272), (a[0] - .002, .286), (z[0], .262)]; P, n, w, s = ribbon(k, line, ((0, .056), (.25, .068), (.55, .060), (.8, .046), (1, .030)))
    keep = P[:, 1] > .030; L = (P + n * w)[keep]; R = (P - n * w)[keep]; land = b.point(lx, np.linspace(.66, .26, 7), True)[:, [2, 1]] + np.array((lean, H - .001))
    outer = [tuple(p) for p in R]; inner = [tuple(p) for p in L]
    # Rear edge up, over the top, down on to the blade, back along its surface, and down the front... the
    # crook under the arch is the neck's inside edge.
    rear, front = (outer, inner) if np.mean([p[0] for p in outer[:4]]) > np.mean([p[0] for p in inner[:4]]) else (inner, outer)
    under = [p for p in front if p[1] < land[:, 1].max() + .010 or p[0] > land[:, 0].max() + .016]
    out = [*[(p[0], p[1], 0) for p in rear], *[(p[0], p[1], 0) for p in land], *[(p[0], p[1], 0) for p in under[::-1]], *[(-q[0], q[1], q[2]) for q in bottom(.030)][::-1][::-1]]
    cuts = []
    m = (s > .16) & (s < .62); c1 = (P + n * w * .44)[m]; c2 = (P - n * w * .44)[m]; q = np.concatenate([c1, c2[::-1]])
    r = len(c1); parts = 3
    for i in range(parts):
        i0, i1 = int(r * i / parts) + (1 if i else 0), int(r * (i + 1) / parts); lo, hi = c1[i0:i1], c2[i0:i1]
        if len(lo) > 1:
            cuts.append(k.fillet([(*lo[0], .006), *[(*p, 0) for p in lo[1:-1]], (*lo[-1], .006), (*hi[-1], .006), *[(*p, 0) for p in hi[1:-1][::-1]], (*hi[0], .006)]))
    k.plate("leg", CARBON, k.fillet(clean(out)), cuts, .010); b.saddle(k, "span-at-leg", lx, .24, .68, .050, True, .005, 3); foot(k, .010)
    out = [(.150, -.105, .030), (-.110, -.125, .030), (-.196, -.070, .040), (-.196, .070, .014), (-.170, .098, .018), (.030, .072, .050), (.140, .020, .030)]
    k.plate("tip", CARBON, k.fillet(out), [k.slot((.070 - .02 * i, -.052 - i * .018), (-.075 - .02 * i, -.066 - i * .018), .0045) for i in range(3)], .006)
    for z, y in ((.055, -.020), (-.080, .024)):
        k.screw("tip", (.003, y, z), (1, 0, 0), .0055, .0036)
    return dict(hs=hs, legX=lx, pivot=[H, lean], reach=.12, over=True)


def clean(pts):
    out = []
    for p in pts:
        if not out or math.dist(p[:2], out[-1][:2]) > 2e-3:
            out.append(p)
    return out


def double(k):
    """5. Two blades, the second in the slot behind the first, between tall plates."""
    hs, H, lean = .85, .215, -.055; b = Blade(.245, 9, .082, .112); b.build(k, "span", hs)
    te = b.point(0.0, np.array([1.0]), True)[0]; f = Blade(.118, 27, .075, .125, .0024, 0.0, (te[2] + .012, te[1] + .017)); f.build(k, "span", hs, n=18 if k.fine else 7); f.gurney(k, "span", hs, .009)
    lo, hi = .128, .104; mid = lambda y: lean * y / H
    a = [(mid(.044) - .034, .044, .006), (mid(.044) + .034, .044, .006), (mid(.118) - .036, .112, .006)]; c = [(mid(.062) + .042, .062, .006), (mid(.142) + .040, .146, .006), (mid(.142) - .022, .146, .006)]
    upright(k, H, lean, lo, hi, [a, c], t=.009, blade=b); b.saddle(k, "span-at-leg", 0.0, .20, .60, .050, False); foot(k, .010)
    out = [(.120, -.075, .024), (-.150, -.098, .024), (-.262, -.030, .050), (-.262, .165, .016), (-.232, .186, .018), (-.060, .140, .070), (.116, .060, .030)]
    slots = [k.slot((-.176 - i * .026, -.022 + i * .012), (-.158 - i * .026, .012 + i * .012), .0052) for i in range(3)]
    k.plate("tip", CARBON, k.fillet(out), slots + [k.fillet([(.076, .046, .008), (.004, .070, .008), (-.040, .108, .008), (.070, .066, .008)])], .006)
    # Two little ribs keep the slot even along the span.
    for x in (-.30, .30):
        p = b.point(x, np.array([.80, .97]), True); q = f.point(x, np.array([.10, .42]), False); line = [(p[0][2], p[0][1] - .002, 0), (p[1][2], p[1][1] - .002, 0), (q[1][2], q[1][1] + .002, 0), (q[0][2], q[0][1] + .002, 0)]
        k.plate("span", ALU, k.fillet(line), (), .004, lambda a, b_, w, x=x: np.stack([w + x, b_, a], 1), edge=.0008)
    for z, y in ((.040, -.014), (-.070, .020), (-.200, .098)):
        k.screw("tip", (.003, y, z), (1, 0, 0), .0055, .0036)
    return dict(hs=hs, legX=.42, pivot=[H, lean], reach=.13)


def attack(k):
    """6. Time attack: as high as the rules allow, a long blade and a flap, plates like doors."""
    hs, H, lean = .90, .360, -.070; b = Blade(.320, 8, .085, .105); b.build(k, "span", hs)
    te = b.point(0.0, np.array([1.0]), True)[0]; f = Blade(.105, 30, .070, .125, .0024, 0.0, (te[2] + .011, te[1] + .016)); f.build(k, "span", hs, n=18 if k.fine else 7); f.gurney(k, "span", hs, .010)
    lo, hi = .150, .110; mid = lambda y: lean * y / H; w = lambda y: lo + (hi - lo) * y / H
    cell = lambda y0, y1: [(mid(y0) - w(y0) * .30, y0, .012), (mid(y0) + w(y0) * .30, y0, .012), (mid(y1) + w(y1) * .30, y1, .012), (mid(y1) - w(y1) * .30, y1, .012)]
    upright(k, H, lean, lo, hi, [cell(.050, .118), cell(.134, .200), cell(.216, .278)], t=.010, mat=CARBON, blade=b); b.saddle(k, "span-at-leg", 0.0, .22, .58, .052, False, screws=2); foot(k, .010)
    # The tie between the uprights, with a collar at each end.
    y, z = H * .345, lean * .345; k.tube("cross", ALU, [(-1.0, y, z), (0.0, y, z), (1.0, y, z)], .0075, 12 if not k.fine else 32)
    for s in (-1, 1):
        k.lathe("leg", ALU, [(.004, .013), (.011, .013), (.013, .011), (.013, 0.0)], (0, y, z), (s, 0, 0))
    out = [(.190, -.180, .040), (-.120, -.205, .040), (-.300, -.110, .060), (-.300, .150, .018), (-.268, .176, .020), (-.010, .120, .080), (.180, .050, .040)]
    window = [(.128, -.140, .026), (-.090, -.158, .026), (-.186, -.104, .030), (-.110, -.070, .022), (.120, -.082, .022)]
    k.plate("tip", CARBON, k.fillet(out), [k.fillet(window), *[k.slot((-.222 - i * .022, -.030 + i * .012), (-.210 - i * .022, .020 + i * .012), .0050) for i in range(3)]], .0065)
    for z, y in ((.070, -.020), (-.060, .010), (-.150, .030)):
        k.screw("tip", (.00325, y, z), (1, 0, 0), .0055, .0036)
    return dict(hs=hs, legX=.45, pivot=[H, lean], reach=.18)


def active(k):
    """7. The one that moves: a thick blade turning in two drums on faired struts."""
    hs, H, lean = .84, .165, -.045

    def shape(x):
        u = x / hs; e = smooth((u - .86) / .14); return 1 - .10 * e, 0.0, -.006 * e, .0
    b = Blade(.300, 6, .062, .130, hold=.36, shape=shape, at=(0.0, .040)); xs = spread(hs, k.fine, (0, .86, .93, 1)); b.build(k, "span", hs, xs); b.gurney(k, "span", hs * .92, .009, xs[np.abs(xs) <= hs * .94])
    # A strut with the section of a small wing, standing up.
    n = 15 if k.fine else 6; t = 0.5 * (1 - np.cos(np.linspace(0, math.pi, n))); th = 5 * .24 * (0.2969 * np.sqrt(t) - 0.126 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1036 * t ** 4)
    ys = np.linspace(-.030, H + .004, 13 if k.fine else 4); V, N, U = [], [], []; m = 2 * n - 2
    for y in ys:
        q = np.clip((y + .03) / (H + .03), 0, 1); c = .098 - .030 * q; zc = lean * q; w = .60 + .4 * smooth(q * 1.4)
        ring = [(ww * c * w, zc + c * (.45 - s)) for s, ww in zip(t, th)] + [(-ww * c * w, zc + c * (.45 - s)) for s, ww in zip(t[1:-1][::-1], th[1:-1][::-1])]; r = np.array(ring); d = np.roll(r, -1, 0) - np.roll(r, 1, 0); nn = unit(np.stack([-d[:, 1], d[:, 0]], 1)); nn *= 1 if (nn * (r - r.mean(0))).sum() > 0 else -1
        V.append(np.stack([r[:, 0], np.full(m, y), r[:, 1]], 1)); N.append(np.stack([nn[:, 0], np.zeros(m), nn[:, 1]], 1)); U.append(np.stack([np.cumsum(np.linalg.norm(d, axis=1)) / 2, np.full(m, y)], 1))
    F = [f for i in range(len(ys) - 1) for j in range(m) for f in ((i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m), (i * m + j, (i + 1) * m + (j + 1) % m, (i + 1) * m + j))]; k.add("leg", CARBON, np.concatenate(V), np.concatenate(N), np.concatenate(U), F)
    # The drum: round about the pivot, so it looks the same whatever the blade is doing.
    k.lathe("leg", ALU, [(-.021, 0.0), (-.021, .023), (-.019, .025), (-.008, .025), (-.007, .0225), (.007, .0225), (.008, .025), (.019, .025), (.021, .023), (.021, 0.0)], (0, H, lean), (1, 0, 0), n=None if k.fine else 14)
    for s in (-1, 1):
        k.screw("leg", (s * .021, H, lean), (s, 0, 0), .0085, .005)
    # The arms that carry the blade, turning with it.
    s = np.linspace(.20, .56, 7); land = b.point(0.0, s, False)[:, [2, 1]]; arm = [(.017, -.002, .010), (.0, -.021, .012), (-.017, -.002, .010), *[(p[0], p[1] + .002, 0) for p in land[::-1]]]
    for x in (-.0265, .0265):
        k.plate("span-at-leg", ALU, k.fillet(arm), (), .0085, lambda a, bb, w, x=x: np.stack([w + x, bb, a], 1))
    foot(k, .026, .140, .070, cheek=.006)
    out = [(.112, .000, .040), (.050, -.030, .050), (-.120, -.012, .040), (-.204, .040, .016), (-.196, .096, .016), (-.060, .078, .060), (.090, .052, .036)]
    k.plate("tip", CARBON, k.fillet(out), [k.slot((-.142, .034), (-.176, .050), .0050), k.slot((-.142, .052), (-.176, .068), .0050)], .008)
    return dict(hs=hs, legX=.42, pivot=[H, lean], reach=.08, tilt=True)


def demon(k):
    """8. For the Demon Hunter: plates shaped like horns, claws for uprights, one red line of light."""
    hs, H, lean = .92, .250, -.150

    def shape(x):
        u = x / hs; return 1 + .10 * (1 - u) ** 2, 0.0, -.020 * (1 - u) ** 2, .012 * (1 - u) ** 2
    b = Blade(.290, 10, .080, .108, shape=shape); xs = spread(hs, k.fine, (0, .2, .45, .75, 1)); b.build(k, "span", hs, xs)
    k.tube("span", LIGHT, [b.point(x, np.array([1.0]), True)[0] + np.array((0, .0005, -.0032)) for x in (xs[np.abs(xs) <= hs * .93] if k.fine else np.array([-.75, -.45, -.2, 0, .2, .45, .75]) * hs * 1.2)], .0040)
    # The claw: out of its foot forward, then a long curve back up to the belly, with a spur behind.
    lx = .40; land = b.point(lx, np.linspace(.18, .60, 7), False)[:, [2, 1]] + np.array((lean, H + .002))
    lower = spline([(.030, -.010), (.052, .040), (.046, .110), (.010, .180), (-.050, .222), tuple(land[0])], 12 if k.fine else 3); upper = spline([tuple(land[-1]), (-.150, .196), (-.118, .150)], 10 if k.fine else 3)
    spur = spline([(-.118, .150), (-.150, .118), (-.188, .108)], 8 if k.fine else 2)[1:]; back = spline([(-.188, .108), (-.120, .092), (-.062, .078), (-.034, .040), (-.026, -.008)], 10 if k.fine else 3)[1:]
    out = [*[(*p, 0) for p in lower], *[(p[0], p[1], 0) for p in land[1:-1]], *[(*p, 0) for p in upper], *[(*p, 0) for p in spur], *[(*p, 0) for p in back], (-.012, -.030, .012), (.012, -.030, .012)]
    slit = k.fillet([(.026, .046, .008), (.020, .112, 0), (-.010, .160, 0), (-.052, .190, .004), (-.040, .150, 0), (-.014, .108, 0), (-.004, .058, .008)]); k.plate("leg", CARBON, k.fillet(clean(out)), [slit], .012); b.saddle(k, "span-at-leg", lx, .18, .60, .050, False, mat=DARK); foot(k, .012, mat=DARK)
    # The end plate: one horn up and back, a smaller one down and forward, and a slit for an eye.
    f = 12 if k.fine else 4; h = lambda *p: [(*q, 0) for q in spline(p, f)]
    out = [*h((.150, .020), (.196, -.030), (.206, -.104)), *h((.200, -.104), (.160, -.066), (.090, -.060), (-.020, -.078), (-.130, -.080), (-.215, -.040), (-.262, .040), (-.272, .130), (-.252, .220), (-.206, .306))[1:],
           *h((-.206, .306), (-.216, .232), (-.206, .166), (-.160, .112), (-.080, .080), (.040, .062), (.150, .020))[1:-1]]
    eye = k.fillet([(-.080, -.040, .003), (-.150, -.034, .010), (-.202, .010, .010), (-.216, .070, .003), (-.180, .026, .012), (-.140, -.010, .012)]); k.plate("tip", CARBON, k.fillet(clean(out)), [eye], .008)
    for z, y in ((.060, -.016), (-.070, .020)):
        k.screw("tip", (.004, y, z), (1, 0, 0), .0055, .0036)
    return dict(hs=hs, legX=lx, pivot=[H, lean], reach=.12)


SET = (("ducktail", ducktail), ("street", street), ("gt", gt), ("swan", swan), ("double", double), ("attack", attack), ("active", active), ("demon", demon))


def build(name, fine=False):
    k = Kit(fine); info = dict(SET)[name](k)
    parts = {}
    for (role, mat), p in k.merged().items():
        # A pad on the blade over an upright: part of the leg's place, part of the blade's movement.
        parts[("pad" if role == "span-at-leg" else role, mat)] = p
    return info, parts
