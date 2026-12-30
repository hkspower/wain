#!/usr/bin/env python3
"""Flagship hero stills of the new cars, by the numbers in .claude/skills/render-cars/SKILL.md.

    # 1. the cars out of the game: its paint values and its own wheels
    npx next dev -p 3000 &
    node tools/shots/export-cars.mjs --only zeta-300,kaiju-r,... --out <dir>
    # 2. the same bodies from their source files, four-sided panels kept
    python3.13 tools/blender/import_blend_cars.py --out <dir>/src --whole --save-blend <file.blend>:<id>:<length> ...
    # 3. the stills
    python3.13 tools/blender/render_flagship.py --dir <dir> --only zeta-300 --preview
    python3.13 tools/blender/render_flagship.py --dir <dir>                      # all of them, 3840x2160

A hero car is a capture-only copy with more detail than the one that races (skill, section 9).
Here that means: the source body smoothed (its panels are quads; the game's file is triangles),
the wheels and the paint colour the game gives the car, lamps you can see into, dark glass over a
simple cabin, and paint built in the skill's three layers. Nothing here changes the game.

Frame: studio.py's. Metres, Z up, nose toward -Y, the +X flank is the one the camera sees.
"""
import argparse, json, math, os, sys, time

import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, "/home/user/wain/tools/blender")
import studio as studio_def  # noqa: E402
import version  # noqa: E402

version.require()
ap = argparse.ArgumentParser()
ap.add_argument("--dir", required=True, help="holds glb/<id>.glb and cars.json (export-cars.mjs) and src/blend/<id>.blend (import_blend_cars.py --save-blend)")
ap.add_argument("--only", default="", help="comma-separated car ids (default: every src/blend file)")
ap.add_argument("--shot", choices=("hero", "rear", "side"), default="hero")
ap.add_argument("--out", required=True)
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=192)
ap.add_argument("--preview", action="store_true", help="960x540 at 32 samples")
ap.add_argument("--draft", action="store_true", help="640x360 at 16 samples, to look over a whole set")
ap.add_argument("--crop", default="", help="render only this part of the frame at full size: x0,y0,x1,y1 as fractions, y down")
ap.add_argument("--smooth", type=int, default=2, help="subdivision level of the body")
ap.add_argument("--exposure", type=float, default=studio_def.GAME_EXPOSURE_EV)
ap.add_argument("--force", action="store_true")
ap.add_argument("--keep-blend", default="", help="save the finished scene to this .blend")
args = ap.parse_args()
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32
if args.draft:
    args.width, args.height, args.samples = 640, 360, 16

# Section 8: a front three-quarter, 30 to 45 degrees round from the nose, low, on a long lens.
SHOTS = {"hero": (36.0, 0.52, 100.0), "rear": (147.0, 0.60, 100.0), "side": (90.0, 0.50, 135.0)}   # azimuth, camera height as a share of the car's, lens mm
# Section 3, finish table. The factory finish is the car's own (src/game/mods.ts).
FINISH = {
    "gloss": {"metal": 0.75, "rough": 0.36, "coat": 1.0, "coat_rough": 0.025, "flake": 0.16},
    "satin": {"metal": 0.70, "rough": 0.42, "coat": 0.8, "coat_rough": 0.28, "flake": 0.10},
    "matte": {"metal": 0.30, "rough": 0.55, "coat": 0.0, "coat_rough": 0.40, "flake": 0.0},
}


def log(*a):
    print("[hero]", *a, flush=True)


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    h = int(h.lstrip("#"), 16) if isinstance(h, str) else int(h)
    return tuple(lin(((h >> s) & 255) / 255) for s in (16, 8, 0))


def role(m):
    return m.name.split(".")[0] if m else ""


def bsdf_of(m):
    return next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m and m.node_tree else None


def new_mat(name, color=(0.5, 0.5, 0.5), metal=0.0, rough=0.5, coat=0.0, coat_rough=0.03, spec=0.5):
    m = bpy.data.materials.new(name)
    b = bsdf_of(m)
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = coat_rough
    b.inputs["Specular IOR Level"].default_value = spec
    return m


