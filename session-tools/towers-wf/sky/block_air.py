# The air: every surface fades with distance towards the colour the sky has at the horizon in that direction
# (Koschmieder's law). Done in the materials, for camera rays only: no volume, no noise, no change to the light.
# Run this after every material in the scene has been made.
sigma = 3.912 / visibility   # extinction per metre, from the distance at which contrast is lost
def aerial_perspective(mat):
    nt = mat.node_tree
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None) if nt else None
    if out is None or not out.inputs["Surface"].is_linked:
        return
    if any(n.type == "BSDF_TRANSPARENT" for n in nt.nodes):
        return   # cut-outs would show the haze on their clear parts
    lit = any(n.type == "EMISSION" for n in nt.nodes) or any(
        n.type == "BSDF_PRINCIPLED" and (n.inputs["Emission Strength"].is_linked or n.inputs["Emission Strength"].default_value > 0) for n in nt.nodes)
    surface = out.inputs["Surface"].links[0].from_socket
    looking = vec(nt, "SCALE", node(nt, "ShaderNodeNewGeometry").outputs["Incoming"], scale=-1.0)
    airlight = node(nt, "ShaderNodeEmission")
    plug(nt, horizon_colour(nt, looking), airlight.inputs["Color"])
    airlight.inputs["Strength"].default_value = haze_gain
    thick = calc(nt, "MULTIPLY", node(nt, "ShaderNodeCameraData").outputs["View Distance"], -sigma)
    fog = calc(nt, "MULTIPLY", calc(nt, "SUBTRACT", 1.0, calc(nt, "EXPONENT", thick)), node(nt, "ShaderNodeLightPath").outputs["Is Camera Ray"])
    veil = node(nt, "ShaderNodeMixShader")
    nt.links.new(fog, veil.inputs[0])
    nt.links.new(surface, veil.inputs[1])
    nt.links.new(airlight.outputs["Emission"], veil.inputs[2])
    nt.links.new(veil.outputs["Shader"], out.inputs["Surface"])
    if not lit:
        mat.cycles.emission_sampling = "NONE"   # the veil lights nothing: keep it out of the light tree
if HAZE:
    for mat in list(bpy.data.materials):
        aerial_perspective(mat)
