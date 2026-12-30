#!/usr/bin/env python3
"""Studio beauty renders of every car in the catalogue, in Blender.

    pip install -r requirements-blender.txt           # Blender as a module (bpy 5.0.1)
    node tools/shots/export-cars.mjs                  # the cars, out of the game
    python3 tools/blender/render_cars.py              # all of them, 2560x1440
    python3 tools/blender/render_cars.py --only black-demon --preview

Reads press/renders/glb/<id>.glb (tools/shots/export-cars.mjs) and
press/renders/cars.json, writes press/renders/<id>.png and a
renders.json of what each took.

THE STUDIO. A black stage the car sits on, the way a car is shot for a
brochure: a dark, glossy floor that carries the reflection and nothing
else; a big soft key high on the front quarter; a cooler, weaker fill
from the other side; a hard rim from behind for the roofline; and the
one thing that makes a car photograph read as a car photograph — a long
thin strip of light over the roof, so a single unbroken highlight runs
the length of the bonnet and roof and turns at the pillars. A sodium
kicker low behind the far flank ties it to the game's road. The world
is black to the camera and a dim grey to everything else, so the paint
has something to reflect where the lights are not.

THE MATERIALS COME WITH THE CAR. The glTF carries the paint's colour,
metalness, roughness and clearcoat, the glass's alpha and film, the
lamps' emission, every decal and canvas texture (KHR clearcoat,
emissive_strength and texture_transform all import). What the game
does in its renderer that a file cannot carry — the environment probe,
envMapIntensity — the studio lighting stands in for. Nothing is patched
on the Blender side: the exhaust bores are inside-out cylinders by
design and glTF is single-sided, but Cycles shades both faces of every
surface regardless (Material.use_backface_culling is an EEVEE and
viewport flag), and the unlit arch wells are re-lit as matte surfaces
by the exporter before they get here, since Blender imports
KHR_materials_unlit as camera-only emission that no reflection sees.

THE ONE THING PATCHED IS THE PAINT'S FINISH. The game sells cars in three
finishes and the glTF carries each one's on a material called "paint": gloss
(eleven cars), satin (four) and matte (two). The stills are shot gloss on
every car if asked (--finish gloss; studio.GLOSS has the recipe), with colour
and metalness left as the car's own. The default, --finish game, shoots each
car in the finish the game gives it, which is what the stills are: a satin car
is satin and a matte car is matte. (The stills were all shot gloss for one
run, f0fbce2, and put back.)

SHARPNESS. Blender's default pixel filter is 1.5 px wide, which is soft: a
one-pixel line is spread over three. The stills are filtered at 1.0 px
(--filter) and sampled at 256 (--samples), so the edges of panels, the
lettering and the spokes keep their lines; the denoiser (OpenImageDenoise,
albedo and normal guided) runs on top, and has less to smooth.

The run is unattended and resumable: a car whose PNG is newer than its
GLB is skipped (--force to redo), a car that fails to import or render
is logged and skipped rather than ending the batch, cars.json and
renders.json are merged by id, and the log prints an ETA.

COLOUR. The game tone-maps with ACESFilmic; Blender 5.0 ships ACES 1.3
as a view transform, and at studio.GAME_EXPOSURE_EV a grey lands where the
game puts it. A COLOUR does not always: a bright, rough paint under these
lights reaches the shoulder of the curve, which rolls it toward white, so a
few cars are shot darker (studio.CAR_EXPOSURE_EV, with the measurements) and
tools/shots/render-colors.mjs holds every finished still to its designed
saturation. There is no fallback view: an older Blender is refused at
start-up (version.py).

TRIED AND LEFT OUT (Blender 5.0.1, 1280x720, 64 samples against a 512
sample render of the same car, RMSE of 8-bit pixels): path guiding took
77 s against 48 s and was no closer (3.39 against 3.35); the blue-noise
and automatic sampling patterns took the same time and came 1.3% closer
(3.31), which is not worth re-rendering 17 cars for.

Cycles on the CPU with OpenImageDenoise: measured on this project's
build machine at 0.99 s per sample per megapixel under load, so a
2560x1440 car at 128 samples is a few minutes on an idle 4-core box —
adaptive sampling stops the black background early, and the denoiser
takes the rest of the noise out of the paint.
"""
import argparse, json, math, os, sys, time

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio as studio_def  # noqa: E402  (the shared studio numbers)
import version  # noqa: E402

version.require()

ap = argparse.ArgumentParser()
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--cars", default="press/renders/cars.json")
ap.add_argument("--all", action="store_true",
                help="render every car in --cars, not only the current ones (CURRENT_CARS)")
ap.add_argument("--out", default="press/renders")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=256)
ap.add_argument("--filter", type=float, default=1.0,
                help="pixel filter width in pixels (Blender's default, 1.5, is a soft one)")
ap.add_argument("--tailbar", action="store_true",
                help="preview a full-width tail light bar: hide the car's own tail lamps and draw one glowing bar across them")
ap.add_argument("--soften", type=float, default=0.0,
                help="round the body panels: a bevel of this many metres on the hard edges (about 0.05) and one level of subdivision; 0 leaves the model as the game drew it")
ap.add_argument("--edges", action="store_true",
                help="draw the car's outline and crease lines over the render (Freestyle line art)")
ap.add_argument("--finish", choices=("gloss", "game"), default="game",
                help="game: each car in the finish the game gives it (default); "
                     "gloss: every car's paint is the game's gloss recipe (studio.GLOSS)")
