"""The two cars in the game's own street at night, rendered in Blender.

    npm run dev
    node tools/shots/export-scene.mjs --s 420 --out <dir>      # the street, at night
    node tools/shots/export-cars.mjs                            # the cars as the game builds them
    python3.13 tools/blender/render_game.py --scene <dir> [--cars black-demon,zeta-300-gtr]
        [--views front,rear,side,wide] [--out press/renders/game] [--preview]

The street is the one the game draws: tools/shots/export-scene.mjs writes everything a
camera sees round a point on the lap into <dir>/glb/scene.glb, and the facts a 3D file
cannot carry into <dir>/scene.json: where the road runs, every lamp head and the point
on the road it lights, the night sky's colours, the haze and the moon.

What the game paints, this lights. The game's lamp pools, light cones and halos are
effect planes and are not in the file. Here each lamp head gets a real spot light aimed
at its pool, the lit windows and lamp lenses emit, the moon is a sun lamp along the
game's own direction, and the air is the game's fog curve laid over camera rays.

A Blender still is key art, not a gameplay screenshot.

The light scale is the game's. A three.js DirectionalLight's intensity and a Cycles sun's
strength are both irradiance, emissive strengths arrive unchanged, and the game's ACES
curve is Blender's ACES 1.3 view at +0.737 EV (studio.GAME_EXPOSURE_EV). The game's own
4K night stills are exposed at 1.1, so this view sits at +0.87 EV unless told otherwise.
"""
import argparse, json, math, os, sys, time
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import studio as studio_def  # noqa: E402

GAME_STILL_EV = studio_def.GAME_EXPOSURE_EV + math.log2(1.1)   # 0.87: the exposure tools/shots/ik4k.mjs pins

ap = argparse.ArgumentParser()
ap.add_argument("--scene", required=True, help="the folder tools/shots/export-scene.mjs wrote (glb/scene.glb and scene.json)")
ap.add_argument("--cars", default="black-demon,zeta-300-gtr")
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--paint", choices=("own", "white", "black"), default="own", help="the cars' own colours, or both cars in the game's white or its deepest black")
ap.add_argument("--views", default="front,rear,side,wide")
ap.add_argument("--out", default="press/renders/game")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--preview", action="store_true", help="960x540 at 32 samples")
ap.add_argument("--at", type=float, default=0.0, help="where the cars' noses stand, metres along the road from the scene's centre")
ap.add_argument("--exposure", type=float, default=GAME_STILL_EV, help="view exposure in stops (default: the game's 4K night stills)")
ap.add_argument("--lamps", choices=("game", "sodium"), default="game", help="lamp colour: the game's cool white LED, or sodium amber")
ap.add_argument("--lamp-watts", type=float, default=6000.0, help="power of each street lamp's spot light")
ap.add_argument("--lamp-reach", type=float, default=330.0, help="lamps this near the cars get a real light; further heads only glow")
ap.add_argument("--window-gain", type=float, default=1.0, help="multiplies the lit windows' strength (the game's is 1.15)")
ap.add_argument("--wall-gain", type=float, default=3.0, help="multiplies the buildings' wall and trim tones (the game keeps them at a tenth of real masonry)")
ap.add_argument("--lens-strength", type=float, default=14.0, help="emission of a lamp lens (the game's is 8.0 on screen, 11.2 in its reflections)")
ap.add_argument("--headlamp-watts", type=float, default=1200.0, help="power of each car headlamp's beam")
ap.add_argument("--car-light", type=float, default=1.0, help="multiplies the three softboxes on the cars (0 turns them off)")
ap.add_argument("--road", choices=("wet", "game"), default="wet", help="wet: dark wet asphalt; game: the road's own exported maps")
ap.add_argument("--road-albedo", type=float, default=0.04, help="how light the wet asphalt is (linear, 0 to 1)")
ap.add_argument("--road-gloss", type=float, default=0.12, help="how strongly the damp tarmac between the puddles mirrors the lamps (the specular level, 0 to 1)")
ap.add_argument("--ambient", type=float, default=5.0, help="how much stronger the night sky is as a light than as a picture (stands in for the game's city glow)")
ap.add_argument("--haze", type=float, default=1.0, help="multiplies the game's fog density (0 turns the air off)")
ap.add_argument("--bloom", type=float, default=0.5, help="strength of the lens bloom round the lamps (0 turns it off)")
ap.add_argument("--shafts", type=float, default=0.05, help="strength of the faint cone of light under each lamp head (0 turns them off)")
ap.add_argument("--stars", type=float, default=None, help="multiplies the brightness of the stars (0 turns them off); default 1.0, or 0.4 above 2400 px wide, where each star is a resolved dot and not a pixel's average")
ap.add_argument("--cam", default="", help="override the camera of the view being rendered: 'ahead,right,up' in metres from the cars' middle")
ap.add_argument("--aim", default="", help="override that camera's aim point, in the same terms")
ap.add_argument("--lens", type=float, default=0.0, help="override that camera's lens, in mm")
ap.add_argument("--name", default="", help="suffix for the output files")
ap.add_argument("--regions-only", action="store_true", help="write each view's regions file and render nothing")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.stars is None:
    args.stars = 0.4 if args.width > 2400 and not args.preview else 1.0
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32
ids = [c for c in args.cars.split(",") if c][:2]
T0 = time.time()


def log(msg):
    print(f"[game] {msg}", flush=True)


with open(os.path.join(args.scene, "scene.json")) as fh:
    FACTS = json.load(fh)
ROAD_Z = FACTS["frame"]["roadZ"]
LANES = (-1.75, 1.75)       # the two middle lanes, metres to the right of the centreline
STAGGER = (0.0, 0.9)        # the second car's nose is this far ahead
NIGHT_FLOOR = {"plate": 0.18, "decal": 0.28}
NIGHT_LAMPS = {"headlamp": 1.7, "taillamp": 0.9}   # a driven car's lamp lenses, at least this bright
STAR_CELLS = 42.0           # Voronoi cells across the dome; with the share that is lit, about 2,400 stars above the horizon
STAR_PEAK = 1.6             # the brightest star, in scene light before the view's exposure   # the game's night glow on the plates and the liveries
MATS = {m["name"]: m for m in FACTS["materials"]}
ROAD_RGB = (args.road_albedo * 0.92, args.road_albedo, args.road_albedo * 1.18)   # the look sheet's wet asphalt, a touch blue
ROWS = FACTS["centreline"]["rows"]   # ds, x, y, tx, ty, halfWidth


def road_at(ds):
    """The centreline at ds metres along the road: point, unit heading, unit right, half width."""
    lo = ROWS[0][0]
    step = ROWS[1][0] - lo
    f = min(max((ds - lo) / step, 0.0), len(ROWS) - 1.0)
    i = min(int(f), len(ROWS) - 2)
    t = f - i
    a, b = ROWS[i], ROWS[i + 1]
    p = Vector((a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, ROAD_Z))
    h = Vector((a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t, 0.0)).normalized()
    return p, h, Vector((h.y, -h.x, 0.0)), a[5] + (b[5] - a[5]) * t


def on_road(ds, lat, z):
    """A point ds along the road, lat metres to the right of the centreline, z above the tarmac."""
    p, h, r, _ = road_at(ds)
    return p + r * lat + Vector((0.0, 0.0, z))


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path), import_pack_images=True, merge_vertices=False, import_shading="NORMALS")
    return [o for o in bpy.data.objects if o not in before]


def bounds(objs):
    mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    return mn, mx


