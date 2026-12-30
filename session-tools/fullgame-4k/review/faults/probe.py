"""Read-only geometry probe of the preview set-up (no render, nothing written outside review/faults).

    python3.13 probe.py <spot> <at> [grid_w]

Rebuilds the placement of render_game.py (same maths, copied) and answers with ray casts:
what stands under the wheels, what each camera pixel sees (object id map), holes below the horizon.
"""
import json, math, os, sys
import bpy
import numpy as np
from mathutils import Vector

ROOT = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
OUT = f"{ROOT}/review/faults"
spot, at = sys.argv[1], float(sys.argv[2])
GW = int(sys.argv[3]) if len(sys.argv) > 3 else 240
GH = GW * 9 // 16
SCENE = f"{ROOT}/{spot}"
GLB_DIR = "/home/user/wain/press/renders/glb"
ids = ["black-demon", "zeta-300-gtr"]

FACTS = json.load(open(f"{SCENE}/scene.json"))
ROAD_Z = FACTS["frame"]["roadZ"]
LANES = (-1.75, 1.75)
STAGGER = (0.0, 0.9)
ROWS = FACTS["centreline"]["rows"]

def road_at(ds):
    lo = ROWS[0][0]; step = ROWS[1][0] - lo
    f = min(max((ds - lo) / step, 0.0), len(ROWS) - 1.0)
    i = min(int(f), len(ROWS) - 2); t = f - i
    a, b = ROWS[i], ROWS[i + 1]
    p = Vector((a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, ROAD_Z))
    h = Vector((a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t, 0.0)).normalized()
    return p, h, Vector((h.y, -h.x, 0.0)), a[5] + (b[5] - a[5]) * t

def on_road(ds, lat, z):
    p, h, r, _ = road_at(ds)
    return p + r * lat + Vector((0.0, 0.0, z))

def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path), import_pack_images=True, merge_vertices=False, import_shading="NORMALS")
    return [o for o in bpy.data.objects if o not in before]

def bounds(objs):
    mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    return mn, mx

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
street = import_glb(os.path.join(SCENE, "glb", "scene.glb"))
street_meshes = [o for o in street if o.type == "MESH"]
print(f"[probe] {spot}: street {len(street_meshes)} meshes")
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()

def cast(origin, direction, maxd=1e5):
    hit, loc, nor, idx, ob, _ = sc.ray_cast(dg, origin, direction, distance=maxd)
    if not hit:
        return None
    me = ob.data
    mat = ""
    try:
        mi = me.polygons[idx].material_index
        mat = ob.material_slots[mi].material.name if ob.material_slots and ob.material_slots[mi].material else ""
    except Exception:
        pass
    return {"ob": ob.name, "mat": mat, "loc": loc.copy(), "nor": nor.copy(), "d": (loc - origin).length}

def cast_all(origin, direction, n=6, maxd=1e5):
    """The first n surfaces along a ray."""
    out = []; o = Vector(origin); d = Vector(direction).normalized(); travelled = 0.0
    for _ in range(n):
        h = cast(o, d, maxd)
        if not h:
            break
        h["d"] += travelled
        out.append(h)
        step = (h["loc"] - o).length + 1e-3
        travelled += step
        o = o + d * step
    return out

# ---- 1. what the cars stand on (before they are in the scene) -------------------------------------
print("\n[probe] ground under the cars' footprints (z of the first surfaces from above):")
for k, cid in enumerate(ids):
    ds0 = at + STAGGER[k]
    zs = {}
    for dds in np.arange(-5.0, 0.51, 0.5):
        for dl in (-0.9, -0.45, 0.0, 0.45, 0.9):
            p = on_road(ds0 + dds, LANES[k] + dl, 3.0)
            hs = cast_all(p, Vector((0, 0, -1)), n=4, maxd=10.0)
            for h in hs:
                key = (h["ob"], h["mat"])
                zs.setdefault(key, []).append(h["loc"].z)
    for key, v in sorted(zs.items(), key=lambda kv: -max(kv[1])):
        print(f"   {cid:14s} {key[0]:28s} {key[1]:22s} z {min(v):+.4f} .. {max(v):+.4f}  ({len(v)} hits)")

