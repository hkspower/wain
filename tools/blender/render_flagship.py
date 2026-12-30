#!/usr/bin/env python3
"""Flagship hero stills of the cars, by the numbers in .claude/skills/render-cars/SKILL.md.

    # 1. the cars out of the game: its paint values and its own wheels
    npx next dev -p 3000 &
    node tools/shots/export-cars.mjs --only zeta-300,kaiju-r,... --out <dir>
    # 2. the same bodies from their source files, four-sided panels kept
    python3.13 tools/blender/import_blend_cars.py --out <dir>/src --whole --save-blend <file.blend>:<id>:<length> ...
    # 3. the stills
    python3.13 tools/blender/render_flagship.py --dir <dir> --only zeta-300 --preview
    python3.13 tools/blender/render_flagship.py --dir <dir>                      # all of them, 3840x2160

A car without a source body (the ones the game builds itself, from its lofted shells and its own
trim) needs step 1 only: load_game_car() dresses the car as the game exported it.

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

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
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
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--preview", action="store_true", help="960x540 at 32 samples")
ap.add_argument("--draft", action="store_true", help="640x360 at 16 samples, to look over a whole set")
ap.add_argument("--crop", default="", help="render only this part of the frame at full size: x0,y0,x1,y1 as fractions, y down")
ap.add_argument("--smooth", type=int, default=2, help="subdivision level of the body")
ap.add_argument("--skin", type=float, default=0.008, help="demon-hunter: grid spacing its body is worked out on, in metres")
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
    "gloss": {"metal": 0.75, "rough": 0.36, "coat": 1.0, "coat_rough": 0.025, "flake": 0.05},
    "satin": {"metal": 0.70, "rough": 0.42, "coat": 0.8, "coat_rough": 0.28, "flake": 0.04},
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
    f = dict(FINISH[finish])
    if min(rgb) > 0.55:      # white is a solid colour: with metal in it, it is silver
        f.update(metal=0.06, rough=0.45, flake=0.0)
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
        # One slightly tilted facet per cell, finer than a pixel at 4K: a sheen with some life in
        # it. At the skill's upper numbers (450 to the metre, 0.16) a 4K still shows glitter.
        vor = n.new("ShaderNodeTexVoronoi"); vor.voronoi_dimensions = "3D"; vor.inputs["Scale"].default_value = 800.0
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


def carbon_material(name):
    """Section 5: 2x2 twill, two tones, satin (a gloss wing seen from below is one white mirror).
    The tows are 5 mm, twice a real 3K weave, the most the skill allows: real ones are under two
    pixels wide in these frames."""
    m = new_mat(name, hex_lin("#1a1b1d"), 0.0, 0.42, spec=0.12)
    nt, b = m.node_tree, bsdf_of(m); n = nt.nodes

    def op(kind, a, c=None):
        x = n.new("ShaderNodeMath"); x.operation = kind
        for i, v in enumerate((a, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                x.inputs[i].default_value = v
            else:
                nt.links.new(v, x.inputs[i])
        return x.outputs[0]
    tc, geo = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeNewGeometry")
    p, q = n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], p.inputs[0]); nt.links.new(geo.outputs["True Normal"], q.inputs[0])
    # Laid on each face along the car: the axis the face looks along is the one left out.
    ax, az_ = op("ABSOLUTE", q.outputs[0]), op("ABSOLUTE", q.outputs[2])
    flat = op("GREATER_THAN", az_, 0.6); sideways = op("MULTIPLY", op("GREATER_THAN", ax, 0.6), op("SUBTRACT", 1.0, flat))
    u = op("ADD", op("MULTIPLY", p.outputs[0], op("SUBTRACT", 1.0, sideways)), op("MULTIPLY", p.outputs[2], sideways))
    v = op("ADD", op("MULTIPLY", p.outputs[1], op("MAXIMUM", flat, sideways)), op("MULTIPLY", p.outputs[2], op("SUBTRACT", 1.0, op("MAXIMUM", flat, sideways))))
    cell = op("ADD", op("FLOOR", op("MULTIPLY", op("ADD", u, 50.0), 200.0)), op("FLOOR", op("MULTIPLY", op("ADD", v, 50.0), 200.0)))
    over = op("LESS_THAN", op("MODULO", cell, 4.0), 1.5)
    mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"
    mix.inputs[6].default_value = (*hex_lin("#0d0e10"), 1.0); mix.inputs[7].default_value = (*hex_lin("#1f2024"), 1.0)
    nt.links.new(over, mix.inputs[0]); nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    nt.links.new(op("ADD", 0.36, op("MULTIPLY", over, 0.12)), b.inputs["Roughness"])
    return m


def grille_material(name):
    """A diamond mesh with dark behind it (section 9: grilles have real depth). The models carry a
    blank panel here. Drawn across the car (X) and up (Z), 26 mm from bar to bar."""
    m = new_mat(name, hex_lin("#202124"), 0.0, 0.42)
    nt, b = m.node_tree, bsdf_of(m); n = nt.nodes
    tc, sep = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])

    def op(kind, a, c=None):
        x = n.new("ShaderNodeMath"); x.operation = kind
        for i, v in enumerate((a, c)):
            if isinstance(v, (int, float)):
                x.inputs[i].default_value = v
            elif v is not None:
                nt.links.new(v, x.inputs[i])
        return x.outputs[0]

    def bars(sign):
        run = op("MULTIPLY", op("ADD", op("ADD", sep.outputs[0], op("MULTIPLY", sep.outputs[2], 1.25 * sign)), 40.0), 1 / 0.026)
        return op("ABSOLUTE", op("SUBTRACT", op("FRACT", run), 0.5))      # 0 in the middle of a hole, 0.5 on a bar
    near = op("MAXIMUM", bars(1.0), bars(-1.0))
    ramp = n.new("ShaderNodeMapRange"); ramp.interpolation_type = "SMOOTHSTEP"
    ramp.inputs[1].default_value = 0.36; ramp.inputs[2].default_value = 0.42
    nt.links.new(near, ramp.inputs[0]); bar = ramp.outputs[0]
    mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"
    mix.inputs[6].default_value = (0.0012, 0.0012, 0.0014, 1.0); mix.inputs[7].default_value = (*hex_lin("#26272a"), 1.0)
    nt.links.new(bar, mix.inputs[0]); nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    nt.links.new(op("MULTIPLY", bar, 0.5), b.inputs["Specular IOR Level"])      # a hole mirrors nothing
    bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.7; bump.inputs["Distance"].default_value = 0.004
    nt.links.new(bar, bump.inputs["Height"]); nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def glass_material(name, tint, clear, sheen=1.0):
    """Thin tinted glass: a sharp reflection on top of what shows through, `clear` of it. `sheen`
    under 1 dims the reflection, as an anti-glare film does, so a softbox does not hide the cabin."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree; n = nt.nodes; n.clear()
    out = n.new("ShaderNodeOutputMaterial")
    tr = n.new("ShaderNodeBsdfTransparent"); tr.inputs["Color"].default_value = (*(clear * t for t in tint), 1.0)
    gl = n.new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value = 0.012; gl.inputs["Color"].default_value = (*(3 * [sheen]), 1.0)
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
        # A long element is a light guide, lit evenly along its length; only a round one is a projector.
        d = sorted(hi - lo, reverse=True)
        if d[0] > 1.7 * d[1]:
            r = 1000.0
        for i in patch:
            bm.faces[i][cl] = c; bm.faces[i][rl] = max(r, 1e-4)
        n += 1
    bm.to_mesh(me); bm.free()
    return n


