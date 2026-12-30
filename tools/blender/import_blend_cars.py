"""Turn third-party car .blend files into game-frame GLBs that render_cars.py can shoot.

    python3.13 tools/blender/import_blend_cars.py --out <dir> file.blend[:id[:length_m]] ...

For each .blend: keep the meshes, unlink every image texture (the packs ship
their small colour jpgs outside the .blend, so they arrive missing and Blender
paints them magenta) and keep each material's plain colour, rename the
materials to the names the game uses so render_cars.py gives them the game's
paint, glass, tyre and lamp recipes, put the car in the game's frame (nose -Y,
+Z up, centred on X and Y, wheels' lowest point on z=0), scale it to a game
length, and write <out>/glb/<id>.glb plus <out>/cars.json.

The source file is only read; nothing is saved back to it.
"""
import argparse, json, math, os, re, sys
import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True)
ap.add_argument("--whole", action="store_true", help="name and re-centre the four wheels (wheel-front-left, ...) so the game can spin and steer them")
ap.add_argument("--save-blend", action="store_true", help="also save <out>/blend/<id>.blend: the same car in the same frame with its four-sided panels kept, for tools/blender/render_flagship.py to smooth (a glTF is triangles only)")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args, files = ap.parse_known_args(argv)

# Source material name (lower case) -> the name the game's exporter gives that surface.
RENAME = {
    "body": "paint", "body.01": "paint", "car paint": "paint",
    "glass": "glass",
    "tyre": "tire", "wheels": "rim-dark",
    "light": "headlamp-lens", "front light": "headlamp-lens", "lights": "headlamp-lens",
    "red light": "taillamp-lens", "back light": "taillamp-lens", "orage light": "indicator",
    "carbon": "carbon", "grill": "grille-mesh", "exhaust": "exhaust-tip-titanium",
    "texture_atlas": "paint", "extras": "paint", "extra": "paint",
}


# What each role looks like once the pack's textures are gone: base colour, metallic, roughness.
ROLE = {
    "glass": ((0.003, 0.004, 0.006, 1.0), 0.0, 0.12),
    "tire": ((0.045, 0.045, 0.048, 1.0), 0.0, 0.62),   # rubber: dark grey with a soft sheen, so the tyre keeps its shape in light
    "rim-dark": ((0.55, 0.55, 0.58, 1.0), 0.9, 0.3),
    "headlamp-lens": ((0.95, 0.9, 0.75, 1.0), 0.0, 0.1),
    "taillamp-lens": ((0.7, 0.02, 0.02, 1.0), 0.0, 0.2),
    "indicator": ((1.0, 0.45, 0.05, 1.0), 0.0, 0.2),
    "carbon": ((0.02, 0.02, 0.025, 1.0), 0.3, 0.35),
    "grille-mesh": ((0.03, 0.03, 0.035, 1.0), 0.6, 0.4),
    "exhaust-tip-titanium": ((0.45, 0.45, 0.5, 1.0), 0.9, 0.3),
}


def hex_rgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, 1.0)


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def centre_y(names):
    ys = []
    for o in bpy.data.objects:
        if o.type == "MESH" and any(n in o.name.lower() for n in names) and "light" in o.name.lower():
            ps = [o.matrix_world @ Vector(c) for c in o.bound_box]
            ys.append(sum(p.y for p in ps) / 8)
    return sum(ys) / len(ys) if ys else None


def bounds(objs):
    mn = Vector((1e9,) * 3)
    mx = Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p))
            mx = Vector(map(max, mx, p))
    return mn, mx


