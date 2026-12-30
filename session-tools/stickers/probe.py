import sys; sys.path.insert(0, "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers")
from base import SRC
exec(compile(SRC, "flagship", "exec"))
from mathutils.bvhtree import BVHTree
import numpy as np
lay_decals = lambda objs: None
rec = {r["id"]: r for r in json.load(open(os.path.join(args.dir, "cars.json")))}[args.only]
bpy.ops.wm.read_factory_settings(use_empty=True); objs = load_game_car(args.only, rec)
V, F, R = [], [], []
for o in objs:
    if o.data.materials and role(o.data.materials[0]) not in ("decal",):
        k = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[k + i for i in q.vertices] for q in o.data.polygons]; R += [role(o.data.materials[q.material_index]) for q in o.data.polygons]
T = BVHTree.FromPolygons(V, F); mn, mx = world_box(objs); print("BOX", [round(v, 2) for v in (*mn, *mx)])
key = {"hero-paint": "P", "hero-window": "G", "tire": "T", "hero-carbon": "C", "hero-seal": "s", "hero-reflector": "c", "accent-stripe": "A"}
print("SIDE rows z, columns y %.2f..%.2f step 0.1: x in cm + surface" % (mn.y, mx.y))
for z in np.arange(1.35, 0.1, -0.08):
    row = []
    for y in np.arange(mn.y + .05, mx.y, 0.1):
        h = T.ray_cast(Vector((2.0, y, z)), Vector((-1, 0, 0)))
        row.append("  .  " if h[0] is None else f"{int(round(h[0].x*100)):3d}{key.get(R[h[2]], R[h[2]][:1])} ")
    print(f"MAP {z:4.2f} " + "".join(row))
for o in objs:
    if o.data.materials and role(o.data.materials[0]) == "tire":
        a, b = world_box([o]); print("TIRE", o.name, [round(v, 3) for v in ((a + b) / 2)], "r", round((b - a).z / 2, 3), "x out", round(b.x, 3))
print("TOP rows x, columns y: z in cm")
for x in (0.0, 0.3, 0.6, 0.8):
    print(f"TOP {x:4.2f} " + "".join("  .  " if h[0] is None else f"{int(round(h[0].z*100)):3d}{key.get(R[h[2]], R[h[2]][:1])} " for y in np.arange(mn.y + .05, mx.y, 0.1) for h in [T.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1)))]))
