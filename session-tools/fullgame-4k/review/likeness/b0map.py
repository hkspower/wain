"""Where the true-black (luma <= 4) and anchor (4-10) pixels are: share of the frame by region, and a map."""
import sys
import numpy as np
from PIL import Image
out_dir = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/review/likeness"
for src in sys.argv[1:]:
    im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
    h, w, _ = im.shape
    luma = 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]
    b0 = luma <= 4; b1 = (luma > 4) & (luma <= 10)
    tag = src.split("/")[-2] + "-" + src.split("/")[-1].replace("game-", "").replace(".png", "")
    print(f"{tag}: B0 {100*b0.mean():.2f}%  B1 {100*b1.mean():.2f}%")
    # 4 x 3 grid
    for gy in range(3):
        row = []
        for gx in range(4):
            cell = b0[gy * h // 3:(gy + 1) * h // 3, gx * w // 4:(gx + 1) * w // 4]
            row.append(f"{100 * cell.sum() / (w * h):5.2f}")
        print("    B0 share of the frame by cell (4 cols x 3 rows):", " ".join(row))
    vis = (im * 0.35).astype(np.uint8)
    vis[b0] = (255, 0, 255); vis[b1] = (0, 160, 255)
    Image.fromarray(vis).save(f"{out_dir}/b0-{tag}.png")
