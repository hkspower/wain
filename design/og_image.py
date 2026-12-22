#!/usr/bin/env python3
"""Make the social share card — almuhallab/og.png, 1200x630 — from the banner.

Every link to the site that lands in WhatsApp, Instagram, LinkedIn or a search
result's rich preview shows this image. Without it a share is a naked URL, and
واتساب is the company's main channel — so this is not decoration.

It is a centre crop of almuhallab/banner.png, the image the owner supplied,
scaled to fill 1200x630. The banner is used as it was supplied: this script
never recolours or redraws it. Re-run after replacing banner.png.
"""
import pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "almuhallab"
BANNER = SITE / "banner.png"
OUT = SITE / "og.png"


def main() -> None:
    if not BANNER.exists():
        sys.exit("almuhallab/banner.png is missing")
    # 256 colours keep the card under the 300 KB preview budget the suite pins;
    # visually it has no banding at this size. The hero keeps the untouched file.
    subprocess.run(["convert", str(BANNER), "-gravity", "center",
                    "-resize", "1200x630^", "-extent", "1200x630", "-strip",
                    "-colors", "256", "-define", "png:compression-level=9",
                    str(OUT)], check=True)
    print("wrote", OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
