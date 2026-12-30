"""Demon Hunter's exhaust flames, as a hero picture, rendered in Blender.

    python3.13 tools/blender/render_backfire_hero.py --glb <black-demon.glb> [--out DIR] [--preview]

render_backfire.py puts a glowing cone on each tip. Here the flame is gas: a small volume behind each tip
that only gives off light, blue-white where the fuel lights at the lip, orange as it cools, gone in half a
metre, its edge broken up by the same turbulence all the way down. Real lamps stand in the flame, so the
diffuser, the tips and the damp road are lit by it. The tips are found in the model (its titanium).
"""
import argparse, math, os, random, sys
import bpy
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", required=True)
ap.add_argument("--out", default="press/renders/backfire")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--exposure", type=float, default=0.42)
ap.add_argument("--preview", action="store_true", help="960x540 at 32 samples")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32
rnd = random.Random(23)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb)); bpy.context.view_layer.update()
car = [o for o in bpy.data.objects if o not in old and o.type == "MESH"]
role = lambda m: (m.name if m else "").split(".")[0]
pts = [o.matrix_world @ Vector(c) for o in car for c in o.bound_box]
lo, hi = Vector(map(min, *pts)), Vector(map(max, *pts))
ground = lo.z
# The tips: the titanium's vertices, sorted into pipes across the car; each pipe's mouth is its rearmost ring.
ti = []
for o in car:
    for p in o.data.polygons:
        if role(o.data.materials[p.material_index]) == "exhaust-tip-titanium":
            ti += [o.matrix_world @ o.data.vertices[i].co for i in p.vertices]
ti.sort(key=lambda v: v.x); pipes = [[ti[0]]]
for v in ti[1:]:
    if v.x - pipes[-1][-1].x > 0.018: pipes.append([v])
    else: pipes[-1].append(v)
tips = []
for p in pipes:
    if len(p) < 20: continue
    back = max(v.y for v in p); ring = [v for v in p if v.y > back - 0.012]
    a, b = Vector(map(min, *ring)), Vector(map(max, *ring)); r = (b.z - a.z) / 2; z = (a.z + b.z) / 2
    # Pipes that touch are one run across the car: as wide as two and as tall as one.
    for x in ([a.x + r, b.x - r] if b.x - a.x > 3.0 * r else [(a.x + b.x) / 2]):
        tips.append((Vector((x, back, z)), r))
print("[backfire] tips", [(tuple(round(c, 3) for c in t), round(r, 3)) for t, r in tips], "car", tuple(round(c, 2) for c in lo), tuple(round(c, 2) for c in hi), flush=True)