ap.add_argument("--coat", type=float, default=1.0,
                help="multiply every paint's clear-coat weight by this (1.0 keeps the game's coat); "
                     "lower it to take the sharp hot reflections off the paint in the render")
ap.add_argument("--coat-roughness", type=float, default=None,
                help="set every paint's clear-coat roughness to at least this (e.g. 0.12 for a softer sheen)")
ap.add_argument("--rim-only", action="store_true",
                help="the front-left wheel on its own, as a product shot: the rest of the car is taken out, "
                     "and the paint, rim and tyre materials are the game's own")
ap.add_argument("--only", default="", help="comma-separated car ids")
ap.add_argument("--preview", action="store_true", help="640x360 at 32 samples, for a look")
ap.add_argument("--exposure", type=float, default=None,
                help="view exposure, in stops, for every car (default: studio.exposure_for(car): "
                     "GAME_EXPOSURE_EV, the game's own tone curve, except the cars in CAR_EXPOSURE_EV)")
ap.add_argument("--keep-blend", action="store_true", help="save <glb-dir>/<id>.blend (ignored by git) for inspection")
ap.add_argument("--force", action="store_true", help="re-render cars whose PNG is already newer than their GLB")
ap.add_argument("--wheel", default="", help="close-up of the near front wheel: 'az,el,dist_m[,dx,dy,dz]' "
                "(aim = near front wheel centre estimated from the box, plus the optional offsets); output name gets -wheel")
ap.add_argument("--shot", choices=("hero", "rear", "side", "tail", "hood", "glass", "front", "grille", "bumper", "rearflat", "door", "windows", "top", "fender", "frontbumper", "cabin", "headlamp", "taillamp"), default="hero",
                help="hero (three-quarter front, the default), rear (three-quarter rear), side, or tail "
                     "(the tail-lamp band, head on from behind)")
ap.add_argument("--cabin-y", type=float, default=0.47, help="cabin shot: camera position along the car from the nose (0-1)")
ap.add_argument("--cabin-z", type=float, default=0.68, help="cabin shot: camera height as a fraction of the car height")
ap.add_argument("--facade", default="35,6",
                help="the windows shot's view, 'azimuth,elevation' in degrees (default 35,6); a negative azimuth looks from the other side")
ap.add_argument("--lamp-boost", type=float, default=1.0,
                help="multiplies the emission of the tail-lamp materials (taillamp-*)")
ap.add_argument("--night", action="store_true",
                help="the car at night, lit by its own lamps: the daylight lights dimmed to the street's own (studio.NIGHT_LIGHT), "
                     "a dark sky, the lamp lenses driven hard (studio.NIGHT_LAMP_BOOST), and a night exposure")
ap.add_argument("--paints-file", default="", help="JSON from tools/shots/export-paints.mjs")
ap.add_argument("--paint-id", default="", help="paint id from that file (e.g. paint-maroon): shoot the car in it")
ap.add_argument("--pure-paint", action="store_true", help="with --layers: the paint mask covers the body paint material only, not carbon, stripes, decals, panel gaps or seams")
ap.add_argument("--layers", action="store_true",
                help="after the picture, write one mask per material group (paint, glass, lights, wheels, trim) "
                     "as <id>-mask-<group>.png, for tools/blender/layers.mjs to cut the picture into layers")
ap.add_argument("--roll-deg", type=float, default=0.0,
                help="lean the car about its length axis by this many degrees (body roll), then stand it back on the floor")
args = ap.parse_args(sys.argv[1:] if "--" not in sys.argv else sys.argv[sys.argv.index("--") + 1:])
if args.preview:
    args.width, args.height, args.samples = 640, 360, 32

SODIUM = studio_def.SODIUM  # the sodium the road is lit by


def log(*a):
    print("[render]", *a, flush=True)


def try_set(obj, attr, value):
    try:
        setattr(obj, attr, value)
        return True
    except Exception:
        return False


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_area(name, loc, target, energy, size, size_y=None, spread_deg=180, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.color = color
    ld.shape = "RECTANGLE" if size_y else "SQUARE"
    ld.size = size
    if size_y:
        ld.size_y = size_y
    ld.spread = math.radians(spread_deg)
    ob = link(bpy.data.objects.new(name, ld))
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).normalized().to_track_quat("-Z", "Y").to_euler()
    return ob


