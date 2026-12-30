"""Per-triangle shading normals of the two cars, in the same order as dump_cars.py (no render, read-only)."""
import bpy, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
GLB = "/home/user/wain/press/renders/glb"
for cid in ("black-demon", "zeta-300-gtr"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, cid + ".glb"), import_pack_images=False, merge_vertices=False, import_shading="NORMALS")
    bpy.context.view_layer.update()
    out = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
        if n == 0:
            continue
        cn = np.empty(len(me.loops) * 3, dtype=np.float32); me.corner_normals.foreach_get("vector", cn); cn = cn.reshape(-1, 3)
        li = np.empty(n * 3, dtype=np.int32); me.loop_triangles.foreach_get("loops", li); li = li.reshape(-1, 3)
        nm = cn[li].reshape(-1, 3)
        M = np.array(o.matrix_world, dtype=np.float64)[:3, :3]
        N = nm @ np.linalg.inv(M)          # (M^-T n) written as a row product
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        out.append(N.astype(np.float32))
    N = np.concatenate(out)
    np.save(f"{HERE}/carn3-{cid}.npy", N.reshape(-1, 3, 3))
    print(cid, N.shape)