def bsdf(m): return next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m and m.node_tree else None
def new_mat(name, color, metal=0.0, rough=0.4, emit=None, strength=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = bsdf(m)
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rough
    if emit: b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
    return m
seen = set()
for o in car:
    for m in o.data.materials:
        b = bsdf(m); r = role(m)
        if b is None or m.name in seen: continue
        seen.add(m.name)
        if r == "taillamp-lens":
            b.inputs["Emission Color"].default_value = (1.0, 0.006, 0.004, 1); b.inputs["Emission Strength"].default_value = 1.35
        elif r == "ember" or r == "mark":
            b.inputs["Emission Strength"].default_value = min(b.inputs["Emission Strength"].default_value, 0.7)
        elif r == "paint":
            b.inputs["Coat Weight"].default_value = 1.0; b.inputs["Coat Roughness"].default_value = 0.03; b.inputs["Roughness"].default_value = 0.3
        elif r == "exhaust-tip-titanium":
            # burnt: straw, violet, blue from the body to the mouth
            nt = m.node_tree; g = nt.nodes.new("ShaderNodeNewGeometry"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); mr = nt.nodes.new("ShaderNodeMapRange"); rp = nt.nodes.new("ShaderNodeValToRGB")
            y1 = max(t.y for t, _ in tips); mr.inputs[1].default_value, mr.inputs[2].default_value = y1 - 0.17, y1
            e = rp.color_ramp.elements; e[0].position, e[0].color = 0.0, (0.62, 0.60, 0.58, 1); e[1].position, e[1].color = 1.0, (0.10, 0.20, 0.62, 1)
            for q, c in ((0.35, (0.72, 0.50, 0.24)), (0.58, (0.44, 0.16, 0.34)), (0.78, (0.16, 0.14, 0.56))):
                x = e.new(q); x.color = (*c, 1)
            nt.links.new(g.outputs["Position"], sp.inputs[0]); nt.links.new(sp.outputs["Y"], mr.inputs[0]); nt.links.new(mr.outputs[0], rp.inputs[0])
            for l in list(b.inputs["Base Color"].links): nt.links.remove(l)
            nt.links.new(rp.outputs[0], b.inputs["Base Color"]); b.inputs["Metallic"].default_value = 1.0; b.inputs["Roughness"].default_value = 0.17
            b.inputs["Emission Strength"].default_value = 0.0

# ---- the flame ---------------------------------------------------------------------------------
def flame(k, at, r0, L, seed):
    """A box of gas behind the tip. All of it is arithmetic on where you are in it: y down the flame, r across."""
    RAD = 0.19
    bpy.ops.mesh.primitive_cube_add(size=1, location=at + Vector((0, L / 2 + 0.002, 0.02))); o = bpy.context.active_object
    o.scale = (2 * RAD, L, 2 * RAD + 0.06); o.name = f"flame-{k}"; bpy.ops.object.transform_apply(scale=True)
    m = bpy.data.materials.new(f"flame-{k}"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    def nd(kind, props=None, ins=None):
        n = nt.nodes.new(kind)
        for a, v in (props or {}).items(): setattr(n, a, v)
        for a, v in (ins or {}).items():
            if hasattr(v, "is_output"): nt.links.new(v, n.inputs[a])
            else: n.inputs[a].default_value = v
        return n
    def mt(op, a, b=None, c=None, clamp=False): return nd("ShaderNodeMath", {"operation": op, "use_clamp": clamp}, {i: v for i, v in enumerate((a, b, c)) if v is not None}).outputs[0]
    def sm(x, a, b, c=0.0, d=1.0): return nd("ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: x, 1: a, 2: b, 3: c, 4: d}).outputs[0]
    pos = nd("ShaderNodeNewGeometry").outputs["Position"]
    q = nd("ShaderNodeVectorMath", {"operation": "SUBTRACT"}, {0: pos, 1: at}).outputs[0]
    y = nd("ShaderNodeSeparateXYZ", ins={0: q}).outputs["Y"]; t = mt("DIVIDE", y, L)
    # turbulence: stretched down the flame, and pushing harder the further the gas has gone
    st = nd("ShaderNodeVectorMath", {"operation": "MULTIPLY_ADD"}, {0: q, 1: (1.0, 0.42, 1.0), 2: (seed * 3.1, seed * 1.7, -seed * 2.3)}).outputs[0]
    n1 = nd("ShaderNodeTexNoise", ins={"Vector": st, "Scale": 13.0, "Detail": 4.0, "Roughness": 0.6})
    push = nd("ShaderNodeVectorMath", {"operation": "SUBTRACT"}, {0: n1.outputs["Color"], 1: (0.5, 0.5, 0.5)}).outputs[0]
    push = nd("ShaderNodeVectorMath", {"operation": "SCALE"}, {0: push, "Scale": mt("MULTIPLY", sm(t, 0.02, 0.8), 0.17)}).outputs[0]
    qq = nd("ShaderNodeSeparateXYZ", ins={0: nd("ShaderNodeVectorMath", {"operation": "ADD"}, {0: q, 1: push}).outputs[0]})
    rise = mt("MULTIPLY", mt("POWER", mt("MAXIMUM", t, 0.0), 2.0), 0.05)          # hot gas lifts as it slows
    r = mt("SQRT", mt("ADD", mt("POWER", qq.outputs["X"], 2.0), mt("POWER", mt("SUBTRACT", qq.outputs["Z"], rise), 2.0)))
    # how wide it is: the pipe's own bore at the lip, a belly, then a point
    wide = mt("MULTIPLY", mt("ADD", r0 * 0.80, mt("MULTIPLY", sm(t, 0.0, 0.34), 0.030)), mt("SQRT", mt("MAXIMUM", mt("SUBTRACT", 1.0, t), 0.0)))
    k_ = mt("DIVIDE", r, mt("MAXIMUM", wide, 0.002))
    body = mt("MULTIPLY", sm(k_, 1.05, 0.25), mt("MULTIPLY", sm(t, 0.0, 0.02), sm(t, 1.0, 0.55)))
    wisps = sm(n1.outputs["Fac"], 0.34, 0.66, 0.25, 1.35)
    body = mt("MULTIPLY", body, wisps)
    heart = mt("MULTIPLY", sm(k_, 0.62, 0.05), mt("MULTIPLY", sm(t, 0.0, 0.015), sm(t, 0.42, 0.08)))     # the blue cone at the lip
    ramp = nd("ShaderNodeValToRGB", ins={0: mt("ADD", t, mt("MULTIPLY", k_, 0.16))}); e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.22, 0.42, 1.0, 1); e[1].position, e[1].color = 1.0, (0.72, 0.055, 0.004, 1)
    for p_, c in ((0.15, (0.42, 0.54, 1.0)), (0.28, (1.0, 0.60, 0.24)), (0.48, (1.0, 0.34, 0.055)), (0.76, (0.95, 0.15, 0.012))):
        x = e.new(p_); x.color = (*c, 1)
    warm = nd("ShaderNodeEmission", ins={"Color": ramp.outputs[0], "Strength": mt("MULTIPLY", body, 25.0)})
    cold = nd("ShaderNodeEmission", ins={"Color": (0.50, 0.70, 1.0, 1), "Strength": mt("MULTIPLY", heart, 120.0)})
    both = nd("ShaderNodeAddShader"); nt.links.new(warm.outputs[0], both.inputs[0]); nt.links.new(cold.outputs[0], both.inputs[1])
    out = nd("ShaderNodeOutputMaterial"); nt.links.new(both.outputs[0], out.inputs["Volume"])
    o.data.materials.append(m)
    o.visible_diffuse = False; o.visible_shadow = False         # what it lights is lit by the lamps below: no noise
    for d_, w, c, s in ((0.05, 1.4, (0.45, 0.62, 1.0), 0.02), (0.30 * L, 16.0 * L / 0.5, (1.0, 0.44, 0.13), 0.06), (0.62 * L, 11.0 * L / 0.5, (1.0, 0.26, 0.05), 0.08)):
        l = bpy.data.lights.new(f"flame-light-{k}", "POINT"); l.energy = w; l.color = c; l.shadow_soft_size = s
        lo_ = bpy.data.objects.new(l.name, l); sc.collection.objects.link(lo_); lo_.location = at + Vector((0, 0.03 + d_, 0.01)); lo_.visible_camera = False; lo_.visible_glossy = False; lo_.visible_transmission = False      # the haze is glass to a camera ray: without this the lamps show through it as balls

tips.sort(key=lambda t: t[0].x)
for k, (t, r) in enumerate(tips):
    flame(k, t, r, (0.44, 0.60, 0.66, 0.40)[k % 4], 1.3 + k * 2.17)

# sparks: thrown back and down, each a short streak along its own path
spark = new_mat("spark", (0, 0, 0), 0, 1, (1.0, 0.42, 0.09), 26.0)
bm_v, bm_f = [], []
for i in range(46):
    t, r = rnd.choice(tips); v = Vector((rnd.gauss(0, 0.55), rnd.uniform(2.2, 6.0), rnd.gauss(0.25, 0.7))); s = rnd.uniform(0.04, 0.27)
    p = t + v * s + Vector((0, 0, -4.9 * s * s)); q = v + Vector((0, 0, -9.8 * s))
    if p.z < ground + 0.01: p.z = ground + rnd.uniform(0.006, 0.02); q.z = abs(q.z) * 0.25
    a = q.normalized() * q.length * rnd.uniform(0.0022, 0.0065); u = a.orthogonal().normalized() * rnd.uniform(0.0005, 0.0010); w = a.normalized().cross(u)
    n = len(bm_v); bm_v += [p - a, p + u, p + w, p - u, p - w, p + a]; bm_f += [(n, n + 1, n + 2), (n, n + 2, n + 3), (n, n + 3, n + 4), (n, n + 4, n + 1), (n + 5, n + 2, n + 1), (n + 5, n + 3, n + 2), (n + 5, n + 4, n + 3), (n + 5, n + 1, n + 4)]
me = bpy.data.meshes.new("sparks"); me.from_pydata([tuple(v) for v in bm_v], [], bm_f); me.materials.append(spark); so = bpy.data.objects.new("sparks", me); sc.collection.objects.link(so)

# hot air over the flames: a thin sheet that bends what is behind it, and nothing at its edges
t0 = sum((t for t, _ in tips), Vector()) / len(tips)
haze = bpy.data.materials.new("haze"); haze.use_nodes = True; nt = haze.node_tree; nt.nodes.clear()
g = nt.nodes.new("ShaderNodeTexCoord"); no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 9.0; no.inputs["Detail"].default_value = 3.0
gr = nt.nodes.new("ShaderNodeTexGradient"); gr.gradient_type = "SPHERICAL"; mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.35, 1.0, 3.4)
mu = nt.nodes.new("ShaderNodeMath"); mu.operation = "MULTIPLY"; bu = nt.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = 0.30; bu.inputs["Distance"].default_value = 0.02
rf = nt.nodes.new("ShaderNodeBsdfRefraction"); rf.inputs["Roughness"].default_value = 0.0; rf.inputs["IOR"].default_value = 1.06
tr = nt.nodes.new("ShaderNodeBsdfTransparent"); lp = nt.nodes.new("ShaderNodeLightPath"); mx = nt.nodes.new("ShaderNodeMixShader"); ou = nt.nodes.new("ShaderNodeOutputMaterial")
nt.links.new(g.outputs["Object"], no.inputs["Vector"]); nt.links.new(g.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs[0], gr.inputs["Vector"]); nt.links.new(no.outputs[0], mu.inputs[0]); nt.links.new(gr.outputs[1], mu.inputs[1])
nt.links.new(mu.outputs[0], bu.inputs["Height"]); nt.links.new(bu.outputs[0], rf.inputs["Normal"]); nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(rf.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], ou.inputs["Surface"])
bpy.ops.mesh.primitive_cube_add(size=1, location=(t0.x, t0.y + 0.52, t0.z + 0.24)); hz = bpy.context.active_object; hz.scale = (1.9, 0.004, 0.62); bpy.ops.object.transform_apply(scale=True); hz.data.materials.append(haze)