def world_box(objs):
    mn, mx = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            mn, mx = Vector(map(min, mn, p)), Vector(map(max, mx, p))
    return mn, mx


# ---- Materials -----------------------------------------------------------------------------------

def paint_material(rgb, finish):
    """Section 3, "Paint glow": a coloured base that deepens toward the edges, fine flakes in the
    base only, and a sharp clear coat over the top with the faintest orange peel in it."""
    f = FINISH[finish]
    m = new_mat("hero-paint", rgb, f["metal"], f["rough"], f["coat"], f["coat_rough"])
    nt, b = m.node_tree, bsdf_of(m)
    n = nt.nodes
    # Darker and richer at grazing angles (Fresnel exponent about 4).
    lw = n.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
    p = n.new("ShaderNodeMath"); p.operation = "POWER"; p.inputs[1].default_value = 3.0
    nt.links.new(lw.outputs["Facing"], p.inputs[0])
    mean = sum(rgb) / 3
    edge = tuple(max(0.0, (c + (c - mean) * 0.35) * 0.45) for c in rgb)
    mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"
    mix.inputs[6].default_value = (*rgb, 1.0); mix.inputs[7].default_value = (*edge, 1.0)
    nt.links.new(p.outputs[0], mix.inputs[0]); nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    tc = n.new("ShaderNodeTexCoord")
    geo = n.new("ShaderNodeNewGeometry")
    if f["flake"] > 0:
        # One tilted facet per cell, 450 cells to the metre.
        vor = n.new("ShaderNodeTexVoronoi"); vor.voronoi_dimensions = "3D"; vor.inputs["Scale"].default_value = 450.0
        nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
        sub = n.new("ShaderNodeVectorMath"); sub.operation = "SUBTRACT"; sub.inputs[1].default_value = (0.5, 0.5, 0.5)
        nt.links.new(vor.outputs["Color"], sub.inputs[0])
        sc = n.new("ShaderNodeVectorMath"); sc.operation = "SCALE"; sc.inputs["Scale"].default_value = f["flake"] * 2
        nt.links.new(sub.outputs[0], sc.inputs[0])
        add = n.new("ShaderNodeVectorMath"); add.operation = "ADD"
        nt.links.new(geo.outputs["Normal"], add.inputs[0]); nt.links.new(sc.outputs[0], add.inputs[1])
        nm = n.new("ShaderNodeVectorMath"); nm.operation = "NORMALIZE"
        nt.links.new(add.outputs[0], nm.inputs[0]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
    if f["coat"] > 0:
        # Orange peel: a 3 cm wave, only ever visible as a ripple in the sharpest reflection.
        noise = n.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 34.0; noise.inputs["Detail"].default_value = 1.0
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.03; bump.inputs["Distance"].default_value = 0.002
        nt.links.new(noise.outputs[0], bump.inputs["Height"]); nt.links.new(bump.outputs["Normal"], b.inputs["Coat Normal"])
    # The inside of a body shell is dark lining, not paint.
    out = next(x for x in n if x.type == "OUTPUT_MATERIAL")
    dark = n.new("ShaderNodeBsdfDiffuse"); dark.inputs["Color"].default_value = (0.006, 0.006, 0.007, 1.0)
    ms = n.new("ShaderNodeMixShader")
    nt.links.new(geo.outputs["Backfacing"], ms.inputs[0]); nt.links.new(b.outputs[0], ms.inputs[1]); nt.links.new(dark.outputs[0], ms.inputs[2])
    nt.links.new(ms.outputs[0], out.inputs["Surface"])
    return m


def glass_material(name, tint, clear):
    """Thin tinted glass: a sharp reflection on top of what shows through, `clear` of it."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree; n = nt.nodes; n.clear()
    out = n.new("ShaderNodeOutputMaterial")
    tr = n.new("ShaderNodeBsdfTransparent"); tr.inputs["Color"].default_value = (*(clear * t for t in tint), 1.0)
    gl = n.new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value = 0.012; gl.inputs["Color"].default_value = (1, 1, 1, 1)
    fr = n.new("ShaderNodeFresnel"); fr.inputs["IOR"].default_value = 1.52
    ms = n.new("ShaderNodeMixShader")
    nt.links.new(fr.outputs[0], ms.inputs[0]); nt.links.new(tr.outputs[0], ms.inputs[1]); nt.links.new(gl.outputs[0], ms.inputs[2])
    nt.links.new(ms.outputs[0], out.inputs["Surface"])
    return m


def lamp_material(name, color, strength, base=(0.9, 0.9, 0.9), profile=((0.0, 1.0), (0.34, 0.75), (0.5, 0.16), (0.8, 0.12), (0.88, 0.42), (1.0, 0.30))):
    """A lit element. `profile` is its brightness from the middle of each lamp disc (0) to its rim (1):
    a projector is hottest at the centre with a glowing ring, never one flat white disc (section 6)."""
    m = new_mat(name, base, 0.0, 0.2)
    nt, b = m.node_tree, bsdf_of(m)
    b.inputs["Emission Color"].default_value = (*color, 1.0)
    at = nt.nodes.new("ShaderNodeAttribute"); at.attribute_name = "lamp_c"
    rad = nt.nodes.new("ShaderNodeAttribute"); rad.attribute_name = "lamp_r"
    tc = nt.nodes.new("ShaderNodeTexCoord")
    dist = nt.nodes.new("ShaderNodeVectorMath"); dist.operation = "DISTANCE"
    nt.links.new(tc.outputs["Object"], dist.inputs[0]); nt.links.new(at.outputs["Vector"], dist.inputs[1])
    div = nt.nodes.new("ShaderNodeMath"); div.operation = "DIVIDE"; div.use_clamp = True
    nt.links.new(dist.outputs["Value"], div.inputs[0]); nt.links.new(rad.outputs["Fac"], div.inputs[1])
    ramp = nt.nodes.new("ShaderNodeValToRGB"); cr = ramp.color_ramp
    while len(cr.elements) < len(profile):
        cr.elements.new(0.5)
    for e, (pos, v) in zip(cr.elements, profile):
        e.position = pos; e.color = (v, v, v, 1.0)
    nt.links.new(div.outputs[0], ramp.inputs[0])
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = strength
    nt.links.new(ramp.outputs[0], mul.inputs[0]); nt.links.new(mul.outputs[0], b.inputs["Emission Strength"])
    m.cycles.emission_sampling = "NONE"
    return m


def mark_lamps(o, names):
    """Give every face of a lamp element the centre and radius of the joined patch it belongs to."""
    me = o.data
    want = {i for i, m in enumerate(me.materials) if role(m) in names}
    if not want:
        return 0
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    cl = bm.faces.layers.float_vector.new("lamp_c"); rl = bm.faces.layers.float.new("lamp_r")
    todo = {f.index for f in bm.faces if f.material_index in want}; n = 0
    while todo:
        start = todo.pop(); patch = [start]; stack = [start]
        while stack:
            for e in bm.faces[stack.pop()].edges:
                for g in e.link_faces:
                    if g.index in todo:
                        todo.discard(g.index); patch.append(g.index); stack.append(g.index)
        pts = [v.co for i in patch for v in bm.faces[i].verts]
        lo, hi = Vector(map(min, *pts)), Vector(map(max, *pts)); c = (lo + hi) / 2
        r = max((p - c).length for p in pts)
        for i in patch:
            bm.faces[i][cl] = c; bm.faces[i][rl] = max(r, 1e-4)
        n += 1
    bm.to_mesh(me); bm.free()
    return n


# ---- The car -------------------------------------------------------------------------------------

def window_faces(o, H):
    """The faces of the pack's one gloss-black material that are window glass and not trim: joined
    patches whose middle is above the belt line. Returns {face index}."""
    me = o.data
    dark = {i for i, m in enumerate(me.materials) if role(m) == "Screens"}
    if not dark:
        return set()
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    todo = {f.index for f in bm.faces if f.material_index in dark}
    glass = set()
    while todo:
        start = todo.pop(); patch = [start]; stack = [start]
        while stack:
            f = bm.faces[stack.pop()]
            for e in f.edges:
                for g in e.link_faces:
                    if g.index in todo:
                        todo.discard(g.index); patch.append(g.index); stack.append(g.index)
        area = sum(bm.faces[i].calc_area() for i in patch)
        z = sum((o.matrix_world @ bm.faces[i].calc_center_median()).z * bm.faces[i].calc_area() for i in patch) / max(area, 1e-9)
        if z > 0.62 * H and area > 0.04:
            glass.update(patch)
    bm.free()
    return glass


def smooth_body(o, level):
    """Round the faceted outline. The panels are quads, so one or two rounds of subdivision give
    smooth arches and rooflines; edges sharper than 32 degrees are creased, which leaves a small
    radius on them (section 2: no edge is razor sharp), and the outline of a window is held."""
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    layer = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")
    for e in bm.edges:
        if len(e.link_faces) == 2:
            a = e.calc_face_angle(0.0)
            c = 0.0
            if a > math.radians(32):
                c = min(1.0, 0.72 + (math.degrees(a) - 32) / 180)
            if e.link_faces[0].material_index != e.link_faces[1].material_index:
                c = max(c, 0.75)
            e[layer] = c
        else:
            e[layer] = 0.55
    bm.to_mesh(me); bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    if level > 0:
        s = o.modifiers.new("hero-smooth", "SUBSURF")
        s.levels = 0; s.render_levels = level; s.boundary_smooth = "PRESERVE_CORNERS"; s.use_limit_surface = True


def load_car(cid, rec):
    """The hero car: source body, the game's wheels, hero materials. Returns its mesh objects."""
    src = os.path.join(args.dir, "src", "blend", f"{cid}.blend")
    with bpy.data.libraries.load(src, link=False) as (have, want):
        want.objects = list(have.objects)
    objs = [o for o in want.objects if o and o.type == "MESH"]
    for o in objs:
        bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    wheels = [o for o in objs if o.name.startswith("wheel-")]
    centres = [(o.matrix_world.translation.copy(), max(o.dimensions) / 2) for o in wheels]
    body = [o for o in objs if o not in wheels]
    mn, mx = world_box(body)
    H = mx.z

    # The game's own wheels, already in the car's rim finish, standing where the source's stood.
    glb = os.path.join(args.dir, "glb", f"{cid}.glb")
    paint_rgb = hex_lin(rec["color"]) if rec else (0.27, 0.28, 0.30)
    finish = "gloss"
    kept = []
    if os.path.exists(glb):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=glb, import_pack_images=True, merge_vertices=False, import_shading="NORMALS")
        bpy.context.view_layer.update()
        # The finish is the one the game DRAWS, read off its paint: the imported-body cars all
        # come out gloss, whatever finish their records name (src/game/wholecar.ts).
        gp = next((bsdf_of(m) for o in bpy.data.objects if o not in before and o.type == "MESH" for m in o.data.materials if role(m) == "paint"), None)
        if gp:
            cw, cr = gp.inputs["Coat Weight"].default_value, gp.inputs["Coat Roughness"].default_value
            finish = "gloss" if cw > 0.8 and cr < 0.15 else "satin" if cw > 0.2 else "matte"
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.type != "MESH":
                continue
            p0, p1 = world_box([o]); c = (p0 + p1) / 2
            at_wheel = any((c - w).length < 0.30 and max(p1 - p0) < 2.6 * r for w, r in centres)
            if at_wheel and any(role(m).startswith(("tire", "rim", "disc", "caliper", "hub", "lug", "wheel", "rotor", "nut")) for m in o.data.materials):
                kept.append(o)
            else:
                bpy.data.objects.remove(o, do_unlink=True)
    game_wheels = len([o for o in kept if any(role(m).startswith("tire") for m in o.data.materials)]) >= len(wheels) > 0
    if game_wheels:
        for o in wheels:
            bpy.data.objects.remove(o, do_unlink=True)
    else:
        for o in kept:
            bpy.data.objects.remove(o, do_unlink=True)
        kept = wheels

    paint = paint_material(paint_rgb, finish)
    trim = new_mat("hero-trim", hex_lin("#1c1d20"), 0.0, 0.30, 1.0, 0.05)
    window = glass_material("hero-window", (0.62, 0.70, 0.74), 0.34)
    cover = glass_material("hero-lamp-cover", (0.94, 0.97, 1.0), 0.93)
    chrome = new_mat("hero-reflector", (0.62, 0.62, 0.64), 1.0, 0.14)
    head = lamp_material("hero-headlamp", (1.0, 0.95, 0.87), 7.0)
    tail = lamp_material("hero-taillamp", (1.0, 0.035, 0.02), 4.0, (0.35, 0.004, 0.004), ((0.0, 0.85), (0.3, 0.6), (0.45, 0.35), (0.7, 0.4), (0.86, 1.0), (1.0, 0.8)))
    amber = lamp_material("hero-indicator", (1.0, 0.33, 0.02), 1.4, (0.8, 0.25, 0.02))
    carbon = new_mat("hero-carbon", hex_lin("#1a1b1d"), 0.0, 0.36, 1.0, 0.04)
    rubber = new_mat("hero-tyre", hex_lin("#232325"), 0.0, 0.82, spec=0.3)
    swap = {"paint": paint, "Screens": trim, "headlamp-lens": head, "taillamp-lens": tail, "indicator": amber,
            "carbon": carbon, "glass": cover, "rim-dark": chrome, "tire": rubber}
    for o in body:
        lamps = mark_lamps(o, ("headlamp-lens", "taillamp-lens", "indicator"))
        panes = window_faces(o, H)
        if panes:
            o.data.materials.append(window); k = len(o.data.materials) - 1
            for i in panes:
                o.data.polygons[i].material_index = k
        for i, m in enumerate(o.data.materials):
            if role(m) in swap:
                o.data.materials[i] = swap[role(m)]
        is_shell = any(m is paint or m is carbon for m in o.data.materials)
        smooth_body(o, args.smooth if is_shell else 0)
        log(f"  {o.name}: {len(o.data.polygons)} faces, {len(panes)} window faces, {lamps} lamp elements, {'smoothed' if is_shell else 'as modelled'}, {sorted({role(m) for m in o.data.materials if m})}")
    if kept is wheels:
        rim = new_mat("hero-rim", (0.42, 0.43, 0.45), 1.0, 0.28)
        for o in kept:
            for i, m in enumerate(o.data.materials):
                o.data.materials[i] = rubber if role(m) == "tire" else rim
    log(f"{cid}: {(mx - mn).x:.2f} x {(mx - mn).y:.2f} x {mx.z:.2f} m, {finish} paint {tuple(round(c, 3) for c in paint_rgb)}, wheels: {'the game' if game_wheels else 'the model'}'s, {len(kept)} parts")
    return body + kept


