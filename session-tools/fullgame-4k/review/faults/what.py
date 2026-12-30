"""what.py <spot> <at> <queries.txt>   (read-only; no render)
queries: lines 'view u v label'  -> the first surfaces along that camera ray, with material facts and
whether a mapped texture is seen mirrored (sign of the uv->screen Jacobian)."""
import json, math, os, sys
import bpy
import numpy as np
from mathutils import Vector

ROOT = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
spot, at, qfile = sys.argv[1], float(sys.argv[2]), sys.argv[3]
SCENE = f"{ROOT}/{spot}"
GLB_DIR = "/home/user/wain/press/renders/glb"
ids = ["black-demon", "zeta-300-gtr"]
FACTS = json.load(open(f"{SCENE}/scene.json"))
MATS = {m["name"]: m for m in FACTS["materials"]}
ROAD_Z = FACTS["frame"]["roadZ"]; LANES = (-1.75, 1.75); STAGGER = (0.0, 0.9); ROWS = FACTS["centreline"]["rows"]

def road_at(ds):
    lo = ROWS[0][0]; step = ROWS[1][0] - lo
    f = min(max((ds - lo) / step, 0.0), len(ROWS) - 1.0)
    i = min(int(f), len(ROWS) - 2); t = f - i
    a, b = ROWS[i], ROWS[i + 1]
    p = Vector((a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, ROAD_Z))
    h = Vector((a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t, 0.0)).normalized()
    return p, h, Vector((h.y, -h.x, 0.0)), a[5] + (b[5] - a[5]) * t
def on_road(ds, lat, z):
    p, h, r, _ = road_at(ds); return p + r * lat + Vector((0.0, 0.0, z))
def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path), import_pack_images=True, merge_vertices=False, import_shading="NORMALS")
    return [o for o in bpy.data.objects if o not in before]
def bounds(objs):
    mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH": continue
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c); mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    return mn, mx

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
street = import_glb(os.path.join(SCENE, "glb", "scene.glb"))
cars = []
for k, cid in enumerate(ids):
    objs = import_glb(os.path.join(GLB_DIR, f"{cid}.glb"))
    roots = [o for o in objs if o.parent is None]
    pivot = bpy.data.objects.new(f"car-{cid}", None); sc.collection.objects.link(pivot)
    for o in roots: o.parent = pivot
    ds = at + STAGGER[k]; p, h, r, _ = road_at(ds)
    pivot.rotation_euler = (0.0, 0.0, math.pi + math.atan2(-h.x, h.y)); bpy.context.view_layer.update()
    mn, mx = bounds(objs); meshes = [o for o in objs if o.type == "MESH"]
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    nose = max(q.dot(h) for q in corners); side_lo, side_hi = min(q.dot(r) for q in corners), max(q.dot(r) for q in corners)
    target = p + r * LANES[k]
    pivot.location = pivot.location + h * (target.dot(h) - nose) + r * (target.dot(r) - (side_lo + side_hi) / 2) + Vector((0.0, 0.0, ROAD_Z - mn.z))
    bpy.context.view_layer.update()
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    cars.append({"id": cid, "objs": objs, "nose": max(q.dot(h) for q in corners), "tail": min(q.dot(h) for q in corners), "h": h, "r": r,
                 "mid": Vector((sum(q.x for q in corners) / len(corners), sum(q.y for q in corners) / len(corners), 0.0))})
    for o in objs: o["car"] = cid
MID_DS = at + sum(STAGGER[:len(cars)]) / max(1, len(cars)) - sum(c["nose"] - c["tail"] for c in cars) / max(1, len(cars)) / 2
def shot(ds, lat, z): return on_road(MID_DS + ds, lat, z)
VIEWS = {"front": ((11.5, 0.2, 0.60), (0.0, 0.0, 0.80), 32.0), "rear": ((-10.5, 3.2, 1.35), (4.0, 0.0, 0.75), 33.0), "side": ((9.0, -5.9, 1.15), (0.0, 0.4, 0.72), 35.0),
         "wide": ((-24.0, -4.5, 4.2), (30.0, 1.5, 3.0), 24.0), "wide-back": ((27.0, 3.5, 3.6), (-30.0, -2.0, 6.0), 24.0), "hero": ((17.0, -5.6, 0.95), (0.0, 0.3, 0.70), 70.0)}
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
SW, SH = 36.0, 36.0 * 9 / 16
def cam(view):
    (c_ds, c_lat, c_z), (a_ds, a_lat, a_z), lens = VIEWS[view]
    loc = shot(c_ds, c_lat, c_z); tgt = shot(a_ds, a_lat, a_z)
    R = (tgt - loc).to_track_quat("-Z", "Y").to_matrix()
    return loc, R, lens
