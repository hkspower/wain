#!/usr/bin/env python3
"""Cut the covers of the company's own projects to the places they stand in.

    python3 design/work_covers.py       # needs Pillow

`design/work/` holds each project's own picture, as its site or its owner gave it. On the
company page three places are wide and three are narrow (the owner's request, 2026-12-23,
«improve images layout»), and what is in a picture says which it takes: a scene the wide
one, a logo on a plain ground the narrow one. Nothing is drawn here. A cover keeps its
project's own logo and colour, and loses what cannot be read at its size: the small print
under Sporta's logo, and the game's own buttons, which were cut in half at the edges.
"""
import pathlib

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
SITE = HERE.parent / "almuhallab" / "work"
WIDE, NARROW = (1200, 550), (1050, 729)      # twice the place on a wide screen, and three times a phone's


def ground(colour, size, picture, width):
    """A picture in the middle of a plain ground of its own colour."""
    o = Image.new("RGB", size, colour)
    p = picture.resize((width, round(picture.height * width / picture.width)), Image.LANCZOS)
    o.paste(p, ((size[0] - p.width) // 2, (size[1] - p.height) // 2), p if p.mode == "RGBA" else None)
    return o


def main():
    src = lambda name: Image.open(HERE / "work" / name)
    sporta, wain, racer = (src(n).convert("RGB") for n in ("sporta.png", "wain.jpg", "night-racers.jpg"))
    arena = Image.alpha_composite(Image.new("RGBA", src("q-arena.png").size, (0, 0, 0, 255)), src("q-arena.png")).convert("RGB")
    saud = src("saud.webp").convert("RGBA")
    covers = {
        "sporta": ground(sporta.getpixel((5, 5)), NARROW, sporta.crop((276, 149, 918, 353)), 660),
        "wain": ground((207, 18, 38), WIDE, wain, 1080),
        "night-racers": racer.crop((0, 129, 1092, 630)),
        "q-arena": ground((0, 0, 0), NARROW, arena, 640),
        # one logo for the game and the series, each on a ground of the logo's own colours
        "saud-the-fighter": ground(saud.getpixel((110, 170))[:3], NARROW, saud, 440),
        "saud-anime": ground((0, 0, 0), WIDE, saud, 470),
    }
    for name, im in covers.items():
        out = SITE / f"{name}.webp"
        im.save(out, quality=84, method=6)
        print(f"{name}: {im.width}x{im.height}, {out.stat().st_size // 1024 or 1} KB")


if __name__ == "__main__":
    main()
