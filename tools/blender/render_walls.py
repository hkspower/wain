"""The game's building walls at true size: buff brick, ochre limestone, white render, formed concrete.

    node --experimental-strip-types tools/shots/export-walls.mjs <repo> <dir>
    python3 tools/blender/render_walls.py --data <dir> --out <file.png> [--view street|brick|stone|render|concrete] [--preview]

Colours, bond, joint depth and window size are the game's (src/game/masonry.ts). The game draws them at a tenth
of their real brightness to keep the skyline dark; here they stand in lamp light at their real one.
"""
import argparse, json, math, os, sys, time
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import version  # noqa: E402

version.require()
ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--out", required=True); ap.add_argument("--view", default="street"); ap.add_argument("--width", type=int, default=3840); ap.add_argument("--height", type=int, default=2160); ap.add_argument("--samples", type=int, default=128); ap.add_argument("--preview", action="store_true"); ap.add_argument("--exposure", type=float, default=0.35)
args = ap.parse_args()
if args.preview:
    args.width, args.height, args.samples = 960, 540, 40
D = json.load(open(os.path.join(args.data, "walls.json"))); N, TILE = D["n"], D["tile"]
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; rnd = np.random.default_rng(11)
lin = lambda c: tuple((v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in c); hexl = lambda h: lin(tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))


def mat(name, color=(.5, .5, .5), rough=.6, metal=0.0, emit=None, power=0.0, spec=.5):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; b.inputs["Specular IOR Level"].default_value = spec
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = power
    return m, b


def image(name, a, raw=False):
    im = bpy.data.images.new(name, N, N, alpha=False, float_buffer=raw); im.colorspace_settings.name = "Non-Color" if raw else "sRGB"; im.pixels.foreach_set(a.astype(np.float32).ravel()); im.pack(); return im


