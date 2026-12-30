# A little bloom, as a lens and damp air give: round the moon, the lamps and the beacon at night.
if args.time == "night":
    sc.render.compositor_device = "CPU"   # the default, GPU, needs a display library this machine does not have
    comp = bpy.data.node_groups.new("Lens", "CompositorNodeTree")
    comp.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    layers = comp.nodes.new("CompositorNodeRLayers")
    bloom = comp.nodes.new("CompositorNodeGlare")
    bloom.inputs["Type"].default_value = "Bloom"
    bloom.inputs["Quality"].default_value = "High"
    bloom.inputs["Threshold"].default_value = 1.2
    bloom.inputs["Strength"].default_value = 0.35
    bloom.inputs["Size"].default_value = 0.55
    bloom.inputs["Clamp"].default_value = True
    bloom.inputs["Maximum"].default_value = 20.0
    final = comp.nodes.new("NodeGroupOutput")
    comp.links.new(layers.outputs["Image"], bloom.inputs["Image"])
    comp.links.new(bloom.outputs["Image"], final.inputs["Image"])
    sc.compositing_node_group = comp
    sc.render.use_compositing = True
