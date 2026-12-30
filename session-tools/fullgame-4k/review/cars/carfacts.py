"""Measure the two car files (no render): extents, wheels, lowest points. Read-only."""
import bpy, sys, os, json, math
from mathutils import Vector
GLB = "/home/user/wain/press/renders/glb"
out = {}
for cid in ("black-demon", "zeta-300-gtr"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, cid + ".glb"), import_pack_images=True, merge_vertices=False, import_shading="NORMALS")
    bpy.context.view_layer.update()
    objs = [o for o in bpy.data.objects if o.type == "MESH"]
    rows = []
    mn = Vector((1e9,)*3); mx = Vector((-1e9,)*3)
    for o in objs:
        pts = [o.matrix_world @ v.co for v in o.data.vertices]
        if not pts: continue
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        mn = Vector(map(min, mn, lo)); mx = Vector(map(max, mx, hi))
        mats = [m.name for m in o.data.materials if m]
        rows.append({"name": o.name, "lo": [round(v, 3) for v in lo], "hi": [round(v, 3) for v in hi], "mats": mats, "verts": len(pts)})
    out[cid] = {"min": [round(v, 3) for v in mn], "max": [round(v, 3) for v in mx], "objects": rows,
                "materials": {m.name: {} for m in bpy.data.materials}}
    for m in bpy.data.materials:
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m.node_tree else None
        if not b: continue
        def val(k):
            s = b.inputs[k]
            if s.is_linked: return "linked"
            v = s.default_value
            try: return [round(x, 4) for x in v]
            except TypeError: return round(v, 4)
        d = {k: val(k) for k in ("Base Color", "Metallic", "Roughness", "Coat Weight", "Coat Roughness", "Emission Color", "Emission Strength", "Alpha", "Transmission Weight", "IOR", "Specular IOR Level")}
        d["blend"] = getattr(m, "surface_render_method", None)
        out[cid]["materials"][m.name] = d
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "carfacts.json"), "w"), indent=1)
print("ok")
