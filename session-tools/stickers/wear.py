"""A car wearing the pack, cut out on a clear background: wear.py --dir <oldcars> --only gulf-coupe-rs --out <dir> --width .. --height .. --samples .."""
import sys; sys.path.insert(0, "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers")
from base import SRC
exec(compile(SRC.replace("cz = min(0.80, share * H)", "cz = share * H"), "flagship", "exec"))
from mathutils.bvhtree import BVHTree
from mathutils import Matrix
import numpy as np
P_ = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers"
ITEMS = {i["id"]: i for i in json.load(open(P_ + "/pack/stickers.json"))}
SIDE = (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))                      # facing, reading direction, up
HOOD = (Vector((0, -.12, 1)).normalized(), Vector((1, 0, 0)), Vector((0, 1, .12)).normalized())
s_ = math.radians(35.6); GLASS = (Vector((0, -math.sin(s_), math.cos(s_))), Vector((1, 0, 0)), Vector((0, math.cos(s_), math.sin(s_))))
WEAR = [
    ("side-gulf", SIDE, (1.1, .02, .43), 1.60, "body"), ("logo-gulf-coupe-rs", SIDE, (1.1, .33, .655), .74, "flat"), ("panel-28", SIDE, (1.1, -.40, .70), .50, "flat"),
    ("say-lets-race", SIDE, (1.1, -.10, 1.035), .54, "glass"), ("club-badge", SIDE, (1.1, .60, 1.035), .25, "glass"), ("say-machboos", SIDE, (1.1, .885, 1.005), .20, "glass"), ("kwt-oval", SIDE, (1.1, 1.735, .71), .23, "body"),
    ("brand-khaleej-tyres", SIDE, (1.1, -1.70, .625), .27, "body"), ("brand-saqer", SIDE, (1.1, -1.70, .525), .27, "body"), ("race-tow-left", SIDE, (1.1, -1.80, .40), .19, "body"),
    ("falcon-head", SIDE, (1.1, 1.85, 1.115), .19, "body"), ("falcon-speed", HOOD, (0, -1.46, 1.1), 1.02, "body"), ("banner-night-racers-ar", GLASS, (0, -.52, 1.27), 1.30, "glass"),
    ("brand-bu-machboos", SIDE, (1.1, -.53, .233), .215, "flat"), ("brand-wain", SIDE, (1.1, -.27, .233), .215, "flat"), ("brand-gahwa", SIDE, (1.1, -.01, .233), .215, "flat"), ("brand-salmiya-nights", SIDE, (1.1, .25, .233), .215, "flat"), ("brand-hawally-motors", SIDE, (1.1, .51, .233), .215, "flat"),
    ("tyre-khaleej", SIDE, (1.1, -1.174, .35), .650, "tyre"), ("tyre-khaleej", SIDE, (1.1, 1.174, .35), .650, "tyre"),
]


def art(id_, glow):
    m = bpy.data.materials.new("decal"); m.use_nodes = True; nt = m.node_tree; b = bsdf_of(m)
    im = nt.nodes.new("ShaderNodeTexImage"); im.image = bpy.data.images.load(f"{P_}/wear/{id_}.png"); im.interpolation = "Cubic"; im.extension = "CLIP"
    for a, z in (("Color", "Base Color"), ("Color", "Emission Color"), ("Alpha", "Alpha")):
        nt.links.new(im.outputs[a], b.inputs[z])
    b.inputs["Roughness"].default_value = .38; b.inputs["Coat Weight"].default_value = .35; b.inputs["Coat Roughness"].default_value = .12; b.inputs["Specular IOR Level"].default_value = .4; b.inputs["Emission Strength"].default_value = glow
    m.cycles.emission_sampling = "NONE"; return m


