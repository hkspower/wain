import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
print("compositor props", [p.identifier for p in sc.render.bl_rna.properties if "compos" in p.identifier])
print("device", sc.render.compositor_device, [e.identifier for e in sc.render.bl_rna.properties["compositor_device"].enum_items], "precision", sc.render.compositor_precision)
print("cam clip_end default", bpy.data.cameras.new("c").clip_end)
sc.render.engine="CYCLES"; sc.cycles.samples=1; sc.render.resolution_x=64; sc.render.resolution_y=36
bpy.ops.mesh.primitive_plane_add()
cd=bpy.data.cameras.new("c2"); co=bpy.data.objects.new("c2",cd); sc.collection.objects.link(co); co.location=(0,0,5); sc.camera=co
ng=bpy.data.node_groups.new("Comp","CompositorNodeTree")
rl=ng.nodes.new("CompositorNodeRLayers")
o=ng.nodes.new("NodeGroupOutput")
ng.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
mode=sys.argv[-1]
if mode=="glare":
    g=ng.nodes.new("CompositorNodeGlare"); g.inputs["Type"].default_value="Bloom"
    ng.links.new(rl.outputs["Image"], g.inputs["Image"]); ng.links.new(g.outputs["Image"], o.inputs["Image"])
elif mode=="fog":
    g=ng.nodes.new("CompositorNodeGlare"); g.inputs["Type"].default_value="Fog Glow"
    ng.links.new(rl.outputs["Image"], g.inputs["Image"]); ng.links.new(g.outputs["Image"], o.inputs["Image"])
else:
    ng.links.new(rl.outputs["Image"], o.inputs["Image"])
sc.compositing_node_group=ng
sc.render.compositor_device="CPU"
sc.render.filepath="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers-wf/mat/p6-%s.png"%mode
print("rendering", mode, flush=True)
bpy.ops.render.render(write_still=True)
print("RENDER OK", mode)
