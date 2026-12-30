"""The game's beach, by the corniche: its own sand, with the ripples as real relief.

    node --experimental-strip-types tools/shots/export-sand.mjs <repo> <dir>     (height.f32, albedo.rgba, normal.rgba)
    python3 tools/blender/render_sand.py --sand <dir> --scene <export-scene folder> --glb-dir <cars> --out <dir> [--preview]

The place, sky, sea and city are render_game.py's. This adds a sheet of sand modelled from the game's
height field (one tile is 6 m, a grain 6 mm, a ripple about 15 cm), the wet band the game darkens near
the water, a thin line of foam, and low lamp light from the corniche, which is what shows a ripple.
"""
import math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = open(os.path.join(HERE, "render_game.py")).read()
CUT = SRC.index("os.makedirs(args.out, exist_ok=True)")


def take(flag, default):
    if flag in sys.argv:
        i = sys.argv.index(flag); v = sys.argv[i + 1]; del sys.argv[i:i + 2]; return v
    return default


SAND = take("--sand", "press/renders/sand"); WARM = float(take("--warm", "1.0")); MOON = float(take("--moon", "1.0"))
for flag, v in (("--cars", "zeta-300-gtr"), ("--views", "wide"), ("--cam", "0,-37.5,0.62"), ("--aim", "30,-40.5,0.62"), ("--lens", "26"), ("--at", "6")):
    if not any(a == flag or a.startswith(flag + "=") for a in sys.argv):
        sys.argv.append(f"{flag}={v}")
exec(compile(SRC[:CUT].replace("os.path.abspath(__file__)", f"{os.path.join(HERE, 'render_game.py')!r}"), "render_game", "exec"))
import numpy as np  # noqa: E402

TILE, N = 6.0, 1024
H = np.fromfile(os.path.join(SAND, "height.f32"), np.float32).reshape(N, N)
RELIEF = 0.022          # metres a unit of the game's height field stands up: its normal map's own slope, a little eased
WET0, WET1 = 43.5, 49.0  # the sand turns wet between these, metres left of the centreline
DROP0 = 46.0            # and from here it runs down into the sea


def tile_at(u, v):
    """The height field at (u, v) in tiles, smooth between its texels."""
    x, y = (u % 1.0) * N, (v % 1.0) * N; i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j; a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b); g = lambda q, w: H[w % N, q % N]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b


def soft(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


c_ds, c_lat, c_z = (float(v) for v in args.cam.split(",")); a_ds, a_lat, a_z = (float(v) for v in args.aim.split(","))
eye, look = shot(c_ds, c_lat, 0.0), shot(a_ds, a_lat, 0.0); sea_z = max((o.matrix_world @ Vector(c)).z for o in users("sea") for c in o.bound_box)
beach_z = max((o.matrix_world @ Vector(c)).z for o in users("beach") for c in o.bound_box)
yaw = math.atan2(look.y - eye.y, look.x - eye.x); rows, cols = (700, 560) if args.preview else (2300, 1500)
rad = np.geomspace(0.35, 420.0, rows); ang = yaw + np.radians(np.linspace(-47, 47, cols)); X = eye.x + rad[:, None] * np.cos(ang)[None]; Y = eye.y + rad[:, None] * np.sin(ang)[None]
R = np.array(ROWS); lat = np.empty(X.shape); along = np.empty(X.shape)
for k in range(0, rows, 50):      # where each point is by the road's own ruler
    dx = X[k:k + 50, :, None] - R[None, None, ::2, 1]; dy = Y[k:k + 50, :, None] - R[None, None, ::2, 2]; i = (dx * dx + dy * dy).argmin(2) * 2; tx, ty = R[i, 3], R[i, 4]; px, py = X[k:k + 50] - R[i, 1], Y[k:k + 50] - R[i, 2]; lat[k:k + 50] = px * ty - py * tx; along[k:k + 50] = R[i, 0] + px * tx + py * ty
sea = -lat; wander = 0.9 * np.sin(along * .11) + 0.5 * np.sin(along * .29 + 1.3) + .22 * np.sin(along * .83 + .4)      # the waterline is never straight
wet = soft(WET0, WET1, sea + wander); far = np.clip(rad / 60.0, 0, 1)[:, None]
u, v = -sea / TILE, along / TILE; h = tile_at(u, v) * RELIEF * (1 - .82 * wet) * (1 - .6 * far)
big = .035 * np.sin(along * .35 + sea * .21) + .025 * np.sin(sea * .61 - along * .17 + 2.0); run = np.maximum(0, sea + wander - DROP0)
Z = beach_z + .035 + h + big * (1 - wet) - .058 * run - .002 * run ** 2
Z = np.where(sea < 12.0, beach_z - .3, Z)                                                    # never through the walkway
edge = Z - sea_z; foam = np.exp(-((edge + .012) / .016) ** 2) * (.55 + .45 * np.sin(along * 2.3 + 3 * np.sin(along * .7))) * (sea > DROP0 - 3)
verts = np.stack([X, Y, Z], -1).reshape(-1, 3).astype(np.float32); q = np.arange(rows * cols).reshape(rows, cols); F = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)[:, ::-1]
me = bpy.data.meshes.new("sand"); me.vertices.add(len(verts)); me.vertices.foreach_set("co", verts.ravel()); me.loops.add(F.size); me.loops.foreach_set("vertex_index", F.ravel().astype(np.int32)); me.polygons.add(len(F)); me.polygons.foreach_set("loop_start", np.arange(0, F.size, 4, dtype=np.int32)); me.polygons.foreach_set("use_smooth", np.ones(len(F), bool)); me.update(calc_edges=True)
for name, arr in (("wet", wet), ("foam", np.clip(foam, 0, 1)), ("tu", u), ("tv", v)):
    at = me.attributes.new(name, "FLOAT", "POINT"); at.data.foreach_set("value", arr.reshape(-1).astype(np.float32))
