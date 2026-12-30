import json, os, re, subprocess, sys, hashlib, glob
import numpy as np

ROOT = "/home/user/wain"
OUT = sys.argv[1]
os.chdir(ROOT)

def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0",
                        "-show_entries", "stream=codec_name,sample_rate,channels,bit_rate:format=duration",
                        "-of", "json", path], capture_output=True, text=True)
    j = json.loads(r.stdout or "{}")
    s = (j.get("streams") or [{}])[0]
    return {
        "codec": s.get("codec_name"), "rate": int(s.get("sample_rate") or 0),
        "ch": int(s.get("channels") or 0), "kbps": round(int(s.get("bit_rate") or 0) / 1000),
        "dur": float(j.get("format", {}).get("duration") or 0.0),
    }

def decode(path, rate, ch):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ar", str(rate),
                        "-f", "f32le", "-"], capture_output=True)
    a = np.frombuffer(r.stdout, dtype="<f4").astype(np.float64)
    n = len(a) // max(ch, 1)
    return a[: n * max(ch, 1)].reshape(n, max(ch, 1))

def loudness(path):
    r = subprocess.run(["ffmpeg", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True)
    txt = r.stderr.split("Summary:")[-1]
    I = re.search(r"I:\s+(-?[\d.]+) LUFS", txt)
    tp = re.search(r"Peak:\s+(-?[\d.]+) dBFS", txt)
    return (float(I.group(1)) if I else None, float(tp.group(1)) if tp else None)

def db(x):
    return 20 * np.log10(max(x, 1e-9))

def analyse(path):
    p = probe(path)
    rate = p["rate"] or 44100
    X = decode(path, rate, p["ch"] or 1)
    n = X.shape[0]
    if n == 0:
        return {**p, "error": "decodes to zero samples"}
    chan_peaks = np.max(np.abs(X), axis=0)
    worst = int(np.argmax(chan_peaks))
    x = X[:, worst]  # the hottest channel carries every per-channel figure below
    peak = float(chan_peaks[worst])
    rms = float(np.sqrt(np.mean(x * x)))
    clipped = int(np.sum(np.abs(X) >= 0.999))
    dc = float(np.mean(x))
    thr = 10 ** (-60 / 20)
    loud = np.where(np.abs(x) > thr)[0]
    lead_ms = (loud[0] / rate * 1000) if len(loud) else None
    trail_ms = ((n - 1 - loud[-1]) / rate * 1000) if len(loud) else None
    # click at the cut: first and last sample level against the body of the sound
    head = float(np.max(np.abs(x[: max(1, int(0.002 * rate))])))
    tail = float(np.max(np.abs(x[-max(1, int(0.002 * rate)):])))
    seam = abs(float(x[0]) - float(x[-1]))
    # loop seam: how different the first and last 20 ms are, against the body's own RMS
    w = max(1, int(0.02 * rate))
    seam_rms = float(np.sqrt(np.mean(x[:w] ** 2)))
    seam_rms_end = float(np.sqrt(np.mean(x[-w:] ** 2)))
    lufs, tpk = loudness(path)
    return {
        **p, "seconds": round(n / rate, 2), "peak_db": round(db(peak), 1), "chan_peaks_db": [round(db(c),1) for c in chan_peaks], "rms_db": round(db(rms), 1),
        "lufs": lufs, "true_peak_db": tpk, "clipped": clipped, "dc": round(dc, 5),
        "lead_ms": None if lead_ms is None else round(lead_ms, 1),
        "trail_ms": None if trail_ms is None else round(trail_ms, 1),
        "start_click": round(head, 4), "end_click": round(tail, 4), "edge_step": round(seam, 4),
        "seam_rms_start_db": round(db(seam_rms), 1), "seam_rms_end_db": round(db(seam_rms_end), 1),
        "md5": hashlib.md5(open(path, "rb").read()).hexdigest()[:10],
    }

files = {}
for f in sorted(glob.glob("public/audio/sfx/*.mp3")):
    files[f] = "shipped-sfx"
for f in sorted(glob.glob("sound-export/synth/*.wav")):
    files[f] = "synth-export"

result = {}
for f, kind in files.items():
    result[f] = {"kind": kind, **analyse(f)}

# the synth index: what the export claims against what is on disk
idx = json.load(open("sound-export/synth/index.json"))
listed = {e["file"] for e in idx["files"]}
on_disk = {os.path.basename(f) for f in glob.glob("sound-export/synth/*.wav")}
index_check = {
    "listed_but_missing": sorted(listed - on_disk),
    "on_disk_but_unlisted": sorted(on_disk - listed),
    "index_rate": idx.get("sampleRate"),
}
for e in idx["files"]:
    f = f"sound-export/synth/{e['file']}"
    if f in result and "peak_db" in result[f]:
        claimed_peak_db = round(db(e["peak"]), 1)
        result[f]["index_peak_db"] = claimed_peak_db
        result[f]["index_name"] = e.get("name")
        result[f]["index_kind"] = e.get("kind")
        result[f]["index_seconds"] = e.get("seconds")

json.dump({"files": result, "index": index_check}, open(OUT, "w"), indent=1)
print(f"scanned {len(result)} files -> {OUT}")