# ---- the road, the lamps and the city, out of focus --------------------------------------------
road = new_mat("road", (0.022, 0.022, 0.025), 0, 0.4); nt = road.node_tree; b = bsdf(road)
tc = nt.nodes.new("ShaderNodeTexCoord"); wet = nt.nodes.new("ShaderNodeTexNoise"); wet.inputs["Scale"].default_value = 0.62; wet.inputs["Detail"].default_value = 5.0
gt = nt.nodes.new("ShaderNodeTexNoise"); gt.inputs["Scale"].default_value = 170.0; gt.inputs["Detail"].default_value = 3.0
mr = nt.nodes.new("ShaderNodeMapRange"); mr.interpolation_type = "SMOOTHSTEP"; mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = 0.46, 0.60, 0.34, 0.05
dry = nt.nodes.new("ShaderNodeMapRange"); dry.interpolation_type = "SMOOTHSTEP"; dry.inputs[1].default_value, dry.inputs[2].default_value, dry.inputs[3].default_value, dry.inputs[4].default_value = 0.46, 0.60, 0.55, 0.0
bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Distance"].default_value = 0.004
nt.links.new(tc.outputs["Object"], wet.inputs["Vector"]); nt.links.new(tc.outputs["Object"], gt.inputs["Vector"]); nt.links.new(wet.outputs[0], mr.inputs[0]); nt.links.new(wet.outputs[0], dry.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Roughness"])
nt.links.new(gt.outputs[0], bp.inputs["Height"]); nt.links.new(dry.outputs[0], bp.inputs["Strength"]); nt.links.new(bp.outputs[0], b.inputs["Normal"])
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, -60, ground)); bpy.context.active_object.data.materials.append(road)
paint = new_mat("paint-line", (0.42, 0.42, 0.40), 0, 0.5)
for x in (-1.75, 1.95):
    for i in range(12):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x, 3.2 - i * 9.0, ground + 0.002)); q = bpy.context.active_object; q.scale = (0.13, 3.0, 1); q.data.materials.append(paint)