# ---- Node helpers (the ones tools/blender/render_towers.py builds its shaders from) -------------
def plug(nt, value, socket):
    if isinstance(value, bpy.types.NodeSocket):
        nt.links.new(value, socket)
    elif isinstance(value, (int, float)):
        socket.default_value = value
    elif socket.type == "RGBA":
        socket.default_value = (*tuple(value)[:3], 1.0)
    else:
        socket.default_value = tuple(value)


def node(nt, kind, props=None, ins=None):
    n = nt.nodes.new(kind)
    for key, value in (props or {}).items():
        setattr(n, key, value)
    for key, value in (ins or {}).items():
        plug(nt, value, n.inputs[key])
    return n


def calc(nt, op, a, b=None, c=None):
    return node(nt, "ShaderNodeMath", {"operation": op}, {i: v for i, v in enumerate((a, b, c)) if v is not None}).outputs[0]


def vec(nt, op, a, b=None, scale=None):
    n = node(nt, "ShaderNodeVectorMath", {"operation": op}, {i: v for i, v in enumerate((a, b)) if v is not None})
    if scale is not None:
        plug(nt, scale, n.inputs["Scale"])
    return n.outputs["Value" if op in ("DOT_PRODUCT", "DISTANCE", "LENGTH") else "Vector"]


def principled(mat):
    return next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat and mat.node_tree else None


def unlink(nt, socket):
    for link in list(socket.links):
        nt.links.remove(link)


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# ---- The street ----------------------------------------------------------------------------------
street = import_glb(os.path.join(args.scene, "glb", "scene.glb"))
street_meshes = [o for o in street if o.type == "MESH"]
log(f"street: {len(street_meshes)} meshes, {sum(len(o.data.polygons) for o in street_meshes)} triangles, s {FACTS['s']}, lamps {len(FACTS['lamps']['heads'])}")


def users(prefix):
    return [o for o in street_meshes if o.name == prefix or o.name.startswith(prefix + "-") or o.name.startswith(prefix + ".")]


def mats_of(objs):
    seen = []
    for o in objs:
        for m in o.data.materials:
            if m and m not in seen:
                seen.append(m)
    return seen


def fact(mat):
    """The exporter's record for a Blender material (Blender may have suffixed a repeated name)."""
    return MATS.get(mat.name) or MATS.get(mat.name.rsplit(".", 1)[0]) or {}


# The game floats its road paint 1 to 3 cm over the tarmac so that its renderer never has to
# choose between the two surfaces. A ray tracer sees under it: at 4K every dash is a plank with
# a black gap along its near edge. Each marking is set down a hair above the surface it is
# painted on, in the game's own stacking order, and the studs stand on the road.
STREET_Z = max((max((o.matrix_world @ v.co).z for v in o.data.vertices) for o in users("streets")), default=ROAD_Z - 0.004)
for prefix, height in (
    ("road-line", ROAD_Z + 0.0015), ("road-dash", ROAD_Z + 0.0015), ("road-approach", ROAD_Z + 0.0015),
    ("road-stop", ROAD_Z + 0.002), ("road-arrow", ROAD_Z + 0.002), ("road-zebra", ROAD_Z + 0.002),
    ("road-legend", ROAD_Z + 0.0025), ("road-stud", ROAD_Z - 0.001),
    ("street-dash", STREET_Z + 0.0015), ("street-stop", STREET_Z + 0.0015),
):
    for o in users(prefix):
        o.location.z += height - min((o.matrix_world @ v.co).z for v in o.data.vertices)

# Emission. Strengths arrive as the game wrote them and the light scale is the game's, so they
# stand, with three exceptions. Lit surfaces are SEEN, not sampled as lights: several hundred
# emissive facades in the light tree would bury a 4-core render in noise for no light worth having.
LAMP_RGB = studio_def.SODIUM if args.lamps == "sodium" else tuple(FACTS["lamps"]["spec"]["light"])
LENS_RGB = tuple(FACTS["lamps"]["spec"]["lensColor"] or (0.738, 0.823, 1.0))
PAINT = ("road-line", "road-dash", "street-dash", "kerb-paint", "road-legend", "road-approach", "road-stop", "street-stop", "road-zebra", "road-arrow")
RETRO = ("road-stud", "guardrail-reflector")
for mat in bpy.data.materials:
    b = principled(mat)
    if not b:
        continue
    f = fact(mat)
    nt = mat.node_tree
    mat.cycles.emission_sampling = "NONE"
    role, name = f.get("role", ""), mat.name
    if role == "lamp-lens":
        # A head looked at directly is the frame's white: the core every lamp needs.
        b.inputs["Emission Strength"].default_value = args.lens_strength
        if args.lamps == "sodium":
            b.inputs["Emission Color"].default_value = (*studio_def.SODIUM, 1.0)
    elif role == "facade":
        b.inputs["Emission Strength"].default_value = f.get("emissiveStrength", 1.15) * args.window_gain
    elif role == "unlit":
        # The signals' lenses: unlit and coloured per instance in the game. The colour came out
        # as the vertex colour; a lit aspect glows, an unlit one is nearly black.
        col = next((n for n in nt.nodes if n.type == "VERTEX_COLOR"), None) or node(nt, "ShaderNodeVertexColor")
        unlink(nt, b.inputs["Base Color"])
        b.inputs["Base Color"].default_value = (0.01, 0.01, 0.012, 1.0)
        nt.links.new(col.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = 1.8      # brighter, the red aspect clips to peach
    elif name.startswith(PAINT):
        # Road paint glows in the game to stand in for retro-reflection under painted light.
        # Under real lamps and headlamps it is lit like anything else.
        b.inputs["Emission Strength"].default_value = 0.0
    elif name.startswith(RETRO):
        b.inputs["Emission Strength"].default_value = 0.25
    elif name == "sea" or name.startswith("sea"):
        b.inputs["Emission Strength"].default_value = 0.0
    elif role == "surface" and f.get("emissive") and not f.get("maps", {}).get("emissive") and max(abs(a - c) for a, c in zip(f["emissive"], LENS_RGB)) < 0.006:
        # A lamp head that is not a street lamp's (the lanterns and fixtures on a flyover): the
        # same lens colour, written at a lower strength. A lamp needs a white core wherever it hangs.
        b.inputs["Emission Strength"].default_value = args.lens_strength
    elif role == "surface" and f.get("maps", {}).get("emissive") and not f.get("doubleSided"):
        # A lit sign face with nothing behind it (a km marker, a speed roundel, a street-name
        # board). The game culls its back; Cycles shades both sides, and from behind the board
        # would show its lettering mirrored and glowing. From behind it is a dark, unlit plate.
        back = node(nt, "ShaderNodeNewGeometry").outputs["Backfacing"]
        nt.links.new(calc(nt, "MULTIPLY", calc(nt, "SUBTRACT", 1.0, back), b.inputs["Emission Strength"].default_value), b.inputs["Emission Strength"])
        if b.inputs["Base Color"].is_linked:
            face = b.inputs["Base Color"].links[0].from_socket
            nt.links.new(node(nt, "ShaderNodeMix", {"data_type": "RGBA"}, {0: back, 6: face, 7: (0.18, 0.19, 0.20, 1.0)}).outputs[2], b.inputs["Base Color"])

# The facades. The window grid is already in the UVs (the exporter laid it the shader's way).
# The wall between the windows is rebuilt here from what the shader used: with C the window
# map's colour times the building's tint t, K the opaque coverage (mask B x shadeMax), R the wall
# field (mask R), W0 the old slate wall:   C - t W0 K  +  R wall  +  (K - R) trim
FACADE = FACTS.get("facade")
for mat in bpy.data.materials:
    if fact(mat).get("role") != "facade" or not FACADE:
        continue
    nt, b = mat.node_tree, principled(mat)
    for n in nt.nodes:
        if n.type == "TEX_IMAGE":
            n.interpolation = "Closest"      # the game magnifies its window map with nearest: a pane keeps a hard edge
    base = b.inputs["Base Color"].links[0].from_socket if b.inputs["Base Color"].is_linked else None
    # The mask image is the one the importer wired toward its occlusion group and not to the
    # BSDF (through a Separate Color, and a strength mix when the occlusion strength is not 1).
    def reaches(start, kinds):
        seen, todo = set(), [start]
        while todo:
            n = todo.pop()
            if n in seen:
                continue
            seen.add(n)
            if n is not start and n.type in kinds:
                return True
            todo += [l.to_node for o in n.outputs for l in o.links]
        return False
    masks = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and reaches(n, {"GROUP"}) and not reaches(n, {"BSDF_PRINCIPLED"})), None)
    if base is None or masks is None:
        log(f"facade {mat.name}: could not find its colour or its masks; left as imported")
        continue
    sep = node(nt, "ShaderNodeSeparateColor", ins={0: masks.outputs["Color"]})
    K = calc(nt, "MULTIPLY", sep.outputs[2], FACADE["shadeMax"])
    R = sep.outputs[0]
    tint_node = next((n for n in nt.nodes if n.type == "VERTEX_COLOR"), None)
    tint = tint_node.outputs["Color"] if tint_node else None
    old = vec(nt, "SCALE", tint, scale=1.0) if tint else None
    old_wall = Vector(FACADE["oldWall"])
    gone = vec(nt, "SCALE", vec(nt, "MULTIPLY", tint, tuple(old_wall)) if tint else node(nt, "ShaderNodeCombineXYZ", ins={0: old_wall.x, 1: old_wall.y, 2: old_wall.z}).outputs[0], scale=K)
    kept = vec(nt, "MAXIMUM", vec(nt, "SUBTRACT", base, gone), (0.0, 0.0, 0.0))
    wall = node(nt, "ShaderNodeAttribute", {"attribute_name": "_WALL"}).outputs["Vector"]
    trim = node(nt, "ShaderNodeAttribute", {"attribute_name": "_TRIM"}).outputs["Vector"]
    # The game draws its walls at a tenth of their masonry's real albedo (masonry.ts
    # FACADE_ALBEDO_GAIN), because it lights them with a painted glow, not with lamps. Under
    # real lamps that is a wall no light can lift off black, so part of the tenth is given back.
    field = vec(nt, "SCALE", wall, scale=calc(nt, "MULTIPLY", R, args.wall_gain))
    frame = vec(nt, "SCALE", trim, scale=calc(nt, "MULTIPLY", calc(nt, "MAXIMUM", calc(nt, "SUBTRACT", K, R), 0.0), args.wall_gain))
    unlink(nt, b.inputs["Base Color"])
    nt.links.new(vec(nt, "ADD", vec(nt, "ADD", kept, field), frame), b.inputs["Base Color"])
    del old
    # An unlit pane mirrors a night sky in the game and reads dark blue-grey. Here a pane in
    # shade is true black, and a building in shade is a slab with holes. A floor under the glass
    # (where the map is not opaque), added to the lit panes' own light.
    if b.inputs["Emission Color"].is_linked:
        panes = b.inputs["Emission Color"].links[0].from_socket
        glass = calc(nt, "SUBTRACT", 1.0, calc(nt, "MINIMUM", K, 1.0))
        floor = vec(nt, "SCALE", node(nt, "ShaderNodeCombineXYZ", ins={0: 0.009, 1: 0.012, 2: 0.022}).outputs[0], scale=glass)
        nt.links.new(vec(nt, "ADD", panes, floor), b.inputs["Emission Color"])

