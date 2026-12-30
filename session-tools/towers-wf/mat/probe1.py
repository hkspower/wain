import bpy, sys, os
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
print("VERSION", bpy.app.version_string)
bpy.ops.import_scene.gltf(filepath="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street-assets/glb/kuwait-towers.glb")
for o in bpy.data.objects:
    bb = [o.matrix_world @ Vector(v) for v in o.bound_box] if o.type=="MESH" else []
    mn = [round(min(p[i] for p in bb),2) for i in range(3)] if bb else None
    mx = [round(max(p[i] for p in bb),2) for i in range(3)] if bb else None
    print("OBJ", repr(o.name), o.type, "parent", o.parent.name if o.parent else None, "loc", tuple(round(x,2) for x in o.location), "rot", tuple(round(x,2) for x in o.rotation_euler), "scale", tuple(round(x,2) for x in o.scale))
    if o.type=="MESH":
        m=o.data
        print("   verts", len(m.vertices), "polys", len(m.polygons), "mats", [s.material.name if s.material else None for s in o.material_slots], "bb", mn, mx)
        print("   uv", [u.name for u in m.uv_layers], "attrs", [(a.name,a.domain,a.data_type) for a in m.attributes], "colorattrs", [c.name for c in m.color_attributes])
for mat in bpy.data.materials:
    print("MAT", repr(mat.name), "users", mat.users)
    if mat.node_tree:
        for n in mat.node_tree.nodes:
            print("   NODE", n.bl_idname, repr(n.name))
            if n.bl_idname=="ShaderNodeBsdfPrincipled":
                for i in n.inputs:
                    if hasattr(i,"default_value"):
                        try: v=tuple(round(x,4) for x in i.default_value)
                        except TypeError: v=round(i.default_value,4) if isinstance(i.default_value,float) else i.default_value
                        print("      IN", repr(i.name), v, "LINKED" if i.is_linked else "")
            if n.bl_idname=="ShaderNodeTexImage":
                print("      IMG", n.image.name if n.image else None, n.image.size[:] if n.image else None)
        for l in mat.node_tree.links:
            print("   LINK", l.from_node.name, l.from_socket.name, "->", l.to_node.name, l.to_socket.name)
print("IMAGES", [(i.name, i.size[:]) for i in bpy.data.images])
