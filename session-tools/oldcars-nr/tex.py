"""The pictures inside exported cars: tex.py <id> ...: saves each as tex/<id>-<n>.png and lists it."""
import json, struct, sys, io
from PIL import Image
O = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/oldcars-nr"
for c in sys.argv[1:]:
    b = open(f"{O}/glb/{c}.glb", "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); base = 20 + n + 8
    who = {}
    for m in g["materials"]:
        t = m.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        if t: who.setdefault(g["textures"][t["index"]]["source"], []).append(m.get("name", "?"))
    for i, im in enumerate(g.get("images", [])):
        v = g["bufferViews"][im["bufferView"]]; o = base + v.get("byteOffset", 0); p = Image.open(io.BytesIO(b[o:o + v["byteLength"]])); p.save(f"{O}/tex/{c}-{i}.png"); print(c, i, p.size, p.mode, ",".join(sorted(set(who.get(i, ["?"])))))
