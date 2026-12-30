"""Two cars racing side by side on the game's road, rendered in Blender.

    node tools/shots/export-road.mjs --s 2275          # a straight stretch
    node tools/shots/export-cars.mjs                   # the cars as the game builds them
    python3 tools/blender/render_race.py [--cars black-demon,zeta-300-gtr]
        [--views front,rear,side] [--out press/renders/race] [--preview]

The cars come from press/renders/glb/<id>.glb, the road from
press/renders/road/glb/road.glb (one carriageway, four 3.5 m lanes, the road
running along +Y). The cars take the two middle lanes, nose to nose with the
second a little ahead, sodium street lamps down both sides, and a headlight
beam from each nose lighting the tarmac in front.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import studio as studio_def  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--cars", default="black-demon,zeta-300-gtr")
ap.add_argument("--views", default="front,rear,side")
ap.add_argument("--road", default="press/renders/road/glb/road.glb")
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--out", default="press/renders/race")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--road-texture", choices=("flat", "textured"), default="flat",
                help="flat: wet asphalt, one colour and no normal map (no stretched streaks, the default); "
                     "textured: the road model's own colour, roughness and bump maps")
ap.add_argument("--pitch", type=float, default=0.0, help="body pitch in degrees, positive = nose down (the first car)")
ap.add_argument("--roll", type=float, default=0.0, help="body roll in degrees (the first car); positive leans to the car's right")
ap.add_argument("--yaw", type=float, default=0.0, help="body yaw in degrees off the road's axis, a drift angle (the first car)")
ap.add_argument("--zoom", type=float, default=1.0, help="multiplies every view's focal length: a single car fills the frame at about 1.6")
ap.add_argument("--name", default="", help="suffix for the output files, e.g. brake")
ap.add_argument("--exposure", type=float, default=0.6)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 640, 360, 24
ids = [c for c in args.cars.split(",") if c][:2]
LANES = (-1.75, 1.75)        # the two middle lanes, in metres from the road's centreline
STAGGER = (0.0, 0.9)         # the second car's nose is this far ahead


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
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


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# The road.
road = import_glb(args.road)
rmn, rmx = bounds(road)
road_z = max(o.matrix_world.translation.z for o in road) if False else rmx.z
for o in road:
    if o.type == "MESH":
        for m in o.data.materials:
            node = m.node_tree.nodes.get("Principled BSDF") if m and m.node_tree else None
            if node is not None and (o.name == "road"):
                # The road's bump map is stretched along the whole length of the road, so in the
                # foreground it draws long wavy streaks. Keep a little grain, not the stretch.
                if args.road_texture == "textured":
                    node.inputs["Roughness"].default_value = min(node.inputs["Roughness"].default_value, 0.5)
                    continue
                # Wet asphalt, as the Night Racer look sheet has it: a flat colour (#1A1D24) and a
                # flat normal, so nothing is stretched along the road. Lines and studs keep their own
                # materials; only the carriageway changes. The road is a dark, slightly glossy surface,
                # with the reflections of the lamps kept low so the colour stays dark.
                for link in list(m.node_tree.links):
                    if link.to_node is node and link.to_socket.name in ("Base Color", "Normal", "Roughness"):
                        m.node_tree.links.remove(link)
                node.inputs["Base Color"].default_value = (0.0103, 0.0116, 0.0137, 1.0)  # #1A1D24 in linear
                node.inputs["Roughness"].default_value = 0.6
                node.inputs["Specular IOR Level"].default_value = 0.2
                for nm in m.node_tree.nodes:
                    if nm.type == "NORMAL_MAP":
                        nm.inputs["Strength"].default_value = 0.0

# The cars: nose toward +Y (the render convention puts the nose at -Y), on their lanes.
cars = []
for k, cid in enumerate(ids):
    objs = import_glb(os.path.join(args.glb_dir, f"{cid}.glb"))
    roots = [o for o in objs if o.parent is None]
    pivot = bpy.data.objects.new(f"car-{cid}", None)
    sc.collection.objects.link(pivot)
    for o in roots:
        o.parent = pivot
    bpy.context.view_layer.update()
    pivot.rotation_euler = (0, 0, math.pi + (math.radians(args.yaw) if k == 0 else 0.0))
    bpy.context.view_layer.update()
    WHEEL_MATS = {"tire", "rim-dark", "rim-bronze", "caliper-race"}
    meshes = [o for o in objs if o.type == "MESH"]
    wheel_meshes = [o for o in meshes if any(m and m.name in WHEEL_MATS for m in o.data.materials)]
    if k == 0 and (args.pitch or args.roll):
        # Pitch and roll move the BODY on its springs; the wheels stay planted on the
        # road, as they do on a real car (the suspension takes up the difference), so the
        # car does not lift off. The body turns about the middle of the axles.
        wset = set(wheel_meshes)
        wmn, wmx = bounds(wheel_meshes)
        centre = Vector(((wmn.x + wmx.x) / 2, (wmn.y + wmx.y) / 2, (wmn.z + wmx.z) / 2))
        body = bpy.data.objects.new(f"body-{cid}", None)
        sc.collection.objects.link(body)
        body.parent = pivot
        body.location = pivot.matrix_world.inverted() @ centre
        bpy.context.view_layer.update()
        for o in meshes:
            if o in wset:
                continue
            keep = o.matrix_world.copy()
            o.parent = body
            o.matrix_world = keep
        bpy.context.view_layer.update()
        body.rotation_euler = (math.radians(args.pitch), math.radians(args.roll), 0)
        bpy.context.view_layer.update()
    mn, mx = bounds(objs)
    wmn = bounds(wheel_meshes)[0] if (k == 0 and (args.pitch or args.roll) and wheel_meshes) else mn
    cx = (mn.x + mx.x) / 2
    cy_nose = mx.y  # after the half turn the nose is the +Y end
    pivot.location = Vector((LANES[k] - cx, -cy_nose + STAGGER[k], road_z - wmn.z + 0.0))
    bpy.context.view_layer.update()
    mn, mx = bounds(objs)
    cars.append({"id": cid, "min": mn, "max": mx, "objs": objs})

# Night sky: dark, a hint of the horizon.
w = bpy.data.worlds.new("Night"); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.012, 0.016, 0.030, 1.0); bg.inputs["Strength"].default_value = 1.0


def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size; d.color = color
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob); ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def spot(name, loc, target, energy, angle_deg, color):
    d = bpy.data.lights.new(name, "SPOT"); d.energy = energy; d.spot_size = math.radians(angle_deg); d.spot_blend = 0.6
    d.shadow_soft_size = 0.08; d.color = color
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob); ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


# Sodium street lamps down both sides, every 30 m.
y0, y1 = rmn.y, rmx.y
for k in range(int((y1 - y0) // 30) + 1):
    y = y0 + 12 + k * 30
    for side in (-1, 1):
        area(f"Lamp{k}{side}", Vector((side * 9.0, y, 9.5)), Vector((side * 2.5, y, 0.0)), 5200, 1.6, studio_def.SODIUM)
# Headlight beams on the tarmac ahead of each car, and a cool fill from above.
for c in cars:
    cx = (c["min"].x + c["max"].x) / 2
    nose = c["max"].y
    for dx in (-0.62, 0.62):
        spot(f"Head{c['id']}{dx}", Vector((cx + dx, nose - 0.1, 0.62)), Vector((cx + dx * 1.6, nose + 30.0, 0.0)), 700, 30, (1.0, 0.95, 0.86))
mid_y = sum((c["min"].y + c["max"].y) / 2 for c in cars) / len(cars)
area("Fill", Vector((0, mid_y, 30.0)), Vector((0, mid_y, 0)), 900, 40, (0.55, 0.65, 1.0))
# Softboxes on the cars, so black paint has something to reflect: a key from the
# front left, a rim from behind and a low kicker from the right.
area("Key", Vector((-9.0, mid_y + 9.0, 5.5)), Vector((0, mid_y, 0.7)), 5500, 6.0, (1.0, 0.97, 0.92))
area("Rim", Vector((6.0, mid_y - 10.0, 4.5)), Vector((0, mid_y, 0.8)), 4200, 4.0, (0.8, 0.88, 1.0))
area("Kick", Vector((10.0, mid_y + 5.0, 1.0)), Vector((0, mid_y, 0.6)), 2200, 3.0, (1.0, 0.85, 0.65))

sc.render.engine = "CYCLES"
cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True
cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.01
cy.max_bounces = 8; cy.glossy_bounces = 5; cy.transmission_bounces = 6
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "None"
sc.view_settings.exposure = args.exposure
os.makedirs(args.out, exist_ok=True)

VIEWS = {
    # name: (camera position, aim, lens)
    "front": (Vector((0.0, mid_y + 10.5, 0.55)), Vector((0.0, mid_y, 0.75)), 32.0),
    "rear": (Vector((0.4, mid_y - 10.0, 1.1)), Vector((0.0, mid_y + 0.5, 0.7)), 32.0),
    # A front three-quarter from the right, so both cars show.
    "side": (Vector((7.5, mid_y + 9.5, 1.15)), Vector((0.0, mid_y, 0.7)), 35.0),
    # A flat profile from the right, so a pitch or a roll reads against the road.
    "profile": (Vector((12.0, mid_y, 0.8)), Vector((0.0, mid_y, 0.7)), 55.0),
    # The main menu's picture: a low three-quarter from behind and to the left, with the
    # city on the right, as the title art has it.
    "menu": (Vector((-6.5, mid_y - 13.0, 2.1)), Vector((0.6, mid_y + 3.0, 0.7)), 40.0),
}
if "menu" in [v for v in args.views.split(",") if v]:
    # The city behind the cars: towers on the right, dark walls with lit windows. Each tower
    # has its own material, and its window grid is sized in metres from its own dimensions:
    # the object's coordinates run -0.5..0.5, so the mapping scales them to 3 m windows.
    rng = __import__("random").Random(7)
    for i in range(26):
        x = 95.0 + rng.uniform(0.0, 80.0)
        y = mid_y + 40.0 + i * 16.0 + rng.uniform(-3.0, 3.0)
        h = rng.uniform(22.0, 70.0) if rng.random() < 0.55 else rng.uniform(10.0, 26.0)
        w = rng.uniform(10.0, 22.0)
        d = rng.uniform(10.0, 18.0)
        cols, rows = w / 3.0, h / 3.5
        m = bpy.data.materials.new(f"menu-city-{i}")
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (0.02, 0.02, 0.025, 1)
        bsdf.inputs["Roughness"].default_value = 0.8
        co = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (cols, cols, rows)
        nt.links.new(co.outputs["Object"], mp.inputs["Vector"])
        win = nt.nodes.new("ShaderNodeTexChecker")
        win.inputs["Scale"].default_value = 1.0
        win.inputs["Color1"].default_value = (0.0, 0.0, 0.0, 1)
        win.inputs["Color2"].default_value = (1.0, 0.62, 0.28, 1)
        nt.links.new(mp.outputs["Vector"], win.inputs["Vector"])
        lit = nt.nodes.new("ShaderNodeTexNoise")
        lit.inputs["Scale"].default_value = max(1.0, cols * 0.6)
        nt.links.new(mp.outputs["Vector"], lit.inputs["Vector"])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.6
        ramp.color_ramp.elements[1].position = 0.72
        nt.links.new(lit.outputs["Fac"], ramp.inputs["Fac"])
        emit = nt.nodes.new("ShaderNodeEmission")
        emit.inputs["Strength"].default_value = 2.5
        nt.links.new(win.outputs["Color"], emit.inputs["Color"])
        nt.links.new(ramp.outputs["Color"], emit.inputs["Strength"])
        add = nt.nodes.new("ShaderNodeAddShader")
        nt.links.new(bsdf.outputs["BSDF"], add.inputs[0])
        nt.links.new(emit.outputs["Emission"], add.inputs[1])
        nt.links.new(add.outputs["Shader"], nt.nodes["Material Output"].inputs["Surface"])
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, h / 2))
        t = bpy.context.active_object
        t.scale = (w, d, h)
        t.data.materials.append(m)
for name in [v for v in args.views.split(",") if v]:
    pos, aim, lens = VIEWS[name]
    if "Cam" in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects["Cam"])
    cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = lens * args.zoom; cam_d.sensor_width = 36
    cam = bpy.data.objects.new("Cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = pos
    cam.rotation_euler = (aim - pos).to_track_quat("-Z", "Y").to_euler()
    path = os.path.abspath(os.path.join(args.out, f"race-{name}{('-' + args.name) if args.name else ''}.png"))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"[race] {name} -> {path}")
