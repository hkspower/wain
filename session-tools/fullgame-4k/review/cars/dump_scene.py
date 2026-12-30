"""Dump the street's and the cars' triangles to an .npz for a point-and-polygon projection (no render, read-only)."""
import bpy, sys, os, json
import numpy as np
from mathutils import Vector
spot = sys.argv[1]
ROOT = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
HERE = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f"{ROOT}/{spot}/glb/scene.glb", import_pack_images=False, merge_vertices=False, import_shading="NORMALS")
bpy.context.view_layer.update()
names, tris, owner = [], [], []
for o in bpy.data.objects:
    if o.type != "MESH":
        continue
    me = o.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    if n == 0:
        continue
    co = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    M = np.array(o.matrix_world, dtype=np.float64)
    co = (co @ M[:3, :3].T + M[:3, 3]).astype(np.float32)
    idx = np.empty(n * 3, dtype=np.int32); me.loop_triangles.foreach_get("vertices", idx); idx = idx.reshape(-1, 3)
    tris.append(co[idx]); owner.append(np.full(n, len(names), dtype=np.int32)); names.append(o.name)
T = np.concatenate(tris); O = np.concatenate(owner)
np.savez_compressed(f"{HERE}/scene-{spot}.npz", tris=T, owner=O, names=np.array(names))
print(spot, "objects", len(names), "triangles", len(T))