# The bare ground beyond the rails is the game's near-black floor; it gets the walls' lift.
for mat in mats_of(users("ground")):
    b = principled(mat)
    if b and not b.inputs["Base Color"].is_linked:
        c = b.inputs["Base Color"].default_value
        b.inputs["Base Color"].default_value = (c[0] * args.wall_gain, c[1] * args.wall_gain, c[2] * args.wall_gain, 1.0)

# The lamp lenses must not shadow the light that hangs just under them.
for o in users("street-lamp-lens"):
    o.visible_shadow = False

# The road. Wet: one dark asphalt, glossy enough that each lamp draws a streak, with the gloss
# broken up in object space so the streak is not a mirror. The exported maps are mapped along
# the whole lap and, magnified in a low camera's foreground, read as long wavy streaks.
def standing_water(nt):
    """Where water stands on the road: the same patches for the tarmac and for the paint on it."""
    co = node(nt, "ShaderNodeNewGeometry").outputs["Position"]
    patch = node(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": co, "Scale": 0.55, "Detail": 4.0, "Roughness": 0.6, "Distortion": 0.6}).outputs["Fac"]
    wet = node(nt, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: patch, 1: 0.58, 2: 0.605, 3: 0.0, 4: 1.0}).outputs[0]
    return co, wet, calc(nt, "GREATER_THAN", wet, 0.5)


if args.road == "wet":
    # Paint under a puddle is under water: it mirrors like the water round it.
    for mat in bpy.data.materials:
        b = principled(mat)
        if b and mat.name.startswith(PAINT) and not b.inputs["Roughness"].is_linked:
            nt = mat.node_tree
            _, wet, water = standing_water(nt)
            nt.links.new(node(nt, "ShaderNodeMix", {"data_type": "FLOAT"}, {0: water, 2: b.inputs["Roughness"].default_value, 3: 0.07}).outputs[0], b.inputs["Roughness"])
            if not b.inputs["Base Color"].is_linked:
                dry = tuple(b.inputs["Base Color"].default_value)
                nt.links.new(node(nt, "ShaderNodeMix", {"data_type": "RGBA"}, {0: wet, 6: dry, 7: (dry[0] * 0.6, dry[1] * 0.6, dry[2] * 0.6, 1.0)}).outputs[2], b.inputs["Base Color"])
    for mat in mats_of(users("road") + users("streets")):
        b = principled(mat)
        if not b or mat.name.startswith(PAINT + RETRO + ("road-manhole", "manhole")):
            continue
        nt = mat.node_tree
        for key in ("Base Color", "Roughness", "Normal", "Metallic"):
            unlink(nt, b.inputs[key])
        co, wet, water = standing_water(nt)
        grain = node(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": co, "Scale": 60.0, "Detail": 2.0, "Roughness": 0.6}).outputs["Fac"]
        b.inputs["Metallic"].default_value = 0.0
        # Damp tarmac with standing water in its low patches. The water is darker and nearly a
        # mirror, so a lamp or a headlamp draws a streak in it; the tarmac between is matt, so
        # the road as a whole stays dark instead of turning into one pale sheen at a low angle.
        # A narrow edge: a wide one is a band of half-rough tarmac round every puddle, which
        # catches each lamp as a pale rim.
        nt.links.new(node(nt, "ShaderNodeMix", {"data_type": "RGBA"}, {0: wet, 6: (*ROAD_RGB, 1.0), 7: (*(c * 0.6 for c in ROAD_RGB), 1.0)}).outputs[2], b.inputs["Base Color"])
        # The surface is one or the other, never between: a band of half-rough tarmac round a
        # puddle catches every lamp and draws the puddle's outline in light. The colour may fade.
        nt.links.new(node(nt, "ShaderNodeMix", {"data_type": "FLOAT"}, {0: water, 2: 0.72, 3: 0.07}).outputs[0], b.inputs["Roughness"])
        nt.links.new(node(nt, "ShaderNodeMix", {"data_type": "FLOAT"}, {0: water, 2: args.road_gloss, 3: 0.5}).outputs[0], b.inputs["Specular IOR Level"])
        grain = calc(nt, "MULTIPLY", grain, calc(nt, "SUBTRACT", 1.0, water))   # water lies flat
        bump = node(nt, "ShaderNodeBump", ins={"Strength": 0.12, "Distance": 0.004, "Height": grain})
        nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])

