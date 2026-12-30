"""The game's street lamps, headlamps and tail lamps on its own damp road at night, rendered in Blender.

    python3.13 tools/blender/render_lights_street.py --scene <dir> --glb-dir <dir> [--meet 10,4.3,160] [any option of render_game.py]

render_lights.py lights a bare stretch of road with sodium lamps. This one is the game's street, cars and
cool white lanterns, through render_game.py, set the way the game's lights were turned down on 23 Dec: a
bloom of 0.28 instead of 0.48, so a lamp is a small white core, the pool it makes on the road and a short
halo, and not a white cross in a ball of fog.

--meet turns the second car to face the first: metres ahead of the pair's middle, metres to the right and
degrees round. So one picture has all three: tail lamps near, headlamps coming the other way, lanterns over
both. "off" leaves the cars side by side.
"""
import math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
given = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
meet = next((a.split("=", 1)[1] for a in given if a.startswith("--meet=")), "10,4.3,160")
given = [a for a in given if not a.startswith("--meet=")]
has = lambda flag: any(a == flag or a.startswith(flag + "=") for a in given)
for flag, value in (("--views", "rear"), ("--bloom", "0.28"), ("--name", "lights"), ("--at", "6"),
                    ("--cam", "-9.6,0.7,1.45"), ("--aim", "14,0.0,2.15"), ("--lens", "32"), ("--exposure", "1.2"),
                    ("--lamp-watts", "9500"), ("--road-albedo", "0.062"), ("--road-gloss", "0.2"), ("--shafts", "0.032")):
    if not has(flag):
        given.append(f"{flag}={value}")
__file__ = os.path.join(HERE, "render_game.py")
source = open(__file__).read()


def turn_second_car(g):
    """Move the second car, and the lamps that were hung on it, to stand facing the first."""
    from mathutils import Matrix, Vector
    ahead, right, turn = (float(v) for v in meet.split(","))
    bpy, c = g["bpy"], g["cars"][1]
    bpy.context.view_layer.update()
    pivot = Vector((c["mid"].x, c["mid"].y, 0.0))
    to = g["shot"](ahead, right, 0.0); to.z = 0.0
    m = Matrix.Translation(to) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Translation(-pivot)
    tops = set()
    for o in c["objs"]:
        while o.parent is not None:
            o = o.parent
        tops.add(o)
    tops |= {o for o in bpy.data.objects if o.name.split(".")[0] in (f"head-{c['id']}", f"tail-{c['id']}")}
    for o in tops:
        o.matrix_world = m @ o.matrix_world


if meet != "off":
    mark = "# ---- The cameras ---"
    assert source.count(mark) == 1, "render_game.py has changed: no camera section to stand the cars before"
    source = source.replace(mark, "_turn_second_car(globals())\n" + mark)
sys.argv = [__file__] + given
exec(compile(source, __file__, "exec"), {**globals(), "_turn_second_car": turn_second_car, "__name__": "__main__"})
