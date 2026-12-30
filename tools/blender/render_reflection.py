"""The street and the cars mirrored in standing water. Place, light, sky and cars are render_game.py's.

    python3.13 tools/blender/render_reflection.py --scene <export-scene folder> --glb-dir <cars> --out <dir> [--preview]

A camera a hand above the road at the edge of a puddle that lies in front of the two cars. The road is damp and dark, as
wet asphalt is; what is bright in it is what it mirrors: lamps, windows, the headlamps and the towers.
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); SRC = open(os.path.join(HERE, "render_game.py")).read()
for flag, v in (("--cars", "black-demon,zeta-300-gtr"), ("--views", "front"), ("--cam", "9.6,0.2,0.24"), ("--aim", "0,0.15,0.86"), ("--lens", "27"), ("--at", "6"), ("--road-gloss", "0.2"), ("--shafts", "0.03")):
    if not any(a == flag or a.startswith(flag + "=") for a in sys.argv):
        sys.argv.append(f"{flag}={v}")


def swap(a, b):
    global SRC
    if SRC.count(a) != 1: raise SystemExit(f"render_game.py has moved under this script: {SRC.count(a)} of {a[:60]!r}")
    SRC = SRC.replace(a, b)


# one more puddle, placed: from under the noses to the camera, wider than both cars, its edge broken by noise
swap('    return co, wet, calc(nt, "GREATER_THAN", wet, 0.5)', '''    c0, hd, rt, _ = road_at(args.at + 3.6)
    rel = vec(nt, "SUBTRACT", co, tuple(c0))
    e1 = calc(nt, "DIVIDE", vec(nt, "DOT_PRODUCT", rel, tuple(hd)), 4.6)
    e2 = calc(nt, "DIVIDE", vec(nt, "DOT_PRODUCT", rel, tuple(rt)), 4.3)
    rad = calc(nt, "SQRT", calc(nt, "ADD", calc(nt, "MULTIPLY", e1, e1), calc(nt, "MULTIPLY", e2, e2)))
    torn = node(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": co, "Scale": 0.9, "Detail": 5.0, "Roughness": 0.62}).outputs["Fac"]
    rad = calc(nt, "ADD", rad, calc(nt, "MULTIPLY", calc(nt, "SUBTRACT", torn, 0.5), 1.5))
    pool = node(nt, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: rad, 1: 1.0, 2: 0.94, 3: 0.0, 4: 1.0}).outputs[0]
    wet = calc(nt, "MAXIMUM", wet, pool)
    return co, wet, calc(nt, "GREATER_THAN", wet, 0.5)''')
# the water: a cleaner mirror than the roadside puddles', with the last of a ripple on it
swap('{0: water, 2: 0.72, 3: 0.07}).outputs[0], b.inputs["Roughness"])\n        nt.links.new(node(nt, "ShaderNodeMix", {"data_type": "FLOAT"}, {0: water, 2: args.road_gloss', '{0: water, 2: 0.62, 3: 0.025}).outputs[0], b.inputs["Roughness"])\n        nt.links.new(node(nt, "ShaderNodeMix", {"data_type": "FLOAT"}, {0: water, 2: args.road_gloss')
swap('   # water lies flat\n', '''   # water lies flat, but for a slow ripple
        slow = node(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": co, "Scale": 2.6, "Detail": 1.5, "Roughness": 0.5}).outputs["Fac"]
        grain = calc(nt, "ADD", grain, calc(nt, "MULTIPLY", calc(nt, "MULTIPLY", slow, water), 1.6))
''')
exec(compile(SRC.replace("os.path.abspath(__file__)", f"{os.path.join(HERE, 'render_game.py')!r}"), "render_game", "exec"))
