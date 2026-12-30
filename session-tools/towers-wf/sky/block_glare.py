# A little bloom in the lens and the damp air, round the moon, the lamps and the sun's glitter.
if GLARE:
    comp = bpy.data.node_groups.new("Lens", "CompositorNodeTree")
    comp.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    layers = comp.nodes.new("CompositorNodeRLayers")
    bloom = comp.nodes.new("CompositorNodeGlare")
    bloom.inputs["Type"].default_value = "Bloom"
    bloom.inputs["Quality"].default_value = "High"
    bloom.inputs["Threshold"].default_value = 1.5 if args.time == "night" else 6.0
    bloom.inputs["Strength"].default_value = 0.35 if args.time == "night" else 0.15
    bloom.inputs["Size"].default_value = 0.6
    bloom.inputs["Clamp"].default_value = True
    bloom.inputs["Maximum"].default_value = 30.0
    final = comp.nodes.new("NodeGroupOutput")
    comp.links.new(layers.outputs["Image"], bloom.inputs["Image"])
    comp.links.new(bloom.outputs["Image"], final.inputs["Image"])
    sc.compositing_node_group = comp
    sc.render.use_compositing = True
