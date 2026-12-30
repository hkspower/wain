import os, json, csv, subprocess, struct, glob
from PIL import Image
ROOT = "/home/user/wain"
os.chdir(ROOT)
SRC_DIRS = ["src", "tools", "scripts", "tests"]

def probe_audio(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
                        "stream=codec_name,sample_rate,channels:format=duration,bit_rate", "-of", "json", p],
                       capture_output=True, text=True)
    j = json.loads(r.stdout or "{}")
    s = (j.get("streams") or [{}])[0]; f = j.get("format", {})
    return {"duration_s": round(float(f.get("duration") or 0), 2), "codec": s.get("codec_name"),
            "sample_rate": s.get("sample_rate"), "channels": s.get("channels"),
            "kbps": round(int(f.get("bit_rate") or 0) / 1000)}

def probe_glb(p):
    b = open(p, "rb").read(20)
    if b[:4] != b"glTF":
        return {"valid_glb": False}
    ln = struct.unpack("<I", b[12:16])[0]
    j = json.loads(open(p, "rb").read()[20:20 + ln])
    return {"valid_glb": True, "meshes": len(j.get("meshes", [])), "materials": len(j.get("materials", [])),
            "images": len(j.get("images", [])), "nodes": len(j.get("nodes", []))}

def usage(name):
    hits = []
    for d in SRC_DIRS:
        if not os.path.isdir(d): continue
        r = subprocess.run(["grep", "-rl", "--exclude-dir=node_modules", "--", name, d], capture_output=True, text=True)
        hits += [h for h in r.stdout.splitlines() if h]
    return len(hits), hits[:3]

rows = []
for p in sorted(glob.glob("public/**/*", recursive=True)):
    if not os.path.isfile(p): continue
    ext = os.path.splitext(p)[1].lower()
    rec = {"path": p, "folder": p.split("/")[1] if p.count("/") >= 2 else "public",
           "type": ext.lstrip("."), "bytes": os.path.getsize(p)}
    try:
        if ext in (".png", ".jpg", ".jpeg", ".webp"):
            im = Image.open(p); rec.update({"width": im.width, "height": im.height, "mode": im.mode})
        elif ext in (".mp3", ".wav", ".ogg"):
            rec.update(probe_audio(p))
        elif ext in (".glb", ".gltf"):
            rec.update(probe_glb(p))
        elif ext == ".svg":
            rec["note"] = "vector"
    except Exception as e:
        rec["error"] = str(e)[:80]
    base = os.path.basename(p)
    n, sample = usage(base)
    rec["referenced_by"] = n
    rec["example_ref"] = sample[0] if sample else ""
    rows.append(rec)

json.dump(rows, open(f"{os.environ['S']}/assets/assets.json", "w"), indent=1)
cols = ["path", "folder", "type", "bytes", "width", "height", "mode", "duration_s", "codec", "sample_rate",
        "channels", "kbps", "valid_glb", "meshes", "materials", "images", "nodes", "referenced_by", "example_ref", "error", "note"]
with open(f"{os.environ['S']}/assets/assets.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
    w.writeheader()
    for r in rows: w.writerow(r)
print(len(rows), "assets")
unused = [r["path"] for r in rows if r["referenced_by"] == 0]
print("unreferenced by name:", len(unused))
