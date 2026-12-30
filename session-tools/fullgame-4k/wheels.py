"""Where a car file's tyres are: world box of every node whose mesh carries a tyre material."""
import json, struct, sys
import numpy as np
def load(path):
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20:20 + n])
def mat4(nd):
    if "matrix" in nd:
        return np.array(nd["matrix"], float).reshape(4, 4).T
    t = np.array(nd.get("translation", [0, 0, 0]), float); q = np.array(nd.get("rotation", [0, 0, 0, 1]), float); s = np.array(nd.get("scale", [1, 1, 1]), float)
    x, y, z, w = q
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * s; M[:3, 3] = t
    return M
def main(path):
    g = load(path); mats = [m.get("name") for m in g["materials"]]; acc = g["accessors"]
    world = {}
    def walk(i, M):
        W = M @ mat4(g["nodes"][i]); world[i] = W
        for c in g["nodes"][i].get("children", []):
            walk(c, W)
    for r in g["scenes"][g.get("scene", 0)]["nodes"]:
        walk(r, np.eye(4))
    allmin, allmax = np.full(3, 1e9), np.full(3, -1e9); rows = []
    for i, nd in enumerate(g["nodes"]):
        if "mesh" not in nd or i not in world:
            continue
        for p in g["meshes"][nd["mesh"]]["primitives"]:
            a = acc[p["attributes"]["POSITION"]]; lo, hi = np.array(a["min"]), np.array(a["max"])
            corners = np.array([[x, y, z, 1] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]) @ world[i].T
            mn, mx = corners[:, :3].min(axis=0), corners[:, :3].max(axis=0)
            allmin, allmax = np.minimum(allmin, mn), np.maximum(allmax, mx)
            name = mats[p["material"]] if "material" in p else None
            if str(name).startswith(("tire", "tyre")):
                rows.append((nd["mesh"], mn.round(3).tolist(), mx.round(3).tolist(), (mx - mn).round(3).tolist()))
    print(path.split("/")[-3:], "car box x", allmin[0].round(2), allmax[0].round(2), "y", allmin[1].round(2), allmax[1].round(2), "z", allmin[2].round(2), allmax[2].round(2))
    for r in rows:
        print("   tyre mesh %3d  min %s  max %s  size %s" % r)
for p in sys.argv[1:]:
    main(p)