def project(view, P):
    loc, R, lens = cam(view)
    q = R.transposed() @ (Vector(P) - loc)
    if q.z >= 0: return None
    return (0.5 + (q.x / -q.z) * lens / SW, 0.5 - (q.y / -q.z) * lens / SH)

def describe(h, view):
    ob = h["ob"]; me = ob.data; poly = me.polygons[h["idx"]]
    mat = ob.material_slots[poly.material_index].material if ob.material_slots else None
    f = MATS.get(mat.name) or MATS.get(mat.name.rsplit(".", 1)[0]) or {} if mat else {}
    s = f"{ob.name} [{ob.get('car', 'street')}] mat {mat.name if mat else None} d {h['d']:.1f} m at ({h['loc'].x:.1f}, {h['loc'].y:.1f}, {h['loc'].z:.2f})"
    loc, R, lens = cam(view)
    facing = (loc - h["loc"]).normalized().dot((ob.matrix_world.to_3x3() @ poly.normal).normalized())
    s += f" | {'FRONT' if facing > 0 else 'BACK'} face ({facing:+.2f})"
    if f:
        s += f" | role {f.get('role')} emis {f.get('emissiveStrength')} maps {''.join(k[0] for k, v in f.get('maps', {}).items() if v)} alpha {f.get('alpha')} 2sided {f.get('doubleSided')} rough {f.get('roughness')} metal {f.get('metalness')} col {f.get('color')}"
    elif mat:
        b = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if b:
            def val(k):
                i = b.inputs[k]
                if i.is_linked: return "tex"
                v = i.default_value
                try: return [round(x, 3) for x in v][:3]
                except TypeError: return round(v, 3)
            s += f" | base {val('Base Color')} metal {val('Metallic')} rough {val('Roughness')} coat {val('Coat Weight')} emis {val('Emission Color')} x {val('Emission Strength')} alpha {val('Alpha')}"
    if me.uv_layers and len(poly.loop_indices) >= 3:
        uv = me.uv_layers.active.data
        li = list(poly.loop_indices)[:3]
        P = [ob.matrix_world @ me.vertices[me.loops[i].vertex_index].co for i in li]
        U = [uv[i].uv.copy() for i in li]
        S = [project(view, p) for p in P]
        if all(S):
            du1, dv1 = U[1].x - U[0].x, U[1].y - U[0].y; du2, dv2 = U[2].x - U[0].x, U[2].y - U[0].y
            sx1, sy1 = S[1][0] - S[0][0], -(S[1][1] - S[0][1]); sx2, sy2 = S[2][0] - S[0][0], -(S[2][1] - S[0][1])
            det_uv = du1 * dv2 - du2 * dv1; det_s = sx1 * sy2 - sx2 * sy1
            if abs(det_uv) > 1e-12:
                s += f" | texture seen {'the right way' if det_uv * det_s > 0 else 'MIRRORED'}"
    return s

def cast_all(o, d, n=5):
    out = []; o = Vector(o); d = Vector(d).normalized(); travelled = 0.0
    for _ in range(n):
        hit, loc, nor, idx, ob, _m = sc.ray_cast(dg, o, d)
        if not hit: break
        dist = (loc - o).length
        out.append({"ob": ob, "idx": idx, "loc": loc.copy(), "d": travelled + dist})
        travelled += dist + 2e-3; o = o + d * (dist + 2e-3)
    return out

print("\n[what] lights worth knowing: deck point lights and their mirror images on screen")
for pl in FACTS.get("pointLights", []):
    P = Vector(pl["at"]); M = Vector((P.x, P.y, 2 * ROAD_Z - P.z))
    for v in VIEWS:
        a, b = project(v, P), project(v, M)
        inside = lambda s: s and 0 <= s[0] <= 1 and 0 <= s[1] <= 1
        if inside(a) or inside(b):
            print(f"   deck light at {tuple(round(x,1) for x in P)} in view {v}: itself at {a and tuple(round(x,3) for x in a)}, its mirror image in the road at {b and tuple(round(x,3) for x in b)}")
