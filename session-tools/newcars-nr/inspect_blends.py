"""What each uploaded .blend holds: objects, modifiers, base and evaluated face counts, materials."""
import bpy, sys, os
U="/root/.claude/uploads/493a9b01-a6b4-55a1-a160-46d1c90a07e9/"
for f in sys.argv[1:]:
    bpy.ops.wm.open_mainfile(filepath=U+f, use_scripts=False, load_ui=False)
    dg=bpy.context.evaluated_depsgraph_get(); tot=0; ev=0; print("=====",f,flush=True)
    for o in sorted(bpy.data.objects,key=lambda o:-len(o.data.polygons) if o.type=="MESH" else 0):
        if o.type!="MESH": continue
        e=o.evaluated_get(dg); n=len(o.data.polygons)
        try: m=e.to_mesh(); k=len(m.polygons); e.to_mesh_clear()
        except Exception: k=0
        tot+=n; ev+=k
        mods=[(m.type,getattr(m,"levels",None),getattr(m,"render_levels",None),getattr(m,"segments",None)) if m.type in("SUBSURF","BEVEL") else m.type for m in o.modifiers]
        if n>150 or mods: print("  %-22s faces %6d eval %6d hide_render %s mods %s mats %s"%(o.name[:22],n,k,o.hide_render,mods,[x.name if x else None for x in o.data.materials][:7]),flush=True)
    print("  total faces",tot,"evaluated",ev,"| other:",sorted({o.type for o in bpy.data.objects}),"images",len(bpy.data.images),flush=True)