def studio(mn, mx, car_id=None):
    """The stage, lit for a car whose world bounds are mn..mx (metres).
    The numbers live in tools/blender/studio.py, shared with the 3ds Max
    render pack; this builds them in Blender."""
    sc = bpy.context.scene
    fl = studio_def.floor(tuple(mn), tuple(mx))
    bpy.ops.mesh.primitive_plane_add(size=fl["size"], location=fl["center"])
    ground = bpy.context.active_object
    ground.name = "Ground"
    gm = bpy.data.materials.new("Stage")
    b = gm.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*fl["base"], 1.0)
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Roughness"].default_value = fl["roughness"]
    b.inputs["Specular IOR Level"].default_value = fl["specular"]
    ground.data.materials.append(gm)

    # The lights are hidden from camera rays (they still light, and still
    # appear in the paint's reflections).
    for L in studio_def.rig(tuple(mn), tuple(mx), car_id):
        energy = L["energy"]
        if args.night:
            energy = energy * studio_def.NIGHT_LIGHT.get(L["name"], 0.0)
        ob = add_area(L["name"], L["loc"], L["target"], energy=energy, size=L["size"], size_y=L["size_y"],
                      spread_deg=L["spread_deg"], color=L["color"])
        if L.get("down"):
            ob.rotation_euler = (0, 0, 0)
        if L.get("floor") is False and ground is not None:
            # Keep this light off the floor (light linking: the floor is
            # the only member of an EXCLUDE receiver collection).
            coll = bpy.data.collections.new(L["name"] + ".receivers")
            coll.objects.link(ground)
            ob.light_linking.receiver_collection = coll
            coll.collection_objects[0].light_linking.link_state = "EXCLUDE"
    for ob in bpy.data.objects:
        if ob.type == "LIGHT":
            try_set(ob, "visible_camera", False)

    if sc.world is None:
        sc.world = bpy.data.worlds.new("World")
    w = sc.world
    wn = w.node_tree
    wn.nodes.clear()
    out = wn.nodes.new("ShaderNodeOutputWorld")
    lit = wn.nodes.new("ShaderNodeBackground")
    lit.inputs["Color"].default_value = (*(studio_def.NIGHT_WORLD if args.night else studio_def.WORLD_GREY), 1)
    lit.inputs["Strength"].default_value = 1.0
    black = wn.nodes.new("ShaderNodeBackground")
    black.inputs["Color"].default_value = (0, 0, 0, 1)
    lp = wn.nodes.new("ShaderNodeLightPath")
    mix = wn.nodes.new("ShaderNodeMixShader")
    wn.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    wn.links.new(lit.outputs["Background"], mix.inputs[1])
    wn.links.new(black.outputs["Background"], mix.inputs[2])
    wn.links.new(mix.outputs["Shader"], out.inputs["Surface"])

    # Camera: three-quarter front, a little below the beltline, fitted to
    # the car's BOX, not its sphere (studio.fit_camera): a sphere fit left
    # a 4.7 m car filling half the width.
    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = studio_def.LENS_MM
    cam_d.sensor_width = studio_def.SENSOR_MM
    cam_d.sensor_fit = "HORIZONTAL"
    cam = link(bpy.data.objects.new("Cam", cam_d))
    shot = "rear" if args.shot == "tail" else args.shot
    az, el = studio_def.SHOTS[shot if shot in studio_def.SHOTS else "hero"]
    loc, aim, _ = studio_def.fit_camera(tuple(mn), tuple(mx), az, el, args.width / args.height)
    if args.shot == "front":
        # Straight on from the nose, a little above: the whole face of the car.
        loc, aim, _ = studio_def.fit_camera(tuple(mn), tuple(mx), 0.0, 5.0, args.width / args.height)
    if args.shot == "grille":
        # Close on the nose: the grille and the lamps, from a little to the side.
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        aim = (float((mn.x + mx.x) / 2), float(mn.y), float(mn.z + 0.42 * H))
        v = studio_def.view_dir(14.0, 7.0)
        dist = 2.9
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "windows":
        # Close on the facade: a window grid, from the kerb side and a little above
        # the middle. Sized to the model, so a tall block and a car both fill the frame.
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        aim = (float((mn.x + mx.x) / 2), float((mn.y + mx.y) / 2), float(mn.z + 0.55 * H))
        fa, fe = (float(x) for x in args.facade.split(","))
        v = studio_def.view_dir(fa, fe)
        dist = 1.1 * max(L, H, float(mx.x - mn.x))
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "door":
        # From the kerb side, level with the door sills and a little forward of the
        # middle: the door, its shut line, handle, mirror base and the flank's lines.
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        aim = (float((mn.x + mx.x) / 2), float(mn.y + 0.52 * L), float(mn.z + 0.5 * H))
        v = studio_def.view_dir(90.0, 3.0)
        dist = 3.6
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "rearflat":
        # Straight on from behind, level: the car's width across the tail, so
        # the rear track and body can be read off the frame.
        loc, aim, _ = studio_def.fit_camera(tuple(mn), tuple(mx), 180.0, 2.0, args.width / args.height)
    if args.shot == "bumper":
        # Close on the tail, from behind and a little low: the rear bumper, its
        # valance and the exhaust under it, below the tail lamps.
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        aim = (float((mn.x + mx.x) / 2), float(mx.y), float(mn.z + 0.3 * H))
        v = studio_def.view_dir(180.0 - 16.0, 6.0)
        dist = 3.0
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "headlamp":
        # Close on the near headlamp: the lamp on the camera's side (+X, the same side as the
        # taillamp shot), aimed at the centre of its own lens faces. The old aim took the
        # boxes of both lamps, so it fell on the nose between them and pushed the near lamp
        # to the frame's edge. Lens faces, not whole objects: a body can carry lens faces too.
        pts = []
        for o in bpy.data.objects:
            if o.type != "MESH" or not o.material_slots:
                continue
            lens_slots = {i for i, sl in enumerate(o.material_slots)
                          if sl.material and sl.material.name.split(".")[0] == "headlamp-lens"}
            if not lens_slots:
                continue
            pts += [o.matrix_world @ poly.center for poly in o.data.polygons if poly.material_index in lens_slots]
        if pts:
            mid_x = sum(p.x for p in pts) / len(pts)
            near = [p for p in pts if p.x > mid_x] or pts
            lc = Vector((sum(p.x for p in near) / len(near), sum(p.y for p in near) / len(near), sum(p.z for p in near) / len(near)))
            aim = (float(lc.x), float(lc.y), float(lc.z))
            log(f"headlamp aim {tuple(round(c, 2) for c in aim)} from {len(near)} of {len(pts)} lens face(s)")
            v = studio_def.view_dir(40.0, 12.0)
            dist = 2.8
            loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "taillamp":
        # Close on the rear lamps, from behind and a little above, on the same side as the headlamp
        # shot: the lens and its glow, aimed at the centre of the taillamp-lens geometry.
        # The lens faces only, not whole objects: a car's body can carry lens faces of its own
        # (the R35's does), and the box of the whole body puts the aim in the middle of the car.
        pts = []
        for o in bpy.data.objects:
            if o.type != "MESH" or not o.material_slots:
                continue
            lens_slots = {i for i, sl in enumerate(o.material_slots)
                          if sl.material and sl.material.name.split(".")[0] == "taillamp-lens"}
            if not lens_slots:
                continue
            pts += [o.matrix_world @ poly.center for poly in o.data.polygons if poly.material_index in lens_slots]
        if pts:
            lc = Vector((sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts), sum(p.z for p in pts) / len(pts)))
            aim = (float(lc.x), float(lc.y), float(lc.z))
            log(f"taillamp aim {tuple(round(c, 2) for c in aim)} from {len(pts)} lens face(s)")
            v = studio_def.view_dir(140.0, 10.0)
            dist = 2.6
            loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "frontbumper":
        # Close on the nose, low: the front bumper, its splitter and intakes,
        # under the lamps (nose = -Y). The mirror of the "bumper" shot.
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        aim = (float((mn.x + mx.x) / 2), float(mn.y), float(mn.z + 0.28 * H))
        v = studio_def.view_dir(16.0, 6.0)
        dist = 3.0
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "fender":
        # Close on the near front fender: the wing over the front wheel, its arch
        # and flare, the shut lines either side, from ahead of the wheel and a
        # little above the arch (near flank = +X, nose = -Y).
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        aim = (float(mx.x - 0.18), float(mn.y + 0.95), float(mn.z + 0.64))
        v = studio_def.view_dir(58.0, 12.0)
        dist = 2.7
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "hood":
        # Looking down on the bonnet from the nose side, about 3 m off: the bonnet's
        # top from the nose to the windscreen base.
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        aim = (float((mn.x + mx.x) / 2), float(mn.y + 0.34 * L), float(mn.z + 0.62 * H))
        v = studio_def.view_dir(32.0, 48.0)
        dist = 3.1
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "glass":
        # Level with the glasshouse, from the flank: the side windows and the screen.
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        aim = (float((mn.x + mx.x) / 2), float((mn.y + mx.y) / 2), float(mn.z + 0.74 * H))
        v = studio_def.view_dir(90.0, 5.0)
        dist = 4.3
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.shot == "tail":
        # Head on from behind, framed on the lamp band: the car's width plus a margin,
        # looking at the middle of the lamps (about 0.7 m up) from a low camera.
        t_az, t_el = 180.0, 4.0
        aim = (float((mn.x + mx.x) / 2), float(mx.y), float(mn.z + 0.72))
        tan_h = studio_def.SENSOR_MM / 2 / studio_def.LENS_MM
        dist = (float(mx.x - mn.x) * 0.62) / (tan_h * 0.93)
        v = studio_def.view_dir(t_az, t_el)
        loc = (aim[0] + v[0] * dist, aim[1] + v[1] * dist, aim[2] + v[2] * dist)
    if args.wheel:
        w = [float(v) for v in args.wheel.split(",")] + [0.0] * 6
        waz, wel, wd = w[0], w[1], w[2]
        # near flank = +X, nose = -Y: the front wheel sits ~0.2 m in from the flank
        # and ~0.95 m back from the nose, centre about 0.34 m up from the floor.
        aim = (mx.x - 0.2 + w[3], mn.y + 0.95 + w[4], mn.z + 0.34 + w[5])
        v = studio_def.view_dir(waz, wel)
        loc = (aim[0] + v[0] * wd, aim[1] + v[1] * wd, aim[2] + v[2] * wd)
    if args.shot == "cabin":
        # Inside the car, from the passenger side and a little behind the driver
        # (he sits at x=+0.38, the car's left, helmet about 0.57 along from the
        # nose and 0.68 of the height up), looking across at his helmet, hands and
        # the wheel. A wide lens, because a cabin is a few metres of space.
        L, H = float(mx.y - mn.y), float(mx.z - mn.z)
        cx = float((mn.x + mx.x) / 2)
        loc = (cx - 0.30, float(mn.y + args.cabin_y * L), float(mn.z + args.cabin_z * H))
        aim = (cx + 0.38, float(mn.y + 0.57 * L), float(mn.z + 0.68 * H))
        cam_d.lens = 24.0
    if args.shot == "rearflat":
        # Straight on from behind, level, at one fixed scale: an orthographic frame
        # 5.6 m wide, centred on the car's height, so no wing is cut off and every car
        # is drawn at the same size (the old box fit framed each car separately).
        cam_d.type = "ORTHO"
        cam_d.ortho_scale = 5.6
        cx = (mn.x + mx.x) / 2
        cy = (mn.y + mx.y) / 2
        cz = (mn.z + mx.z) / 2
        loc = (float(cx), float(mx.y + 12.0), float(cz))
        aim = (float(cx), float(cy), float(cz))
    if args.shot == "top":
        # Straight down, so every car is drawn at the same scale: the frame is 8 m
        # across, whatever the car's size.
        # An orthographic camera: its ortho_scale is the frame's width in metres,
        # so the scale is exact (a perspective distance gave about 12 m, not 8).
        cam_d.type = "ORTHO"
        cam_d.ortho_scale = 8.0
        cxy = ((mn.x + mx.x) / 2, (mn.y + mx.y) / 2)
        loc = (float(cxy[0]), float(cxy[1]), float(mn.z + 12.0))
        aim = (float(cxy[0]), float(cxy[1]), float(mn.z))
    cam.location = loc
    cam.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam


