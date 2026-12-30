"""Read a named mesh's positions out of a GLB, in Blender axes (x, -z, y)."""
import json, struct
import numpy as np
def load(path):
    fh = open(path, "rb")
    fh.read(12)
    clen, _ = struct.unpack("<II", fh.read(8))
    js = json.loads(fh.read(clen))
    blen, _ = struct.unpack("<II", fh.read(8))
    return js, fh, fh.tell()
def positions(js, fh, start, name):
    out = []
    for n in js["nodes"]:
        if n.get("name") != name or "mesh" not in n:
            continue
        for p in js["meshes"][n["mesh"]]["primitives"]:
            acc = js["accessors"][p["attributes"]["POSITION"]]
            bv = js["bufferViews"][acc["bufferView"]]
            fh.seek(start + bv.get("byteOffset", 0) + acc.get("byteOffset", 0))
            stride = bv.get("byteStride", 12)
            raw = np.frombuffer(fh.read(stride * acc["count"]), dtype=np.uint8).reshape(acc["count"], stride)[:, :12].copy().view("<f4").reshape(-1, 3)
            out.append(np.stack([raw[:, 0], -raw[:, 2], raw[:, 1]], axis=1))
    return np.concatenate(out) if out else np.zeros((0, 3))
def clusters(pts, cell=2.5):
    """Cluster points by XY cell; returns list of (cx, cy, zmin, zmax, n)."""
    keys = np.floor(pts[:, :2] / cell).astype(int)
    d = {}
    for k, p in zip(map(tuple, keys), pts):
        d.setdefault(k, []).append(p)
    # merge neighbouring cells
    seen, res = set(), []
    for k in list(d):
        if k in seen: continue
        stack, grp = [k], []
        while stack:
            c = stack.pop()
            if c in seen or c not in d: continue
            seen.add(c); grp += d[c]
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    stack.append((c[0] + dx, c[1] + dy))
        g = np.array(grp)
        res.append((g[:, 0].mean(), g[:, 1].mean(), g[:, 2].min(), g[:, 2].max(), len(g)))
    return res