# ---- 2. the cars ---------------------------------------------------------------------------------
cars = []
for k, cid in enumerate(ids):
    objs = import_glb(os.path.join(GLB_DIR, f"{cid}.glb"))
    roots = [o for o in objs if o.parent is None]
    pivot = bpy.data.objects.new(f"car-{cid}", None)
    sc.collection.objects.link(pivot)
    for o in roots:
        o.parent = pivot
    ds = at + STAGGER[k]
    p, h, r, _ = road_at(ds)
    pivot.rotation_euler = (0.0, 0.0, math.pi + math.atan2(-h.x, h.y))
    bpy.context.view_layer.update()
    mn, mx = bounds(objs)
    meshes = [o for o in objs if o.type == "MESH"]
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    nose = max(q.dot(h) for q in corners)
    side_lo, side_hi = min(q.dot(r) for q in corners), max(q.dot(r) for q in corners)
    target = p + r * LANES[k]
    pivot.location = pivot.location + h * (target.dot(h) - nose) + r * (target.dot(r) - (side_lo + side_hi) / 2) + Vector((0.0, 0.0, ROAD_Z - mn.z))
    bpy.context.view_layer.update()
    mn, mx = bounds(objs)
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    car = {"id": cid, "objs": objs, "min": mn, "max": mx, "ds": ds, "nose": max(q.dot(h) for q in corners), "tail": min(q.dot(h) for q in corners), "h": h, "r": r,
           "mid": Vector((sum(q.x for q in corners) / len(corners), sum(q.y for q in corners) / len(corners), 0.0))}
    cars.append(car)
    L = car["nose"] - car["tail"]; W = max(q.dot(r) for q in corners) - min(q.dot(r) for q in corners)
    print(f"\n[probe] car {cid}: {len(meshes)} meshes, length {L:.3f} m, width {W:.3f} m, height {mx.z - mn.z:.3f} m, lowest z {mn.z:+.4f}, lane {LANES[k]:+.2f}")
    # true vertex minima per object (bound boxes are loose for rotated parts)
    low = []
    for o in meshes:
        mw = o.matrix_world
        zs = [(mw @ v.co).z for v in o.data.vertices]
        if zs:
            low.append((min(zs), max(zs), o.name, [s.material.name for s in o.material_slots if s.material][:2], len(zs)))
    low.sort()
    print("   lowest objects (true vertex z):")
    for z0, z1, name, mats, n in low[:12]:
        print(f"     z {z0:+.4f} .. {z1:+.4f}  {name[:40]:40s} {mats} ({n} v)")
    car["low"] = low
MID_DS = at + sum(STAGGER[:len(cars)]) / max(1, len(cars)) - sum(c["nose"] - c["tail"] for c in cars) / max(1, len(cars)) / 2
print(f"\n[probe] MID_DS {MID_DS:.3f}")

def shot(ds, lat, z):
    return on_road(MID_DS + ds, lat, z)

bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()

# tyres: rays up from under the road at each car to find the lowest car surface per column, and the road z there
print("\n[probe] clearance: lowest car surface over the road, on a 0.1 m grid (the tyre contact patches should read 0.000)")
car_names = {o.name for c in cars for o in c["objs"]}
for c in cars:
    rows = []
    L0, L1 = c["tail"], c["nose"]
    p0, h, r, _ = road_at(c["ds"])
    lat0 = (c["mid"] - Vector((p0.x, p0.y, 0))).dot(r)
    for along in np.arange(L0 - 0.2, L1 + 0.21, 0.1):
        for dl in np.arange(-1.3, 1.31, 0.1):
            base = Vector((0, 0, 0)) + h * along + r * (lat0 + dl) + (Vector((p0.x, p0.y, 0)) - h * (Vector((p0.x, p0.y, 0)).dot(h)) - r * (Vector((p0.x, p0.y, 0)).dot(r)))
            # road z from above ignoring the car: take the first non-car hit
            hs = cast_all(Vector((base.x, base.y, 6.0)), Vector((0, 0, -1)), n=12, maxd=10.0)
            road = next((x for x in hs if x["ob"] not in car_names), None)
            under = [x for x in hs if x["ob"] in car_names]
            if road and under:
                lowest = min(under, key=lambda x: x["loc"].z)
                rows.append((lowest["loc"].z - road["loc"].z, along - L0, dl, lowest["ob"], road["ob"], road["loc"].z))
    rows.sort()
    print(f"   {c['id']}: smallest clearances (m): ")
    seen = set()
    for gap, a, dl, ob, rd, rz in rows[:400]:
        key = (ob, round(a, 0), round(dl / 0.6))
        if key in seen:
            continue
        seen.add(key)
        print(f"     {gap:+.4f}  at {a:5.2f} m from the tail, {dl:+.2f} m across  car part {ob[:34]:34s} over {rd} (z {rz:+.4f})")
        if len(seen) >= 10:
            break