# ---- The car -------------------------------------------------------------------------------------

ROOF = {"demon-hunter": 1.18}         # the lights and the camera follow the roof, not the tips of a tall wing
FLAT_SIDED = {"truck"}                # folded steel: it is meant to have flat panels and hard edges
CAB_END = {"jahra-pickup": 0.89}      # metres back from the middle: past it is the bed and its bar, not the cab


def window_faces(o, H, glass_slot, band_slot, grille_slot, cab_end=99.0):
    """The faces of the pack's one gloss-black material that are window glass and not trim: joined
    patches whose middle is above the belt line. They take the glass material, and the outer 2 cm
    of each pane a black band: the rubber seal and the ceramic edge every bonded window has.
    A dark patch low on the nose and facing forward is an air intake, and takes the grille.
    Returns the world points of the glass."""
    me = o.data
    dark = {i for i, m in enumerate(me.materials) if role(m) == "Screens"}
    L = max(o.dimensions)
    if not dark or not any(role(m) in ("paint", "hero-paint") for m in me.materials):
        return []      # only the painted shell has windows; mirrors and lamps wear the same black
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    todo = {f.index for f in bm.faces if f.material_index in dark}
    panes = []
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
        # A window faces one way; a mirror housing, a rack or a sports bar is closed, and its faces
        # cancel out. Shut lines hang off a door's window in the same patch: they stay black.
        flat = sum((bm.faces[i].normal * bm.faces[i].calc_area() for i in patch), Vector()).length / max(area, 1e-9)
        if area > 0.15 and 0.68 * H < z < 0.92 * H and flat > 0.6:
            pane = [bm.faces[i] for i in patch if (o.matrix_world @ bm.faces[i].calc_center_median()).z > 0.60 * H]
            if pane and max((o.matrix_world @ v.co).y for f in pane for v in f.verts) < cab_end:
                panes.append(pane)
        elif area > 0.02 and 0.15 * H < z < 0.68 * H and flat > 0.55:      # lower than that it is the lip
            n = sum((bm.faces[i].normal * bm.faces[i].calc_area() for i in patch), Vector()).normalized()
            y = sum(bm.faces[i].calc_center_median().y for i in patch) / len(patch)
            if n.y < -0.6 and y < -0.30 * L:
                for i in patch:
                    bm.faces[i].material_index = grille_slot
                    bm.faces[i].smooth = False
    pts = []
    for faces in panes:
        # Some models carry the black surround already, as bent strips under 2 cm wide in the same
        # material. Turned to glass they catch slivers of light; they are the seal.
        glass, strips = [], []
        for f in faces:
            (strips if f.calc_area() / max(e.calc_length() for e in f.edges) < 0.022 else glass).append(f)
        for f in strips:
            f.material_index = band_slot
        for f in glass:
            f.material_index = glass_slot
            pts += [o.matrix_world @ v.co for v in f.verts]
        if glass and len(strips) < 8:
            ring = bmesh.ops.inset_region(bm, faces=glass, thickness=0.020, depth=0.0, use_boundary=True, use_even_offset=True)
            for f in ring["faces"]:
                f.material_index = band_slot
    bm.to_mesh(me); bm.free()
    return pts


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
            pair = {e.link_faces[0].material_index, e.link_faces[1].material_index}
            if len(pair) == 2:
                # A window's edge and its seal are held exactly: glass that curls at the rim
                # catches a bright sliver of light.
                c = 1.0 if any(role(me.materials[k]) in ("hero-window", "hero-seal") for k in pair) else max(c, 0.75)
            e[layer] = c
        else:
            e[layer] = 0.55
    bm.to_mesh(me); bm.free()
    for poly in me.polygons:
        poly.use_smooth = role(me.materials[poly.material_index]) != "hero-grille"
    if level == 0:
        me.set_sharp_from_angle(angle=math.radians(35))   # small hard parts keep their hard edges
        for poly in me.polygons:
            if role(me.materials[poly.material_index]) == "hero-grille":
                poly.use_smooth = False
    if level > 0:
        s = o.modifiers.new("hero-smooth", "SUBSURF")
        s.levels = 0; s.render_levels = level; s.boundary_smooth = "PRESERVE_CORNERS"; s.use_limit_surface = True