for line in open(qfile):
    line = line.strip()
    if not line or line.startswith("#") or line.startswith("region ") or line.startswith("profile "): continue
    view, u, v, *label = line.split()
    u, v = float(u), float(v)
    loc, R, lens = cam(view)
    d = R @ Vector(((u - 0.5) * SW / lens, (0.5 - v) * SH / lens, -1.0))
    hs = cast_all(loc, d, 4)
    print(f"\n[what] {spot} {view} ({u:.3f}, {v:.3f}) {' '.join(label)}")
    if not hs: print("    nothing: sky" + (" BELOW THE HORIZON" if d.z < 0 else ""))
    for i, h in enumerate(hs):
        print(f"    {i + 1}. {describe(h, view)}")

# ---- region maps: 'region view x0 y0 x1 y1 cols rows label' -> a character map of what each cell sees
def region(view, x0, y0, x1, y1, cols, rows, label):
    loc, R, lens = cam(view)
    legend = {}; lines = []
    import string
    symbols = list(string.ascii_uppercase + string.ascii_lowercase + string.digits + "@#$%&*+=?")
    zs = {}
    for j in range(rows):
        row = ""
        for i in range(cols):
            u = x0 + (x1 - x0) * (i + 0.5) / cols; v = y0 + (y1 - y0) * (j + 0.5) / rows
            d = R @ Vector(((u - 0.5) * SW / lens, (0.5 - v) * SH / lens, -1.0))
            hit, hl, nor, idx, ob, _m = sc.ray_cast(dg, loc, d)
            if not hit:
                row += "." if d.z >= 0 else "!"
                continue
            name = ob.name if "car" not in ob.keys() else f"<{ob['car']}>"
            base = re.sub(r"-\d+$", "", name)
            if base not in legend:
                legend[base] = symbols[len(legend) % len(symbols)]
            zs.setdefault(base, []).append(hl.z)
            row += legend[base]
        lines.append(row)
    print(f"\n[region] {spot} {view} x {x0}-{x1} y {y0}-{y1} {label}   ('.' sky, '!' NOTHING BELOW THE HORIZON)")
    for l in lines: print("    " + l)
    print("    legend: " + ", ".join(f"{s}={n} (z {min(zs[n]):+.2f}..{max(zs[n]):+.2f})" for n, s in legend.items()))
import re
for line in open(qfile):
    line = line.strip()
    if line.startswith("region "):
        _, view, x0, y0, x1, y1, cols, rows, *label = line.split()
        region(view, float(x0), float(y0), float(x1), float(y1), int(cols), int(rows), " ".join(label))

# ---- profiles: 'profile ds lat0 lat1 step label' -> what lies under a line across the road, from above
def profile(ds, lat0, lat1, step, label):
    runs = []; lat = lat0
    while lat <= lat1 + 1e-9:
        p = on_road(ds, lat, 30.0)
        hit, hl, nor, idx, ob, _m = sc.ray_cast(dg, p, Vector((0, 0, -1)))
        name = (ob.name if "car" not in ob.keys() else f"<{ob['car']}>") if hit else "NOTHING"
        z = hl.z if hit else float("nan")
        if runs and runs[-1][0] == name and abs(runs[-1][4] - z) < 0.02:
            runs[-1][2] = lat; runs[-1][4] = z; runs[-1][5] = max(runs[-1][5], z); runs[-1][3] = min(runs[-1][3], z)
        else:
            runs.append([name, lat, lat, z, z, z])
        lat += step
    print(f"\n[profile] {spot} across the road at ds {ds:+.1f} m, lateral {lat0}..{lat1} ({label}); the first surface from above:")
    for name, a, b, zmin, _z, zmax in runs:
        print(f"    lat {a:+7.2f} .. {b:+7.2f}  ({b - a + step:5.2f} m)  {name:24s} z {zmin:+.3f}..{zmax:+.3f}")
for line in open(qfile):
    line = line.strip()
    if line.startswith("profile "):
        _, ds, lat0, lat1, step, *label = line.split()
        profile(float(ds), float(lat0), float(lat1), float(step), " ".join(label))