def dress(objs):
    """The game's own stickers off, the pack's on: each bent to a smooth panel, or held flat against its trim."""
    for o in [o for o in objs if o.data.materials and role(o.data.materials[0]) in ("decal", "accent-stripe")]:
        objs.remove(o); bpy.data.objects.remove(o, do_unlink=True)
    kinds = {"body": ("hero-paint", "hero-reflector", "hero-carbon", "hero-seal"), "flat": ("hero-paint", "hero-reflector", "hero-carbon", "hero-seal"), "glass": ("hero-window",), "tyre": ("tire",)}; trees = {}
    for k, names in kinds.items():
        V, F = [], []
        for o in objs:
            if o.data.materials and role(o.data.materials[0]) in names:
                j = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[j + i for i in q.vertices] for q in o.data.polygons]
        trees[k] = BVHTree.FromPolygons(V, F)
    SV, SF, under = [], [], None
    for id_, (n, u, v), c, w, on in WEAR:
        it = ITEMS[id_]; h = w * it["h"] / it["w"]; N = 72 if on == "tyre" else 40; M = max(6, round(N * h / w)); c = Vector(c); verts, uv = [], []; gaps = []
        for j in range(M + 1):
            for i in range(N + 1):
                a, b = i / N - .5, j / M - .5; p = c + u * (a * w) + v * (b * h)
                near = [q[3] for q in (T.ray_cast(p, -n, .9) for T in (trees[on], under if on in ("body", "flat") else None) if T) if q[0] is not None]
                verts.append(p); uv.append((a + .5, b + .5)); gaps.append(min(near) if near else np.nan)
        d = np.array(gaps); ok = ~np.isnan(d); A = np.array([[1, x, y, x * x, x * y, y * y] for x, y in uv]); fit = A @ np.linalg.lstsq(A[ok], d[ok], rcond=None)[0]
        rough = float(np.sqrt(np.mean((d - fit)[ok] ** 2)))
        t = np.full(len(d), d[ok].min()) if on == "flat" else np.where(ok, d, fit) if on in ("glass", "tyre") or rough < .004 else np.full(len(d), np.percentile(d[ok], 2))
        lift = .0012 if on != "tyre" else .0016; pts = [p - n * (float(x) - lift) for p, x in zip(verts, t)]
        faces = [(j * (N + 1) + i, j * (N + 1) + i + 1, (j + 1) * (N + 1) + i + 1, (j + 1) * (N + 1) + i) for j in range(M) for i in range(N)]
        me = bpy.data.meshes.new(id_); me.from_pydata([tuple(p) for p in pts], [], faces); me.update(); lay = me.uv_layers.new(name="UV")
        for l in me.loops:
            lay.data[l.index].uv = uv[l.vertex_index]
        me.materials.append(art(id_, .10)); [setattr(q, "use_smooth", True) for q in me.polygons]
        o = bpy.data.objects.new(id_, me); bpy.context.scene.collection.objects.link(o); objs.append(o)
        if on in ("body", "flat"):
            k = len(SV); SV += pts; SF += [[k + i for i in f] for f in faces]; under = BVHTree.FromPolygons(SV, SF)
        print("WORN", id_, on, f"behind {ok.mean():.2f} uneven {rough * 1000:.1f} mm")


lay_decals = dress; off_the_glass = lambda objs: None
rec = {r["id"]: r for r in json.load(open(os.path.join(args.dir, "cars.json")))}[args.only]; out = os.path.join(args.out, f"wear-{args.only}.png"); os.makedirs(args.out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); objs = load_car(args.only, rec); bpy.context.view_layer.update(); mn, mx = world_box(objs)
for m in {m for o in objs for m in o.data.materials if m and role(m) == "decal"}:
    bsdf_of(m).inputs["Emission Strength"].default_value = .10
az, share, lens = 50.0, 1.02, 90.0; L, W, H = mx.y - mn.y, mx.x - mn.x, mx.z
studio(objs, az, L, W, H); camera(objs, az, share, lens, H); configure(out + ".part.png")
sc = bpy.context.scene
sc.view_layers[0].use = True
for n in ("cove", "Glow", "KeyFloor", "Sodium"):
    bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
bpy.ops.mesh.primitive_plane_add(size=60); fl = bpy.context.object; fl.is_shadow_catcher = True
bg = next(x for x in sc.world.node_tree.nodes if x.type == "BACKGROUND"); bg.inputs["Color"].default_value = (.80, .84, .90, 1); bg.inputs["Strength"].default_value = .42
vx, vy = math.sin(math.radians(az)), -math.cos(math.radians(az)); strip("Soft", (vx * 7, vy * 7, 5.2), (0, 0, .5), 7, 5, 3.2, (1, .98, .95), (vy, -vx, 0)).visible_glossy = False
sc.render.film_transparent = True; sc.render.image_settings.color_mode = "RGBA"; sc.cycles.use_denoising = True; sc.view_settings.exposure = args.exposure - .15
t1 = time.time(); bpy.ops.render.render(write_still=True); os.replace(out + ".part.png", out); print("PICTURE", out, args.width, args.height, round(time.time() - t1), "s")
