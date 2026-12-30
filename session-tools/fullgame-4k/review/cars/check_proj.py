import sys
from PIL import Image
from proj import Scene, VIEWS, ROOT
spot = sys.argv[1]; at = float(sys.argv[2]); views = sys.argv[3].split(",")
s = Scene(spot, at)
print("mid", s.mid, [(c["id"], c["nose_ds"] - s.mid, c["tail_ds"] - s.mid) for c in s.cars])
for v in views:
    cam, aim, lens = VIEWS[v]
    im = s.draw(cam, aim, lens)
    ref = Image.open(f"{ROOT}/prev6/{spot}/game-{v}.png").convert("RGB")
    both = Image.new("RGB", (960, 1080)); both.paste(ref, (0, 0)); both.paste(im, (0, 540))
    both.save(f"p-{spot}-{v}-check.png")
    Image.blend(ref, im, 0.5).save(f"p-{spot}-{v}-blend.png")
    print(v, "ok")
