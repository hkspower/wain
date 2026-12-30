"""The game draws one side of a triangle only. Paints every back of whole-demon.glb red, from eight sides: any red is a hole in the game.
backs.py <glb> <out.png>"""
import sys, math, bpy
from mathutils import Vector
glb, out = sys.argv[1:3]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=glb)
def emit(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new("ShaderNodeOutputMaterial"); mix = t.nodes.new("ShaderNodeMixShader"); g = t.nodes.new("ShaderNodeNewGeometry")
    d = t.nodes.new("ShaderNodeBsdfDiffuse"); d.inputs[0].default_value = (*rgb, 1); e = t.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = (1, 0, 0, 1); e.inputs[1].default_value = 1
    t.links.new(g.outputs["Backfacing"], mix.inputs[0]); t.links.new(d.outputs[0], mix.inputs[1]); t.links.new(e.outputs[0], mix.inputs[2]); t.links.new(mix.outputs[0], o.inputs[0]); return m
C = {"paint": (.55, .55, .6), "Screens": (.12, .14, .2), "well": (.05, .05, .05), "carbon": (.25, .2, .12), "ember": (.9, .3, .05), "mark": (1, 1, 1), "glass": (.2, .5, .6), "headlamp-lens": (1, 1, .7), "taillamp-lens": (.9, .1, .3)}
for o in [o for o in bpy.data.objects if o.name.startswith("wheel-")]: bpy.data.objects.remove(o)      # only markers: the game puts its own wheels there
clear = bpy.data.materials.new("clear"); clear.use_nodes = True; ct = clear.node_tree; ct.nodes.clear(); co = ct.nodes.new("ShaderNodeOutputMaterial"); cb = ct.nodes.new("ShaderNodeBsdfTransparent"); ct.links.new(cb.outputs[0], co.inputs[0])
for o in bpy.data.objects:
    if o.type == "MESH":
        for i, m in enumerate(o.data.materials): o.data.materials[i] = clear if m.name.startswith("glass") else emit(m.name, C.get(m.name.split(".")[0], (.35, .35, .35)))
s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.samples = 4; s.cycles.max_bounces = 0; s.cycles.use_denoising = False; s.render.resolution_x, s.render.resolution_y = 640, 400; s.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.75, .75, .75, 1)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); s.collection.objects.link(cam); s.camera = cam; cam.data.lens = 70
import os
from PIL import Image
import numpy as np
V = {"front": (4.5, -6.5, 1.6), "left": (-4.5, -6.0, 1.2), "ahead": (0, -8.5, 1.1), "side": (8, 0.3, 0.9), "back": (4.5, 6.5, 1.9), "backleft": (-3.5, 7, 1.0), "face": (2.6, -4.6, 0.6), "chase": (0, 7.6, 3.4)}
sheet = Image.new("RGB", (640 * 4, 400 * 2)); 
for k, (n, p) in enumerate(V.items()):
    cam.location = p; cam.rotation_euler = (Vector((0, 0, 0.55)) - Vector(p)).to_track_quat("-Z", "Y").to_euler(); s.render.filepath = out + ".tmp.png"; bpy.ops.render.render(write_still=True)
    im = Image.open(out + ".tmp.png").convert("RGB"); a = np.asarray(im).astype(int); red = int(((a[..., 0] > 200) & (a[..., 1] < 40) & (a[..., 2] < 40)).sum()); print(f"BACKS {n}: {red} red pixels"); sheet.paste(im, ((k % 4) * 640, (k // 4) * 400))
sheet.save(out); os.remove(out + ".tmp.png")