def paint_finish(objs):
    """The finish the game DRAWS, read off the paint of what it exported."""
    b = next((bsdf_of(m) for o in objs if o.type == "MESH" for m in o.data.materials if role(m) == "paint"), None)
    if not b:
        return "gloss"
    cw, cr = b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value
    return "gloss" if cw > 0.8 and cr < 0.15 else "satin" if cw > 0.2 else "matte"


def lay_decals(objs):
    """The game hangs its stickers up to 6 cm off the door, where a glossy panel shows each one twice.
    Here each is laid on the bodywork behind it: bent to a smooth panel, or flat against its trim."""
    import numpy as np
    from mathutils.bvhtree import BVHTree
    V, F = [], []
    for o in objs:
        r = role(o.data.materials[0]) if o.data.materials else ""
        if r in ("hero-paint", "hero-reflector", "hero-carbon", "accent-stripe", "hero-seal"):
            k = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[k + i for i in q.vertices] for q in o.data.polygons]
    tree = BVHTree.FromPolygons(V, F); laid = 0; far = 0.0
    under, SV, SF = None, [], []      # the stickers already on: the next one lies on them
    adrift = []      # the crew's mark by the rear wheel: over the arch, or past the window line, with nothing to lie on
    facing = lambda o: (o.matrix_world.to_3x3() @ o.data.polygons[0].normal).normalized()
    # Where two overlap, the one the game hangs further out goes on top: a number over its stripe.
    out = lambda o: (sum((o.matrix_world @ v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)).dot(facing(o))
    for o in sorted((o for o in objs if o.data.materials and role(o.data.materials[0]) == "decal" and len(o.data.polygons) <= 2), key=out):
        me = o.data; n = facing(o)
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=3.0, angle_shape_threshold=3.0)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=26, use_grid_fill=True)
        P = [o.matrix_world @ v.co for v in bm.verts]; d = np.full(len(P), np.nan)
        for i, w in enumerate(P):
            near = [h[3] for h in (t.ray_cast(w + n * 0.02, -n, 0.16) for t in (tree, under) if t) if h[0] is not None]
            if near:
                d[i] = min(near) - 0.02
        ok = ~np.isnan(d)
        c = sum(P, Vector()) / len(P)
        if ok.sum() < 0.6 * len(P):
            bm.free()
            if c.y > 0.9:
                adrift.append(o)
            continue
        u = n.orthogonal().normalized(); v = n.cross(u); U = np.array([(w - c).dot(u) for w in P]); W = np.array([(w - c).dot(v) for w in P])
        A = np.stack([np.ones_like(U), U, W, U * U, U * W, W * W], 1); fit = A @ np.linalg.lstsq(A[ok], d[ok], rcond=None)[0]; off = d - fit
        if c.y > 0.9 and np.sqrt(np.mean(off[ok] ** 2)) >= 0.003:
            bm.free(); adrift.append(o); continue
        # A smooth panel: lie on it. A trim strip or a ledge in the way: stay flat, pressed against it.
        t = np.where(ok, d, fit) if np.sqrt(np.mean(off[ok] ** 2)) < 0.003 else np.full(len(P), d[ok].min())
        inv = o.matrix_world.inverted()
        for i, vert in enumerate(bm.verts):
            P[i] = P[i] - n * (float(t[i]) - 0.0012); vert.co = inv @ P[i]
        bm.verts.index_update(); k = len(SV); SV += P; SF += [[k + v.index for v in f.verts] for f in bm.faces]; under = BVHTree.FromPolygons(SV, SF)
        bm.normal_update(); bm.to_mesh(me); bm.free(); laid += 1; far = max(far, float(np.nanmax(d)))
        for poly in me.polygons:
            poly.use_smooth = True
    for o in adrift:
        objs.remove(o); bpy.data.objects.remove(o, do_unlink=True)
    log(f"  {laid} stickers laid on the panels, {len(adrift)} with nothing behind them left off; the farthest hung {far * 1000:.0f} mm off")


def off_the_glass(objs):
    """A bonnet-to-boot stripe runs over the windscreen in the game. On a car it stops at the glass."""
    from mathutils.bvhtree import BVHTree
    def tree(*names):
        V, F = [], []
        for o in objs:
            if o.data.materials and role(o.data.materials[0]) in names:
                k = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[k + i for i in q.vertices] for q in o.data.polygons]
        return BVHTree.FromPolygons(V, F) if F else None
    glass, metal = tree("hero-window"), tree("hero-paint"); gone = 0
    for o in [o for o in objs if o.data.materials and role(o.data.materials[0]) == "accent-stripe"]:
        bm = bmesh.new(); bm.from_mesh(o.data); M = o.matrix_world; R = M.to_3x3(); drop = []
        for f in bm.faces:
            n = (R @ f.normal).normalized(); at = M @ f.calc_center_median()
            if n.z < 0.05:
                continue      # its thin edges go with the face beside them, or stay under the paint
            a, b = (t.ray_cast(at + n * 0.01, -n, 0.12)[3] if t else None for t in (glass, metal))
            if a is not None and (b is None or a < b):
                drop.append(f)
        gone += len(drop); bmesh.ops.delete(bm, geom=drop, context="FACES"); bm.to_mesh(o.data); bm.free()
    if gone:
        log(f"  the stripe stops at the glass: {gone} faces off")