def masonry(f, seed, trim=False):
    """One family's wall: the game's tile laid in metres, its joints and faces as true relief, each module a little its own tone."""
    F = D["families"][f]; a = np.fromfile(os.path.join(args.data, f"albedo{f}.rgba"), np.uint8).reshape(N, N, 4) / 255.0; a = a.copy(); a[..., 3] = 1; h = np.fromfile(os.path.join(args.data, f"height{f}.f32"), np.float32).reshape(N, N); lo, hi = float(h.min()), float(h.max()); g = (h - lo) / (hi - lo); g = np.stack([g, g, g, np.ones_like(g)], -1)
    m, b = mat(f"wall-{F['name']}", rough=F["rough"]["face"] / 255 * .98, spec=.25); nt = m.node_tree; L = nt.links.new; new = nt.nodes.new
    co = new("ShaderNodeTexCoord").outputs["Object"]; sep = new("ShaderNodeSeparateXYZ"); L(co, sep.inputs[0]); geo = new("ShaderNodeNewGeometry"); ns = new("ShaderNodeSeparateXYZ"); L(geo.outputs["True Normal"], ns.inputs[0])

    def op(kind, x, y=None):
        q = new("ShaderNodeMath"); q.operation = kind
        for i, v in enumerate((x, y)):
            if v is not None:
                (L(v, q.inputs[i]) if hasattr(v, "links") else setattr(q.inputs[i], "default_value", v))
        return q.outputs[0]
    side = op("GREATER_THAN", op("ABSOLUTE", ns.outputs[0]), .5); along = op("ADD", op("MULTIPLY", sep.outputs[1], side), op("MULTIPLY", sep.outputs[0], op("SUBTRACT", 1.0, side)))
    u, v = op("DIVIDE", along, TILE), op("DIVIDE", sep.outputs[2], TILE); cmb = new("ShaderNodeCombineXYZ"); L(u, cmb.inputs[0]); L(v, cmb.inputs[1])
    tx = new("ShaderNodeTexImage"); tx.image = image(f"a{f}{seed}", a); tx.interpolation = "Cubic"; L(cmb.outputs[0], tx.inputs[0]); hx = new("ShaderNodeTexImage"); hx.image = image(f"h{f}{seed}", g, True); hx.interpolation = "Cubic"; L(cmb.outputs[0], hx.inputs[0])
    cols, rows, bond = D["modules"][f]; row = op("FLOOR", op("MULTIPLY", v, float(rows))); col = op("FLOOR", op("ADD", op("MULTIPLY", u, float(cols)), op("MULTIPLY", op("FLOORED_MODULO", row, 2.0), float(bond)))); cell = new("ShaderNodeCombineXYZ"); L(col, cell.inputs[0]); L(row, cell.inputs[1]); cell.inputs[2].default_value = seed
    wn = new("ShaderNodeTexWhiteNoise"); wn.noise_dimensions = "3D"; L(cell.outputs[0], wn.inputs[0]); jit = op("ADD", 1.0, op("MULTIPLY", op("SUBTRACT", wn.outputs[0], .5), 2 * F["jitter"] * 1.25))
    # Weather: rain streaks from the top, dust at the foot. Large and faint.
    st = new("ShaderNodeTexNoise"); st.noise_dimensions = "3D"; st.inputs["Scale"].default_value = 1.0; st.inputs["Detail"].default_value = 5; sv = new("ShaderNodeVectorMath"); sv.operation = "MULTIPLY"; L(co, sv.inputs[0]); sv.inputs[1].default_value = (2.6, 2.6, .28); L(sv.outputs[0], st.inputs["Vector"]); dirt = op("ADD", .80, op("MULTIPLY", st.outputs[0], .36)); foot = new("ShaderNodeMapRange"); L(sep.outputs[2], foot.inputs[0]); foot.inputs[1].default_value, foot.inputs[2].default_value, foot.inputs[3].default_value, foot.inputs[4].default_value = 0, .9, .66, 1.0
    k = op("MULTIPLY", op("MULTIPLY", jit, dirt), foot.outputs[0]); t = np.array(F["tintA"]) * .5 + np.array(F["tintB"]) * .5; sc1 = new("ShaderNodeVectorMath"); sc1.operation = "MULTIPLY"; L(tx.outputs[0], sc1.inputs[0]); sc1.inputs[1].default_value = tuple(t); sc2 = new("ShaderNodeVectorMath"); sc2.operation = "SCALE"; L(sc1.outputs[0], sc2.inputs[0]); L(k, sc2.inputs["Scale"]); L(sc2.outputs[0], b.inputs["Base Color"])
    bp = new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 1.0; bp.inputs["Distance"].default_value = (hi - lo) / 1000.0; L(hx.outputs[0], bp.inputs["Height"]); L(bp.outputs[0], b.inputs["Normal"]); return m


