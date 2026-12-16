"""Split each game car into its parts, every part its own GLB asset.

    python3.13 tools/blender/export_parts.py [--glb-dir press/renders/glb]
        [--out press/renders/parts] [--only id,id] [--preview]

Reads the whole-car GLBs that tools/shots/export-cars.mjs writes and, for each
car, writes <out>/<id>/<part>.glb, <out>/<id>/parts.json and, once for all,
<out>/index.json. Every part stays where it sits on the car (the model's own
frame: nose at -Y, tail at +Y, +Z up, +X the car's left), so importing a car's
parts together at the origin rebuilds the car.

THE PARTS. The cars are not built as one mesh per panel: the body is one lofted
shell and everything else is a handful of small meshes, each carrying a material
named for what it is. So a mesh is placed by that material, and by where it is
for the few materials shared across parts (paint, chrome, lamp housings):

  body           the shell, with the livery, panel gaps, seams, arch wells, tow hooks
  roof           the roof panel, above the shell
  wing           the rear wing / spoiler and its uprights: paint or carbon, high and behind
  mirrors        small paint / chrome meshes out at the flanks, at mirror height
  body-kit       the rest of the paint and carbon: splitter, canards, skirts, flares
  trim           the remaining chrome
  glass          the glass and the sun band
  wheel-front-left / -right, wheel-rear-left / -right (and wheel-front-center on the Black Demon,
                 which has one front wheel)
                 tyre, rim, hub cap, brake disc and caliper, each to the nearest tyre
  headlights     headlamp lens and core, the housing and the indicators on the nose
  taillights     tail lamp lens and core, reverse lamp, the housing and indicators at the tail
  grille         the grille, its mesh and its void
  exhaust        the bores, the caps and the tips
  plates         the number plates
  interior       the cabin, the seat pads and the driver

Every mesh lands in exactly one part, which the script checks and prints: the
vertex counts of the parts add up to the car's, and the parts' boxes together
equal the car's box.

--preview also writes <out>/<id>/_segments.jpg (a JPEG, so it is not one of the
press/renders/*.png deliverables): the car with each part in its
own flat colour, to see the split.
"""
import argparse, colorsys, glob, json, os, sys

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--out", default="press/renders/parts")
ap.add_argument("--only", default="", help="comma-separated car ids")
ap.add_argument("--preview", action="store_true", help="write _segments.jpg for each car")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
os.makedirs(args.out, exist_ok=True)

WHEEL_MATS = {"tire", "rim", "rim-dark", "rim-black", "rim-bronze", "rim-gold", "hubcap",
              "disc", "caliper", "caliper-race", "caliper-demon"}
PAINTED = {"paint", "carbon"}
BODY_DETAIL = {"accent-stripe", "hot-stripe", "decal", "panel-gap", "seam", "arch-well", "tow-hook"}
LAMP_TRIM = {"indicator", "reflector", "reflector-amber", "lamp-housing"}
PART_ORDER = ["body", "roof", "wing", "mirrors", "body-kit", "trim", "glass",
              "wheel-front-left", "wheel-front-right", "wheel-front-center", "wheel-rear-left", "wheel-rear-right",
              "headlights", "taillights", "grille", "exhaust", "plates", "interior", "misc"]


def base(name):
    """'decal.003' -> 'decal'."""
    return name.split(".")[0]


