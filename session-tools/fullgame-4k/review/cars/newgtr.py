import bpy, os
from mathutils import Vector
for path in ("/home/user/wain/public/models/whole-r35.glb", "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/cards/glb/zeta-300-gtr.glb"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path, import_pack_images=False, merge_vertices=False)
    bpy.context.view_layer.update()
    mn = Vector((1e9,)*3); mx = Vector((-1e9,)*3); names = []
    for o in bpy.data.objects:
        if o.type != "MESH": continue
        names.append(o.name)
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    print(os.path.basename(path), "size", [round(mx[i]-mn[i], 3) for i in range(3)], "min", [round(v, 3) for v in mn], "meshes", len(names))
    print("   materials", sorted(m.name for m in bpy.data.materials)[:40])
    print("   objects", names[:30])