VIEWS = {
    "front": ((11.5, 0.2, 0.60), (0.0, 0.0, 0.80), 32.0),
    "rear": ((-10.5, 3.2, 1.35), (4.0, 0.0, 0.75), 33.0),
    "side": ((9.0, -5.9, 1.15), (0.0, 0.4, 0.72), 35.0),
    "wide": ((-24.0, -4.5, 4.2), (30.0, 1.5, 3.0), 24.0),
    "wide-back": ((27.0, 3.5, 3.6), (-30.0, -2.0, 6.0), 24.0),
    "hero": ((17.0, -5.6, 0.95), (0.0, 0.3, 0.70), 70.0),
}
names = {}
def nid(name):
    if name not in names:
        names[name] = len(names) + 1
    return names[name]

cams = {}
for vname, ((c_ds, c_lat, c_z), (a_ds, a_lat, a_z), lens) in VIEWS.items():
    loc = shot(c_ds, c_lat, c_z); tgt = shot(a_ds, a_lat, a_z)
    q = (tgt - loc).to_track_quat("-Z", "Y")
    R = q.to_matrix()
    cams[vname] = (loc, R, lens)
    _, _, _, half = road_at(MID_DS + c_ds)
    # what is round the camera
    near = []
    for d in (Vector((1, 0, 0)), Vector((-1, 0, 0)), Vector((0, 1, 0)), Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((0, 0, -1))):
        hh = cast(loc, d, 30.0)
        near.append((round(hh["d"], 2), hh["ob"]) if hh else None)
    print(f"\n[probe] view {vname}: camera at {tuple(round(v, 2) for v in loc)}, road half width {half:.2f}, lateral {c_lat:+.1f}; nearest surfaces +x,-x,+y,-y,+z,-z: {near}")
    ids_map = np.zeros((GH, GW), np.int32); depth = np.full((GH, GW), np.inf, np.float32); below = np.zeros((GH, GW), bool)
    sw = 36.0; sh = 36.0 * 9 / 16
    for j in range(GH):
        for i in range(GW):
            u = (i + 0.5) / GW; v = (j + 0.5) / GH
            d = R @ Vector(((u - 0.5) * sw / lens, (0.5 - v) * sh / lens, -1.0))
            d.normalize()
            hh = cast(loc, d)
            below[j, i] = d.z < 0
            if hh:
                ids_map[j, i] = nid(hh["ob"]); depth[j, i] = hh["d"]
    np.savez_compressed(f"{OUT}/ids-{spot}-{vname}.npz", ids=ids_map, depth=depth, below=below)
    holes = (ids_map == 0) & below
    print(f"   sky pixels {int((ids_map == 0).sum())} of {GW * GH}; MISSES BELOW THE HORIZON {int(holes.sum())}")
    if holes.any():
        ys, xs = np.nonzero(holes)
        print(f"   holes span x {xs.min() / GW:.3f}-{(xs.max() + 1) / GW:.3f}, y {ys.min() / GH:.3f}-{(ys.max() + 1) / GH:.3f}")
json.dump({v: k for k, v in names.items()}, open(f"{OUT}/ids-{spot}-names.json", "w"))
json.dump({v: {"loc": list(cams[v][0]), "R": [list(r) for r in cams[v][1]], "lens": cams[v][2]} for v in cams}, open(f"{OUT}/cams-{spot}.json", "w"))
print("[probe] done")
