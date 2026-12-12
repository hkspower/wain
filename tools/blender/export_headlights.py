"""Split each game car's headlamps out as their own GLB asset.

    python3.13 tools/blender/export_headlights.py [--glb-dir press/renders/glb] [--out press/renders/headlights]

Keeps the meshes whose material is a headlamp (headlamp-lens, headlamp-core),
plus the lamp housing on the nose side (the housing is shared with the tail,
so it is kept only where it is in front, at -Y in the model). Writes one
<id>.glb per car, each at the origin as it sits on the car.
"""
import argparse, glob, os, sys
import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--out", default="press/renders/headlights")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
os.makedirs(args.out, exist_ok=True)


def is_headlamp(o):
    names = [m.name for m in o.data.materials if m]
    if any(n.startswith("headlamp") for n in names):
        return True
    if "lamp-housing" in names:
        return o.matrix_world.translation.y < 0  # the nose side only
    return False


for glb in sorted(glob.glob(os.path.join(args.glb_dir, "*.glb"))):
    cid = os.path.splitext(os.path.basename(glb))[0]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(glb))
    keep = []
    for o in list(bpy.data.objects):
        if o.type == "MESH" and is_headlamp(o):
            keep.append(o)
    if not keep:
        print(f"[headlights] {cid}: none found")
        continue
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in keep:
        o.select_set(True)
    out = os.path.abspath(os.path.join(args.out, f"{cid}-headlights.glb"))
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_yup=True)
    print(f"[headlights] {cid}: {len(keep)} mesh(es) -> {out}")
