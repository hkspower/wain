"""A piece of a view at full 4K size, without rendering the whole frame, and what stands at a pixel.

    python3.13 look4k.py --view rear --crop 380,1500,1420,1900 --out crop.png [--samples 48] [--probe "2700,70;60,935"] [-- renderer flags]

Runs tools/blender/render_game.py up to the point where the view's camera is set (--regions-only),
then renders only the crop (pixels of the 3840x2160 frame), or names the object under each probed pixel.
"""
import argparse, os, runpy, sys, time
argv = sys.argv[1:]
extra = argv[argv.index("--") + 1:] if "--" in argv else []
argv = argv[:argv.index("--")] if "--" in argv else argv
ap = argparse.ArgumentParser()
ap.add_argument("--view", required=True); ap.add_argument("--crop", default=""); ap.add_argument("--out", default="")
ap.add_argument("--samples", type=int, default=48); ap.add_argument("--probe", default="")
ap.add_argument("--mute", default="", help="light objects to switch off, one crop per entry: 'FlankR;Kick;Rim+Key' (writes <out>-no-<entry>.png)")
a = ap.parse_args(argv)
F = os.path.dirname(os.path.abspath(__file__))
tool = "/home/user/wain/tools/blender/render_game.py"
os.chdir("/home/user/wain")
sys.argv = [tool, "--scene", f"{F}/sharq", "--glb-dir", f"{F}/cars/glb", "--at", "6", "--views", a.view, "--samples", str(a.samples), "--regions-only", "--out", f"{F}/regions-look", *extra]
sys.path.insert(0, os.path.dirname(tool))
G = runpy.run_path(tool, run_name="__main__")
import bpy
from mathutils import Vector
sc = bpy.context.scene; W, H = 3840, 2160
cam = sc.camera; bpy.context.view_layer.update()
if a.probe:
    dg = bpy.context.evaluated_depsgraph_get()
    fr = [cam.matrix_world @ v for v in cam.data.view_frame(scene=sc)]   # top right, bottom right, bottom left, top left
    tr, br, bl, tl = fr; eye = cam.matrix_world.translation
    for p in a.probe.split(";"):
        x, y = (float(v) for v in p.split(","))
        q = tl + (tr - tl) * (x / W) + (bl - tl) * (y / H); d = (q - eye).normalized()
        o = eye.copy(); names = []
        for _ in range(4):
            hit, loc, nrm, idx, ob, _m = sc.ray_cast(dg, o, d)
            if not hit:
                names.append("sky"); break
            mat = ob.data.materials[ob.data.polygons[idx].material_index] if ob.type == "MESH" and ob.data.materials else None
            names.append(f"{ob.name} [{mat.name if mat else '-'}] at {(loc - eye).length:.1f} m, height {loc.z:.2f}")
            if mat and mat.name.startswith("lamp-shaft"):
                o = loc + d * 0.01; continue
            break
        print(f"PROBE {x:.0f},{y:.0f}: " + " -> ".join(names), flush=True)
if a.crop:
    x0, y0, x1, y1 = (int(v) for v in a.crop.split(","))
    r = sc.render
    r.use_border = True; r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = x0 / W, x1 / W
    r.border_min_y, r.border_max_y = 1 - y1 / H, 1 - y0 / H
    r.filepath = os.path.abspath(a.out); t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"CROP {x1 - x0}x{y1 - y0} in {time.time() - t:.0f} s -> {a.out}", flush=True)
    for entry in [e for e in a.mute.split(";") if e]:
        obs = [bpy.data.objects[n] for n in entry.split("+")]; keep = [o.data.energy for o in obs]
        for o in obs:
            o.data.energy = 0.0
        r.filepath = os.path.abspath(a.out)[:-4] + f"-no-{entry}.png"; t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"CROP without {entry} in {time.time() - t:.0f} s", flush=True)
        for o, e in zip(obs, keep):
            o.data.energy = e
