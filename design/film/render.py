#!/usr/bin/env python3
"""Render the النوخذة film page to an MP4.

    python3 design/film/render.py              # 1920×1080, 30fps
    python3 design/film/render.py --fps 25 --scale .5 --out /tmp/draft.mp4
    python3 design/film/render.py --stills     # one PNG per scene, to look at

Seeks rather than records. Every animation on the page runs once on one
timeline; this sets `currentTime` on all of them, screenshots, and steps on.
So a frame takes exactly as long as it takes — a slow screenshot cannot drop
a frame, a fast machine cannot double one, and the same second is the same
pixels every run. Recording a page in real time gives you none of that.

Frames go straight into ffmpeg over a pipe: 106 seconds at 30fps is 3,180
frames, and writing them out first would be gigabytes of PNGs to read back.
Because any frame can be asked for by its time, the film is cut into one part
per processor, drawn side by side, and joined without encoding it again.

The picture comes out silent: assemble_voice.py lays the recorded lines on one
track and mux.py puts it on. The caption band carries every line, so the film
says what it means with the sound off.
"""

import argparse
import io
import json
import os
import pathlib
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from _browser import find_chrome

SEEK = """(t) => {
  // Seek every animation on the page to the same instant. Not just the ones
  // that have started: an animation whose delay has not elapsed still exists,
  // and skipping it leaves the element at its default rather than at its
  // fill-mode 'both' start state.
  const anims = document.getAnimations();
  for (const a of anims) {
    try { a.pause(); a.currentTime = t; } catch (e) {}
  }
  return anims.length;
}"""


FITS = """() => {
  // A scene that overflows is clipped by the caption band and by the frame,
  // and nothing in a screenshot says so — the card just ends. So measure:
  // the union of a scene's children against the box it is allowed to use.
  const cap = document.querySelector('.cap').getBoundingClientRect().height;
  const out = [];
  for (const sc of document.querySelectorAll('.sc')) {
    const cs = getComputedStyle(sc);
    const padT = parseFloat(cs.paddingTop), padB = parseFloat(cs.paddingBottom);
    const safe = 1080 - padT - Math.max(padB, cap);
    let top = Infinity, bot = -Infinity;
    for (const el of sc.children) {
      const r = el.getBoundingClientRect();
      if (!r.height) continue;
      top = Math.min(top, r.top); bot = Math.max(bot, r.bottom);
    }
    if (!isFinite(top)) continue;
    const h = Math.round(bot - top);
    if (h > safe) out.push({scene: sc.dataset.scene, h,
                            safe: Math.round(safe), over: Math.round(h - safe)});
  }
  return out;
}"""


def launch(p):
    br = p.chromium.launch(
        executable_path=find_chrome(),
        args=["--force-color-profile=srgb", "--font-render-hinting=none",
              "--disable-lcd-text"])
    page = br.new_page(viewport={"width": 1920, "height": 1080},
                       device_scale_factor=1)
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto((HERE / "film.html").as_uri())
    page.wait_for_timeout(600)
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(400)
    return br, page, errs