def tail_bar():
    """Preview of a full-width tail light bar. The car's own tail lamps are hidden
    and one emissive bar is drawn across the span they covered, at their height and
    flush with the tail. A render-side mock-up, not a change to the game."""
    lamps = [o for o in bpy.data.objects if o.type == "MESH"
             and any(m and m.name.startswith("taillamp") for m in o.data.materials)]
    if not lamps:
        log("tailbar: no tail lamp meshes found")
        return
    # The main tail lamps are the lowest cluster; a high-mounted brake lamp, if the
    # car has one, is left alone.
    def zc(o):
        zs = [(o.matrix_world @ Vector(c)).z for c in o.bound_box]
        return (min(zs) + max(zs)) / 2
    lowest = min(zc(o) for o in lamps)
    lamps = [o for o in lamps if zc(o) <= lowest + 0.25]
    mn = Vector((math.inf,) * 3)
    mx = Vector((-math.inf,) * 3)
    for o in lamps:
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p))
            mx = Vector(map(max, mx, p))
        o.hide_render = True
        o.hide_viewport = True
    width = (mx.x - mn.x) * 1.0
    cz = (mn.z + mx.z) / 2
    bpy.ops.mesh.primitive_cube_add(location=((mn.x + mx.x) / 2, mx.y, cz))
    bar = bpy.context.active_object
    bar.name = "tailbar"
    bar.scale = (width / 2, 0.02, 0.035)
    m = bpy.data.materials.new("tailbar")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.9, 0.04, 0.02, 1.0)
    b.inputs["Emission Color"].default_value = (1.0, 0.04, 0.02, 1.0)
    b.inputs["Emission Strength"].default_value = 18.0
    bar.data.materials.append(m)
    log(f"tailbar: {len(lamps)} lamp mesh(es) replaced by one {width:.2f} m bar")