# ---- The studio (section 9, "Studio", black cove) --------------------------------------------------

def strip(name, at, target, length, width, radiance, color, along):
    """A rectangular light of a given brightness (W/m2/sr): what a panel mirrors is the brightness,
    so that is what is set, and the power follows from the size. `along` is the way its long side runs."""
    d = bpy.data.lights.new(name, "AREA")
    d.shape = "RECTANGLE"; d.size = length; d.size_y = width
    d.energy = radiance * math.pi * length * width
    d.color = color
    # A real softbox is brightest in the middle. The falloff gives a highlight a soft edge
    # instead of a hard white bar (u and v run 0 to 1 across the light).
    d.use_nodes = True
    nt = d.node_tree; em = next(n for n in nt.nodes if n.type == "EMISSION")
    par = nt.nodes.new("ShaderNodeNewGeometry"); sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(par.outputs["Parametric"], sep.inputs[0])
    halves = []
    for k, power in ((0, 0.45), (1, 0.8)):
        inv = nt.nodes.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0
        nt.links.new(sep.outputs[k], inv.inputs[1])
        mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
        nt.links.new(sep.outputs[k], mul.inputs[0]); nt.links.new(inv.outputs[0], mul.inputs[1])
        four = nt.nodes.new("ShaderNodeMath"); four.operation = "MULTIPLY"; four.inputs[1].default_value = 4.0
        nt.links.new(mul.outputs[0], four.inputs[0])
        pw = nt.nodes.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = power; pw.use_clamp = True
        nt.links.new(four.outputs[0], pw.inputs[0]); halves.append(pw)
    prod = nt.nodes.new("ShaderNodeMath"); prod.operation = "MULTIPLY"
    nt.links.new(halves[0].outputs[0], prod.inputs[0]); nt.links.new(halves[1].outputs[0], prod.inputs[1])
    nt.links.new(prod.outputs[0], em.inputs["Strength"])
    o = bpy.data.objects.new(name, d); bpy.context.scene.collection.objects.link(o)
    o.location = at
    fwd = (Vector(target) - Vector(at)).normalized()
    x = (Vector(along) - fwd * Vector(along).dot(fwd)).normalized()
    o.rotation_euler = Matrix((x, fwd.cross(x) * -1.0, -fwd)).transposed().to_euler()
    o.visible_camera = False
    return o


