"""Carbon cloth as pictures: 2x2 twill and forged carbon, tiling, for the game and for renders.

Twill is two families of tows crossing at right angles, each going over two and under two, one step
along on every row. What makes it read as carbon is not its colour. It is that each tow is a bundle
of straight fibres, so the two families catch the light a quarter turn apart and swap light for dark
as the car moves. `twill` therefore gives three things: a dark colour, a normal (each tow is a low
ridge that dives at both ends of its float), and a mask that says which family is on top, for a
renderer that can turn a brushed highlight with it.

Everything wraps, so the tiles have no seam, and the average of a tile is an even dark grey: seen
from far away the cloth goes quiet instead of flickering.
"""
import numpy as np


def to8(a):
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def normal8(dx, dy):
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); return to8(n * 127.5 + 127.5)


def twill(tows=16, px=16, seed=7, tones=(30, 46), slope=0.42):
    """(colour, normal, mask). Rows go up the picture; u is along the part."""
    N = tows * px; rng = np.random.default_rng(seed); c = (np.arange(N) + .5) / px; X, Y = np.meshgrid(c, c[::-1]); ix, iy = np.floor(X).astype(int), np.floor(Y).astype(int); fx, fy = X - ix, Y - iy
    warp = ((ix + iy) % 4) < 2      # the tow that runs up the picture is on top
    # Where along its float of two tows a point is, 0 to 1, for whichever tow is on top.
    run = np.where(warp, (((ix + iy) % 4) * 0 + _along(iy, ix, fy)), _along2(ix, iy, fx)); side = np.where(warp, fx, fy)
    ridge = (side - .5) * 2; dive = (run - .5) * 2; across = ridge * np.abs(ridge) * .75 + ridge * .25; down = np.sign(dive) * np.maximum(np.abs(dive) - .45, 0) ** 1.5 * 2.0
    dx, dy = np.where(warp, -across, -down) * slope, np.where(warp, -down, -across) * slope
    # Each tow a little lighter or darker than the next, and fine lines along its fibres.
    tw, tf = rng.normal(0, 1, tows), rng.normal(0, 1, tows); fw, ff = rng.normal(0, 1, N), rng.normal(0, 1, N); jx = np.arange(N)[None].repeat(N, 0); jy = np.arange(N)[:, None].repeat(N, 1)
    lo, hi = tones; tone = np.where(warp, lo, hi) + np.where(warp, tw[ix % tows] * 1.6 + fw[jx] * 1.5, tf[iy % tows] * 1.8 + ff[jy] * 1.7); edge = np.clip((np.abs(ridge) - .80) / .2, 0, 1); end = np.clip((np.abs(dive) - .82) / .18, 0, 1); tone = tone * (1 - .42 * np.maximum(edge, end * .8)) + 1.5
    rgb = np.stack([tone * .97, tone, tone * 1.06], -1); return to8(rgb), normal8(dx, dy), warp


def _along(iy, ix, fy):
    # Column ix is on top on the two rows where (ix + iy) % 4 is 0 or 1.
    k = (ix + iy) % 4; return (k + fy) / 2


def _along2(ix, iy, fx):
    # Row iy is on top on the two columns where (ix + iy) % 4 is 2 or 3.
    k = (ix + iy) % 4 - 2; return (k + fx) / 2


def forged(N=512, metres=0.24, seed=3, tones=(20, 74)):
    """(colour, normal): chopped tows pressed at random, 6 to 30 mm long, layer on layer."""
    rng = np.random.default_rng(seed); px = N / metres; col = np.full((N, N), 34.0); nx, ny = np.zeros((N, N)), np.zeros((N, N)); n = int(1500 * (metres / .24) ** 2)
    for i in range(n):
        q = i / n; L = rng.uniform(.010, .032) * (1 - .45 * q) * px; W = rng.uniform(.003, .0085) * (1 - .3 * q) * px; a = rng.uniform(0, np.pi); cx, cy = rng.uniform(0, N, 2); r = int(np.ceil(np.hypot(L, W) / 2)) + 2; oy, ox = np.mgrid[-r:r + 1, -r:r + 1]
        u = ox * np.cos(a) + oy * np.sin(a); v = -ox * np.sin(a) + oy * np.cos(a); skew = rng.uniform(-.7, .7); bend = rng.uniform(-.25, .25) / max(W, 1); u2 = u + v * skew; v2 = v + bend * u * u / max(L, 1) * W; rag = rng.normal(0, .9, 2 * r + 1)[(np.round(v2).astype(int)) % (2 * r + 1)]
        m = (np.abs(u2) + rag < L / 2) & (np.abs(v2) < W / 2)
        if not m.any():
            continue
        yy, xx = (int(cy) + oy[m]) % N, (int(cx) + ox[m]) % N; t = rng.uniform(0, 1) ** 1.7; tone = tones[0] + (tones[1] - tones[0]) * t; fib = rng.normal(0, 2.6, 4 * r + 8)[(np.round(v2[m] * 1.6).astype(int)) % (4 * r + 8)]; rim = np.clip((np.abs(v2[m]) / (W / 2) - .72) / .28, 0, 1)
        col[yy, xx] = (tone + fib) * (1 - .30 * rim); tilt = rng.normal(0, .085, 2); cs = v2[m] / (W / 2) * .10; nx[yy, xx] = tilt[0] - np.sin(a) * cs; ny[yy, xx] = tilt[1] + np.cos(a) * cs
    return to8(np.stack([col * .97, col, col * 1.06], -1)), normal8(nx, -ny)
