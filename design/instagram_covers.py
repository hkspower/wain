#!/usr/bin/env python3
"""Draw the Instagram set: the account's picture and twelve highlight covers.

    python3 design/instagram_covers.py

Instagram crops both to a circle and prints the title itself, a cover at about 64px and the
account's picture at about 110. So each is one shape and no words, amber on black like the
bar on the site, and the black fills the whole square: a disc drawn here would have to line
up with Instagram's own, and any miss shows as a pale rim.

The shapes are the site's (design/icons.py) and the account's picture is the `>_` from the
company's logo. The logo itself is wide: at 110px its name would be 7px tall.

Writes design/instagram/<name>.png (1080×1080, what is uploaded), the same as .svg, and
contact-sheet.png, which shows all of them at the sizes Instagram really uses. The pictures
also go into almuhallab/brand/, where the channels' screen offers them for download.
"""
import base64
import shutil
import sys

from marks import ROOT, SITE, camera, picture

OUT = ROOT / "design" / "instagram"
SIZE = 1080
# a square's corners are 29% further out than the circle's edge, so both stay well inside it
COVER, ACCOUNT = .56, .62

# the file, the shape, and the title to type in Instagram
COVERS = [
    ("about", "prompt", "من نحن"),
    ("services", "blocks", "خدماتنا"),
    ("web", "globe", "المواقع"),
    ("apps", "phone", "التطبيقات"),
    ("software", "code", "برمجيات مخصّصة"),
    ("ai", "bot", "الذكاء الاصطناعي"),
    ("automation", "flow", "الأتمتة"),
    ("design", "pen", "التصميم"),
    ("cloud", "cloud", "السحابة"),
    ("nokhatha", "anchor", "النوخذة"),
    ("xbrl", "report", "الميزانية السنوية"),
    ("contact", "whatsapp", "تواصل"),
]

README = f"""# صور انستغرام — المهلب كود

صورة الحساب واثنا عشر غلافاً للأبرز (Highlights) على حساب **@almuhallab.code**: كهرماني
على أسود، بأيقونات الموقع نفسها. ما تراه في الحساب هو ما تراه في الصفحة.

| الملف | العنوان الذي تكتبه في انستغرام |
|---|---|
| `profile-dp.png` | صورة الحساب نفسها |
{chr(10).join(f"| `{n}.png` | {t} |" for n, _, t in COVERS)}

`contact-sheet.png` يعرضها كلها بحجمها الحقيقي في التطبيق. ملفات `.svg` للمقاسات الأخرى.

## كيف ترفعها

1. **صورة الحساب**: الملف الشخصي، ثم **تعديل**، ثم **تغيير الصورة**، واختر `profile-dp.png`.
2. **الأغلفة**: افتح الأبرز، ثم **تعديل**، ثم **تعديل الغلاف**، واختر الملف، واكتب عنوانه من الجدول.

المقاس **{SIZE}×{SIZE}**، والأسود يملأ المربع كله، فلا تظهر حافة فاتحة مهما اختلف القص بين الأجهزة.
لا كتابة داخل الدائرة: الغلاف يُقرأ بعرض 64 بكسل، وانستغرام يطبع العنوان تحته.

## إعادة الرسم

```bash
python3 design/instagram_covers.py
```

الأشكال من `design/icons.py`، والعناوين والملفات من `COVERS` في السكربت.
"""


def data(file):
    return "data:image/png;base64," + base64.b64encode(file.read_bytes()).decode()


def sheet(covers):
    faces = "".join(f"@font-face {{ font-family: {name}; font-weight: 400 800; src: url(data:font/woff2;base64,{base64.b64encode((SITE / 'fonts' / file).read_bytes()).decode()}); }}"
                    for name, file in (("Arabic", "alexandria-arabic.woff2"), ("Latin", "alexandria-latin.woff2")))
    me = data(OUT / "profile-dp.png")
    account = "".join(f'<figure style="width:{px + 24}px"><img src="{me}" style="width:{px}px"><figcaption>{px}px<br>{where}</figcaption></figure>'
                      for px, where in ((150, "الويب"), (110, "الجوال"), (44, "منشور"), (32, "تعليق")))
    rest = "".join(f'<figure><img src="{data(OUT / f"{n}.png")}"><figcaption>{t}</figcaption></figure>' for n, _, t in covers)
    return f"""<style>{faces}
  main {{ direction: rtl; box-sizing: border-box; width: 760px; padding: 32px; background: #fff; color: #111317; font: 500 13px/1.5 Latin, Arabic, sans-serif; }}
  div {{ display: flex; flex-wrap: wrap; align-items: end; gap: 24px 20px; }} div + div {{ margin-top: 40px; }}
  figure {{ margin: 0; width: 96px; text-align: center; }}
  img {{ width: 64px; border-radius: 50%; display: block; margin: 0 auto 8px; }}</style>
  <main><div>{account}</div><div>{rest}</div></main>"""


def main():
    pictures = [("profile-dp", "prompt", ACCOUNT, 2.6)] + [(n, s, COVER, 1.8) for n, s, _ in COVERS]
    with camera() as shoot:
        for name, shape, share, line in pictures:
            svg = picture(shape, share, line, size=SIZE)
            OUT.mkdir(parents=True, exist_ok=True)
            (OUT / f"{name}.svg").write_text(svg, encoding="utf-8")
            shoot(svg, OUT / f"{name}.png", SIZE, ground="#000000")
            (SITE / "brand").mkdir(exist_ok=True)
            shutil.copyfile(OUT / f"{name}.png", SITE / "brand" / f"{name}.png")
        shoot(sheet(COVERS), OUT / "contact-sheet.png", 760, 520, ground="#ffffff")
    (OUT / "README.md").write_text(README, encoding="utf-8")
    print(f"the account's picture and {len(COVERS)} covers, {SIZE}×{SIZE}, in {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