# Between the tarmac's edge and the kerb the game leaves a 0.2 m open slot, and a high camera
# sees down it to the planes underneath (on the sea side, to glittering water in the gutter).
# One dark matt ribbon under the road, from the centreline, closes it.
bed_v, bed_f = [], []
for i, row in enumerate(ROWS):
    pt, hd, rt, half = road_at(row[0])
    for side in (-1.0, 1.0):
        q = pt + rt * side * (half + 1.1)
        bed_v.append((q.x, q.y, ROAD_Z - 0.005))
    if i:
        bed_f.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
bed_me = bpy.data.meshes.new("road-bed")
bed_me.from_pydata(bed_v, [], bed_f)
bed_mat = bpy.data.materials.new("road-bed")
bed_mat.use_nodes = True
bb_ = principled(bed_mat)
bb_.inputs["Base Color"].default_value = (ROAD_RGB[0] * 0.5, ROAD_RGB[1] * 0.5, ROAD_RGB[2] * 0.5, 1.0)
bb_.inputs["Roughness"].default_value = 0.9
bed_me.materials.append(bed_mat)
sc.collection.objects.link(bpy.data.objects.new("road-bed", bed_me))

# The sea: dark water that mirrors the lamps, not the game's flat glowing plane.
for mat in mats_of(users("sea")):
    b = principled(mat)
    if not b:
        continue
    nt = mat.node_tree
    for key in ("Base Color", "Roughness", "Normal", "Metallic", "Emission Color"):
        unlink(nt, b.inputs[key])
    b.inputs["Base Color"].default_value = (0.004, 0.010, 0.016, 1.0)
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Roughness"].default_value = 0.06
    b.inputs["Emission Strength"].default_value = 0.0
    co = node(nt, "ShaderNodeNewGeometry").outputs["Position"]
    waves = node(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": co, "Scale": 0.18, "Detail": 4.0, "Roughness": 0.6}).outputs["Fac"]
    nt.links.new(node(nt, "ShaderNodeBump", ins={"Strength": 0.35, "Distance": 0.25, "Height": waves}).outputs["Normal"], b.inputs["Normal"])

# ---- The cars ------------------------------------------------------------------------------------
# Nose toward the direction of travel, each in a middle lane, standing on the tarmac at their own
# place along the road: the heading comes from the centreline, so a bend is followed.
cars = []
for k, cid in enumerate(ids):
    objs = import_glb(os.path.join(args.glb_dir, f"{cid}.glb"))
    roots = [o for o in objs if o.parent is None]
    pivot = bpy.data.objects.new(f"car-{cid}", None)
    sc.collection.objects.link(pivot)
    for o in roots:
        o.parent = pivot
    ds = args.at + STAGGER[k]
    p, h, r, _ = road_at(ds)
    # The render convention puts the nose at -Y; half a turn, then the road's own heading.
    pivot.rotation_euler = (0.0, 0.0, math.pi + math.atan2(-h.x, h.y))
    bpy.context.view_layer.update()
    mn, mx = bounds(objs)
    meshes = [o for o in objs if o.type == "MESH"]
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    nose = max(q.dot(h) for q in corners)
    side_lo, side_hi = min(q.dot(r) for q in corners), max(q.dot(r) for q in corners)
    target = p + r * LANES[k]
    pivot.location = pivot.location + h * (target.dot(h) - nose) + r * (target.dot(r) - (side_lo + side_hi) / 2) + Vector((0.0, 0.0, ROAD_Z - mn.z))
    bpy.context.view_layer.update()
    mn, mx = bounds(objs)
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    cars.append({"id": cid, "objs": objs, "min": mn, "max": mx, "ds": ds, "nose": max(q.dot(h) for q in corners), "tail": min(q.dot(h) for q in corners), "h": h, "r": r,
                 "mid": Vector((sum(q.x for q in corners) / len(corners), sum(q.y for q in corners) / len(corners), 0.0))})
    # The car files on disk were exported in Kuwait's daytime, when the game switches the
    # number plates' and the decals' night glow off (strength 0). Back to their night values.
    restored = 0
    for mat in mats_of([o for o in objs if o.type == "MESH"]):
        b = principled(mat)
        floor = next((v for key, v in NIGHT_FLOOR.items() if mat.name == key or mat.name.startswith(key + ".")), None)
        if b and floor and b.inputs["Emission Strength"].default_value == 0.0 and b.inputs["Emission Color"].is_linked:
            b.inputs["Emission Strength"].default_value = floor
            restored += 1
    for mat in mats_of([o for o in objs if o.type == "MESH"]):
        b = principled(mat)
        if not b:
            continue
        # Black paint never under sRGB 25 (the car rules): below it the panels between the
        # highlights have no tone at all. The coat and its reflections are untouched.
        if mat.name.split(".")[0] == "paint" and not b.inputs["Base Color"].is_linked and max(b.inputs["Base Color"].default_value[:3]) < 0.0103:
            b.inputs["Base Color"].default_value = (0.0103, 0.0103, 0.0116, 1.0)
        # A whole-model car leaves the game's showroom with its lamps at their parked glow
        # (0.25 and 0.35); the engine turns them up when it drives. Lit, as the other cars' are.
        for key, least in NIGHT_LAMPS.items():
            if mat.name.split(".")[0].startswith(key) and b.inputs["Emission Strength"].default_value < least:
                b.inputs["Emission Strength"].default_value = least
        # The cars are racing forward: no reversing lamps.
        if mat.name.split(".")[0] == "reverse-lamp":
            b.inputs["Emission Strength"].default_value = 0.0
        # Both cars in one colour, in the same gloss: the coat is the car's own.
        if args.paint != "own" and mat.name.split(".")[0] == "paint":
            for link in list(b.inputs["Base Color"].links):
                mat.node_tree.links.remove(link)
            b.inputs["Base Color"].default_value = {"white": (0.80, 0.82, 0.85, 1.0), "black": (0.0103, 0.0103, 0.0116, 1.0)}[args.paint]
            b.inputs["Metallic"].default_value = 0.0 if args.paint == "white" else 0.2
            b.inputs["Roughness"].default_value = 0.28
            b.inputs["Coat Weight"].default_value = 1.0
            b.inputs["Coat Roughness"].default_value = 0.04
    log(f"car {cid}: lane {LANES[k]:+.2f}, nose {ds:+.1f} m along, {mx.z - mn.z:.2f} m tall, {mx.y - mn.y if abs(h.y) > abs(h.x) else mx.x - mn.x:.2f} m long, {restored} night glows restored")
# The pair's own frame: its middle on the road, the road's heading there.
MID_DS = args.at + sum(STAGGER[:len(cars)]) / max(1, len(cars)) - sum(c["nose"] - c["tail"] for c in cars) / max(1, len(cars)) / 2


def shot(ds, lat, z):
    """A point in the pair's frame: ds metres ahead of the cars' middle, lat to the right, z up."""
    return on_road(MID_DS + ds, lat, z)


# ---- Light ---------------------------------------------------------------------------------------
def aim(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size; d.color = color
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob); ob.location = loc
    aim(ob, target)
    return ob


# The street lamps: one spot per head, hung just clear of the lens and aimed at the point on the
# road the game says it lights. The cone is the game's own lantern (half-angle 1.13 rad; three's
# penumbra 0.5 is a spot blend of about 0.73). One datablock for all of them, so the light tree
# samples them cheaply. Only the lamps near the cars cast light; further heads are lit lenses.
lamp = bpy.data.lights.new("street-lamp", "SPOT")
lamp.energy = args.lamp_watts
lamp.color = LAMP_RGB
lamp.spot_size = 2.0 * FACTS["lamps"]["spec"]["coneRad"]
lamp.spot_blend = 0.73
lamp.shadow_soft_size = 0.10
centre = on_road(MID_DS, 0.0, 0.0)
lit = 0
for head in FACTS["lamps"]["heads"]:
    hp, pool = Vector(head["head"]), Vector(head["pool"])
    if (hp - centre).to_2d().length > args.lamp_reach:
        continue
    ob = bpy.data.objects.new("street-lamp", lamp)
    sc.collection.objects.link(ob)
    ob.location = hp + Vector((0.0, 0.0, -0.16))
    aim(ob, pool)
    ob.visible_glossy = False      # what the wet road and the paint mirror is the lit lens, not a bare point above it
    lit += 1
log(f"lamps: {lit} lit of {len(FACTS['lamps']['heads'])} heads, {args.lamp_watts:.0f} W, colour {tuple(round(c, 3) for c in LAMP_RGB)}")
# The cone of light under each lit head. The game paints one (a faint additive cone from the lens
# to the pool, 0.25 m wide at the top and 5.2 m at the road, fading in from 10 to 30 m from the
# camera and out from 90 to 180 m); without it a lamp is a white bar with no light of its own. Seen
# by the camera only: it lights nothing, casts nothing and is in no reflection, so it costs no noise.
if args.shafts > 0:
    import bmesh
    sm = bpy.data.materials.new("lamp-shaft")
    sm.use_nodes = True
    snt = sm.node_tree
    for n in list(snt.nodes):
        if n.type != "OUTPUT_MATERIAL":
            snt.nodes.remove(n)
    s_out = next(n for n in snt.nodes if n.type == "OUTPUT_MATERIAL")
    geo = node(snt, "ShaderNodeNewGeometry")
    through = calc(snt, "POWER", calc(snt, "ABSOLUTE", vec(snt, "DOT_PRODUCT", geo.outputs["Normal"], geo.outputs["Incoming"])), 1.5)   # thick through the middle, thin at the edge
    up_cone = node(snt, "ShaderNodeSeparateXYZ", ins={0: node(snt, "ShaderNodeTexCoord").outputs["Object"]}).outputs["Z"]            # 0 at the road, 1 at the head
    rise_ = calc(snt, "POWER", node(snt, "ShaderNodeMapRange", ins={0: up_cone, 1: 0.0, 2: 1.0, 3: 0.0, 4: 1.0}).outputs[0], 1.2)
    far = node(snt, "ShaderNodeCameraData").outputs["View Distance"]
    near_far = calc(snt, "MULTIPLY", node(snt, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: far, 1: 10.0, 2: 30.0, 3: 0.0, 4: 1.0}).outputs[0],
                    node(snt, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: far, 1: 90.0, 2: 180.0, 3: 1.0, 4: 0.0}).outputs[0])
    beam = node(snt, "ShaderNodeEmission", ins={"Color": (*LAMP_RGB, 1.0), "Strength": calc(snt, "MULTIPLY", calc(snt, "MULTIPLY", through, rise_), calc(snt, "MULTIPLY", near_far, args.shafts))})
    snt.links.new(node(snt, "ShaderNodeAddShader", ins={0: node(snt, "ShaderNodeBsdfTransparent").outputs["BSDF"], 1: beam.outputs["Emission"]}).outputs["Shader"], s_out.inputs["Surface"])
    sm.cycles.emission_sampling = "NONE"
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=40, radius1=5.2, radius2=0.25, depth=1.0)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0.0, 0.0, 0.5))      # the road end at z = 0, the head at z = 1
    cone = bpy.data.meshes.new("lamp-shaft")
    bm.to_mesh(cone); bm.free()
    cone.materials.append(sm)
    for poly in cone.polygons:
        poly.use_smooth = True
    for head in FACTS["lamps"]["heads"]:
        hp, pool = Vector(head["head"]), Vector(head["pool"])
        if (hp - centre).to_2d().length > args.lamp_reach:
            continue
        ob = bpy.data.objects.new("lamp-shaft", cone)
        sc.collection.objects.link(ob)
        ob.location = pool
        ob.rotation_euler = (hp - pool).to_track_quat("Z", "Y").to_euler()
        ob.scale = (1.0, 1.0, (hp - pool).length)
        for ray in ("visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter", "visible_shadow"):
            setattr(ob, ray, False)
