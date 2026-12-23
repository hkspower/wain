"""Pictures of the two marks, for everything drawn outside a page.

The company is the `>_` prompt from its logo and النوخذة is the anchor. Both shapes are in
`icons.py`, the same drawing the pages use, and both colours are read from the site's own
`:root`, so a picture here cannot say something the site does not.

    picture(name, share=…, line=…)     an icon alone on a square, as SVG
    with camera() as shoot:            one browser for as many pictures as are needed
        shoot(svg, file, px)
        shoot.pdf(svg, file, mm, mm, title, ground)
    ico([(16, png), …], file)          a Windows icon holding several sizes

Read by app_icons.py, instagram_covers.py and logo_pack.py.
"""
import contextlib
import pathlib
import re
import struct
import subprocess

from _browser import find_chrome
from icons import ICONS

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "almuhallab"


def token(name):
    page = (SITE / "index.html").read_text(encoding="utf-8")
    return re.search(rf"--{name}:\s*(#[0-9a-fA-F]{{6}})", page)[1].lower()


BLACK, AMBER, WHITE = token("black"), token("amber"), "#ffffff"
MIDDLE = {"anchor": (12, 11.8), "prompt": (12, 12)}        # where the eye finds the middle of a shape


def picture(name, share, line, ground=BLACK, ink=AMBER, corner=0.0, size=512):
    """One icon on a square of `size`: its 24 units take `share` of the side, its line is
    `line` of those units, and the square's corners are `corner` of the side."""
    x, y = MIDDLE.get(name, (12, 12))
    back = f'\n  <rect width="{size}" height="{size}"{f" rx={chr(34)}{size * corner:g}{chr(34)}" if corner else ""} fill="{ground}"/>' if ground else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}">{back}\n'
            f'  <g transform="translate({size / 2:g} {size / 2:g}) scale({size * share / 24:g}) translate(-{x:g} -{y:g})" fill="none" stroke="{ink}" color="{ink}"'
            f' stroke-width="{line:g}" stroke-linecap="round" stroke-linejoin="round">{ICONS[name]}</g>\n</svg>\n')


@contextlib.contextmanager
def camera():
    """shoot(svg, file, width, height=width, ground=None): what the browser draws is what is
    kept. A ground makes the picture opaque, which an iPhone's own icon has to be; `full`
    keeps 32 bits to a pixel, which a Windows icon asks for."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=find_chrome())
        page = browser.new_page()

        def shoot(svg, path, w, h=None, ground=None, full=False):
            h = h or w
            page.set_viewport_size({"width": w, "height": h})
            page.set_content(f'<body style="margin:0;background:{ground or "transparent"}"><div style="width:{w}px;height:{h}px">{svg}</div></body>')
            shot = page.screenshot(omit_background=ground is None)
            path.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(["convert", "png:-", *(["-alpha", "off"] if ground else []), "-strip", "-define", "png:compression-level=9", ("png32:" if full else "") + str(path)],
                           input=shot, check=True)
            return path.read_bytes()

        def pdf(svg, path, w, h, title, ground):
            """One page of w by h millimetres, still lines and not pixels. The browser draws whole
            pixels on a page that is not a whole number of them, and a white line of a sixth of a
            millimetre stood along two edges of a print: the page wears the ground itself, and is
            then cut half a point inside what was drawn, so a printer that rounds it up again
            still finds ground there."""
            page.set_content(f'<!doctype html><title>{title}</title><style>@page {{ margin: 0 }} html {{ background: {ground} }} body {{ margin: 0 }} svg {{ display: block; width: {w}mm; height: {h}mm }}</style>{svg}')
            page.pdf(path=str(path), width=f"{w}mm", height=f"{h}mm", print_background=True, page_ranges="1")
            raw = path.read_bytes()
            box = re.search(rb"/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]", raw)
            cut = (f"{min(float(v), round(float(v) / .75) * .75 - .5):.8f}"[:len(v)].encode() for v in box.groups())      # as many letters, so nothing after it moves
            path.write_bytes(raw.replace(box[0], b"/MediaBox [0 0 " + b" ".join(cut) + b"]"))
        shoot.pdf = pdf
        yield shoot
        browser.close()


def ico(cuts, path):
    """Windows picks the size that fits, instead of scaling one bitmap badly."""
    entries, blobs, offset = [], [], 6 + 16 * len(cuts)
    for size, blob in cuts:
        entries.append(struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(blob), offset))
        blobs.append(blob)
        offset += len(blob)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(struct.pack("<HHH", 0, 1, len(cuts)) + b"".join(entries) + b"".join(blobs))
