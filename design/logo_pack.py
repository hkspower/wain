#!/usr/bin/env python3
"""Build the logo pack: what a printer, a supplier or a partner asks for, in one folder.

    python3 design/logo_pack.py

The logo is here twice. As the owner's own picture, `almuhallab/banner.png`: a copy byte for
byte, a crop, and two smaller sizes. And as lines taken from that picture
(design/logo_trace.py), an SVG and a PDF that print at any size, because a printer's first
question is for one. The small mark is the `>_` from the logo as the site draws it
(design/icons.py).
"""
import re
import shutil
import subprocess

from marks import AMBER, BLACK, ROOT, SITE, WHITE, camera, ico, picture

OUT = ROOT / "design" / "logo-pack"
BANNER = SITE / "banner.png"
WIDTH, CROP = 1672, "1672x578+0+186"            # the drawing with the same margin on all four sides
SHARE, LINE = .8, 2.8


def rgb(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]


def cmyk(h):
    """Computed from the screen colour, not colour-managed: a printer proofs it."""
    r, g, b = (v / 255 for v in rgb(h))
    k = 1 - max(r, g, b)
    return " · ".join(str(round((1 - v - k) / (1 - k) * 100)) if k < 1 else "0" for v in (r, g, b)) + f" · {round(k * 100)}"


README = f"""# حزمة شعار المهلب كود — Almuhallab Code logo pack

كل ملف هنا مولَّد من ملفات الموقع نفسها (`design/logo_pack.py`)، فلا تحرّر شيئاً منها يدوياً.

## أي ملف أستعمل؟

| الحالة | الملف |
|---|---|
| مطبعة، لافتة، لوحة، تطريز: أي حجم | `logo/almuhallab-logo.pdf` أو `.svg` |
| عرض تقديمي، فاتورة، ترويسة | `logo/almuhallab-logo.png` |
| المكان ضيّق في الارتفاع | `logo/almuhallab-logo-wide.png` |
| بريد إلكتروني، موقع شريك | `logo/almuhallab-logo-800.png` أو `-400.png` |
| علامة صغيرة: أيقونة، ختم، زاوية صفحة | `mark/mark-tile.svg` |
| العلامة بلون واحد على ورق أبيض، أو حفر، أو تطريز | `mark/mark-black.svg` |
| العلامة على أرضية سوداء | `mark/mark-amber.svg` |
| العلامة على صورة داكنة | `mark/mark-white.svg` |
| من يطلب PNG جاهزاً للعلامة | `png/` |
| أيقونة ويندوز | `ico/almuhallab.ico` |

## الصورة والملف المتجهي

`almuhallab-logo.png` هو الصورة الأصلية كما سلّمها صاحبها، {WIDTH} بكسل عرضاً. تُطبع نظيفة حتى
**{WIDTH / 300 * 2.54:.0f} سم** عرضاً بدقة 300 نقطة، وبعدها تنطمس خطوطها.

`almuhallab-logo.pdf` و`.svg` هما الشعار نفسه مرسوماً بخطوط (متجهي)، مأخوذاً من تلك الصورة
حرفاً بحرف، فيُطبع حاداً بأي حجم. علامة `>_` وحدها متجهية أيضاً في `mark/`.

## الألوان

| | الشاشة | RGB | CMYK تقريبي |
|---|---|---|---|
| الكهرماني | `{AMBER.upper()}` | {" · ".join(map(str, rgb(AMBER)))} | {cmyk(AMBER)} |
| الأسود | `{BLACK}` | 0 · 0 · 0 | {cmyk(BLACK)} |
| الأبيض | `#FFFFFF` | 255 · 255 · 255 | 0 · 0 · 0 · 0 |

قيم CMYK محسوبة من لون الشاشة مباشرة، فاطلب تجربة لونية (proof) قبل أي كمية. وللمساحات
السوداء الكبيرة اسأل المطبعة عن أسود غني على ورقها.

## المساحة والحجم

- **المساحة الحرة**: ربع ارتفاع الشعار من كل جهة، بلا نص ولا حد ولا صورة.
- **أصغر عرض للشعار**: 128 بكسل على الشاشة، و40 مم مطبوعاً. تحته استعمل العلامة.
- **على الشاشة** اجعل عرضه 128 أو 192 أو 256 بكسل: عندها تقع خطوطه على حدود البكسل وتخرج متساوية.
- **أصغر حجم للعلامة**: 16 بكسل.

## ما لا يجوز

- الشعار يأتي على أرضيته السوداء دائماً: لا تقصّها ولا تضعه على أبيض، فكلمة CODE بيضاء.
- لا تغيّر ألوانه، ولا تمدّه أو تضغطه، ولا تُدره، ولا تعِد كتابة الاسم بخط آخر.
- لا كهرماني على أبيض: لا يُقرأ. على الأبيض العلامة سوداء.
- المرساة شعار **النوخذة**، وهو المنتج لا الشركة. لا تستبدل أحدهما بالآخر.
"""