# The lights the game hangs under its flyover decks.
for i, pl in enumerate(FACTS.get("pointLights", [])):
    d = bpy.data.lights.new(f"deck-{i}", "POINT")
    d.energy = 4.0 * math.pi * pl["intensity"] * 4.0
    d.color = pl["color"]; d.shadow_soft_size = 0.3
    ob = bpy.data.objects.new(f"deck-{i}", d); sc.collection.objects.link(ob); ob.location = Vector(pl["at"])
    ob.visible_glossy = False

# The moon: the game's key, from the game's direction. Its shadows keep 38% of it in the game
# (shadow.intensity 0.62), which is two suns on one direction, one of them casting nothing.
ENV = FACTS["env"]
moon_to = Vector(ENV["moon"]["toward"]).normalized()
for name, share, shadow in (("moon", 0.62, True), ("moon-fill", 0.38, False)):
    d = bpy.data.lights.new(name, "SUN")
    d.energy = ENV["moon"]["intensity"] * share
    d.color = ENV["moon"]["color"]; d.angle = math.radians(2.5); d.use_shadow = shadow
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob)
    ob.rotation_euler = (-moon_to).to_track_quat("-Z", "Y").to_euler()
    # Seen from a low camera that faces it, a sun lamp turns the whole damp road pale: the road
    # mirrors the sky the camera sees, and the moon's light only as light.
    ob.visible_glossy = False
if ENV.get("fill"):
    d = bpy.data.lights.new("fill", "SUN")
    d.energy = ENV["fill"]["intensity"]; d.color = ENV["fill"]["color"]; d.use_shadow = False
    # It stands in for the sky's light, so it is a wide source: as a point, its mirror image in
    # a puddle is a clipped white blob.
    d.angle = math.radians(12.0)
    ob = bpy.data.objects.new("fill", d); sc.collection.objects.link(ob)
    # Light, never a mirror image: in a puddle or along a wing it is a pale disc or a white bar
    # with nothing in the sky to match it.
    ob.visible_glossy = False
    ob.rotation_euler = (-Vector((-moon_to.x, -moon_to.y, 0.37)).normalized()).to_track_quat("-Z", "Y").to_euler()

# Headlamps on both cars (the game lights only the player's), and three softboxes so black paint
# has something to mirror: a key from ahead on the left, a rim from behind and a low kicker.
def lens_points(c, prefix, fallback_ds, fallback_z):
    """Where a car's lamps are: the middle of its lens meshes on each side, or a stock place."""
    pts = {-1: [], 1: []}
    for o in c["objs"]:
        if o.type == "MESH" and any(m and m.name.split(".")[0].startswith(prefix) for m in o.data.materials):
            for corner in o.bound_box:
                q = o.matrix_world @ Vector(corner)
                pts[1 if (q - c["mid"]).dot(c["r"]) >= 0 else -1].append(q)
    out = []
    for side in (-1, 1):
        if pts[side]:
            n = len(pts[side])
            out.append(Vector((sum(q.x for q in pts[side]) / n, sum(q.y for q in pts[side]) / n, sum(q.z for q in pts[side]) / n)))
        else:
            base = c["mid"] + c["h"] * fallback_ds + c["r"] * side * 0.62
            out.append(Vector((base.x, base.y, ROAD_Z + fallback_z)))
    return out


