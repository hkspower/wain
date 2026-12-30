"""What a car out of the game is made of: every material, how much of it there is, where, and how it is set. mats.py <glb> [...]"""
import json, struct, sys, os
from collections import defaultdict
allm = defaultdict(dict)
for f in sys.argv[1:]:
    b = open(f, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); a = g["accessors"]; use = defaultdict(lambda: [0, 0])
    for m in g["meshes"]:
        for p in m["primitives"]:
            t = a[p["indices"]]["count"] // 3 if "indices" in p else a[p["attributes"]["POSITION"]]["count"] // 3; k = use[p.get("material", -1)]; k[0] += t; k[1] += 1
    for i, m in enumerate(g["materials"]):
        pb = m.get("pbrMetallicRoughness", {}); e = m.get("extensions", {}); key = m.get("name", "?")
        c = pb.get("baseColorFactor", [1, 1, 1, 1]); s = f"{'/'.join(f'{v:.2f}' for v in c)} m{pb.get('metallicFactor', 1):.2f} r{pb.get('roughnessFactor', 1):.2f}" + (" tex" if "baseColorTexture" in pb else "") + (f" coat{e['KHR_materials_clearcoat'].get('clearcoatFactor', 0):.1f}/{e['KHR_materials_clearcoat'].get('clearcoatRoughnessFactor', 0):.2f}" if "KHR_materials_clearcoat" in e else "") + (f" glow{'/'.join(f'{v:.1f}' for v in m['emissiveFactor'])}x{e.get('KHR_materials_emissive_strength', {}).get('emissiveStrength', 1):.1f}" if m.get("emissiveFactor") else "") + (f" {m['alphaMode']}" if m.get("alphaMode") else "")
        allm[key][os.path.basename(f)[:-4]] = (use[i][0], use[i][1], s)
for k in sorted(allm, key=lambda k: -max(v[0] for v in allm[k].values())):
    v = allm[k]; first = next(iter(v.values())); print(f"{k:<26} {len(v)} cars  up to {max(x[0] for x in v.values()):>7} tris in {max(x[1] for x in v.values()):>3} meshes  {first[2]}")