def main():
    if OUT.exists():
        shutil.rmtree(OUT)                       # all of it is written below: nothing in here is kept by hand
    for sub in ("logo", "mark", "png", "ico"):
        (OUT / sub).mkdir(parents=True)
    logo = OUT / "logo" / "almuhallab-logo.png"
    shutil.copyfile(BANNER, logo)
    wide = OUT / "logo" / "almuhallab-logo-wide.png"
    subprocess.run(["convert", str(BANNER), "-crop", CROP, "+repage", "-strip", str(wide)], check=True)
    for w in (800, 400):
        subprocess.run(["convert", str(wide), "-resize", f"{w}x", "-strip", "-define", "png:compression-level=9", str(OUT / "logo" / f"almuhallab-logo-{w}.png")], check=True)

    # the same logo as lines, on its own black with a quarter of its height around it
    w, h, m = 1280, 360, 90
    lines = re.search(r"<svg[^>]*>(.*)</svg>", (SITE / "almuhallab-code.svg").read_text(encoding="utf-8"), re.S)[1]
    drawn = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-m} {-m} {w + 2 * m} {h + 2 * m}"><rect x="{-m}" y="{-m}" width="{w + 2 * m}" height="{h + 2 * m}" fill="{BLACK}"/>'
             f'{lines}</svg>\n')
    (OUT / "logo" / "almuhallab-logo.svg").write_text(drawn, encoding="utf-8")

    tile = (SITE / "favicon.svg").read_text(encoding="utf-8")
    (OUT / "mark" / "mark-tile.svg").write_text(tile, encoding="utf-8")
    inks = {"amber": AMBER, "black": BLACK, "white": WHITE}
    marks = {n: picture("prompt", SHARE, LINE, ground=None, ink=c) for n, c in inks.items()}
    for n, svg in marks.items():
        (OUT / "mark" / f"mark-{n}.svg").write_text(svg, encoding="utf-8")
    with camera() as shoot:
        for px in (64, 128, 256, 512, 1024):
            for name, svg, ground in (("on-black", marks["amber"], BLACK), ("on-white", marks["black"], WHITE),
                                      ("amber", marks["amber"], None), ("black", marks["black"], None), ("white", marks["white"], None)):
                shoot(svg, OUT / "png" / f"mark-{px}-{name}.png", px, ground=ground)
        shoot.pdf(drawn, OUT / "logo" / "almuhallab-logo.pdf", (w + 2 * m) / 4, (h + 2 * m) / 4, "Almuhallab Code", BLACK)          # millimetres: 365 by 135
        tmp = OUT / "ico" / "_.png"
        ico([(px, shoot(tile, tmp, px, full=True)) for px in (16, 24, 32, 48, 64, 128, 256)], OUT / "ico" / "almuhallab.ico")
        tmp.unlink()
    (OUT / "README.md").write_text(README, encoding="utf-8")
    assert re.search(r"\d+ سم", README)
    print(f"{sum(1 for f in OUT.rglob('*') if f.is_file())} files in {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:                        # it has no options; a flag it does not know must not rebuild the folder
        sys.exit(f"logo_pack.py takes no arguments (got {sys.argv[1]}). It rebuilds design/logo-pack/ every time it runs.")
    main()