def soften_body(width):
    """Round the boxy body: bevel the hard edges of the paint panels, then one
    level of subdivision, smooth-shaded. Only meshes wearing the body paint are
    touched, so the glass, lamps, wheels and wing keep their own shapes."""
    n = 0
    for o in bpy.data.objects:
        if o.type != "MESH" or not any(m and (m.name == "paint" or m.name.startswith("paint.")) for m in o.data.materials):
            continue
        bev = o.modifiers.new("soften-bevel", "BEVEL")
        bev.width = width
        bev.segments = 3
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(35)
        sub = o.modifiers.new("soften-subsurf", "SUBSURF")
        sub.levels = 1
        sub.render_levels = 1
        for poly in o.data.polygons:
            poly.use_smooth = True
        n += 1
    log(f"soften: {n} body mesh(es) bevelled ({width} m) and subdivided")


def apply_finish(finish):
    """Shoot every car's paint gloss (studio.GLOSS), whatever the game gives it.

    The glTF carries the game's finish on a material called "paint": gloss
    for eleven cars, satin for four, matte for two. Colour and metalness are
    kept; the surface is set to the game's gloss recipe. Returns the number
    of paint materials changed, so a run can say it did something."""
    if finish != "gloss":
        return 0
    g = studio_def.GLOSS
    n = 0
    for m in bpy.data.materials:
        if m.name != "paint" and not m.name.startswith("paint."):
            continue
        node = m.node_tree.nodes.get("Principled BSDF") if m.node_tree else None
        if node is None:
            raise RuntimeError(f"material {m.name!r} has no Principled BSDF to make gloss")
        node.inputs["Roughness"].default_value = g["roughness"]
        node.inputs["Coat Weight"].default_value = g["coat"]
        node.inputs["Coat Roughness"].default_value = g["coat_roughness"]
        n += 1
    return n


def apply_paint(paints_file, paint_id):
    """Put one of the game's paints on the car: its colour, and the metalness,
    roughness and clear coat the game gives it (paintParams, gloss finish)."""
    if not paint_id:
        return None
    with open(paints_file) as f:
        rows = {r["id"]: r for r in json.load(f)}
    if paint_id not in rows:
        raise RuntimeError(f"no paint {paint_id!r} in {paints_file}")
    r = rows[paint_id]
    hx = r["hex"]
    def lin(c):
        c /= 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    rgb = (lin((hx >> 16) & 255), lin((hx >> 8) & 255), lin(hx & 255), 1.0)
    n = 0
    for m in bpy.data.materials:
        if m.name != "paint" and not m.name.startswith("paint."):
            continue
        node = m.node_tree.nodes.get("Principled BSDF") if m.node_tree else None
        if node is None:
            continue
        node.inputs["Base Color"].default_value = rgb
        node.inputs["Metallic"].default_value = r["metalness"]
        node.inputs["Roughness"].default_value = r["roughness"]
        node.inputs["Coat Weight"].default_value = r["clearcoat"]
        node.inputs["Coat Roughness"].default_value = r["clearcoatRoughness"]
        n += 1
    if not n:
        raise RuntimeError("the car has no paint material to colour")
    return r


