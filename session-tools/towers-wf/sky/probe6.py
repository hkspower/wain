import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
g=bpy.data.node_groups.new("Comp","CompositorNodeTree")
gl=g.nodes.new("CompositorNodeGlare")
for nm in ("Type","Quality"):
    s=gl.inputs[nm]
    for v in ("Bloom","Fog Glow","Streaks","Ghosts","Simple Star","Sun Beams","Kernel","High","Medium","Low","BLOOM","FOG_GLOW"):
        try:
            s.default_value=v; print(nm,"accepts",repr(v))
        except Exception as e: print(nm,"rejects",repr(v), str(e)[:160])
import sys
L=bpy.data.lights.new("s","SUN"); print([ (p.identifier) for p in L.bl_rna.properties][-30:])
print("exposure prop on light?", hasattr(L,"exposure"), "temperature?", hasattr(L,"temperature"), hasattr(L,"use_temperature"), "normalize", hasattr(L,"normalize"))