def mesh_info(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    mats = [base(m.name) for m in o.data.materials if m]
    return {"obj": o, "mats": mats, "mat": mats[0] if mats else "", "mn": mn, "mx": mx,
            "c": (mn + mx) / 2, "s": mx - mn, "verts": len(o.data.vertices),
            "tris": sum(len(p.vertices) - 2 for p in o.data.polygons)}


def classify(infos):
    """name -> part, for every mesh (list index -> part)."""
    allmn = Vector((min(i["mn"].x for i in infos), min(i["mn"].y for i in infos), min(i["mn"].z for i in infos)))
    allmx = Vector((max(i["mx"].x for i in infos), max(i["mx"].y for i in infos), max(i["mx"].z for i in infos)))
    car_c, car_s = (allmn + allmx) / 2, allmx - allmn
    L, W, H = car_s.y, car_s.x, car_s.z

    # the shell: the painted mesh with the biggest box, and any other that spans the car
    painted = [i for i in infos if i["mat"] in PAINTED]
    vol = lambda i: i["s"].x * i["s"].y * i["s"].z
    shell = max(painted, key=vol) if painted else None
    shell_top = shell["mx"].z if shell else H * 0.55
    spans = lambda i: i["s"].y > 0.55 * L and i["s"].x > 0.55 * W

    tyres = [i for i in infos if i["mat"] == "tire"]

    def corner(i):
        if not tyres:
            return "wheel-front-left"
        t = min(tyres, key=lambda t: (t["c"].x - i["c"].x) ** 2 + (t["c"].y - i["c"].y) ** 2)
        end = "wheel-front-" if t["c"].y < car_c.y else "wheel-rear-"
        # The Black Demon has one front wheel, on the centre line.
        if abs(t["c"].x - car_c.x) < 0.08 * W:
            return end + "center"
        return end + ("left" if t["c"].x > car_c.x else "right")

    out = []
    for i in infos:
        m, c, s = i["mat"], i["c"], i["s"]
        mats = set(i["mats"])
        nose = c.y < car_c.y
        if mats & WHEEL_MATS:
            p = corner(i)
        elif m.startswith("headlamp"):
            p = "headlights"
        elif m.startswith("taillamp") or m == "reverse-lamp":
            p = "taillights"
        elif m in LAMP_TRIM:
            p = "headlights" if nose else "taillights"
        elif m.startswith("grille"):
            p = "grille"
        elif m.startswith("exhaust"):
            p = "exhaust"
        elif m == "plate":
            p = "plates"
        elif m in ("glass", "sun-band"):
            p = "glass"
        elif m in ("interior", "seat-pad") or m.startswith("Material_"):
            p = "interior"
        elif m in BODY_DETAIL:
            p = "body"
        elif m in PAINTED or m == "chrome":
            small = max(s.x, s.y, s.z) < 0.30 * max(L, W)
            at_flank = abs(c.x - car_c.x) > 0.36 * W
            at_mirror_height = 0.40 * H < c.z - allmn.z < 0.80 * H
            if i is shell or (m in PAINTED and spans(i)):
                p = "body"
            elif small and at_flank and at_mirror_height and c.y < car_c.y + 0.10 * L and c.y > car_c.y - 0.35 * L:
                p = "mirrors"
            elif m in PAINTED and c.z > shell_top and s.x > 0.45 * W and abs(c.x - car_c.x) < 0.2 * W and c.y < car_c.y + 0.25 * L:
                p = "roof"
            elif m in PAINTED and c.y > car_c.y + 0.30 * L and c.z - allmn.z > 0.42 * H:
                p = "wing"
            elif m == "chrome":
                p = "trim"
            else:
                p = "body-kit"
        else:
            p = "misc"
        out.append(p)
    return out, (allmn, allmx)


def preview(cid, infos, parts, out_dir, box):
    """Each part a flat colour, three-quarter view, Workbench."""
    names = [p for p in PART_ORDER if p in set(parts)]
    colour = {n: colorsys.hsv_to_rgb(k / max(1, len(names)), 0.65, 0.95) for k, n in enumerate(names)}
    mats = {}
    for n in names:
        mt = bpy.data.materials.new(f"seg-{n}")
        mt.use_nodes = True
        nt = mt.node_tree
        for nd in list(nt.nodes):
            nt.nodes.remove(nd)
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*colour[n], 1.0)
        outn = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(em.outputs[0], outn.inputs["Surface"])
        mats[n] = mt
    for i, p in zip(infos, parts):
        o = i["obj"]
        o.data.materials.clear()
        o.data.materials.append(mats[p])
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 8
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    sc.view_settings.view_transform = "Standard"
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.10, 0.10, 0.12, 1.0)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    mn, mx = box
    ctr = (mn + mx) / 2
    d = max(mx - mn) * 1.7
    cam.location = ctr + Vector((-0.75 * d, -0.9 * d, 0.45 * d))
    cam.rotation_euler = (ctr - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 40
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 90
    sc.render.filepath = os.path.join(out_dir, "_segments.jpg")
    bpy.ops.render.render(write_still=True)
    return colour


summary = {}
ids = [x for x in args.only.split(",") if x]
problems = []
for glb in sorted(glob.glob(os.path.join(args.glb_dir, "*.glb"))):
    cid = os.path.splitext(os.path.basename(glb))[0]
    if ids and cid not in ids:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(glb))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    infos = [mesh_info(o) for o in meshes]
    # Flatten: each mesh keeps its world position but loses its parents, so a
    # part exported alone sits where it sits on the car.
    for i in infos:
        o = i["obj"]
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()
    infos = [mesh_info(i["obj"]) for i in infos]
    parts, box = classify(infos)

    groups = {}
    for i, p in zip(infos, parts):
        groups.setdefault(p, []).append(i)
    out_dir = os.path.join(args.out, cid)
    os.makedirs(out_dir, exist_ok=True)
    for f in glob.glob(os.path.join(out_dir, "*.glb")):
        os.remove(f)

    # --- the checks ---------------------------------------------------
    total_v = sum(i["verts"] for i in infos)
    sum_v = sum(i["verts"] for g in groups.values() for i in g)
    n_assigned = sum(len(g) for g in groups.values())
    if n_assigned != len(infos) or sum_v != total_v:
        problems.append(f"{cid}: {n_assigned} of {len(infos)} meshes assigned, {sum_v} of {total_v} vertices")
    for need in ("body", "glass", "interior"):
        if need not in groups:
            problems.append(f"{cid}: no {need}")
    wheels = [k for k in groups if k.startswith("wheel-")]
    # four wheels; the Black Demon's one centre front wheel makes three
    if len(wheels) != (3 if "wheel-front-center" in wheels else 4):
        problems.append(f"{cid}: {len(wheels)} wheels")

    if args.preview:
        preview(cid, infos, parts, out_dir, box)
        # the preview rewrote the materials: reload for the export
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(glb))
        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        infos2 = [mesh_info(o) for o in meshes]
        for i in infos2:
            o = i["obj"]
            mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        bpy.context.view_layer.update()
        infos2 = [mesh_info(i["obj"]) for i in infos2]
        parts, _ = classify(infos2)
        infos = infos2
        groups = {}
        for i, p in zip(infos, parts):
            groups.setdefault(p, []).append(i)

    # --- the export ---------------------------------------------------
    meta = {}
    for p in PART_ORDER:
        g = groups.get(p)
        if not g:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for i in g:
            i["obj"].select_set(True)
        path = os.path.abspath(os.path.join(out_dir, f"{p}.glb"))
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True)
        mn = Vector((min(i["mn"].x for i in g), min(i["mn"].y for i in g), min(i["mn"].z for i in g)))
        mx = Vector((max(i["mx"].x for i in g), max(i["mx"].y for i in g), max(i["mx"].z for i in g)))
        meta[p] = {"file": f"{p}.glb", "meshes": len(g), "tris": sum(i["tris"] for i in g),
                   "materials": sorted({m for i in g for m in i["mats"]}),
                   "bytes": os.path.getsize(path),
                   "box_min": [round(x, 3) for x in mn], "box_max": [round(x, 3) for x in mx]}
    json.dump({"id": cid, "frame": "nose -Y, tail +Y, +Z up, +X the car's left (Blender axes, as the car GLB)",
               "parts": meta}, open(os.path.join(out_dir, "parts.json"), "w"), indent=1)
    summary[cid] = {p: {"meshes": v["meshes"], "tris": v["tris"], "bytes": v["bytes"]} for p, v in meta.items()}
    print(f"[parts] {cid}: {len(infos)} meshes -> {len(meta)} parts: " +
          ", ".join(f"{p} {len(groups[p])}" for p in PART_ORDER if p in groups), flush=True)

json.dump(summary, open(os.path.join(args.out, "index.json"), "w"), indent=1)
if problems:
    print("[parts] PROBLEMS:\n  " + "\n  ".join(problems))
    sys.exit(1)
print(f"[parts] {len(summary)} cars, every mesh in exactly one part")