def load_game_car(cid, rec):
    """A car the game builds itself. Everything is on it already, down to the seats, the grille bars
    and the calipers: it keeps its shapes and takes the studio's materials."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(args.dir, "glb", f"{cid}.glb"), import_pack_images=True, merge_vertices=False, import_shading="NORMALS")
    bpy.context.view_layer.update()
    objs = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    finish = paint_finish(objs); rgb = hex_lin(rec["color"])
    black = new_mat("hero-seal", hex_lin("#0e0e10"), 0.0, 1.0, spec=0.0)
    housing = new_mat("hero-lamp-housing", hex_lin("#101113"), 0.0, 0.4, spec=0.15)
    chrome = new_mat("hero-reflector", (0.62, 0.62, 0.64), 1.0, 0.14)
    lens_red = lamp_material("hero-tail-lens", (1.0, 0.02, 0.012), 1.1, (0.35, 0.004, 0.004), ((0.0, 0.75), (0.3, 0.6), (0.5, 0.5), (0.75, 0.7), (0.9, 1.0), (1.0, 0.8)))
    swap = {
        "paint": paint_material(rgb, finish), "glass": glass_material("hero-window", (0.80, 0.88, 0.92), 0.42, 0.55), "carbon": carbon_material("hero-carbon"),
        "headlamp-core": lamp_material("hero-headlamp", (1.0, 0.95, 0.87), 5.0), "headlamp-lens": chrome, "lamp-housing": housing,
        "taillamp-core": lamp_material("hero-taillamp", (1.0, 0.035, 0.02), 3.4, (0.35, 0.004, 0.004), ((0.0, 0.85), (0.3, 0.6), (0.45, 0.35), (0.7, 0.4), (0.86, 1.0), (1.0, 0.8))), "taillamp-lens": lens_red,
        "indicator": lamp_material("hero-indicator", (1.0, 0.33, 0.02), 0.7, (0.8, 0.25, 0.02)), "reverse-lamp": new_mat("hero-reverse", (0.62, 0.62, 0.60), 0.0, 0.25, 1.0, 0.05),
        "chrome": chrome, "grille-mesh": new_mat("hero-grille-bar", hex_lin("#45474c"), 0.85, 0.34), "interior": new_mat("cabin-dash", hex_lin("#26272b"), 0.0, 0.6), "seat-pad": new_mat("cabin-seat", hex_lin("#4a4b50"), 0.0, 0.8),
        **{k: black for k in ("grille-void", "grille", "arch-well", "exhaust-bore", "exhaust-bore-cap", "seam", "panel-gap")},
    }
    seen = {}
    for o in objs:
        roles = [role(m) for m in o.data.materials]
        if any(r in ("headlamp-core", "taillamp-core", "taillamp-lens", "indicator") for r in roles):
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004); bm.to_mesh(o.data); bm.free()      # one patch a lamp
            mark_lamps(o, ("headlamp-core", "taillamp-core", "taillamp-lens", "indicator"))
        for i, r in enumerate(roles):
            seen[r] = seen.get(r, 0) + 1
            if r in swap:
                o.data.materials[i] = swap[r]
    off_the_glass(objs)
    lay_decals(objs)
    for m in {m for o in objs for m in o.data.materials if m}:
        b = bsdf_of(m)
        if b and role(m) in ("plate", "decal"):
            # The strips light a mirror, not paper: a white sticker would come out grey.
            b.inputs["Emission Strength"].default_value = 0.30 if role(m) == "decal" else 0.22
            m.cycles.emission_sampling = "NONE"
    mn, mx = world_box(objs)
    # The seats show only if there is light on them: a low one of their own, under the roof.
    pts = [o.matrix_world @ Vector(c) for o in objs if role(o.data.materials[0]) == "hero-window" and len(o.data.polygons) > 2000 for c in o.bound_box]
    if pts:
        x1, y0, y1, roof = max(abs(p.x) for p in pts), min(p.y for p in pts), max(p.y for p in pts), max(p.z for p in pts)
        d = bpy.data.lights.new("cabin-light", "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = 1.1 * x1, 0.45; d.energy = 9.0; d.color = (1.0, 0.93, 0.84)
        o = bpy.data.objects.new("cabin-light", d); bpy.context.scene.collection.objects.link(o); o.location = (0.0, y0 + 0.48 * (y1 - y0), roof - 0.10); o.visible_camera = False; o.visible_glossy = False
    brakes([o for o in objs if any(role(m) in ("disc", "rim-dark") for m in o.data.materials)], [], add=False)
    log(f"{cid}: {(mx - mn).x:.2f} x {(mx - mn).y:.2f} x {mx.z:.2f} m, {finish} paint {tuple(round(c, 3) for c in rgb)}, {len(objs)} parts; left as the game has them: {', '.join(f'{k or chr(45)} x{v}' for k, v in sorted(seen.items()) if k not in swap)}")
    return objs


def load_car(cid, rec):
    """The hero car: source body, the game's wheels, hero materials. Returns its mesh objects."""
    if cid == "demon-hunter":      # not an imported body: modelled for its three wheels
        import build_demon_hunter
        return build_demon_hunter.build(globals(), os.path.join(args.dir, "demon-wheels.glb"), args.skin)
    src = os.path.join(args.dir, "src", "blend", f"{cid}.blend")
    if not os.path.exists(src):
        return load_game_car(cid, rec)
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
        finish = paint_finish([o for o in bpy.data.objects if o not in before])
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

    paint = paint_material(paint_rgb, finish) if rec else new_mat("hero-paint", hex_lin("#9a9da1"), 1.0, 0.34)   # no record: the truck, bare brushed steel
    # Gloss black on a car, textured plastic on the two that go off the road (section 3).
    trim = new_mat("hero-trim", hex_lin("#1f2023"), 0.0, 0.58) if cid in ("jahra-pickup", "truck") else new_mat("hero-trim", hex_lin("#1c1d20"), 0.0, 0.30, 1.0, 0.05)
    housing = new_mat("hero-lamp-housing", hex_lin("#101113"), 0.0, 0.4, spec=0.15)
    grille = grille_material("hero-grille")
    window = glass_material("hero-window", (0.80, 0.88, 0.92), 0.42, 0.55)
    cover = glass_material("hero-lamp-cover", (0.94, 0.97, 1.0), 0.93)
    chrome = new_mat("hero-reflector", (0.62, 0.62, 0.64), 1.0, 0.14)
    head = lamp_material("hero-headlamp", (1.0, 0.95, 0.87), 5.0)
    tail = lamp_material("hero-taillamp", (1.0, 0.035, 0.02), 4.0, (0.35, 0.004, 0.004), ((0.0, 0.85), (0.3, 0.6), (0.45, 0.35), (0.7, 0.4), (0.86, 1.0), (1.0, 0.8)))
    amber = lamp_material("hero-indicator", (1.0, 0.33, 0.02), 1.4, (0.8, 0.25, 0.02))
    carbon = carbon_material("hero-carbon")
    rubber = new_mat("hero-tyre", hex_lin("#232325"), 0.0, 0.82, spec=0.3)
    swap = {"paint": paint, "Screens": trim, "headlamp-lens": head, "taillamp-lens": tail, "indicator": amber,
            "carbon": carbon, "grille-mesh": grille, "glass": cover, "rim-dark": chrome, "tire": rubber}
    band = new_mat("hero-seal", hex_lin("#0e0e10"), 0.0, 1.0, spec=0.0)
    glass_pts = []
    for o in body:
        lamps = mark_lamps(o, ("headlamp-lens", "taillamp-lens", "indicator"))
        panes = []
        if any(role(m) == "paint" for m in o.data.materials):
            for extra in (window, band, grille):
                o.data.materials.append(extra)
            k = len(o.data.materials)
            panes = window_faces(o, H, k - 3, k - 2, k - 1, CAB_END.get(cid, 99.0))
        glass_pts += panes
        in_lamp = "light" in o.name.lower()
        for i, m in enumerate(o.data.materials):
            if in_lamp and role(m) == "Screens":
                o.data.materials[i] = housing      # inside a lamp: dull black, or it mirrors the studio
            elif role(m) in swap:
                o.data.materials[i] = swap[role(m)]
        is_shell = any(m is paint or m is carbon for m in o.data.materials)
        if is_shell and cid in FLAT_SIDED:
            for poly in o.data.polygons:
                poly.use_smooth = True
            o.data.set_sharp_from_angle(angle=math.radians(12))
            bev = o.modifiers.new("fold", "BEVEL"); bev.width = 0.006; bev.segments = 3
            bev.limit_method = "ANGLE"; bev.angle_limit = math.radians(12); bev.harden_normals = True
        else:
            smooth_body(o, args.smooth if is_shell else 0)
        log(f"  {o.name}: {len(o.data.polygons)} faces, {len(panes)} window points, {lamps} lamp elements, {'smoothed' if is_shell else 'as modelled'}, {sorted({role(m) for m in o.data.materials if m})}")
    if kept is wheels or (rec or {}).get("style") == "pickup":
        # The off-road wheels the model came with: gunmetal (rim table: sRGB 90 to 120) on black rubber.
        rim = new_mat("hero-rim", hex_lin("#5c5f64"), 1.0, 0.32)
        for o in kept:
            for i, m in enumerate(o.data.materials):
                o.data.materials[i] = rubber if role(m) == "tire" else rim
            if o.data.shape_keys is None and len(o.data.polygons) < 4000:
                for poly in o.data.polygons:
                    poly.use_smooth = True
                o.data.set_sharp_from_angle(angle=math.radians(35))
    log(f"{cid}: {(mx - mn).x:.2f} x {(mx - mn).y:.2f} x {mx.z:.2f} m, {finish} paint {tuple(round(c, 3) for c in paint_rgb)}, wheels: {'the game' if game_wheels else 'the model'}'s, {len(kept)} parts")
    if game_wheels and (rec or {}).get("style") != "pickup":
        kept += brakes(kept, centres)
    # A floor under the car (section 9): the source shells are open underneath, and lamp light
    # leaks out onto the ground.
    under = rounded_box("underbody", (1.24, 0.80 * (mx.y - mn.y), 0.03), (0.0, 0.0, 0.17), new_mat("underbody", hex_lin("#0c0c0d"), 0.0, 0.9, spec=0.1), 0.0, 0.01)
    kept.append(under)
    if glass_pts:
        cabin(glass_pts, H, cid in ("hawally-2t", "sharq-hatch", "jahra-pickup", "truck"))
    return body + kept


