import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[sys.argv.index("--")+1])
for o in bpy.data.objects:
    if o.type == "MESH":
        print("OBJ", o.name, [m.name for m in o.data.materials if m], len(o.data.polygons))