# The tail lamps' red belongs on the road behind a car, not on the car: a real lamp throws its
# light backward, and a point light hung behind the lens paints the car's own tail crimson. So
# the cars are shut out of those lights (a collection of excluded objects lights everything else).
not_cars = bpy.data.collections.new("tail-light-not-on-cars")
for c in cars:
    for o in c["objs"]:
        if o.type == "MESH":
            not_cars.objects.link(o)
for entry in not_cars.collection_objects:
    entry.light_linking.link_state = "EXCLUDE"

for c in cars:
    half_len = (c["nose"] - c["tail"]) / 2
    heads = lens_points(c, "headlamp", half_len - 0.1, 0.62)
    tails = lens_points(c, "taillamp", -half_len - 0.05, 0.72)
    for dx, head_at, tail_at in ((-0.62, heads[0], tails[0]), (0.62, heads[1], tails[1])):
        d = bpy.data.lights.new(f"head-{c['id']}", "SPOT")
        d.energy = args.headlamp_watts; d.spot_size = math.radians(60); d.spot_blend = 0.7; d.shadow_soft_size = 0.06
        d.color = (1.0, 0.95, 0.86)
        ob = bpy.data.objects.new(f"head-{c['id']}", d); sc.collection.objects.link(ob)
        ob.location = head_at + c["h"] * 0.12
        aim(ob, Vector((head_at.x, head_at.y, ROAD_Z)) + c["h"] * 26.0 + c["r"] * dx * 0.6)
        ob.visible_glossy = False  # the road mirrors the car's own lit lenses
        # And the red the tail lamps throw on the road behind.
        t = bpy.data.lights.new(f"tail-{c['id']}", "POINT")
        t.energy = 30.0; t.color = (1.0, 0.05, 0.03); t.shadow_soft_size = 0.08
        tb = bpy.data.objects.new(f"tail-{c['id']}", t); sc.collection.objects.link(tb)
        tb.location = tail_at - c["h"] * 0.45 - Vector((0.0, 0.0, 0.15))
        tb.light_linking.receiver_collection = not_cars
        tb.visible_glossy = False
if args.car_light > 0:
    # Large and soft: a small bright box mirrored in flat black paint is a blown white slab.
    area("Key", shot(9.0, -5.8, 5.5), shot(0.0, 0.0, 0.7), 1500 * args.car_light, 10.0, (1.0, 0.97, 0.92))
    # The rim hangs high: lower, a camera ahead of the cars sees its mirror image on a bonnet.
    area("Rim", shot(-10.0, 5.5, 12.0), shot(0.0, 0.0, 0.8), 1500 * args.car_light, 11.0, (0.8, 0.88, 1.0))
    # The kicker stays dim: from behind, a flank mirrors it at a grazing angle, and at three
    # times this power it burns a third of a car's side to white.
    area("Kick", shot(5.0, 6.0, 1.0), shot(0.0, 0.0, 0.6), 220 * args.car_light, 6.0, (1.0, 0.85, 0.65))
    # A black car is drawn by what it mirrors: a long strip over the roofs for the shoulder
    # lines, and a long low bar down each side of the road for the flanks.
    def strip(name, loc, target, energy, length, width, color):
        ob = area(name, loc, target, energy, length, color)
        ob.data.shape = "RECTANGLE"; ob.data.size_y = width
        return ob
    lane_dir = cars[0]["h"]
    # Dim: what the paint and the glass mirror is the light's own brightness, about 10 W/m2
    # here for the one overhead and 14 for the two beside the road. Brighter, the strip is a blown
    # white bar along a black roof and a slab on a windscreen, and a side bar is a burnt patch on a fender.
    for name, lat, z, watts in (("Strip", 0.0, 4.2, 180.0), ("FlankL", -6.4, 1.3, 170.0), ("FlankR", 6.4, 1.3, 170.0)):
        ob = strip(name, shot(-0.5, lat, z), shot(-0.5, 0.0, 0.6), watts * args.car_light, 11.0, 1.6 if name == "Strip" else 1.1, (0.86, 0.91, 1.0))
        # Long axis along the road: turn the rectangle about its own aim until its X follows the lane.
        fwd = (shot(-0.5, 0.0, 0.6) - ob.location).normalized()
        x_axis = (lane_dir - fwd * lane_dir.dot(fwd)).normalized()
        y_axis = fwd.cross(x_axis) * -1.0
        ob.rotation_euler = Matrix((x_axis, y_axis, -fwd)).transposed().to_euler()
    # They light the cars and nothing else (a studio would flag them off the street): on a wet
    # road their mirror images are pale slabs across the whole foreground.
    # Not everything on a car: every box is kept off the glass, and the big boxes off the
    # plates, where their mirror images are flat slabs.
    def made_of(o, names):
        return any(m and m.name.split(".")[0].startswith(names) for m in o.data.materials)
    bodies = bpy.data.collections.new("softbox-receivers")       # the three strips
    paintwork = bpy.data.collections.new("softbox-paintwork")    # the key, the rim and the kicker
    black_bodies = bpy.data.collections.new("softbox-black")     # more for a black car to mirror
    any_black = False
    for c in cars:
        paint = next((principled(m) for m in mats_of([o for o in c["objs"] if o.type == "MESH"]) if m.name.split(".")[0] == "paint"), None)
        black = bool(paint) and not paint.inputs["Base Color"].is_linked and max(paint.inputs["Base Color"].default_value[:3]) < 0.02
        for o in c["objs"]:
            # Glass mirrors the street and nothing else: a softbox in a windscreen is a pale sheet.
            if o.type != "MESH" or made_of(o, ("glass", "Screens")):
                continue
            # Tyres take the three big boxes and none of the strips. Outside every box the Black
            # Demon's exposed nose tyre is a true-black slab on a black car; under the strips as
            # well it is the lightest shape on it.
            if made_of(o, ("tire", "tyre")):
                paintwork.objects.link(o)
                continue
            bodies.objects.link(o)
            if not made_of(o, ("plate",)):
                paintwork.objects.link(o)
            if black:
                black_bodies.objects.link(o)
                any_black = True
    names = ["Key", "Rim", "Kick", "Strip", "FlankL", "FlankR"]
    if any_black:
        # A black car is drawn by its reflections (the car rules), and under the same boxes as a
        # coloured one it is a hole with lamps: its own long bars down each side and one overhead,
        # as the car studio gives the Black Demon a stronger rim.
        for name, lat, z, watts, width in (("BlackL", -6.8, 1.7, 900.0, 1.4), ("BlackR", 6.8, 1.7, 900.0, 1.4), ("BlackTop", 0.0, 4.8, 520.0, 1.2)):
            ob = strip(name, shot(-0.5, lat, z), shot(-0.5, 0.0, 0.6), watts * args.car_light, 11.0, width, (0.86, 0.91, 1.0))
            fwd = (shot(-0.5, 0.0, 0.6) - ob.location).normalized()
            x_axis = (lane_dir - fwd * lane_dir.dot(fwd)).normalized()
            ob.rotation_euler = Matrix((x_axis, fwd.cross(x_axis) * -1.0, -fwd)).transposed().to_euler()
            names.append(name)
    for name in names:
        bpy.data.objects[name].visible_camera = False
        bpy.data.objects[name].light_linking.receiver_collection = black_bodies if name.startswith("Black") else paintwork if name in ("Key", "Rim", "Kick") else bodies