def configure(sc, out_png, exposure):
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.device = "CPU"
    cy.samples = args.samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.01
    cy.adaptive_min_samples = min(32, args.samples)
    cy.time_limit = 0
    cy.max_bounces = 10
    cy.diffuse_bounces = 3
    cy.glossy_bounces = 6
    cy.transmission_bounces = 8
    cy.transparent_max_bounces = 10
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.use_denoising = True
    # Blender 5.0 has all of these; a rejected value is an error, not a
    # quieter render.
    cy.denoiser = "OPENIMAGEDENOISE"
    cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    cy.denoising_prefilter = "ACCURATE"
    cy.denoising_quality = "HIGH"
    cy.denoising_use_gpu = False
    cy.use_light_tree = True
    sc.render.film_transparent = False
    # Cycles' own pixel filter. (render.filter_size, which this line used to set,
    # is read by EEVEE and Workbench and does nothing here: the 1.5 that was
    # written to it never reached a Cycles render, which ran at its default 1.5.)
    cy.filter_width = args.filter
    sc.view_settings.view_transform = "ACES 1.3"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = exposure
    sc.view_settings.gamma = 1.0
    if args.edges:
        # Freestyle line art: the silhouette, and every crease sharper than 28 degrees.
        sc.render.use_freestyle = True
        sc.render.line_thickness_mode = "ABSOLUTE"
        sc.render.line_thickness = 1.4
        fs = sc.view_layers[0].freestyle_settings
        fs.crease_angle = math.radians(28)
        fs.as_render_pass = False
        ls = fs.linesets[0] if fs.linesets else fs.linesets.new("Edges")
        ls.select_silhouette = True
        ls.select_border = True
        ls.select_crease = True
        ls.select_by_visibility = True
        ls.select_by_edge_types = True
        if ls.linestyle is None:
            ls.linestyle = bpy.data.linestyles.new("CarEdges")
        ls.linestyle.color = (0.02, 0.02, 0.02)
    sc.display_settings.display_device = "sRGB"
    r = sc.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = args.width, args.height, 100
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "8"
    r.image_settings.compression = 60
    r.filepath = out_png
    r.threads_mode = "AUTO"


# The material groups a picture is cut into (--layers). A material's group is
# read off its name as the game exports it; whatever matches none is "trim".
LAYER_GROUPS = {
    "paint": lambda m: m in ("paint", "carbon", "accent-stripe", "hot-stripe", "decal", "panel-gap", "seam"),
    "glass": lambda m: m in ("glass", "sun-band"),
    "lights": lambda m: m.startswith(("headlamp", "taillamp", "reflector")) or m in ("reverse-lamp", "indicator", "lamp-housing"),
    "wheels": lambda m: m in ("tire", "hubcap", "disc") or m.startswith(("rim", "caliper")),
}


def layer_of(mat_name):
    m = mat_name.split(".")[0]
    if args.pure_paint and m in ("carbon", "accent-stripe", "hot-stripe", "decal", "panel-gap", "seam"):
        return "trim"
    for group, test in LAYER_GROUPS.items():
        if test(m):
            return group
    return "trim"


def render_masks(sc, imported, out_png):
    """One white-on-black mask per group, from the same camera: every material is
    swapped for a flat emission (white for the group, black for the rest), the
    world and the studio's own objects go black, and the frame is drawn with the
    same pixel filter so the masks' soft edges line up with the picture's."""
    def flat(name, v):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.node_tree.nodes.clear()
        out = m.node_tree.nodes.new("ShaderNodeOutputMaterial")
        em = m.node_tree.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (v, v, v, 1)
        em.inputs["Strength"].default_value = 1.0
        m.node_tree.links.new(em.outputs["Emission"], out.inputs["Surface"])
        return m
    white, black = flat("mask-white", 1.0), flat("mask-black", 0.0)
    car = set(imported)
    slots = []  # (slot, group or None)
    for o in sc.objects:
        if o.type == "LIGHT":
            o.hide_render = True
            continue
        if o.type != "MESH":
            continue
        if not o.material_slots:
            o.data.materials.append(black)
        for sl in o.material_slots:
            slots.append((sl, layer_of(sl.material.name) if (o in car and sl.material) else None))
    wn = sc.world.node_tree
    wn.nodes.clear()
    wo = wn.nodes.new("ShaderNodeOutputWorld")
    wb = wn.nodes.new("ShaderNodeBackground")
    wb.inputs["Color"].default_value = (0, 0, 0, 1)
    wn.links.new(wb.outputs["Background"], wo.inputs["Surface"])
    sc.cycles.samples = 24
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.render.use_freestyle = False
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = 0.0
    written = []
    for group in list(LAYER_GROUPS) + ["trim"]:
        for sl, g in slots:
            sl.material = white if g == group else black
        sc.render.filepath = out_png[:-4] + f"-mask-{group}.png"
        bpy.ops.render.render(write_still=True)
        written.append(os.path.relpath(sc.render.filepath))
    return written


def valid_glb(path):
    """The header says the file is whole: magic, then the total length at byte 8."""
    try:
        with open(path, "rb") as f:
            head = f.read(12)
        return len(head) == 12 and head[:4] == b"glTF" and int.from_bytes(head[8:12], "little") == os.path.getsize(path)
    except OSError:
        return False


