#!/usr/bin/env python3
"""Draw every icon a person meets outside a page: the tab, the home screen, the app.

    python3 design/app_icons.py

Two marks, never crossed. The company is the `>_` prompt from its logo (`logo.svg`,
which is drawn by hand and only photographed here). The company's tab icon is not drawn here
at all: `favicon.svg` and `favicon.ico` are the owner's «AC», kept as he gave them. النوخذة is the anchor, taken from
design/icons.py, so the mark in the bar and the mark on the phone are one drawing.

An iPhone reads no SVG for its home screen: with one named there it kept a picture of the
page instead. So the phone sizes are PNG, and the iPhone's fill their square, since iOS
rounds the corners itself and paints anything see-through black.
"""
import json
import pathlib
import re

from marks import BLACK, ROOT, SITE, camera, ico, picture

APP = ROOT / "nokhatha_app"
# the anchor stays inside the middle 80% that Android is free to cut to any shape
SHARE, LINE = .84, 2.25
CORNER = .2266
SHORTCUTS = {"system": "blocks", "safi": "chart", "xbrl": "report", "delivery": "delivery"}
MAC = [(s, k) for s in (16, 32, 128, 256, 512) for k in (1, 2)]
ANDROID = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def anchor(corner=0.0, **kw):
    return picture("anchor", SHARE, LINE, corner=corner, **kw)


def tile():
    """The product's own mark, the file the site's tabs use."""
    head, rest = anchor(CORNER).split("\n", 1)
    return head + "\n  <title>النوخذة</title>\n  <!-- written by design/app_icons.py: the anchor of design/icons.py, amber on black -->\n" + rest


def main():
    company = (SITE / "logo.svg").read_text(encoding="utf-8")
    full = re.sub(r' rx="\d+"', "", company, count=1)            # the same mark, filling its square
    (SITE / "icon.svg").write_text(tile(), encoding="utf-8")
    n = 1
    with camera() as shoot:
        # ── the site ──
        shoot(full, SITE / "apple-touch-icon.png", 180, ground=BLACK)
        shoot(anchor(), SITE / "app-icons" / "nokhatha-180.png", 180, ground=BLACK)
        for px in (32, 192, 512):
            shoot(tile(), SITE / "app-icons" / f"nokhatha-{px}.png", px)
        shoot(anchor(), SITE / "app-icons" / "nokhatha-maskable-512.png", 512, ground=BLACK)
        for name, icon in SHORTCUTS.items():
            shoot(picture(icon, .56, 2, corner=.5), SITE / "app-icons" / f"shortcut-{name}.png", 192)
        tmp = SITE / "app-icons" / "_.png"
        n += 6 + len(SHORTCUTS)

        # ── Windows, macOS, iPhone, Android ──
        ico([(px, shoot(tile(), tmp, px, full=True)) for px in (256, 128, 64, 48, 32, 24, 16)], APP / "windows/runner/resources/app_icon.ico")
        tmp.unlink()
        # a Mac's icons stand in a frame of their own: 824 of 1024, or this one looks a size too big in the Dock
        inset = '<div style="padding:9.77%;box-sizing:border-box">' + tile() + "</div>"
        box, images = APP / "macos" / "AppIcon.appiconset", []
        for size, k in MAC:
            file = f"app_icon_{size}{'@2x' if k == 2 else ''}.png"
            shoot(inset, box / file, size * k)
            images.append({"size": f"{size}x{size}", "idiom": "mac", "filename": file, "scale": f"{k}x"})
        (box / "Contents.json").write_text(json.dumps({"images": images, "info": {"version": 1, "author": "design/app_icons.py"}}, indent=2) + "\n")
        n += 2 + len(MAC)
        box = APP / "ios/Runner/Assets.xcassets/AppIcon.appiconset"
        phone = {i["filename"]: round(float(i["size"].split("x")[0]) * int(i["scale"][0])) for i in json.loads((box / "Contents.json").read_text())["images"]}
        for file, px in phone.items():
            shoot(anchor(), box / file, px, ground=BLACK)
        n += len(phone)
        # Android 8 and later lays the mark on the colour and cuts both to the phone's own
        # shape; before that it shows the tile
        res = APP / "android/app/src/main/res"
        for density, k in ANDROID.items():
            shoot(tile(), res / f"mipmap-{density}" / "ic_launcher.png", int(48 * k))
            shoot(picture("anchor", SHARE * 72 / 108, LINE, ground=None), res / f"mipmap-{density}" / "ic_launcher_foreground.png", int(108 * k))
        for path, text in (("mipmap-anydpi-v26/ic_launcher.xml", """<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"""), ("values/ic_launcher_background.xml", f"""<resources>
    <color name="ic_launcher_background">{BLACK.upper()}</color>
</resources>
""")):
            (res / path).parent.mkdir(parents=True, exist_ok=True)
            (res / path).write_text('<?xml version="1.0" encoding="utf-8"?>\n' + text)
        n += 2 * len(ANDROID) + 2
    print(f"{n} files: the site's tab and home-screen icons, and the app's on Windows, macOS, iPhone and Android")


if __name__ == "__main__":
    main()
