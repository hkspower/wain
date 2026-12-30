"""The Gulf Road in Sharq at night, the street itself as the subject. Place, light and sky are render_game.py's.

    python3.13 tools/blender/render_street.py --scene <export-scene folder> --glb-dir <cars> --out <dir> [--preview]

A wide lens above the lanes, looking back up the road to the towers: lamps, palms, lit windows, lane paint and guard
rails. One car, small, coming the other way down the picture with its lamps lit.
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); SRC = open(os.path.join(HERE, "render_game.py")).read()
for flag, v in (("--cars", "zeta-300-gtr"), ("--views", "wide-back"), ("--cam", "46,2.4,2.5"), ("--aim", "-60,-1.5,17.5"), ("--lens", "21"), ("--at", "-34"), ("--ambient", "6.5"), ("--window-gain", "1.15")):
    if not any(a == flag or a.startswith(flag + "=") for a in sys.argv):
        sys.argv.append(f"{flag}={v}")
exec(compile(SRC.replace("os.path.abspath(__file__)", f"{os.path.join(HERE, 'render_game.py')!r}"), "render_game", "exec"))