def render_car(rec):
    cid = rec["id"]
    glb = os.path.join(args.glb_dir, f"{cid}.glb")
    if not os.path.exists(glb):
        log(f"{cid}: no {glb} — run tools/shots/export-cars.mjs first")
        return None
    if not valid_glb(glb):
        raise RuntimeError(f"{glb} is not a whole glTF binary (short write?) — re-export it")
    suffix = f"-roll{args.roll_deg:.1f}" if args.roll_deg else ""
    if args.wheel:
        suffix += "-wheel"
    if args.paint_id:
        suffix += "-" + args.paint_id
    if args.shot != "hero":
        suffix += "-" + args.shot
    if args.edges:
        suffix += "-edges"
    if args.tailbar:
        suffix += "-tailbar"
    if args.night:
        suffix += "-night"
    out_png = os.path.abspath(os.path.join(args.out, f"{cid}{suffix}.png"))
    if not args.force and os.path.exists(out_png) and os.path.getmtime(out_png) > os.path.getmtime(glb):
        log(f"{cid}: {os.path.relpath(out_png)} is newer than its GLB — skipped (--force to redo)")
        return "skipped"
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(
        filepath=glb, import_pack_images=True, merge_vertices=False,
        import_shading="NORMALS", import_scene_as_collection=True,
    )
    bpy.context.view_layer.update()
    painted = apply_finish(args.finish)
    if args.coat != 1.0 or args.coat_roughness is not None:
        # Reflection control for the render only: the game's paint is not changed.
        for m in bpy.data.materials:
            if not (m.name == "paint" or m.name.startswith("paint.")) or not m.node_tree:
                continue
            node = m.node_tree.nodes.get("Principled BSDF")
            if node is None:
                continue
            node.inputs["Coat Weight"].default_value *= args.coat
            if args.coat_roughness is not None:
                node.inputs["Coat Roughness"].default_value = max(
                    node.inputs["Coat Roughness"].default_value, args.coat_roughness)
    if args.lamp_boost != 1.0:
        for m in bpy.data.materials:
            if m.name.startswith("taillamp") and m.node_tree:
                node = m.node_tree.nodes.get("Principled BSDF")
                if node is not None and "Emission Strength" in node.inputs:
                    node.inputs["Emission Strength"].default_value *= args.lamp_boost
    if args.night:
        # The lenses carry their glow in the import (base colour as emission, strength 0.6), which
        # reads as dark in a night set. Headlamps are set to a warm white at the night strength;
        # tail lamps keep their red and are scaled by studio.NIGHT_TAIL_SCALE.
        for m in bpy.data.materials:
            if (m.name.startswith("taillamp") or m.name.startswith("headlamp")) and m.node_tree:
                node = m.node_tree.nodes.get("Principled BSDF")
                if node is None or "Emission Strength" not in node.inputs:
                    continue
                if m.name.startswith("headlamp") and "Emission Color" in node.inputs:
                    node.inputs["Emission Color"].default_value = (1.0, 0.95, 0.8, 1.0)
                    node.inputs["Emission Strength"].default_value = studio_def.NIGHT_LAMP_BOOST
                elif m.name.startswith("taillamp"):
                    node.inputs["Emission Strength"].default_value *= studio_def.NIGHT_TAIL_SCALE
                # A glossy lens catches the big sodium light as a white sheen that hides its own colour.
                if "Specular IOR Level" in node.inputs:
                    node.inputs["Specular IOR Level"].default_value = 0.2
                if "Roughness" in node.inputs:
                    node.inputs["Roughness"].default_value = 0.5
                col = tuple(round(c, 2) for c in node.inputs["Emission Color"].default_value[:3]) if "Emission Color" in node.inputs else None
                log(f"night: {m.name} emission {col} x {node.inputs['Emission Strength'].default_value:.2f}")
        # A lamp's glass cover is opaque in this pipeline and sits over its lens, which is what
        # hides the glow. On a lamp object the cover takes that lamp's lens material instead.
        for o in bpy.data.objects:
            if o.type != "MESH":
                continue
            names = [sl.material.name.split(".")[0] if sl.material else "" for sl in o.material_slots]
            lens = next((sl.material for sl in o.material_slots
                         if sl.material and sl.material.name.split(".")[0] in ("headlamp-lens", "taillamp-lens")), None)
            if lens is None:
                continue
            for sl in o.material_slots:
                if sl.material and sl.material.name.split(".")[0] == "glass":
                    sl.material = lens
            log(f"night: {o.name} glass cover shows its {lens.name.split('.')[0]} ({names})")
    apply_paint(args.paints_file, args.paint_id)
    if args.soften > 0:
        soften_body(args.soften)
    if args.tailbar:
        tail_bar()
    if args.finish == "gloss" and not painted:
        raise RuntimeError(f"{cid}: no paint material to make gloss — the glTF has changed shape")
    imported = [o for o in bpy.data.objects if o not in before]
    if args.roll_deg:
        # Body roll: the car leans about its length (Y) axis, the way a
        # corner loads it. The roll is applied to the whole car, then it is
        # lifted so its lowest point sits on the floor again.
        for o in imported:
            if o.parent is None:
                o.rotation_euler.y = math.radians(args.roll_deg)
        bpy.context.view_layer.update()
    mn = Vector((math.inf,) * 3)
    mx = Vector((-math.inf,) * 3)
    tris = 0
    for o in imported:
        if o.type != "MESH":
            continue
        tris += len(o.data.polygons)
        for cnr in o.bound_box:
            p = o.matrix_world @ Vector(cnr)
            mn = Vector(map(min, mn, p))
            mx = Vector(map(max, mx, p))
    if args.roll_deg:
        lift = -mn.z
        for o in imported:
            if o.parent is None:
                o.location.z += lift
        mn.z += lift
        mx.z += lift
    mats = len(bpy.data.materials)
    images = len(bpy.data.images)
    if args.rim_only:
        keep = bpy.data.objects.get("wheel-front-left")
        if keep is None:
            raise RuntimeError(f"{cid} has no wheel-front-left object: import it with import_blend_cars.py --whole")
        for o in list(bpy.data.objects):
            if o.type == "MESH" and o is not keep:
                bpy.data.objects.remove(o, do_unlink=True)
        bpy.context.view_layer.update()
        pts = [keep.matrix_world @ Vector(c) for c in keep.bound_box]
        mn = Vector(map(min, *pts))
        mx = Vector(map(max, *pts))
        for mi, mm in enumerate(keep.data.materials):
            log(f"{cid}: rim-only slot {mi} = {mm.name if mm else None} ({sum(1 for pg in keep.data.polygons if pg.material_index == mi)} faces)")
        # The tyre's colour comes in through a mix with white vertex colours, which
        # makes it look like plastic. For the product shot, dark rubber.
        for m in keep.data.materials:
            if m is None or not m.node_tree or not m.name.startswith("tire"):
                continue
            node = m.node_tree.nodes.get("Principled BSDF")
            if node is None:
                continue
            for link in list(m.node_tree.links):
                if link.to_node is node and link.to_socket.name == "Base Color":
                    m.node_tree.links.remove(link)
            node.inputs["Base Color"].default_value = (0.035, 0.035, 0.038, 1.0)
            node.inputs["Roughness"].default_value = 0.7
            node.inputs["Metallic"].default_value = 0.0
    studio(mn, mx, cid)
    if args.rim_only:
        # Outside the wheel, a little above the hub and forward of it, looking at its centre.
        aim = (mn + mx) / 2
        radius = max((mx - mn).x, (mx - mn).y, (mx - mn).z) / 2
        v = studio_def.view_dir(35.0, 12.0)
        dist = 7.0 * radius
        rig_cam = sc.camera
        rig_cam.location = (aim.x + v[0] * dist, aim.y + v[1] * dist, aim.z + v[2] * dist)
        rig_cam.rotation_euler = (aim - Vector(rig_cam.location)).to_track_quat("-Z", "Y").to_euler()
        rig_cam.data.lens = 50.0
        log(f"{cid}: rim-only camera at {tuple(round(c, 2) for c in rig_cam.location)}, wheel radius {radius:.3f} m")
    exposure = (studio_def.NIGHT_EV if args.night else studio_def.exposure_for(cid)) if args.exposure is None else args.exposure
    configure(sc, out_png, exposure)
    log(f"{cid}: {len(imported)} objects, {tris} polys, {mats} materials, {images} images, "
        f"{(mx - mn).x:.2f} x {(mx - mn).y:.2f} x {(mx - mn).z:.2f} m; {args.width}x{args.height} @ {args.samples} spp, "
        f"{sc.view_settings.view_transform} {exposure:+.3f} EV; filter {args.filter}, {args.finish} paint ({painted})")
    t1 = time.time()
    bpy.ops.render.render(write_still=True)
    took = time.time() - t1
    if args.keep_blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(args.glb_dir, f"{cid}.blend")), compress=True)
    log(f"{cid}: rendered in {took:.0f} s -> {out_png} ({os.path.getsize(out_png) / 1e6:.1f} MB)")
    if args.layers:
        masks = render_masks(sc, imported, out_png)
        log(f"{cid}: {len(masks)} masks -> {os.path.dirname(out_png)}")
    return {"id": cid, "png": os.path.relpath(out_png), "seconds": round(took, 1), "polys": tris,
            "materials": mats, "images": images, "width": args.width, "height": args.height,
            "samples": args.samples, "view": sc.view_settings.view_transform, "exposure": exposure,
            "filter": args.filter, "finish": args.finish, "setup_s": round(t1 - t0, 1)}