def part(job):
    """Frames first..last-1 of the film, encoded to their own file."""
    first, last, fps, w, h, out = job
    import imageio_ffmpeg
    from PIL import Image
    from playwright.sync_api import sync_playwright
    cmd = [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{w}x{h}", "-r", str(fps), "-i", "-", "-an",
           "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-threads", "1",
           "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-pix_fmt", "yuv420p",
           "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", out]
    with sync_playwright() as p, open(out + ".log", "w+b") as log:
        br, page, errs = launch(p)
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE,
                                stdout=subprocess.DEVNULL, stderr=log)
        for i in range(first, last):
            page.evaluate(SEEK, i * 1000.0 / fps)
            img = Image.open(io.BytesIO(page.screenshot(type="png"))).convert("RGB")
            if img.size != (w, h):
                img = img.resize((w, h), Image.LANCZOS)
            proc.stdin.write(img.tobytes())
        proc.stdin.close()
        if proc.wait():
            log.seek(0)
            raise SystemExit("ffmpeg failed\n" + log.read()[-2000:].decode(errors="replace"))
        br.close()
    print(f"    {first/fps:5.1f}s to {last/fps:5.1f}s", flush=True)
    return errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--out", default=str(HERE / "nokhatha-film.mp4"))
    ap.add_argument("--stills", action="store_true",
                    help="one PNG per scene instead of a video — for looking at")
    ap.add_argument("--jobs", type=int, default=os.cpu_count() or 1,
                    help="parts drawn side by side")
    a = ap.parse_args()

    import imageio_ffmpeg
    from playwright.sync_api import sync_playwright

    film = HERE / "film.html"
    if not film.exists():
        raise SystemExit("run build_film.py first")
    meta = json.loads((HERE / "narration.json").read_text())
    total = meta["total"]
    w, h = int(1920 * a.scale), int(1080 * a.scale)
    if w % 2 or h % 2:                       # H.264 wants even dimensions
        w, h = w - w % 2, h - h % 2

    with sync_playwright() as p:
        br, page, errs = launch(p)
        count = page.evaluate(SEEK, 0)
        print(f"  {count} animations on one timeline, {total}s")
        if count == 0:
            raise SystemExit("no animations found — the page is not the film")

        if a.stills:
            out = HERE / "stills"
            out.mkdir(exist_ok=True)
            for old in out.glob("*.png"):   # a scene that moved would leave its old frame behind
                old.unlink()
            # the middle of each scene, where it is fully drawn
            marks = {}
            for ln in meta["lines"]:
                marks.setdefault(ln["scene"], []).append(ln)
            for i, (scene, lines) in enumerate(marks.items()):
                # the middle of a caption line, never the gap between two —
                # that gap is a crossfade, and a still shot there shows a
                # half-faded band and reads as a bug in the film
                ln = lines[len(lines) // 2]
                t = (ln["start"] + ln["end"]) / 2
                page.evaluate(SEEK, t * 1000)
                page.screenshot(path=str(out / f"{i:02d}-{scene}.png"))
                print(f"    {i:02d}-{scene}.png  at {t:.1f}s")
            over = page.evaluate(FITS)
            print()
            for o in over:
                print(f"    OVERFLOW  {o['scene']}: content {o['h']}px in "
                      f"{o['safe']}px of safe area ({o['over']}px past)")
            if not over:
                print("    every scene fits inside the safe area")
            br.close()
            if errs:
                print("  page errors:", errs)
            return 1 if over else 0

        br.close()

    n = int(round(total * a.fps))
    cuts = [n * k // a.jobs for k in range(a.jobs + 1)]
    with tempfile.TemporaryDirectory() as tmp:
        jobs = [(x, y, a.fps, w, h, f"{tmp}/{k}.mp4")
                for k, (x, y) in enumerate(zip(cuts, cuts[1:]))]
        with ProcessPoolExecutor(a.jobs) as pool:
            for e in pool.map(part, jobs):
                errs += e
        joined = pathlib.Path(tmp, "parts.txt")
        joined.write_text("".join(f"file '{j[-1]}'\n" for j in jobs))
        done = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "concat", "-safe", "0",
                               "-i", str(joined), "-c", "copy", "-movflags", "+faststart", a.out],
                              capture_output=True, text=True)
        if done.returncode:
            raise SystemExit("joining failed\n" + done.stderr[-2000:])
    if errs:
        print("  page errors:", errs)
    size = pathlib.Path(a.out).stat().st_size
    print(f"\n  {a.out}")
    print(f"  {w}×{h} · {a.fps}fps · {total}s · {size/1e6:.1f} MB · no audio")
    print("  narration: design/film/narration-ar.txt + narration.srt")
    return 0


if __name__ == "__main__":
    sys.exit(main())