far = [new_mat(f"far{i}", (0, 0, 0), 0, 1, c, s) for i, (c, s) in enumerate((((1.0, 0.66, 0.34), 22.0), ((0.80, 0.90, 1.0), 26.0), ((1.0, 0.10, 0.05), 14.0), ((0.35, 0.75, 1.0), 12.0)))]
for i in range(120):
    y = -rnd.uniform(40, 150); x = -0.62 * -y + (rnd.random() ** 1.5 * 1.17 - 0.55) * -y; z = 1.2 + abs(rnd.gauss(0, 0.055)) * -y
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rnd.uniform(0.06, 0.13) * (1 - y / 90), location=(x, y, ground + z)); bpy.context.active_object.data.materials.append(rnd.choices(far, (6, 4, 1, 1))[0])
for i in range(7):      # the street lamps, marching away on alternate sides
    y = -14.0 - i * 21.0; x = (6.2 if i % 2 else -6.2)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, ground + 11.0 - 0.0 * i)); q = bpy.context.active_object; q.scale = (0.75, 0.30, 0.05); q.data.materials.append(far[1])

def area(name, at, target, power, sx, sy, color):
    d = bpy.data.lights.new(name, "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = sx, sy; d.energy = power; d.color = color
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False
tail = Vector((0, hi.y, ground + 0.55))
area("lamp-over", (2.2, hi.y + 0.6, ground + 5.6), (0, hi.y - 0.8, ground + 0.6), 520, 2.4, 0.8, (0.82, 0.90, 1.0))
area("back-left", (-3.8, hi.y + 2.6, ground + 1.9), tail, 120, 0.8, 2.6, (0.45, 0.62, 1.0))
area("edge", (3.8, hi.y - 3.0, ground + 2.4), (0.4, hi.y - 0.8, ground + 0.8), 190, 0.5, 2.8, (0.86, 0.92, 1.0))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.018, 0.038, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.55

cd = bpy.data.cameras.new("Cam"); cd.lens = 55.0; cd.sensor_width = 36.0; cam = bpy.data.objects.new("Cam", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (2.9, hi.y + 4.05, ground + 0.50); aim = Vector((0.12, hi.y - 0.25, ground + 0.81)); cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
cd.dof.use_dof = True; cd.dof.focus_distance = (t0 + Vector((0.1, 0.1, 0)) - cam.location).length; cd.dof.aperture_fstop = 2.8

post = bpy.data.node_groups.new("Lens", "CompositorNodeTree"); rl = post.nodes.new("CompositorNodeRLayers"); gl = post.nodes.new("CompositorNodeGlare"); go = post.nodes.new("NodeGroupOutput")
gl.inputs["Type"].default_value = "Bloom"; gl.inputs["Threshold"].default_value = 1.6; gl.inputs["Strength"].default_value = 0.20; gl.inputs["Size"].default_value = 0.42
post.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor"); post.links.new(rl.outputs["Image"], gl.inputs["Image"]); post.links.new(gl.outputs["Image"], go.inputs["Image"])
sc.compositing_node_group = post; sc.render.use_compositing = True; sc.render.compositor_device = "CPU"
sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.max_bounces = 6; cy.volume_bounces = 0
if hasattr(cy, "volume_biased"): cy.volume_biased = True       # ray marching: the flame only gives off light, so it needs no chance events
cy.volume_step_rate = 1.5; cy.volume_max_steps = 256; cy.sample_clamp_indirect = 5.0; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = args.exposure
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"
os.makedirs(args.out, exist_ok=True); path = os.path.abspath(os.path.join(args.out, "backfire.png")); sc.render.filepath = path; bpy.ops.render.render(write_still=True); print("[backfire] ->", path)
