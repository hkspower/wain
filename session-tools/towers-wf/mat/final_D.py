# ======================================================================= BLOCK D: lens bloom
# What a real lens adds: a soft halo round anything far brighter than the scene, which here is the
# sun glint on the discs by day and the lamps and beacons at night. Compositor only, after the
# denoiser, so it costs seconds and cannot add noise. Sized as a fraction of the frame, so the
# preview and the 4K still bloom alike.
post = bpy.data.node_groups.new("TowersLens", "CompositorNodeTree")
rl = post.nodes.new("CompositorNodeRLayers")
glare = post.nodes.new("CompositorNodeGlare")
glare.inputs["Type"].default_value = "Bloom"
glare.inputs["Quality"].default_value = "High"
bloom_at = 3.2 * 2.0 ** -sc.view_settings.exposure   # 3.2x display white, whatever exposure the light branch chose
glare.inputs["Threshold"].default_value = bloom_at
glare.inputs["Smoothness"].default_value = 0.5
glare.inputs["Clamp"].default_value = True      # a visible sun disc must not white the frame out
glare.inputs["Maximum"].default_value = 20.0 * bloom_at
glare.inputs["Strength"].default_value = 0.3
glare.inputs["Saturation"].default_value = 1.0
glare.inputs["Size"].default_value = 0.45
post_out = post.nodes.new("NodeGroupOutput")
post.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
post.links.new(rl.outputs["Image"], glare.inputs["Image"])
post.links.new(glare.outputs["Image"], post_out.inputs["Image"])
sc.compositing_node_group = post
sc.render.use_compositing = True
sc.render.compositor_device = "CPU"   # the default is GPU, which aborts a headless render (no libEGL)
# ======================================================================= END BLOCK D
