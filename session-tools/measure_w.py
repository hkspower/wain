import bpy, json, sys
from mathutils import Vector
ids = json.load(open("/home/user/wain/press/renders/cars.json"))
ids = [c["id"] for c in ids]
out = {}
for cid in ids:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f"/home/user/wain/press/renders/glb/{cid}.glb")
    mn = Vector((1e9,)*3); mx = Vector((-1e9,)*3)
    for o in bpy.data.objects:
        if o.type != "MESH": continue
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    out[cid] = round(float(mx.x - mn.x), 3)
json.dump(out, open("/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/widths.json", "w"), indent=1)
print("WIDTHS", out)
