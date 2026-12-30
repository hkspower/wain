import bpy, sys, os
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/street-assets/glb/kuwait-towers.glb")
KEYS=["Base Color","Metallic","Roughness","Emission Color","Emission Strength","Alpha","Transmission Weight","Coat Weight"]
for mat in bpy.data.materials:
    used=[o.name for o in bpy.data.objects if o.type=="MESH" and any(s.material==mat for s in o.material_slots)]
    print("MAT", mat.name, "on", used, "blend", getattr(mat,"surface_render_method",None))
    nt=mat.node_tree
    p=nt.nodes.get("Principled BSDF")
    for k in KEYS:
        i=p.inputs[k]
        try: v=tuple(round(x,4) for x in i.default_value)
        except TypeError: v=round(i.default_value,4)
        print("    ",k,v,"LINKED<-"+i.links[0].from_node.name if i.is_linked else "")
    for n in nt.nodes:
        if n.bl_idname=="ShaderNodeTexImage":
            print("    TEX", n.name, n.image.name, n.image.size[:], n.interpolation, n.extension, n.image.colorspace_settings.name)
        if n.bl_idname=="ShaderNodeMapping":
            print("    MAP", n.name, tuple(n.inputs["Location"].default_value), tuple(n.inputs["Rotation"].default_value), tuple(n.inputs["Scale"].default_value))
for im in bpy.data.images:
    print("IMG", im.name, im.size[:], im.packed_file is not None, im.file_format)
    im.filepath_raw="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers-wf/mat/%s.png"%im.name
    im.file_format="PNG"
    im.save()
# sphere UVs
for nm in ("Mesh_1","Mesh_3","Mesh_6","Mesh_2","Mesh_0","Mesh_8","Mesh_20","Mesh_18","Mesh_19","Mesh_17"):
    o=bpy.data.objects[nm]; m=o.data
    uv=m.uv_layers[0].data
    us=[d.uv[0] for d in uv]; vs=[d.uv[1] for d in uv]
    zs=sorted(set(round(v.co.z,2) for v in m.vertices))
    print(nm, "uv range", round(min(us),3), round(max(us),3), round(min(vs),3), round(max(vs),3), "nz levels", len(zs), "z", zs[:4], zs[-3:], "smooth", sum(p.use_smooth for p in m.polygons), "/", len(m.polygons))
    # radius by z
    import math
    if nm in ("Mesh_0","Mesh_2","Mesh_8","Mesh_18","Mesh_19","Mesh_17"):
        for z in zs:
            r=max(math.hypot(v.co.x,v.co.y) for v in m.vertices if round(v.co.z,2)==z)
            print("     z",z,"r",round(r,3))