def box(name, x0, x1, y0, y1, z0, z1, m, bev=0.0):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]; f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]; me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.materials.append(m); me.update(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if bev:
        q = o.modifiers.new("b", "BEVEL"); q.width = bev; q.segments = 2
    return o


frame, _ = mat("frame", hexl("#2c2e33"), .4, .6); glass, gb = mat("glass", hexl("#0b1118"), .05, 0, spec=.9); dark, _ = mat("dark", (.004, .004, .005), .9); steel, _ = mat("ac", hexl("#c9c6bd"), .55); grille, _ = mat("grille", hexl("#33353a"), .5, .5); wood, _ = mat("door", hexl("#5b3a22"), .45)
cloth, _ = mat("cloth", hexl("#8a8375"), .9); curtain = []
for c, p in (("#ffb765", .85), ("#ffd39a", .7), ("#ffa04a", .6), ("#cfe0ff", .5)):
    m, b = mat("lit", hexl(c), .8, 0, hexl(c), p); nt = m.node_tree; co = nt.nodes.new("ShaderNodeTexCoord"); wv = nt.nodes.new("ShaderNodeTexWave"); wv.inputs["Scale"].default_value = 3.2; wv.inputs["Distortion"].default_value = 1.2; mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[3].default_value, mr.inputs[4].default_value = p * .45, p; nt.links.new(co.outputs["Object"], wv.inputs[0]); nt.links.new(wv.outputs[1], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Emission Strength"]); curtain.append(m)
WALLS = {0: masonry(0, 3.0), 1: masonry(1, 7.0), 2: masonry(2, 5.0), 3: masonry(3, 9.0)}; TR = {f: mat(f"trim{f}", lin(tuple(c / 255 for c in D["families"][f]["trim"])), .85, spec=.25)[0] for f in range(4)}
WW, WH, STOREY, BW = 1.83, 1.66, 3.3, 7.2


def building(x, y, f, floors):
    """A street front 7.2 m wide: two windows a floor, bands between floors, a door and a lit shop window below."""
    H = STOREY * floors + .9; m, t = WALLS[f], TR[f]; holes = []
    for k in range(floors):
        for i, cx in enumerate((x + 1.8, x + 5.4)):
            z0 = k * STOREY + .98; ww, wh = WW, WH
            if k == 0:
                ww, wh, z0 = (1.25, 2.35, .02) if i == (f % 2) else (2.7, 1.95, .75)
            holes.append((cx - ww / 2, cx + ww / 2, z0, z0 + wh, k, i))
    xs = sorted({x, x + BW, *[h[0] for h in holes], *[h[1] for h in holes]}); zs = sorted({0.0, H, STOREY if f == 2 else H, *[h[2] for h in holes], *[h[3] for h in holes]}); th = .34
    for a, b_ in zip(xs, xs[1:]):
        for c, d in zip(zs, zs[1:]):
            mx, mz = (a + b_) / 2, (c + d) / 2
            if not any(h[0] < mx < h[1] and h[2] < mz < h[3] for h in holes):
                box("wall", a, b_, y, y + th, c, d, WALLS[1] if f == 2 and mz < D["ground"] - .1 else m)
    box("core", x - .05, x + BW + .05, y + th, y + th + .012, 0, H - .1, dark) if False else None; box("core", x + .02, x + BW + .04, y + 1.4, y + 6, 0, H, dark); box("party", x - .04, x + .06, y + .1, y + 5, 0, H, m); box("party", x + BW - .06, x + BW + .04, y + .1, y + 5, 0, H, m)
    for k in range(1, floors + 1):
        box("band", x, x + BW, y - .045, y + .1, k * STOREY - .16, k * STOREY + .10, t, .008)
    box("coping", x - .03, x + BW + .03, y - .07, y + .5, H, H + .10, t, .01)
    for a, b_, c, d, k, i in holes:
        s = .11
        for q in ((a - s, a, c - s, d + s), (b_, b_ + s, c - s, d + s), (a, b_, d, d + s)):
            box("surround", q[0], q[1], y - .028, y + .06, max(0, q[2]), q[3], t, .006)
        if c > .1:
            box("sill", a - .16, b_ + .16, y - .10, y + .08, c - .09, c, t, .01)
        door = k == 0 and c < .1; gy = y + .20
        if door:
            box("door", a, b_, gy, gy + .06, c, d, wood, .004); [box("panel", a + .14, b_ - .14, gy - .02, gy, c + z, c + z + .8, wood, .01) for z in (.18, 1.2)]; box("handle", b_ - .16, b_ - .12, gy - .07, gy - .02, 1.0, 1.22, steel, .005); continue
        lit = k == 0 or (k * 2 + i + f) % 4 != 0; pane = box("pane", a, b_, gy, gy + .012, c, d, bpy.data.materials.get("clear") or clear()); drape = box("drape", a - .1, b_ + .1, y + .5, y + .52, c - .1, d + .1, cloth)
        if lit:
            pane.hide_render = True; drape.hide_render = True; box("light", a - .3, b_ + .3, y + .52, y + .54, c - .1, d + .1, curtain[(k * 2 + i + f) % 4 if k else 1]); g2 = bpy.data.materials.get("clear") or clear(); box("clear", a, b_, gy, gy + .008, c, d, g2)
        for q in ((a, a + .05, c, d), (b_ - .05, b_, c, d), (a, b_, c, c + .05), (a, b_, d - .05, d), ((a + b_) / 2 - .025, (a + b_) / 2 + .025, c, d)):
            box("frame", q[0], q[1], gy - .03, gy + .04, q[2], q[3], frame, .003)
        if k and i == (k + f) % 2 and rnd.random() < .85:      # the air conditioner every wall in Kuwait carries
            ax = b_ + .28 if i == 0 else a - 1.14; az = c + .05; box("ac", ax, ax + .86, y - .36, y - .04, az, az + .58, steel, .02); bpy.ops.mesh.primitive_torus_add(location=(ax + .33, y - .365, az + .29), rotation=(math.pi / 2, 0, 0), major_radius=.2, minor_radius=.012); bpy.context.object.data.materials.append(grille); box("fan", ax + .14, ax + .52, y - .362, y - .358, az + .10, az + .48, grille); box("pipe", ax + .80, ax + .84, y - .05, y - .01, az - 1.0, az + .2, steel)


def clear():
    m, b = mat("clear", (.9, .95, 1), .02); b.inputs["Transmission Weight"].default_value = 1.0; b.inputs["IOR"].default_value = 1.2; return m


for i, (f, fl, y) in enumerate(((0, 3, 0.0), (1, 4, -.5), (2, 3, .25), (3, 4, -.2))):
    building(i * (BW + .06), y, f, fl)
pave, pb = mat("pavement", hexl("#6b675f"), .55, spec=.4); nt = pave.node_tree; br = nt.nodes.new("ShaderNodeTexBrick"); br.offset = .5; br.inputs["Scale"].default_value = 1.0; br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value, br.inputs["Mortar Size"].default_value = .4, .4, .006; br.inputs["Color1"].default_value = (*hexl("#77726a"), 1); br.inputs["Color2"].default_value = (*hexl("#625e57"), 1); br.inputs["Mortar"].default_value = (*hexl("#2b2926"), 1); co = nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(co.outputs["Object"], br.inputs[0]); nt.links.new(br.outputs[0], pb.inputs["Base Color"]); bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Distance"].default_value = .004; bp.invert = True; nt.links.new(br.outputs[1], bp.inputs["Height"]); nt.links.new(bp.outputs[0], pb.inputs["Normal"])
box("pavement", -14, 46, -3.4, 1, -.3, 0, pave); kerb, _ = mat("kerb", hexl("#8d897f"), .7); box("kerb", -14, 46, -3.6, -3.4, -.3, .0, kerb, .02); tar, tb = mat("tarmac", hexl("#1b1d22"), .30, spec=.5); box("tarmac", -14, 46, -20, -3.6, -.4, -.15, tar)
nt = tar.node_tree; nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 260; bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Distance"].default_value = .002; bp.inputs["Strength"].default_value = .5; nt.links.new(nt.nodes.new("ShaderNodeTexCoord").outputs["Object"], nz.inputs["Vector"]); nt.links.new(nz.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], tb.inputs["Normal"])

post, _ = mat("post", hexl("#3a3d44"), .45, .7); head, _ = mat("head", (1, .8, .5), .5, 0, hexl("#ffc98a"), 60)
for x in (-6.5, 6.6, 21.6, 35.6):
    bpy.ops.mesh.primitive_cylinder_add(radius=.06, depth=6.2, location=(x, -3.0, 3.1)); bpy.context.object.data.materials.append(post); box("arm", x - .03, x + .03, -3.0, -1.9, 6.1, 6.17, post); box("head", x - .16, x + .16, -2.2, -1.7, 6.02, 6.10, post, .02); box("lens", x - .13, x + .13, -2.17, -1.73, 6.005, 6.02, head)
    d = bpy.data.lights.new("lamp", "SPOT"); d.energy = 1700; d.color = hexl("#ffcf98"); d.spot_size = math.radians(150); d.spot_blend = .8; d.shadow_soft_size = .10; o = bpy.data.objects.new("lamp", d); sc.collection.objects.link(o); o.location = (x, -1.95, 5.95); o.rotation_euler = (math.radians(14), 0, 0)
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; bg = next(x for x in w.node_tree.nodes if x.type == "BACKGROUND"); bg.inputs[1].default_value = 1.0
tc = w.node_tree.nodes.new("ShaderNodeTexCoord"); sp = w.node_tree.nodes.new("ShaderNodeSeparateXYZ"); rp = w.node_tree.nodes.new("ShaderNodeValToRGB"); w.node_tree.links.new(tc.outputs["Generated"], sp.inputs[0]); w.node_tree.links.new(sp.outputs[2], rp.inputs[0]); w.node_tree.links.new(rp.outputs[0], bg.inputs[0])
el = rp.color_ramp.elements; el[0].position, el[0].color = 0.0, (*hexl("#5a4a44"), 1); el[1].position, el[1].color = .75, (*hexl("#16203a"), 1); mid = el.new(.12); mid.color = (*hexl("#2a3350"), 1)
for x, p in ((-9.0, 1500), (10.0, 900), (27.0, 900)):      # lamps across the street: they reach the upper floors, low along the wall
    d = bpy.data.lights.new("across", "AREA"); d.energy = p; d.size = .9; d.color = hexl("#ffd9ac"); o = bpy.data.objects.new("across", d); sc.collection.objects.link(o); o.location = (x, -7.5, 8.2); o.rotation_euler = (Vector((x + 9, 0, 6.0)) - Vector(o.location)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False; o.visible_glossy = False
VIEW = {"street": ((-3.6, -9.8, 1.65), (11.5, .8, 5.0), 24), "windows": ((1.3, -5.6, 4.55), (3.75, 0, 5.15), 33), "windows2": ((-.4, -3.6, 5.0), (2.4, .3, 5.25), 36), "brick": ((1.0, -2.3, 2.1), (3.6, 0, 2.35), 45), "stone": ((8.3, -2.9, 2.1), (10.9, -.5, 2.35), 45), "render": ((15.6, -2.1, 3.3), (18.1, .25, 3.55), 45), "concrete": ((22.8, -2.6, 2.1), (25.4, -.2, 2.35), 45)}
e, a, lens = VIEW[args.view]; c = bpy.data.cameras.new("cam"); c.lens = lens; o = bpy.data.objects.new("cam", c); sc.collection.objects.link(o); sc.camera = o; o.location = e; o.rotation_euler = (Vector(a) - Vector(e)).to_track_quat("-Z", "Y").to_euler()
if args.view == "street":
    c.shift_y = .10; o.rotation_euler = (Vector((a[0], a[1], e[2])) - Vector(e)).to_track_quat("-Z", "Y").to_euler(); c.shift_y = .17
r = sc.render; r.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .02; cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"; cy.max_bounces = 7; cy.diffuse_bounces = 3; cy.glossy_bounces = 3; cy.sample_clamp_indirect = 6; cy.caustics_reflective = cy.caustics_refractive = False
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.exposure = args.exposure; r.resolution_x, r.resolution_y = args.width, args.height; r.image_settings.file_format = "PNG"; r.filepath = os.path.abspath(args.out); t0 = time.time(); bpy.ops.render.render(write_still=True); print(f"[walls] {args.view} {args.width}x{args.height} in {time.time() - t0:.0f} s -> {args.out}", flush=True)
