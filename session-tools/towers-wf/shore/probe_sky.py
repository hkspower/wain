import bpy, math, os
from PIL import Image
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 4; sc.cycles.use_denoising = False
sc.render.resolution_x, sc.render.resolution_y = 16, 200
sc.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
sky = w.node_tree.nodes.new("ShaderNodeTexSky")
print("sky props", [p.identifier for p in sky.bl_rna.properties if p.identifier not in ("rna_type",) and not p.identifier.startswith(("bl_", "show_", "use_custom", "warning", "location", "width", "height", "dimensions", "name", "label", "inputs", "outputs", "internal", "parent", "select", "hide", "mute", "color", "type"))])
w.node_tree.links.new(sky.outputs["Color"], w.node_tree.nodes["Background"].inputs["Color"])
cd = bpy.data.cameras.new("c"); cd.lens = 18; cd.sensor_fit = "VERTICAL"; cd.sensor_height = 36
cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.rotation_euler = (math.radians(90), 0, 0)   # looking along +Y, horizon at the middle row
for t in ("MULTIPLE_SCATTERING", "SINGLE_SCATTERING", "HOSEK_WILKIE", "PREETHAM"):
    sky.sky_type = t
    try: sky.sun_elevation = math.radians(30)
    except Exception as e: print("no sun_elevation", e)
    sc.render.filepath = os.path.abspath(f"sky_{t}.png")
    bpy.ops.render.render(write_still=True)
    im = Image.open(sc.render.filepath).convert("RGB")
    print(t, "rows above->below horizon:", [im.getpixel((8, r)) for r in (60, 90, 98, 101, 104, 110, 140)])
