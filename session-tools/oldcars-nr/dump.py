"""Every mesh of an exported car: material, size, where it is. dump.py <glb> [<material prefix> ...]"""
import sys, bpy
from mathutils import Vector
glb, want = sys.argv[1], sys.argv[2:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=glb, import_pack_images=True, merge_vertices=False, import_shading="NORMALS"); bpy.context.view_layer.update()
rows = []
for o in bpy.data.objects:
    if o.type != "MESH": continue
    ms = [m.name.split(".")[0] if m else "-" for m in o.data.materials]
    if want and not any(m.startswith(tuple(want)) for m in ms): continue
    p = [o.matrix_world @ Vector(c) for c in o.bound_box]; lo = Vector(map(min, *p)); hi = Vector(map(max, *p)); s = hi - lo; c = (lo + hi) / 2
    rows.append((ms[0], len(o.data.polygons), f"{'+'.join(ms):<34} {len(o.data.polygons):>6}  size {s.x:.2f} {s.y:.2f} {s.z:.2f}  at {c.x:+.2f} {c.y:+.2f} {c.z:.2f}  {o.name[:28]} < {(o.parent.name if o.parent else '-')[:20]}"))
for r in sorted(rows): print("D", r[2])