def brakes(parts, centres, add=True):
    """Section 4: brake disc and caliper always visible through the spokes, the barrel darker and
    rougher but never a void. The game's wheel has the disc; the caliper is added here."""
    for m in {m for o in parts for m in o.data.materials if m}:
        b = bsdf_of(m)
        if role(m) == "rim-dark" and b:
            b.inputs["Base Color"].default_value = (*hex_lin("#3a3b3f"), 1.0); b.inputs["Metallic"].default_value = 0.2; b.inputs["Roughness"].default_value = 0.5
        elif role(m) == "disc" and b:
            b.inputs["Base Color"].default_value = (*hex_lin("#b4b6ba"), 1.0); b.inputs["Metallic"].default_value = 0.45; b.inputs["Roughness"].default_value = 0.45
            b.inputs["Emission Strength"].default_value = 0.0
    if not add:
        return []
    red = new_mat("caliper-red", hex_lin("#a31a12"), 0.0, 0.35, 0.6, 0.08)
    made = []
    for o in [o for o in parts if any(role(m) == "disc" for m in o.data.materials)]:
        lo, hi = world_box([o]); c = (lo + hi) / 2; R = (hi.z - lo.z) / 2
        out = math.copysign(1.0, c.x); front = c.y < 0
        x0, x1 = c.x - 0.030 * out, c.x + 0.042 * out
        # It hugs the disc's edge: behind the axle on the front wheels, ahead of it on the rear.
        mid = math.radians(28) if front else math.radians(152)
        rings = []
        bm = bmesh.new(); N = 14
        for i in range(N + 1):
            a = mid + math.radians(-34 + 68 * i / N)
            row = []
            for r, x in ((0.60 * R, x0), (1.0 * R, x0), (1.0 * R, x1), (0.60 * R, x1)):
                row.append(bm.verts.new((x, c.y + r * math.cos(a), c.z + r * math.sin(a))))
            rings.append(row)
        for i in range(N):
            for k in range(4):
                bm.faces.new((rings[i][k], rings[i][(k + 1) % 4], rings[i + 1][(k + 1) % 4], rings[i + 1][k]))
        bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new("caliper"); bm.to_mesh(me); bm.free(); me.materials.append(red)
        for p in me.polygons:
            p.use_smooth = True
        q = bpy.data.objects.new("caliper", me); bpy.context.scene.collection.objects.link(q)
        bev = q.modifiers.new("edge", "BEVEL"); bev.width = 0.006; bev.segments = 3; bev.limit_method = "ANGLE"; bev.angle_limit = math.radians(40)
        me.set_sharp_from_angle(angle=math.radians(40))
        made.append(q)
    return made


