"""Dump the two cars' triangles in their own file frame, with a material index (no render, read-only)."""
import bpy, sys, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
GLB = "/home/user/wain/press/renders/glb"
for cid in ("black-demon", "zeta-300-gtr"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, cid + ".glb"), import_pack_images=False, merge_vertices=False, import_shading="NORMALS")
    bpy.context.view_layer.update()
    mats, tris, mat_i = [], [], []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
        if n == 0:
            continue
        co = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
        M = np.array(o.matrix_world, dtype=np.float64)
        co = (co @ M[:3, :3].T + M[:3, 3]).astype(np.float32)
        idx = np.empty(n * 3, dtype=np.int32); me.loop_triangles.foreach_get("vertices", idx); idx = idx.reshape(-1, 3)
        mi = np.empty(n, dtype=np.int32); me.loop_triangles.foreach_get("material_index", mi)
        slot = []
        for m in me.materials:
            nm = (m.name if m else "none").split(".")[0]
            if nm not in mats: mats.append(nm)
            slot.append(mats.index(nm))
        slot = np.array(slot or [0], dtype=np.int32)
        tris.append(co[idx]); mat_i.append(slot[np.clip(mi, 0, len(slot) - 1)])
    T = np.concatenate(tris); MI = np.concatenate(mat_i)
    np.savez_compressed(f"{HERE}/car-{cid}.npz", tris=T, mat=MI, mats=np.array(mats))
    print(cid, "triangles", len(T), "mats", len(mats))
