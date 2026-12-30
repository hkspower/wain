"""The game's date palms, where they stand on the corniche. Place, sky, sea and city are render_game.py's.

    python3 tools/blender/render_trees.py --scene <export-scene folder> --glb-dir <cars> --out <dir> [--preview]
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); SRC = open(os.path.join(HERE, "render_game.py")).read(); CUT = SRC.index("os.makedirs(args.out, exist_ok=True)")
for flag, v in (("--cars", "zeta-300-gtr"), ("--views", "wide"), ("--cam", "-22.5,-16.6,1.3"), ("--aim", "4,-10.4,6.1"), ("--lens", "26"), ("--at", "6")):
    if not any(a == flag or a.startswith(flag + "=") for a in sys.argv):
        sys.argv.append(f"{flag}={v}")
exec(compile(SRC[:CUT].replace("os.path.abspath(__file__)", f"{os.path.join(HERE, 'render_game.py')!r}"), "render_game", "exec"))
base = MID_DS
for ds in (-25, -1, 27, 51, 78):      # a garden light at the foot of each palm, aimed up its trunk into the crown
    for side in (-1.5, 1.6):
        d = bpy.data.lights.new("garden", "SPOT"); d.energy = 1500; d.color = (1.0, .74, .42); d.spot_size = math.radians(58); d.spot_blend = .7; d.shadow_soft_size = .06; o = bpy.data.objects.new("garden", d); sc.collection.objects.link(o)
        o.location = on_road(ds + side, -11.6, .25); aim(o, on_road(ds, -10.2, 8.2))
k = area("palm-key", shot(-16, -30, 7.5), shot(-1, -10, 8), 7800, 3.0, (.74, .84, 1.0)); k.visible_glossy = False; k.visible_camera = False
exec(compile(SRC[CUT:], "render_game", "exec"))