def studio(objs, az, L, W, H):
    sc = bpy.context.scene
    vx, vy = math.sin(math.radians(az)), -math.cos(math.radians(az))        # from the car toward the camera
    # Floor and back wall in one sweep, dark and a touch blue: section 7 keeps the night at sRGB 10 to 25.
    cove = new_mat("cove", (0.0075, 0.009, 0.013), 0.0, 0.26, spec=0.45)
    nt = cove.node_tree; b = bsdf_of(cove)
    tc = nt.nodes.new("ShaderNodeTexCoord"); no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 1.6; no.inputs["Detail"].default_value = 6.0
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = 0.35; mr.inputs[2].default_value = 0.65; mr.inputs[3].default_value = 0.22; mr.inputs[4].default_value = 0.32
    nt.links.new(tc.outputs["Object"], no.inputs["Vector"]); nt.links.new(no.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Roughness"])
    R, back, prof = 7.0, 15.0, []
    for i in range(3):
        prof.append((-30.0 + i * (30.0 + back - R) / 2, 0.0))
    for i in range(1, 17):
        t = i / 16 * math.pi / 2
        prof.append((back - R + R * math.sin(t), R - R * math.cos(t)))
    prof.append((back, 26.0))
    v, f = [], []
    for d, z in prof:
        for s in (-45.0, 45.0):
            v.append((-vx * d + -vy * s, -vy * d + vx * s, z))
    for i in range(len(prof) - 1):
        f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    me = bpy.data.meshes.new("cove"); me.from_pydata(v, [], f); me.materials.append(cove)
    for p in me.polygons:
        p.use_smooth = True
    wall = bpy.data.objects.new("cove", me); sc.collection.objects.link(wall)

    cool, white, amber = (0.86, 0.92, 1.0), (1.0, 0.975, 0.94), (1.0, 0.50, 0.14)
    lane = (0.0, 1.0, 0.0)
    # Where each strip must stand is where the camera's line bounces to off each face of the car:
    # off the flank to (vx, -vy), off the nose or tail to (-vx, vy), off the top to (-vx, -vy).
    side = Vector((W / 2, 0.0, 0.0))
    end = Vector((0.0, math.copysign(L / 2, vy), 0.0))
    # The overhead key, 4 x 1.5 m, above and a little ahead of the car: the light on the tops.
    strip("Key", (0.5 * vx, 0.9 * vy, H + 2.1), (0.0, 0.0, 0.5 * H), 4.0, 1.5, 11.0, white, lane)
    # The same light again for the floor alone, without its mirror image: on a glossy floor the
    # key's reflection is a grey smear, and what the floor needs from it is the car's shadow.
    fk = strip("KeyFloor", (0.5 * vx, 0.9 * vy, H + 2.1), (0.0, 0.0, 0.5 * H), 4.0, 1.5, 11.0, white, lane)
    fk.visible_glossy = False
    # Rims are metal: with nothing at wheel height to mirror they are black with bright edges.
    strip("Wheels", side + Vector((vx * 4.6, -vy * 4.6, 0.42)), side + Vector((0, 0, 0.32)), 6.0, 0.75, 6.0, white, lane)
    strip("WheelsLow", side + Vector((vx * 2.2, vy * 2.0, 0.9)), side + Vector((0, vy * 0.6, 0.32)), 2.6, 0.7, 4.0, white, lane)
    # Shoulder and sill: two long thin lights beside the car, seen in the doors.
    strip("Shoulder", side + Vector((vx * 5.6, -vy * 5.6, H * 1.35)), side + Vector((0, 0, 0.62 * H)), 6.5, 0.42, 13.0, cool, lane)
    strip("Sill", side + Vector((vx * 5.6, -vy * 5.6, 0.16 * H)), side + Vector((0, 0, 0.30 * H)), 6.5, 0.10, 8.0, cool, lane)
    # The face of the car: one soft card, wide and dim, so the nose has a gradient and not a hot spot.
    strip("Face", end + Vector((-vx * 4.8, vy * 4.8, 1.25 * H)), end + Vector((0, 0, 0.45 * H)), 3.4, 1.1, 5.0, white, (vy, vx, 0.0))
    # Roofline and wing, from behind.
    strip("Rim", (-vx * 3.4, -vy * 5.2, H + 2.6), (0.0, -0.1 * L * vy, 0.8 * H), 5.0, 0.45, 26.0, cool, (vy, -vx, 0.0))
    # The road's sodium, low from behind on the far side: a warm edge that ties the set to the game.
    strip("Sodium", (-vx * 5.0 + 1.5 * vy, -vy * 2.2 - 1.5 * vx, 0.75 * H), (0.0, 0.0, 0.5 * H), 2.6, 0.5, 10.0, amber, lane)
    # The glow on the wall behind the car: it draws the car's outline, and lights nothing else.
    glow = strip("Glow", (-vx * 7.0, -vy * 7.0, 0.5), (-vx * 14.8, -vy * 14.8, 3.2), 7.0, 1.2, 150.0, (0.50, 0.66, 1.0), (vy, -vx, 0.0))
    only = bpy.data.collections.new("wall-only"); only.objects.link(wall)
    glow.light_linking.receiver_collection = only
    # The strips are for the paint: on a glossy floor their mirror images are bright bars.
    off = bpy.data.collections.new("not-the-floor"); off.objects.link(wall)
    off.collection_objects[0].light_linking.link_state = "EXCLUDE"
    for n in ("Key", "Shoulder", "Sill", "Face", "Rim", "Sodium"):
        bpy.data.objects[n].light_linking.receiver_collection = off
    fk.light_linking.receiver_collection = only
    rims = bpy.data.collections.new("wheels-only")
    for o in objs:
        if any(role(m).startswith(("tire", "hero-tyre", "rim", "hero-rim", "disc", "caliper", "hub", "lug")) for m in o.data.materials):
            rims.objects.link(o)
    for n in ("Wheels", "WheelsLow"):
        bpy.data.objects[n].light_linking.receiver_collection = rims
    w = bpy.data.worlds.new("World"); sc.world = w
    bg = next(x for x in w.node_tree.nodes if x.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.004, 0.005, 0.008, 1.0); bg.inputs["Strength"].default_value = 1.0


def camera(objs, az, share, lens, H):
    """Fit the car itself (its points, not its box) to the frame: 80% of the width, a little low."""
    import numpy as np
    sc = bpy.context.scene
    pts = []
    for o in objs:
        co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world); co = co.reshape(-1, 3)[:: max(1, len(o.data.vertices) // 3000)]
        pts.append(co @ M[:3, :3].T + M[:3, 3])
    P = np.concatenate(pts)
    cz = share * H
    out = np.array([math.sin(math.radians(az)), -math.cos(math.radians(az)), 0.0])
    aim = np.array([0.0, 0.0, 0.46 * H]); dist = 12.0
    asp = args.width / args.height
    for _ in range(24):
        eye = np.array([out[0] * dist, out[1] * dist, cz])
        fwd = aim - eye; fwd /= np.linalg.norm(fwd)
        rt = np.cross(fwd, [0, 0, 1.0]); rt /= np.linalg.norm(rt); up = np.cross(rt, fwd)
        d = P - eye; z = d @ fwd
        x, y = (d @ rt) / z * lens / 36.0, (d @ up) / z * lens / 36.0 * asp
        w, h = x.max() - x.min(), y.max() - y.min()
        aim = aim + rt * ((x.max() + x.min()) / 2) * dist * 36.0 / lens + up * ((y.max() + y.min()) / 2 + 0.035) * dist * 36.0 / lens / asp
        dist *= max(w / 0.80, h / 0.66)
    c = bpy.data.cameras.new("Cam"); c.lens = lens; c.sensor_width = 36.0; c.clip_end = 200.0
    o = bpy.data.objects.new("Cam", c); sc.collection.objects.link(o); sc.camera = o
    o.location = eye.tolist()
    o.rotation_euler = Vector(fwd.tolist()).to_track_quat("-Z", "Y").to_euler()
    log(f"camera {dist:.1f} m off, {cz:.2f} m up, {lens:.0f} mm; the car fills {w:.2f} x {h:.2f} of the frame")


def configure(path):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.device = "CPU"; cy.samples = args.samples; cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.03 if args.preview or args.draft else 0.008
    cy.max_bounces = 12; cy.diffuse_bounces = 3; cy.glossy_bounces = 6; cy.transmission_bounces = 6; cy.transparent_max_bounces = 16
    cy.caustics_reflective = cy.caustics_refractive = False
    cy.sample_clamp_indirect = 10.0
    cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"; cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    cy.denoising_prefilter = "ACCURATE"; cy.denoising_quality = "HIGH"
    cy.use_light_tree = True; cy.filter_width = 1.2
    vs = sc.view_settings
    vs.view_transform = "ACES 1.3"; vs.look = "None"; vs.exposure = args.exposure; vs.gamma = 1.0
    sc.display_settings.display_device = "sRGB"
    r = sc.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = args.width, args.height, 100
    r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGB"; r.image_settings.color_depth = "8"
    r.filepath = path
    if args.crop:
        x0, y0, x1, y1 = (float(v) for v in args.crop.split(","))
        r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0, x1, 1 - y1, 1 - y0


def one(cid, rec):
    out = os.path.abspath(os.path.join(args.out, f"{cid}-{args.shot}{'-crop' if args.crop else ''}.png"))
    if os.path.exists(out) and not args.force:
        log(f"{cid}: {out} is there already, skipped (--force to redo)")
        return
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs = load_car(cid, rec)
    bpy.context.view_layer.update()
    mn, mx = world_box(objs)
    az, share, lens = SHOTS[args.shot]
    L, W, H = mx.y - mn.y, mx.x - mn.x, mx.z
    studio(objs, az, L, W, H)
    camera(objs, az, share, lens, H)
    configure(out + ".part.png")
    if args.keep_blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.keep_blend), copy=True)
    t1 = time.time()
    bpy.ops.render.render(write_still=True)
    os.replace(out + ".part.png", out)
    log(f"{cid}: {args.width}x{args.height} at {args.samples} samples in {time.time() - t1:.0f} s (set up in {t1 - t0:.0f} s) -> {out}")


recs = {r["id"]: r for r in json.load(open(os.path.join(args.dir, "cars.json")))} if os.path.exists(os.path.join(args.dir, "cars.json")) else {}
ids = [i for i in args.only.split(",") if i] or sorted(f[:-6] for f in os.listdir(os.path.join(args.dir, "src", "blend")) if f.endswith(".blend"))
os.makedirs(args.out, exist_ok=True)
bad = []
for cid in ids:
    try:
        one(cid, recs.get(cid))
    except Exception as err:  # one car must not end the set
        import traceback
        traceback.print_exc()
        log(f"{cid}: FAILED: {err}"); bad.append(cid)
log(f"{len(ids) - len(bad)} of {len(ids)} cars" + (f"; failed: {', '.join(bad)}" if bad else ""))
sys.exit(1 if bad else 0)