records = []
os.makedirs(os.path.join(args.out, "glb"), exist_ok=True)
for spec in files:
    parts = spec.split(":")
    path = parts[0]
    cid = parts[1] if len(parts) > 1 and parts[1] else slug(re.sub(r"^[0-9a-f]{8}-", "", os.path.splitext(os.path.basename(path))[0]))
    length = float(parts[2]) if len(parts) > 2 and parts[2] else None
    paint_hex = parts[3] if len(parts) > 3 and parts[3] else "#2a2a30"
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(path), use_scripts=False)   # a downloaded pack: never run its scripts
    # Meshes only.
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    # Detach from parents and bake the transform, so the bounds are the car's.
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # Nose to -Y: the front lamps are the nose.
    fy = centre_y(("front", "font"))
    ry = centre_y(("rear",))
    if fy is not None and ry is not None and fy > ry:
        for o in meshes:
            o.rotation_euler[2] += math.pi
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # Materials: drop missing image textures, keep the colour, rename to the game's names.
    for m in bpy.data.materials:
        if not m.use_nodes or not m.node_tree:
            continue
        nt = m.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        if bsdf is not None:
            for sock in ("Base Color", "Normal", "Roughness", "Metallic"):
                inp = bsdf.inputs[sock]
                for lk in list(inp.links):
                    src = lk.from_node
                    if src.type in ("TEX_IMAGE", "NORMAL_MAP", "TEX_ENVIRONMENT") or sock != "Base Color":
                        nt.links.remove(lk)
        # No image survives: the pack's textures are mostly missing, and the one or two that
        # are packed are 2K roughness maps that would add megabytes to a game download.
        for node in [n for n in nt.nodes if n.type in ("TEX_IMAGE", "NORMAL_MAP")]:
            nt.nodes.remove(node)
        key = m.name.lower()
        key = re.sub(r"\.\d+$", "", key) if key not in RENAME else key
        if key in RENAME:
            m.name = RENAME[key]
        if bsdf is not None:
            # Anything not recognised is gloss-black: the pack's "Screens" material is its windows, bumpers and plastic in one.
            base = m.name.split(".")[0]   # "paint.001" is the same role as "paint"
            col, metal, rough = (hex_rgb(paint_hex), 0.35, 0.25) if base == "paint" else ROLE.get(base, ((0.012, 0.012, 0.014, 1.0), 0.0, 0.22))
            if col is not None:
                bsdf.inputs["Base Color"].default_value = col
                bsdf.inputs["Metallic"].default_value = metal
                bsdf.inputs["Roughness"].default_value = rough
            if base == "glass" and "Specular" in bsdf.inputs:
                bsdf.inputs["Specular"].default_value = 0.08   # tinted glass over a cabin that is not modelled: dark with a faint sheen, not a grey mirror
            if base in ("headlamp-lens", "taillamp-lens", "indicator") and "Emission" in bsdf.inputs:
                bsdf.inputs["Emission"].default_value = col
                bsdf.inputs["Emission Strength"].default_value = 0.6
    # Ground on the wheels, centre on X and Y, scale to the game length.
    wheels = [o for o in meshes if "wheel" in o.name.lower()] or meshes
    wmn, _ = bounds(wheels)
    mn, mx = bounds(meshes)
    scale = (length / (mx.y - mn.y)) if length else 1.0
    cx, cy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
    for o in meshes:
        o.location -= Vector((cx, cy, wmn.z))
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    if scale != 1.0:
        for o in meshes:
            o.location *= scale
            o.scale *= scale
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mn, mx = bounds(meshes)
    if args.whole:
        # Each wheel's origin goes to the middle of the wheel, so rotating the node spins it
        # about its own axle. Named by corner: nose is -Y, the car's left is +X.
        for o in [o for o in meshes if "wheel" in o.name.lower()]:
            ps = [o.matrix_world @ Vector(c) for c in o.bound_box]
            c = sum(ps, Vector()) / 8
            o.name = "wheel-%s-%s" % ("front" if c.y < 0 else "rear", "left" if c.x > 0 else "right")
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.select_set(True)
    if args.save_blend:
        os.makedirs(os.path.join(args.out, "blend"), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(args.out, "blend", f"{cid}.blend")), compress=True, copy=True)
    glb = os.path.join(args.out, "glb", f"{cid}.glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_apply=True,
                              export_yup=True, export_materials="EXPORT")
    records.append({"id": cid, "name": cid.replace("-", " ").title(), "ar": "", "cls": "supercar", "price": 0,
                    "color": int(paint_hex.lstrip("#"), 16), "finish": "gloss", "style": "sedan", "kit": "street", "exhaust": "stock",
                    "lengthM": round(mx.y - mn.y, 2), "stickerNumber": 7})
    print(f"[import] {cid}: {mx.x - mn.x:.2f} x {mx.y - mn.y:.2f} x {mx.z - mn.z:.2f} m -> {glb}")
json.dump(records, open(os.path.join(args.out, "cars.json"), "w"), indent=2)
