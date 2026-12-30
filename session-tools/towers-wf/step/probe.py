import bpy, sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
for o in bpy.data.objects:
    if o.type == "MESH":
        ps = [o.matrix_world @ Vector(v) for v in o.bound_box]
        lo = [round(min(p[i] for p in ps), 1) for i in range(3)]
        hi = [round(max(p[i] for p in ps), 1) for i in range(3)]
        print(o.name, lo, hi, [s.material.name for s in o.material_slots], len(o.data.polygons))
print(bpy.app.version_string)
nt = bpy.data.node_groups.new("t", "CompositorNodeTree")
for k in ("CompositorNodeImageCoordinates", "ShaderNodeTexWhiteNoise", "ShaderNodeMath", "ShaderNodeVectorMath", "ShaderNodeMix", "ShaderNodeSeparateXYZ", "ShaderNodeMapRange", "CompositorNodeEllipseMask", "ShaderNodeTexNoise"):
    try:
        n = nt.nodes.new(k)
        print(k, "ok", [i.name for i in n.inputs], [o.name for o in n.outputs])
    except Exception as e:
        print(k, "NO", e)
