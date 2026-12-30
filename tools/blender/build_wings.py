#!/usr/bin/env python3
"""The eight carbon rear wings as the one small file the game loads.

    python3.13 tools/blender/build_wings.py [--out public/models/wings.glb]

The shapes come from wings_shape.py, the cloth from carbon_cloth.py. Every wing is a node named
after it, with its measurements in `extras`; under it one node to a role (span, tip, leg, foot,
pad, cross, lip), which src/game/wingfit.ts puts on the car. Four materials are shared by all eight,
and a fifth, the forged carbon, is there for the game to put in place of the twill.

Positions are 16-bit and normals 8-bit, except on the big smooth surfaces, whose normals are 16-bit
because lacquer shows every step. UVs are 16-bit tenths of a millimetre; KHR_texture_transform turns
them into tiles, so the weave is the same size on every wing whatever reads the file.
"""
import argparse, io, json, os, struct, sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: F401  (brings mathutils)
import carbon_cloth as cloth
import wings_shape as shapes
from PIL import Image

ap = argparse.ArgumentParser(); ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "models", "wings.glb")); args = ap.parse_args()
UV = 1e-4                       # one step of a stored UV, in metres
TOW, TOWS = 0.003, 16           # a 3 mm tow, sixteen to the tile: 48 mm of cloth
FORGED = 0.24                   # the forged tile, in metres
SMOOTH = {"span", "lip"}

# One long run of bytes for each kind of thing, so the file's index stays short, and nothing is
# written twice: four of the wings stand on the same foot.
KINDS = {"p": (8, 34962), "n8": (4, 34962), "n16": (8, 34962), "uv": (4, 34962), "i": (None, 34963)}
runs, accs, known = {k: bytearray() for k in KINDS}, [], {}


def accessor(kind, data, **about):
    key = (kind, data, json.dumps(about, sort_keys=True))
    if key not in known:
        run = runs[kind]; accs.append({"bufferView": list(KINDS).index(kind), "byteOffset": len(run), **about}); run.extend(data); known[key] = len(accs) - 1
    return known[key]


def picture(rgb, quality):
    b = io.BytesIO(); Image.fromarray(rgb).save(b, "JPEG", quality=quality, subsampling=0, optimize=True); return b.getvalue()


SPAN = 1.0      # positions are stored as they are, in metres


def primitive(role, V, N, U, F, material):
    p16 = np.round(np.clip(V / SPAN, -1, 1) * 32767).astype(np.int16); big = role in SMOOTH
    nq = np.round(N * (32767 if big else 127)).astype(np.int16 if big else np.int8); uv = np.round(U / UV).astype(np.int16)
    rows, first, inv = np.unique(np.concatenate([p16.astype(np.int32), nq.astype(np.int32), uv.astype(np.int32)], 1), axis=0, return_index=True, return_inverse=True); I = inv.reshape(-1)[F]
    I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]
    # In the order the triangles first ask for them, which packs better and draws faster.
    seen, order = np.unique(I.ravel(), return_index=True); rank = np.argsort(order); new = np.empty(len(rows), int); new[seen[rank]] = np.arange(len(seen)); I = new[I]; at = first[seen[rank]]
    p16, nq, uv = p16[at], nq[at], uv[at]; pad = lambda a: np.concatenate([a, np.zeros((len(a), 1), a.dtype)], 1).tobytes(); at = {}
    at["POSITION"] = accessor("p", pad(p16), componentType=5122, normalized=True, count=len(p16), type="VEC3", min=p16.min(0).tolist(), max=p16.max(0).tolist())
    at["NORMAL"] = accessor("n16" if big else "n8", pad(nq), componentType=5122 if big else 5120, normalized=True, count=len(p16), type="VEC3"); at["TEXCOORD_0"] = accessor("uv", uv.tobytes(), componentType=5122, count=len(p16), type="VEC2")
    return {"attributes": at, "indices": accessor("i", I.astype(np.uint16).tobytes(), componentType=5123, count=int(I.size), type="SCALAR"), "material": material}, len(I), len(p16)


# ---- What they are made of --------------------------------------------------------------------------
col, nor, _ = cloth.twill(TOWS, 16); fcol, fnor = cloth.forged(512)
images = [("twill", picture(col, 82)), ("twill-normal", picture(nor, 86)), ("forged", picture(fcol, 72)), ("forged-normal", picture(np.array(Image.fromarray(fnor).resize((256, 256), Image.LANCZOS)), 80))]
pictures = [d for _, d in images]; images = [{"name": n, "mimeType": "image/jpeg", "bufferView": len(KINDS) + i} for i, (n, _) in enumerate(images)]; textures = [{"source": i, "sampler": 0} for i in range(4)]
tile = lambda i, size, **k: {"index": i, **k, "extensions": {"KHR_texture_transform": {"scale": [UV / size, UV / size]}}}