# ---- The sky -------------------------------------------------------------------------------------
# The game's night dome, from its own numbers: the horizon colour rising to the zenith colour, and
# a warm glow hugging the skyline (the city's light). h is the game's: height on its 1900 m dome
# over 600 m. The sky lights the street as well, which stands in for the game's hemisphere light.
world = bpy.data.worlds.new("Night")
sc.world = world
world.use_nodes = True
wn = world.node_tree
sky = ENV["sky"]
up = node(wn, "ShaderNodeSeparateXYZ", ins={0: vec(wn, "NORMALIZE", node(wn, "ShaderNodeNewGeometry").outputs["Incoming"])}).outputs["Z"]
h = calc(wn, "MULTIPLY", calc(wn, "MAXIMUM", calc(wn, "MULTIPLY", up, -1.0), 0.0), 1900.0 / 600.0)
rise = node(wn, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: h, 1: 0.0, 2: 0.6, 3: 0.0, 4: 1.0}).outputs[0]
grad = node(wn, "ShaderNodeMix", {"data_type": "RGBA"}, {0: rise, 6: (*sky["uHorizon"], 1.0), 7: (*sky["uTop"], 1.0)}).outputs[2]
glow = node(wn, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: h, 1: 0.0, 2: sky["uGlowHeight"], 3: 1.0, 4: 0.0}).outputs[0]
lit_sky = vec(wn, "ADD", grad, vec(wn, "SCALE", (*sky["uGlow"],), scale=glow))
# The stars. The game draws about 2,400 of them over its dome; a sky without them is a flat sheet
# over a quarter of the frame. For the camera only (they light nothing), none in the lowest two
# degrees and full strength from nine degrees up, as the game fades them into its horizon.
if args.stars > 0:
    look = vec(wn, "SCALE", vec(wn, "NORMALIZE", node(wn, "ShaderNodeNewGeometry").outputs["Incoming"]), scale=-1.0)
    cells = node(wn, "ShaderNodeTexVoronoi", {"voronoi_dimensions": "3D", "feature": "F1"}, {"Vector": look, "Scale": STAR_CELLS, "Randomness": 1.0})
    # The cell's own point, pushed out to the dome: the star's direction.
    star_dir = vec(wn, "NORMALIZE", cells.outputs["Position"])
    apart = vec(wn, "DISTANCE", star_dir, look)
    rnd = node(wn, "ShaderNodeSeparateColor", ins={0: cells.outputs["Color"]})
    size = calc(wn, "MULTIPLY_ADD", rnd.outputs[1], 0.00030, 0.00030)                 # 0.0003 to 0.0006 rad: 2 to 5 px across at 4K
    disc = node(wn, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: apart, 1: calc(wn, "MULTIPLY", size, 0.5), 2: size, 3: 1.0, 4: 0.0}).outputs[0]
    some = calc(wn, "GREATER_THAN", rnd.outputs[0], 0.45)
    power = calc(wn, "MULTIPLY_ADD", rnd.outputs[2], 0.58, 0.42)                       # the game's 0.42 to 1.0 of the peak
    clear = node(wn, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: calc(wn, "MULTIPLY", up, -1.0), 1: 0.035, 2: 0.156, 3: 0.0, 4: 1.0}).outputs[0]
    cam_only = node(wn, "ShaderNodeLightPath").outputs["Is Camera Ray"]
    star = calc(wn, "MULTIPLY", calc(wn, "MULTIPLY", calc(wn, "MULTIPLY", disc, some), calc(wn, "MULTIPLY", power, clear)), calc(wn, "MULTIPLY", cam_only, STAR_PEAK * args.stars))
    lit_sky = vec(wn, "ADD", lit_sky, vec(wn, "SCALE", (0.92, 0.96, 1.0), scale=star))
bg = next(n for n in wn.nodes if n.type == "BACKGROUND")
wn.links.new(lit_sky, bg.inputs["Color"])
# The camera sees the game's sky. As a LIGHT it is turned up: in the game most of the night's
# ambient comes from a baked reflection image of the lit city that no file can carry, and without
# it everything a lamp does not reach sinks to true black.
# Only as a DIFFUSE light: the paint and the wet road go on mirroring the sky the camera sees.
soft = node(wn, "ShaderNodeLightPath").outputs["Is Diffuse Ray"]
wn.links.new(node(wn, "ShaderNodeMix", {"data_type": "FLOAT"}, {0: soft, 2: 1.0, 3: args.ambient}).outputs[0], bg.inputs["Strength"])

# ---- The air -------------------------------------------------------------------------------------
# The game's fog, exp(-(density x distance)^2), fading every surface toward its near-black night
# colour for camera rays only: no volume, no noise, no change to the light. The game keeps its
# light sources out of the fog (a far lamp head stays at full strength); so does this.
fog = ENV.get("fog") or {}
if args.haze > 0 and fog.get("density"):
    k = fog["density"] * args.haze
    for mat in list(bpy.data.materials):
        nt = mat.node_tree
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None) if nt else None
        if out is None or not out.inputs["Surface"].is_linked:
            continue
        f = fact(mat)
        if f.get("role") in ("lamp-lens", "unlit") or (f.get("emissiveStrength", 0) or 0) > 2.0 or mat.name.startswith("lamp-shaft"):
            continue
        surface = out.inputs["Surface"].links[0].from_socket
        dist = calc(nt, "MULTIPLY", node(nt, "ShaderNodeCameraData").outputs["View Distance"], k)
        gone = calc(nt, "SUBTRACT", 1.0, calc(nt, "EXPONENT", calc(nt, "MULTIPLY", calc(nt, "MULTIPLY", dist, dist), -1.0)))
        amount = calc(nt, "MULTIPLY", gone, node(nt, "ShaderNodeLightPath").outputs["Is Camera Ray"])
        air = node(nt, "ShaderNodeEmission", ins={"Color": (*fog["color"], 1.0), "Strength": 1.0})
        veil = node(nt, "ShaderNodeMixShader", ins={0: amount, 1: surface, 2: air.outputs["Emission"]}).outputs["Shader"]
        # A cut-out (the palm fronds) keeps its holes: the veil lies on the leaf, not across the gaps.
        b = principled(mat)
        if b and b.inputs["Alpha"].is_linked:
            alpha = b.inputs["Alpha"].links[0].from_socket
            veil = node(nt, "ShaderNodeMixShader", ins={0: alpha, 1: node(nt, "ShaderNodeBsdfTransparent").outputs["BSDF"], 2: veil}).outputs["Shader"]
        nt.links.new(veil, out.inputs["Surface"])

# ---- The render ----------------------------------------------------------------------------------
sc.render.engine = "CYCLES"
cy = sc.cycles
cy.device = "CPU"
cy.samples = args.samples
cy.use_denoising = True
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.03 if args.preview else 0.01
cy.max_bounces = 6; cy.diffuse_bounces = 3; cy.glossy_bounces = 4; cy.transmission_bounces = 6
cy.transparent_max_bounces = 24      # the palm fronds are alpha-cut cards, many deep
cy.sample_clamp_indirect = 8.0       # small bright lamps on glossy paint and a wet road make fireflies
cy.use_light_tree = True
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "None"
sc.view_settings.exposure = args.exposure

