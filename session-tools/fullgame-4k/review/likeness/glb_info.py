import json, struct, sys
path = sys.argv[1]
with open(path, "rb") as fh:
    magic, ver, length = struct.unpack("<III", fh.read(12))
    clen, ctype = struct.unpack("<II", fh.read(8))
    js = json.loads(fh.read(clen))
print("images", len(js.get("images", [])), "textures", len(js.get("textures", [])), "materials", len(js.get("materials", [])), "meshes", len(js.get("meshes", [])))
tex = js.get("textures", [])
imgs = js.get("images", [])
bv = js["bufferViews"]
# which materials use which image
use = {}
for m in js["materials"]:
    def t(info, kind):
        if info is None: return
        src = tex[info["index"]].get("source")
        use.setdefault(src, []).append(f"{m['name']}:{kind}")
    pbr = m.get("pbrMetallicRoughness", {})
    t(pbr.get("baseColorTexture"), "color"); t(pbr.get("metallicRoughnessTexture"), "mr")
    t(m.get("normalTexture"), "normal"); t(m.get("emissiveTexture"), "emissive"); t(m.get("occlusionTexture"), "occl")
for i, im in enumerate(imgs):
    v = bv[im["bufferView"]]
    print(f"  image {i:2d} {im.get('mimeType')} {v['byteLength']:8d} bytes  used by {', '.join(use.get(i, []))[:230]}")