def carbon(name, i, size, rough, strength):
    return {"name": name, "pbrMetallicRoughness": {"baseColorTexture": tile(i, size), "metallicFactor": 0.25, "roughnessFactor": rough}, "normalTexture": tile(i + 1, size, scale=strength), "extensions": {"KHR_materials_clearcoat": {"clearcoatFactor": 1.0, "clearcoatRoughnessFactor": 0.05}}}


mats = [carbon("wing-carbon", 0, TOW * TOWS, 0.36, 1.0), {"name": "wing-alu", "pbrMetallicRoughness": {"baseColorFactor": [0.62, 0.63, 0.65, 1], "metallicFactor": 1.0, "roughnessFactor": 0.34}},
        {"name": "wing-dark", "pbrMetallicRoughness": {"baseColorFactor": [0.035, 0.036, 0.040, 1], "metallicFactor": 0.55, "roughnessFactor": 0.42}},
        {"name": "wing-light", "pbrMetallicRoughness": {"baseColorFactor": [0.35, 0.004, 0.004, 1], "metallicFactor": 0.0, "roughnessFactor": 0.2}, "emissiveFactor": [1.0, 0.09, 0.05], "extensions": {"KHR_materials_emissive_strength": {"emissiveStrength": 0.9}}},
        carbon("wing-forged", 2, FORGED, 0.34, 0.9)]
WHICH = {m["name"]: i for i, m in enumerate(mats)}

nodes, meshes, roots, total = [{"name": "wings", "children": []}], [], [], 0
for name, _ in shapes.SET:
    info, parts = shapes.build(name); me = len(nodes); nodes.append({"name": name, "children": [], "extras": info}); nodes[0]["children"].append(me); T = K = 0
    for role in dict.fromkeys(r for r, _ in parts):
        prims = []
        for (r, m), (V, N, U, F) in parts.items():
            if r == role:
                p, t, v = primitive(role, V, N, U, F, WHICH[m]); prims.append(p); T += t; K += v
        meshes.append({"primitives": prims}); nodes[me]["children"].append(len(nodes)); nodes.append({"name": f"{name}-{role}", "mesh": len(meshes) - 1, "extras": {"role": role}})
    total += T; print(f"[wings] {name:<9} {T:5d} triangles {K:5d} vertices  {info}")
# One small triangle nobody sees, in the forged carbon: a loader only reads a material that something wears.
p, _, _ = primitive("sample", np.array([(0, 0, 0), (.001, 0, 0), (0, 0, .001)]), np.array([(0, 1.0, 0)] * 3), np.zeros((3, 2)), np.array([(0, 2, 1)]), WHICH["wing-forged"]); meshes.append({"name": "forged-sample", "primitives": [p]}); nodes[0]["children"].append(len(nodes)); nodes.append({"name": "forged-sample", "mesh": len(meshes) - 1})

blob, views = bytearray(), []
for data, (stride, target) in [*((bytes(runs[k]), v) for k, v in KINDS.items()), *((d, (None, None)) for d in pictures)]:
    while len(blob) % 4:
        blob.append(0)
    views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), **({"byteStride": stride} if stride else {}), **({"target": target} if target else {})}); blob.extend(data)
used = ["KHR_mesh_quantization", "KHR_texture_transform", "KHR_materials_clearcoat", "KHR_materials_emissive_strength"]
j = {"asset": {"version": "2.0", "generator": "tools/blender/build_wings.py"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes, "meshes": meshes, "materials": mats, "accessors": accs, "bufferViews": views, "images": images, "textures": textures,
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}], "extensionsUsed": used, "extensionsRequired": ["KHR_mesh_quantization"], "buffers": [{"byteLength": 0}]}
while len(blob) % 4:
    blob.append(0)
j["buffers"][0]["byteLength"] = len(blob); head = json.dumps(j, separators=(",", ":")).encode(); head += b" " * (-len(head) % 4); out = os.path.abspath(args.out); tmp = out + ".part"
with open(tmp, "wb") as fh:
    fh.write(b"glTF" + struct.pack("<II", 2, 12 + 8 + len(head) + 8 + len(blob)) + struct.pack("<I", len(head)) + b"JSON" + head + struct.pack("<I", len(blob)) + b"BIN\0" + bytes(blob))
os.replace(tmp, out); print(f"[wings] {out}: {total} triangles, {os.path.getsize(out) / 1024:.0f} KB, pictures {sum(views[i['bufferView']]['byteLength'] for i in images) / 1024:.0f} KB")