for o in users("beach"):
    o.location.z -= .5
sand = bpy.data.objects.new("sand", me); sc.collection.objects.link(sand); log(f"sand: {len(verts):,} points, sea at {sea_z:.2f} m, beach at {beach_z:.2f} m")

im = bpy.data.images.new("sand-albedo", N, N, alpha=False); im.pixels.foreach_set((np.flipud(np.fromfile(os.path.join(SAND, "albedo.rgba"), np.uint8).reshape(N, N, 4)) / 255.0).astype(np.float32).ravel()); im.pack()
m = bpy.data.materials.new("sand"); m.use_nodes = True; nt = m.node_tree; b = principled(m); me.materials.append(m)
A = lambda n_: node(nt, "ShaderNodeAttribute", {"attribute_name": n_}).outputs["Fac"]
uv = node(nt, "ShaderNodeCombineXYZ", ins={"X": A("tu"), "Y": calc(nt, "MULTIPLY", A("tv"), -1.0)}).outputs[0]
tex = node(nt, "ShaderNodeTexImage", {"image": im, "interpolation": "Cubic"}, {"Vector": uv}).outputs["Color"]
pos = node(nt, "ShaderNodeNewGeometry").outputs["Position"]
grain = node(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": pos, "Scale": 420.0, "Detail": 3.0, "Roughness": 0.75}).outputs["Fac"]
speck = node(nt, "ShaderNodeTexVoronoi", {}, {"Vector": pos, "Scale": 260.0}).outputs["Color"]
tone = calc(nt, "ADD", calc(nt, "MULTIPLY", grain, 1.1), .52); tone = calc(nt, "MULTIPLY", tone, calc(nt, "ADD", calc(nt, "MULTIPLY", node(nt, "ShaderNodeSeparateColor", ins={"Color": speck}).outputs[0], .5), .78))
dry = vec(nt, "SCALE", tex, scale=tone); wetmix = node(nt, "ShaderNodeMix", {"data_type": "RGBA"}, {}); nt.links.new(A("wet"), wetmix.inputs["Factor"]); nt.links.new(vec(nt, "SCALE", dry, scale=1.35), wetmix.inputs[6]); nt.links.new(vec(nt, "MULTIPLY", dry, (.42, .45, .50)), wetmix.inputs[7])
fm = node(nt, "ShaderNodeMix", {"data_type": "RGBA"}, {}); lace = node(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": pos, "Scale": 9.0, "Detail": 6.0, "Roughness": .7}).outputs["Fac"]
fac = node(nt, "ShaderNodeMapRange", {}, {"Value": calc(nt, "MULTIPLY", A("foam"), lace), 1: .18, 2: .42}).outputs[0]; nt.links.new(fac, fm.inputs["Factor"]); nt.links.new(wetmix.outputs[2], fm.inputs[6]); fm.inputs[7].default_value = (.72, .76, .80, 1); nt.links.new(fm.outputs[2], b.inputs["Base Color"])
rough = calc(nt, "ADD", calc(nt, "MULTIPLY", A("wet"), -.80), .96); nt.links.new(calc(nt, "MAXIMUM", rough, calc(nt, "MULTIPLY", fac, .7)), b.inputs["Roughness"]); b.inputs["Specular IOR Level"].default_value = .4
bump = node(nt, "ShaderNodeBump", ins={"Strength": .55, "Distance": .0018, "Height": grain}); nt.links.new(calc(nt, "SUBTRACT", .55, calc(nt, "MULTIPLY", A("wet"), .45)), bump.inputs["Strength"]); nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])

# A few shells, small and pale, where the last tide left them.
rnd = np.random.default_rng(5); sh = bpy.data.materials.new("shell"); sh.use_nodes = True; bs = principled(sh); bs.inputs["Base Color"].default_value = (.62, .55, .46, 1); bs.inputs["Roughness"].default_value = .4
bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=1); base = bpy.context.object; base.data.materials.append(sh); [setattr(p, "use_smooth", True) for p in base.data.polygons]; base.hide_render = True
for _ in range(150):
    k, j = int(rnd.integers(int(rows * .18), int(rows * .55))), int(rnd.integers(20, cols - 20))
    if sea[k, j] < 14 or edge[k, j] < .02:
        continue
    r_ = float(rnd.uniform(.004, .013)); o = bpy.data.objects.new("shell", base.data); sc.collection.objects.link(o); o.location = (X[k, j], Y[k, j], Z[k, j] + r_ * .2); o.scale = (r_ * rnd.uniform(.8, 1.5), r_, r_ * .45); o.rotation_euler = (rnd.uniform(-.4, .4), rnd.uniform(-.4, .4), rnd.uniform(0, 6))

# Light: warm lamps low along the corniche, a cool moon low over the sea.
for k, ds in enumerate((-14.0, 14.0, 46.0, 82.0)):
    l = area(f"corniche-{k}", shot(ds, -9.0, 6.4), shot(ds + 6.0, -38.0, 0.0), 5200.0 * WARM, 1.1, (1.0, .66, .34)); l.visible_camera = False
sun = bpy.data.lights.new("moon", "SUN"); sun.energy = .16 * MOON; sun.angle = math.radians(1.2); sun.color = (.62, .74, 1.0); mo = bpy.data.objects.new("moon", sun); sc.collection.objects.link(mo)
d = shot(60, -150, 0) - shot(0, -40, 0); d.normalize(); mo.rotation_euler = Vector((-d.x, -d.y, -.26)).to_track_quat("-Z", "Y").to_euler()
exec(compile(SRC[CUT:], "render_game", "exec"))