# The renders show the current cars only. The older cars stay in the catalogue, and in
# the game, but are not rendered unless named with --only or --all.
CURRENT_CARS = ("black-demon", "zeta-300-gtr")

records = json.load(open(args.cars))
only = [s for s in args.only.split(",") if s]
unknown = [s for s in only if s not in {r["id"] for r in records}]
if unknown:
    log(f"not in {args.cars}: {', '.join(unknown)}")
    sys.exit(2)
todo = [r for r in records if (r["id"] in only if only else (args.all or r["id"] in CURRENT_CARS))]
os.makedirs(args.out, exist_ok=True)
stray = sorted(f[:-4] for f in os.listdir(args.glb_dir) if f.endswith(".glb") and f[:-4] not in {r["id"] for r in records}) if os.path.isdir(args.glb_dir) else []
if stray:
    log(f"GLBs with no record in {args.cars} (re-export them): {', '.join(stray)}")
log(f"bpy {bpy.app.version_string}; {len(todo)} car(s)")
# renders.json is a log of what each car took, merged by id across runs.
renders_json = os.path.join(args.out, "renders.json")
done = {}
if os.path.exists(renders_json):
    try:
        done = {d["id"]: d for d in json.load(open(renders_json))}
    except (ValueError, KeyError, TypeError):
        done = {}
failed = []
rendered = []
t_run = time.time()
for i, rec in enumerate(todo):
    try:
        r = render_car(rec)
    except Exception as e:  # one bad car must not end the batch
        import traceback
        traceback.print_exc()
        log(f"{rec['id']}: FAILED — {e}")
        failed.append(rec["id"])
        done[rec["id"]] = {"id": rec["id"], "error": str(e)[:300]}
        r = None
    if isinstance(r, dict):
        done[r["id"]] = r
        rendered.append(r)
    with open(renders_json, "w") as f:
        json.dump(list(done.values()), f, indent=2)
    if rendered and i + 1 < len(todo):
        per = (time.time() - t_run) / (i + 1)
        log(f"{i + 1}/{len(todo)} done, ~{per * (len(todo) - i - 1) / 60:.0f} min left")
total = sum(d["seconds"] for d in rendered)
log(f"{len(rendered)} rendered ({total / 60:.1f} min of rendering), {len(todo) - len(rendered) - len(failed)} skipped, {len(failed)} failed"
    + (f": {', '.join(failed)}" if failed else ""))
if failed:
    sys.exit(1)
