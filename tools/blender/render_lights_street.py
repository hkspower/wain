"""The game's street lamps, headlamps and tail lamps on its own damp road at night, rendered in Blender.

    python3.13 tools/blender/render_lights_street.py --scene <dir> --glb-dir <dir> [any option of render_game.py]

render_lights.py lights a bare stretch of road with sodium lamps. This one is the game's street, cars and
cool white lanterns, through render_game.py, set the way the game's lights were turned down on 23 Dec: a
bloom of 0.28 instead of 0.48, so a lamp is a small white core, the pool it makes on the road and a short
halo, and not a white cross in a ball of fog.
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
given = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
has = lambda flag: any(a == flag or a.startswith(flag + "=") for a in given)
for flag, value in (("--views", "rear"), ("--bloom", "0.28"), ("--name", "lights"), ("--at", "6"),
                    ("--cam", "-9.2,-1.9,0.95"), ("--aim", "14,0.6,2.35"), ("--lens", "34")):
    if not has(flag):
        given.append(f"{flag}={value}")
__file__ = os.path.join(HERE, "render_game.py")
sys.argv = [__file__] + given
exec(compile(open(__file__).read(), __file__, "exec"))