def rounded_box(name, size, at, mat, tilt=0.0, radius=0.03):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(radius, 0.45 * min(size)), segments=4, profile=0.5, affect="EDGES")
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    o.location = at; o.rotation_euler = (tilt, 0.0, 0.0)
    return o


def cabin(pts, H, rear_seat=False, cap=9.0, centre=False):
    """A simple cabin that reads through dark glass (section 9): two seats, a dash, a wheel on the
    left (Kuwait drives on the right) and a low glow from the gauges. Sized off the windows."""
    x1 = sorted(abs(p.x) for p in pts)[int(0.96 * len(pts))]
    y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
    zs = sorted(p.z for p in pts); belt, roof = zs[int(0.10 * len(zs))], zs[-1]
    c = y1 - y0
    cloth = new_mat("cabin-seat", hex_lin("#4a4b50"), 0.0, 0.8)
    hide = new_mat("cabin-dash", hex_lin("#26272b"), 0.0, 0.6)
    grip = new_mat("cabin-wheel", hex_lin("#5a5b60"), 0.0, 0.5)
    gauge = new_mat("cabin-gauge", (0.02, 0.02, 0.02), 0.0, 0.4)
    g = bsdf_of(gauge); g.inputs["Emission Color"].default_value = (1.0, 0.55, 0.22, 1.0); g.inputs["Emission Strength"].default_value = 1.6
    gauge.cycles.emission_sampling = "NONE"
    seat_x = 0.0 if centre else 0.50 * x1
    # The wheel goes as far forward as the windscreen allows. A supercar's screen is so raked that
    # a fixed distance from its base puts the rim of the wheel through the glass.
    front = [p for p in pts if abs(p.x) < 0.45 and p.y < y0 + 0.45 * c]
    lo, hi = min(front, key=lambda p: p.y), max(front, key=lambda p: p.z)
    slope = (hi.z - lo.z) / max(0.05, hi.y - lo.y)
    wheel_y = y0 + 0.58
    while wheel_y < y0 + 0.50 * c and lo.z + slope * (wheel_y - 0.075 - lo.y) < belt + 0.03 + 0.156 + 0.05:
        wheel_y += 0.02
    back_y = min(wheel_y + 0.58, y0 + 0.72 * c)
    top = min(belt + 0.33, roof - 0.07, cap)
    for sx in ((0.0,) if centre else (seat_x, -seat_x)):
        rounded_box("seat-back", (0.46, 0.13, 0.62), (sx, back_y, top - 0.13 - 0.31), cloth, math.radians(-16), 0.05)
        for bx in (-0.20, 0.20):
            rounded_box("seat-side", (0.09, 0.19, 0.52), (sx + bx, back_y - 0.05, top - 0.13 - 0.31), hide, math.radians(-16), 0.04)
        rounded_box("head-rest", (0.25, 0.10, 0.17), (sx, back_y + 0.07, top - 0.05), cloth, math.radians(-10), 0.045)
        rounded_box("seat-base", (0.48, 0.50, 0.14), (sx, back_y - 0.30, top - 0.80), cloth, math.radians(8), 0.05)
    if rear_seat:      # four doors or a hatch; under a coupe's sloping rear glass it only catches light
        rounded_box("rear-seat", (1.70 * x1, 0.16, 0.50), (0.0, min(back_y + 0.88, y1 - 0.40), top - 0.50), hide, math.radians(-18), 0.06)
    deep = wheel_y - 0.12 - (y0 + 0.10)      # from the foot of the screen to the wheel
    # A wall behind the seats and a shelf under the rear glass: without them the tail lamps shine
    # through the empty shell into the cabin.
    wall_y = back_y + (1.02 if rear_seat else 0.26)
    rounded_box("bulkhead", (1.80 * x1, 0.03, belt - 0.24), (0.0, wall_y, 0.22 + (belt - 0.24) / 2), hide, 0.0, 0.01)
    if y1 - wall_y > 0.15:
        rounded_box("shelf", (1.70 * x1, y1 - wall_y + 0.10, 0.02), (0.0, (y1 + wall_y) / 2, belt - 0.05), hide, 0.0, 0.008)
    rounded_box("dash", (1.86 * x1, deep, 0.22), (0.0, y0 + 0.10 + deep / 2, belt - 0.13), hide, 0.0, 0.07)
    rounded_box("binnacle", (0.38, 0.16, 0.10), (seat_x, wheel_y - 0.20, belt + 0.0), hide, 0.0, 0.04)
    rounded_box("gauges", (0.30, 0.012, 0.055), (seat_x, wheel_y - 0.117, belt + 0.004), gauge, math.radians(-20), 0.004)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.172, minor_radius=0.015, major_segments=56, minor_segments=12,
                                     location=(seat_x, wheel_y, belt + 0.03), rotation=(math.radians(-65), 0.0, 0.0))
    ring = bpy.context.active_object; ring.data.materials.append(grip)
    for p in ring.data.polygons:
        p.use_smooth = True
    rounded_box("wheel-hub", (0.31, 0.10, 0.018), (seat_x, wheel_y, belt + 0.03), grip, math.radians(-65), 0.008)
    d = bpy.data.lights.new("cabin-light", "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = 1.1 * x1, 0.45
    d.energy = 9.0; d.color = (1.0, 0.93, 0.84)
    o = bpy.data.objects.new("cabin-light", d); bpy.context.scene.collection.objects.link(o)
    o.location = (0.0, 0.5 * (wheel_y + back_y), roof - 0.05); o.visible_camera = False; o.visible_glossy = False
    log(f"  cabin: wheel {wheel_y - y0:.2f} m behind the foot of the screen, glass {2 * x1:.2f} m wide, {c:.2f} m long, belt {belt:.2f} m, roof {roof:.2f} m")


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


def studio(objs, az, L, W, H, steel=False, black=False, tone=1.0):
    sc = bpy.context.scene
    tone = 0.32 if steel else 1.4 if black else tone       # bare steel gives back ten times what paint does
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
    strip("Key", (0.5 * vx, 0.9 * vy, H + 2.1), (0.0, 0.0, 0.5 * H), 4.0, 1.5, 8.5 * tone, white, lane)
    # The same light again for the floor alone, without its mirror image: on a glossy floor the
    # key's reflection is a grey smear, and what the floor needs from it is the car's shadow.
    fk = strip("KeyFloor", (0.5 * vx, 0.9 * vy, H + 2.1), (0.0, 0.0, 0.5 * H), 4.0, 1.5, 11.0, white, lane)
    fk.visible_glossy = False
    # Rims are metal: with nothing at wheel height to mirror they are black with bright edges.
    # A black rim mirrors one part in twenty of what a bright metal one does, so it gets more light.
    faces = [bsdf_of(m) for o in objs for m in o.data.materials if role(m).startswith(("rim-black", "rim-gold", "rim-bronze", "rim-silver", "hero-rim")) or role(m) == "rim"]
    level = max((max(b.inputs["Base Color"].default_value[:3]) for b in faces if b), default=0.5)
    boost = 3.6 if level < 0.06 else 0.30 if level < 0.2 else 0.85      # gunmetal faces are broad and flat: they mirror all of it
    strip("Wheels", side + Vector((vx * 4.6, -vy * 4.6, 0.42)), side + Vector((0, 0, 0.32)), 6.0, 0.75, 4.5 * boost, white, lane)
    strip("WheelsLow", side + Vector((vx * 2.2, vy * 2.0, 0.9)), side + Vector((0, vy * 0.6, 0.32)), 2.6, 0.7, 3.5 * boost, white, lane)
    log(f"  rims at {level:.2f}: wheel lights x{boost:.1f}")
    # Shoulder and sill: two long thin lights beside the car, seen in the doors.
    strip("Shoulder", side + Vector((vx * 5.6, -vy * 5.6, H * 1.35)), side + Vector((0, 0, 0.62 * H)), 7.5, 0.95, 7.5 * tone, cool, lane)
    strip("Sill", side + Vector((vx * 5.6, -vy * 5.6, 0.20 * H)), side + Vector((0, 0, 0.30 * H)), 7.0, 0.30, 3.2 * tone, cool, lane)
    # The face of the car: one soft card, wide and dim, so the nose has a gradient and not a hot
    # spot, low enough that the bumper under the lamps mirrors it too.
    strip("Face", end + Vector((-vx * 4.8, vy * 4.8, 0.95 * H)), end + Vector((0, 0, 0.42 * H)), 5.2, 1.7, 6.0 * tone * (0.45 if steel else 1.0), white, (vy, vx, 0.0))
    if black and vy < 0:
        # Demon Hunter's face is turned out and up (its normal is about (0.45, -0.87, 0.22)), so the
        # card its eyes and mouth mirror stands ahead of it and high.
        n = Vector((0.45, -0.87, 0.22)).normalized(); v = Vector((vx, vy, 0.0)); r = n * (2 * n.dot(v)) - v
        strip("Brow", Vector((0.60, -1.80, 0.45)) + r * 5.0, (0.60, -1.80, 0.45), 2.6, 1.3, 6.5, white, (vy, -vx, 0.0))
    # Roofline and wing, from behind. Wide and dim: from a low camera the tops mirror this one at
    # a grazing angle, where a clear coat gives back nearly half of it, and a bright strip is a
    # white bar across the bonnet.
    strip("Rim", (-vx * 3.4, -vy * 5.2, H + 2.6), (0.0, -0.1 * L * vy, 0.8 * H), 6.0, 1.6, 3.2 * tone, cool, (vy, -vx, 0.0))
    # The road's sodium, low from behind on the far side: a warm edge that ties the set to the game.
    strip("Sodium", (-vx * 5.0 + 1.5 * vy, -vy * 2.2 - 1.5 * vx, 0.75 * H), (0.0, 0.0, 0.5 * H), 2.6, 0.5, 0.6 if black else 10.0, amber, lane)
    # The glow on the wall behind the car: it draws the car's outline, and lights nothing else.
    glow = strip("Glow", (-vx * 7.0, -vy * 7.0, 0.5), (-vx * 14.8, -vy * 14.8, 3.2), 7.0, 1.2, 150.0, (0.50, 0.66, 1.0), (vy, -vx, 0.0))
    only = bpy.data.collections.new("wall-only"); only.objects.link(wall)
    glow.light_linking.receiver_collection = only
    # The strips are for the paint: on a glossy floor their mirror images are bright bars.
    # Nor for the cabin: through the glass they paint hard bright shapes on the seats. It has its own light.
    inside = [o for o in sc.objects if o.type == "MESH" and any(role(m).startswith("cabin") for m in o.data.materials)]
    off = bpy.data.collections.new("not-the-floor")
    for o in [wall, *inside]:
        off.objects.link(o)
    for entry in off.collection_objects:
        entry.light_linking.link_state = "EXCLUDE"
    for n in ("Key", "Shoulder", "Sill", "Face", "Sodium", "Brow"):
        if n in bpy.data.objects:
            bpy.data.objects[n].light_linking.receiver_collection = off
    # Nor for a carbon wing: flat and seen edge-on, it mirrors the light behind it and turns pale.
    off_wing = bpy.data.collections.new("not-floor-not-wing")
    for o in [wall, *inside]:
        off_wing.objects.link(o)
    for o in objs:
        if o.data.materials and all(role(m) == "hero-carbon" for m in o.data.materials):
            off_wing.objects.link(o)
    for entry in off_wing.collection_objects:
        entry.light_linking.link_state = "EXCLUDE"
    for n in ("Rim", "Shoulder"):
        bpy.data.objects[n].light_linking.receiver_collection = off_wing
    fk.light_linking.receiver_collection = only
    # Rims and tyres apart: rubber under the rims' light turns grey (a tyre is sRGB 30 to 40).
    rims, tyres = bpy.data.collections.new("rims-only"), bpy.data.collections.new("tyres-only")
    for o in objs:
        roles = [role(m) for m in o.data.materials]
        if any(r.startswith(("rim", "hero-rim", "disc", "caliper", "hub", "lug")) for r in roles):
            rims.objects.link(o)
        elif any(r.startswith(("tire", "hero-tyre")) for r in roles):
            tyres.objects.link(o)
    for n in ("Wheels", "WheelsLow"):
        bpy.data.objects[n].light_linking.receiver_collection = rims
    strip("Tyres", side + Vector((vx * 2.6, vy * 2.2, 0.8)), side + Vector((0, vy * 0.6, 0.32)), 4.0, 0.8, 9.0, white, lane).light_linking.receiver_collection = tyres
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
    cz = min(0.80, share * H)      # section 8: 0.4 to 0.8 m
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
    # The dark sweep settles in a few samples and the car takes the rest. Six bounces cover what
    # is here: paint, a glossy floor and one pane of glass over a dark cabin.
    cy.adaptive_threshold = 0.03 if args.preview or args.draft else 0.015
    cy.adaptive_min_samples = min(48, args.samples)      # fewer leaves faint blotches in the dark floor at 4K
    cy.max_bounces = 6; cy.diffuse_bounces = 2; cy.glossy_bounces = 4; cy.transmission_bounces = 2; cy.transparent_max_bounces = 10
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
    L, W, H = mx.y - mn.y, mx.x - mn.x, ROOF.get(cid, mx.z)
    # The game's own cars: near-black panels are flatter than a modelled body's and catch less, and
    # solid white is lit, not mirrored, so both want more light than a metallic colour.
    tone = 1.0
    if rec and cid != "demon-hunter" and not os.path.exists(os.path.join(args.dir, "src", "blend", f"{cid}.blend")):
        rgb = hex_lin(rec["color"]); tone = 1.3 if max(rgb) < 0.05 else 1.75 if min(rgb) > 0.55 else 1.0
    studio(objs, az, L, W, H, steel=cid in FLAT_SIDED, black=cid == "demon-hunter", tone=tone)
    camera(objs, az, share, lens, H)
    configure(out + ".part.png")
    if args.keep_blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.keep_blend), copy=True)
    t1 = time.time()
    bpy.ops.render.render(write_still=True)
    os.replace(out + ".part.png", out)
    log(f"{cid}: {args.width}x{args.height} at {args.samples} samples in {time.time() - t1:.0f} s (set up in {t1 - t0:.0f} s) -> {out}")


recs = {r["id"]: r for r in json.load(open(os.path.join(args.dir, "cars.json")))} if os.path.exists(os.path.join(args.dir, "cars.json")) else {}
blends = os.path.join(args.dir, "src", "blend")
ids = [i for i in args.only.split(",") if i] or (sorted(f[:-6] for f in os.listdir(blends) if f.endswith(".blend")) if os.path.isdir(blends) else sorted(recs))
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