# Lens bloom, compositor only (after the denoiser, so it costs seconds and adds no noise): the
# halo a real lens puts round a lamp head. Sized as a fraction of the frame, so the preview and
# the 4K still bloom alike. The corners fall off a little and there is fine grain.
if args.bloom > 0:
    post = bpy.data.node_groups.new("GameLens", "CompositorNodeTree")
    rl = post.nodes.new("CompositorNodeRLayers")
    glare = post.nodes.new("CompositorNodeGlare")
    glare.inputs["Type"].default_value = "Bloom"
    glare.inputs["Quality"].default_value = "High"
    bloom_at = 2.4 * 2.0 ** -sc.view_settings.exposure
    glare.inputs["Threshold"].default_value = bloom_at
    glare.inputs["Smoothness"].default_value = 0.5
    glare.inputs["Clamp"].default_value = True
    glare.inputs["Maximum"].default_value = 20.0 * bloom_at
    glare.inputs["Strength"].default_value = args.bloom
    glare.inputs["Saturation"].default_value = 1.0
    glare.inputs["Size"].default_value = 0.28
    post_out = post.nodes.new("NodeGroupOutput")
    post.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    post.links.new(rl.outputs["Image"], glare.inputs["Image"])
    where = post.nodes.new("CompositorNodeImageCoordinates")
    post.links.new(rl.outputs["Image"], where.inputs["Image"])
    off_axis = vec(post, "LENGTH", vec(post, "SUBTRACT", where.outputs["Normalized"], (0.5, 0.5, 0.0)))
    vignette = node(post, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: off_axis, 1: 0.30, 2: 0.74, 3: 1.0, 4: 0.86}).outputs[0]
    speck = node(post, "ShaderNodeTexWhiteNoise", {"noise_dimensions": "2D"}, {"Vector": where.outputs["Pixel"]}).outputs["Value"]
    grain = calc(post, "MULTIPLY_ADD", speck, 0.03, 0.985)
    lens = node(post, "ShaderNodeMix", {"data_type": "RGBA", "blend_type": "MULTIPLY"}, {0: 1.0})
    post.links.new(glare.outputs["Image"], lens.inputs[6])
    post.links.new(calc(post, "MULTIPLY", vignette, grain), lens.inputs[7])
    post.links.new(lens.outputs[2], post_out.inputs["Image"])
    sc.compositing_node_group = post
    sc.render.use_compositing = True
    sc.render.compositor_device = "CPU"   # the default is GPU, which aborts a headless render (no libEGL)

# ---- The cameras ---------------------------------------------------------------------------------
# In the pair's frame: metres ahead of the cars' middle, metres to the right, metres up. Every
# ground camera stands on the tarmac: a guardrail runs down both edges 7.6 m from the centreline
# with its top at 0.78 m, so a low camera stays within 6.2 m of the centreline (the rule
# tools/shots/ik4k.mjs keeps), and a wider one stands above the rail.
VIEWS = {
    # name: (camera, aim, lens in mm)
    # From ahead, low, looking back at the two noses with the street behind them.
    "front": ((11.5, 1.9, 0.75), (0.0, 0.1, 1.80), 35.0),
    # The angle of the game's own still (press/ik/4k/brake.jpg): behind and to one side, looking down the street.
    "rear": ((-10.0, 3.4, 1.35), (4.0, -0.75, 0.75), 33.0),
    # A front three-quarter from the left edge of the road, looking across the cars toward the right.
    "side": ((12.0, -5.0, 1.7), (0.0, 0.4, 0.72), 46.0),
    # The street: from behind and above, the cars small in a wide frame.
    "wide": ((-17.0, -4.2, 3.4), (30.0, 1.2, 2.2), 24.0),
    # The same, looking back the way the cars came.
    "wide-back": ((19.0, 3.5, 3.6), (-30.0, -2.0, 6.0), 24.0),
    # The pair filling the frame, a long lens from ahead on the left.
    "hero": ((17.0, -5.6, 1.3), (0.0, 0.3, 0.70), 70.0),
}
def view_regions(cam):
    """Where each car, and its paint, glass, tyres, lamps and plate, fall in the frame: boxes as
    fractions of the frame (x0, x1, y0, y1, y down), from the corners of each mesh's bounds. For
    measuring a finished picture in the right places (the levels under a car, on a tyre, on a bonnet)."""
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()

    def box_of(objs):
        xs, ys = [], []
        for o in objs:
            for corner in o.bound_box:
                v = world_to_camera_view(sc, cam, o.matrix_world @ Vector(corner))
                if v.z > 0.0:
                    xs.append(v.x); ys.append(1.0 - v.y)
        return [round(min(xs), 4), round(max(xs), 4), round(min(ys), 4), round(max(ys), 4)] if xs else None

    out = {}
    for c in cars:
        meshes = [o for o in c["objs"] if o.type == "MESH"]

        def made(names):
            return [o for o in meshes if any(m and m.name.split(".")[0].startswith(names) for m in o.data.materials)]
        ground = [world_to_camera_view(sc, cam, Vector((q.x, q.y, ROAD_Z))) for q in (c["mid"] + c["h"] * a + c["r"] * b for a in (-2.6, 2.6) for b in (-1.1, 1.1))]
        out[c["id"]] = {
            "car": box_of(meshes), "paint": box_of(made(("paint",))), "glass": box_of(made(("glass", "Screens"))),
            "tyres": [box_of([o]) for o in made(("tire", "tyre"))], "plate": box_of(made(("plate",))),
            "headlamps": box_of(made(("headlamp",))), "taillamps": box_of(made(("taillamp",))),
            # The tarmac the car stands on, as a box round its four corners.
            "footprint": [round(min(v.x for v in ground), 4), round(max(v.x for v in ground), 4), round(min(1 - v.y for v in ground), 4), round(max(1 - v.y for v in ground), 4)],
        }
    return out


os.makedirs(args.out, exist_ok=True)
log(f"{args.width}x{args.height} at {args.samples} samples, ACES 1.3 {args.exposure:+.2f} EV, set up in {time.time() - T0:.0f} s")
for name in [v for v in args.views.split(",") if v]:
    (c_ds, c_lat, c_z), (a_ds, a_lat, a_z), lens_mm = VIEWS[name]
    if args.cam:
        c_ds, c_lat, c_z = (float(v) for v in args.cam.split(","))
    if args.aim:
        a_ds, a_lat, a_z = (float(v) for v in args.aim.split(","))
    if args.lens:
        lens_mm = args.lens
    _, _, _, half = road_at(MID_DS + c_ds)
    if c_z < 1.0 and abs(c_lat) > half - 0.8:
        log(f"view {name}: the camera is {abs(c_lat):.1f} m off the centreline, past the tarmac's {half - 0.8:.1f} m")
    if "Cam" in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects["Cam"])
    cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = lens_mm; cam_d.sensor_width = 36
    cam_d.clip_start, cam_d.clip_end = 0.1, 6000.0      # the default far clip is 1 km: the skyline runs past it
    cam = bpy.data.objects.new("Cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = shot(c_ds, c_lat, c_z)
    aim(cam, shot(a_ds, a_lat, a_z))
    # Seen from behind, the key light's mirror image lies along the wing as a white bar (4,355
    # burnt pixels in a 4K crop, 32 without it). From there it lights the cars and is not mirrored.
    if "Key" in bpy.data.objects:
        bpy.data.objects["Key"].visible_glossy = name not in ("rear", "wide")
    path = os.path.abspath(os.path.join(args.out, f"game-{name}{('-' + args.name) if args.name else ''}.png"))
    try:  # an aid to measuring; it must never cost a render
        with open(path[:-4] + ".regions.json", "w") as fh:
            json.dump({"view": name, "camera": [c_ds, c_lat, c_z], "aim": [a_ds, a_lat, a_z], "lens": lens_mm, "at": args.at, "cars": view_regions(cam)}, fh, indent=1)
    except Exception as err:  # noqa: BLE001
        log(f"{name}: regions file not written ({err})")
    if args.regions_only:
        continue
    sc.render.filepath = path
    t1 = time.time()
    bpy.ops.render.render(write_still=True)
    log(f"{name}: rendered in {time.time() - t1:.0f} s -> {path}")
log(f"done in {time.time() - T0:.0f} s")
