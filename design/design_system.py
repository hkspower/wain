#!/usr/bin/env python3
"""Build the Almuhallab design-system bundle from the site's own files.

Every card here is *extracted*, never redrawn: the tokens come out of
`index.html`'s `:root` blocks, the icons out of `icons.py`, the
component CSS out of its stylesheet, and the contrast figures are computed
with the same WCAG maths the test suite uses. So the bundle cannot drift from
the site — the failure mode of every hand-made style guide, which starts true
and quietly stops being true.

    python3 design/design_system.py            # build
    python3 design/design_system.py --check    # fail if the committed bundle is stale

Each card's first line is a `<!-- @dsCard group="…" -->` marker, which is what
Claude Design's pane reads to build its index — so this folder is ready to
upload the moment a design-system authorization exists, without being reshaped.
"""

import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "almuhallab"
OUT = ROOT / "design" / "design-system"
import shared_css
from icons import ICONS

HOME = (SITE / "index.html").read_text(encoding="utf-8")

# Only the stylesheets. Scanning the whole page swept a line of JAVASCRIPT into
# the CSS — `ev.target.closest(".btn.primary")` reads exactly like a rule to a
# regex — and one syntax error there silently discards every rule after it, so
# the black bar's buttons rendered with the wrong fills and nothing said so.
HOME_CSS = "\n".join(re.findall(r"<style>(.*?)</style>", HOME, re.S))


# ── extraction ──────────────────────────────────────────────────────────────
def root_block() -> str:
    """Every colour, size, room and speed: the site's one :root, as shared_css.py writes it."""
    return shared_css.SCALE.split(":root {", 1)[1].split("\n    }", 1)[0]


def token(name: str) -> str:
    m = re.search(rf"--{re.escape(name)}:\s*([^;]+);", root_block())
    if not m:
        sys.exit(f"token --{name} not found")
    return m.group(1).strip()


def font_faces() -> str:
    faces = re.findall(r"@font-face\s*\{[^}]*\}", HOME_CSS, re.S)
    if len(faces) != 2:
        sys.exit(f"expected 2 @font-face rules, Arabic and Latin, found {len(faces)}")
    # the bundle carries its own copy of the fonts, one directory up from
    # the cards, so a card opens correctly wherever the folder is put
    return "\n".join(f.replace("fonts/", "../fonts/") for f in faces)


def css_rules(*selectors: str) -> str:
    """Pull whole rules out of the page's stylesheet, verbatim.

    A rule is taken when the target appears anywhere in its selector LIST, not
    only at the start. The site writes its base button as `nav.site a, .btn {`,
    and an earlier version of this that only matched rules beginning with the
    selector silently picked up a transition-only rule instead — the card
    rendered its buttons as bare underlined links, which is how a style guide
    starts lying.
    """
    out, seen = [], set()
    for m in re.finditer(r"(?m)^\s*([^\n{}@/][^{}]*?)\{([^{}]*)\}", HOME_CSS):
        selector_list, body = m.group(1), m.group(2)
        for sel in selectors:
            pat = rf"(?:^|,)\s*[^,]*(?<![\w.-]){re.escape(sel)}(?![\w-])[^,]*"
            if re.search(pat, selector_list):
                rule = f"{selector_list.strip()} {{{body}}}"
                if rule not in seen:
                    seen.add(rule)
                    out.append(rule)
                break
    if not out:
        sys.exit(f"no CSS rule found for {selectors} — did the stylesheet move?")
    return "\n".join(out)


ADMIN = "\n".join(re.findall(r"<style>(.*?)</style>",
                             (SITE / "admin.html").read_text(encoding="utf-8"), re.S))


def admin_rule(selector: str) -> str:
    """Some variants only exist on the app screens — the danger button is
    defined in the admin console and nowhere on the company page."""
    m = re.search(rf"(?m)^\s*{re.escape(selector)}\s*\{{[^}}]*\}}", ADMIN)
    if not m:
        sys.exit(f"{selector} not found in admin.html")
    return m.group(0).strip()


# ── contrast, the same maths the suite uses ─────────────────────────────────
def _rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def _lin(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lum(h):
    r, g, b = _rgb(h)
    return 0.2126 * _lin(r) + 0.7152 * _lin(g) + 0.0722 * _lin(b)


def contrast(a, b):
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


# ── the page shell every card shares ────────────────────────────────────────
def card(group: str, title: str, note: str, body: str, extra_css: str = "") -> str:
    return f"""<!-- @dsCard group="{group}" -->
<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} — نظام تصميم المهلب كود</title>
<link rel="stylesheet" href="../tokens.css" />
<style>{extra_css}</style>
</head>
<body>
  <header class="ds-head">
    <h1>{title}</h1>
    <p>{note}</p>
  </header>
  <main class="ds-body">
{body}
  </main>
</body>
</html>
"""


def build() -> dict[str, str]:
    files: dict[str, str] = {}
    tint, strong = token("text"), token("black")
    text, muted, panel2 = token("text"), token("muted"), token("grey")
    border, danger, good = token("border"), token("danger"), token("good")

    # ── tokens.css: the site's own :root, fonts, and the shell ──────────────
    files["tokens.css"] = f"""/* Generated by design/design_system.py from almuhallab/index.html.
   Edit the site, then re-run — never edit this file. */
{font_faces()}

:root {{{root_block()}
}}

* {{ box-sizing: border-box; }}
body {{ margin: 0; background: var(--bg); color: var(--text);
  font-family: var(--sans); line-height: 1.7; }}
/* the site's own link reset — without it every button here is underlined,
   which would be the card inventing a difference the site does not have */
a {{ color: var(--text); text-decoration: none; }}
.ds-head {{ background: var(--black); color: #fff; padding: 24px 32px; }}
.ds-head h1 {{ margin: 0; font-size: 22px; line-height: 1.4; }}
.ds-head p {{ margin: 4px 0 0; font-size: 13px; color: rgba(255,255,255,.82); }}
.ds-body {{ padding: 32px; display: grid; gap: 24px; }}
.ds-row {{ display: flex; flex-wrap: wrap; gap: 16px; align-items: center; }}
.ds-note {{ color: var(--muted); font-size: 13px; margin: 0; }}
.ds-panel {{ background: var(--grey); border: 1px solid var(--border);
  border-radius: 12px; padding: 20px; }}
table {{ border-collapse: collapse; width: 100%; font-size: 13.5px; }}
th, td {{ padding: 12px 16px; text-align: start; border-bottom: 1px solid var(--border); }}
th {{ background: var(--grey); font-weight: 800; }}
/* A hex value or a token name is LTR text sitting in an RTL paragraph, and
   its leading `#` or `--` is bidi-neutral: it drifts to whichever side the
   paragraph pulls it. Rendered, `#ce1925` came out as `ce1925#` while
   `#7a4418` did not — the resolution depends on whether the first character
   after it is a letter or a digit. Isolate them and it stops being luck. */
code {{ font-family: var(--mono); font-size: 12.5px;
  direction: ltr; unicode-bidi: isolate; }}
"""

    # ── the company's logo and its small mark, and the product's ───────────
    tile, anchor = ((SITE / f).read_text(encoding="utf-8") for f in ("favicon.svg", "icon.svg"))

    def at(svg, *sizes):
        return "".join(f'<span style="width:{w}px;display:inline-block">{svg}</span>' for w in sizes)
    files["components/mark.html"] = card(
        "Brand", "الشعار والعلامة",
        "شعار صاحبه كما هو: شكله ولونه لا يتغيّران. هذه نسخته الحادّة، مأخوذة من صورته الأصلية، وخطوطها متساوية بعرض 128 و192 و256 بكسل. والعلامة الصغيرة هي <bdi dir=\"ltr\">&gt;_</bdi> من الشعار نفسه.",
        f"""    <div class="ds-panel" style="background:{strong}">
      <img src="../almuhallab-code.svg" alt="ALMUHALLAB CODE" width="256" />
    </div>
    <div class="ds-panel">
      <p class="ds-note">العلامة: 96 · 48 · 32 · 16 بكسل</p>
      <div class="ds-row" style="align-items:flex-end">{at(tile, 96, 48, 32, 16)}</div>
    </div>
    <p class="ds-note">الشعار على أرضيته السوداء دائماً: كلمة CODE فيه بيضاء.</p>""")

    files["components/mark-nokhatha.html"] = card(
        "Brand", "علامة النوخذة، المرساة",
        "النوخذة نظام بناه المهلب، وعلامتها ليست علامة الشركة. لا تُستبدل إحداهما بالأخرى.",
        f"""    <div class="ds-panel ds-row" style="align-items:flex-end">{at(anchor, 128, 64, 32, 16)}</div>
    <p class="ds-note">هذه علامة <b>المنتج</b>: أيقونة التبويب والشاشة الرئيسية والتطبيق،
      ومرساة شريط البوابة نفسها.</p>""")

    # ── the icons ──────────────────────────────────────────────────────────
    drawn = "".join(f'<figure style="margin:0;width:88px;text-align:center"><svg class="ic" viewBox="0 0 24 24" style="--s:28" aria-hidden="true">{ICONS[n]}</svg>'
                    f'<figcaption class="ds-note" dir="ltr">{n}</figcaption></figure>' for n in ICONS)
    files["components/icons.html"] = card(
        "Brand", "الأيقونات",
        "عائلة واحدة مرسومة بخط واحد: أطراف مستديرة، وسماكة 1.75 بكسل على الشاشة مهما كان الحجم.",
        f"""    <div class="ds-panel ds-row" style="align-items:start;gap:24px 8px">{drawn}</div>
    <p class="ds-note">الحجم يُعطى بـ <code>--s</code>، والأشكال في <code>design/icons.py</code>.</p>""",
        css_rules(".ic"))

    # ── colour, with the measured ratios ───────────────────────────────────
    swatches = [("--amber", token("amber"), "عنبر الشعار — تعبئة لا نص"),
                ("--black", strong, "أسود الشعار"),
                ("--text", text, "النص"),
                ("--muted", muted, "نص ثانوي"),
                ("--good", good, "ربح"),
                ("--danger", danger, "خسارة / خطر"),
                ("--border", border, "حدود"),
                ("--grey", panel2, "سطح غائر")]
    rows = "".join(
        f"<tr><td><code>{n}</code></td>"
        f'<td><span style="display:inline-block;width:44px;height:22px;'
        f'border-radius:6px;background:{v};border:1px solid var(--border)"></span></td>'
        f"<td><code>{v}</code></td><td>{d}</td>"
        f"<td><b>{contrast(v, '#ffffff'):.2f}:1</b></td></tr>"
        for n, v, d in swatches)
    files["components/colour.html"] = card(
        "Colors", "اللون",
        "كل قيمة مأخوذة من كتلة :root في الموقع، والتباين محسوب بمعادلة WCAG "
        "نفسها التي تستعملها مجموعة الاختبارات — لا مُقدَّر بالعين.",
        f"""    <table>
      <tr><th>الرمز</th><th></th><th>القيمة</th><th>الدور</th><th>التباين على الأبيض</th></tr>
      {rows}
    </table>
    <p class="ds-note"><b>لا بيج ولا كريم ولا بني.</b> الصفحة بيضاء، والأسطح الغائرة
      رمادية باردة، والأسود لشريط الترويسة ولبطاقة الطلب.</p>""")

    # ── spacing ────────────────────────────────────────────────────────────
    scale = [4, 6, 8, 12, 16, 20, 24, 32, 40, 56, 80]
    bars = "".join(
        f'<div style="display:flex;align-items:center;gap:12px">'
        f'<code style="width:44px">{v}</code>'
        f'<span style="height:14px;width:{v}px;background:{tint};border-radius:3px"></span>'
        f"</div>" for v in scale)
    files["components/spacing.html"] = card(
        "Spacing", "سلّم المسافات",
        "إحدى عشرة قيمة، وكل حشوة وهامش في الموقع واحدة منها. قبل هذا السلّم كانت "
        "الصفحات تحمل 27 قيمة مختلفة، سبعٌ منها خارج أي نظام.",
        f"""    <div class="ds-panel" style="display:grid;gap:8px">{bars}</div>
    <p class="ds-note">الصفوف التفاعلية (<code>.btn</code> · روابط التنقّل ·
      خلايا الجداول) عند <code>12px 16px</code> فتقيس ~44 بكسل — بالقصد، لا
      بالتقريب إلى السلّم.</p>""")

    # ── type ───────────────────────────────────────────────────────────────
    says = {"t-cap": "سطر تحت رقم، تاريخ", "t-small": "تسمية حقل، زر، ملاحظة", "t-body": "المتن، وما يُكتب في حقل",
            "t-lead": "جملة تقدّم القسم", "t-name": "اسم بطاقة", "t-head": "عنوان داخل شاشة"}
    steps = "".join(f'<p style="font-size:var(--{n});margin:0">{say} <code>--{n}: {token(n)}</code></p>' for n, say in says.items())
    files["components/type.html"] = card(
        "Type", "الخط: Alexandria",
        "ستة أحجام للنص، وعناوين تكبر مع الشاشة. الخط داخل الموقع، ولا يُربط بخط من خارجه: سياسة الأمان تمنعه.",
        f"""    <div class="ds-panel" style="display:grid;gap:12px">
      <p style="font-size:clamp(34px, 5vw, 54px);font-weight:800;margin:0;line-height:var(--lh-head)">نبني أنظمة، لا مجرّد مواقع.</p>
      {steps}
    </div>
    <div class="ds-panel">
      <p class="ds-note">تباعد السطور ثلاثة: 1.6 للصفحة، و<code>--lh-head: {token("lh-head")}</code> للعناوين
        والأزرار، و<code>--lh-text: {token("lh-text")}</code> للفقرات. العناوين لا تنزل عن 1.35: تحته تلمس الضمة
        السطر الذي فوقها.</p>
    </div>
    <p class="ds-note">الأوزان: 800 للعناوين والأرقام، و700 للأسماء والأزرار، و600 للتسميات، و400 للنص.</p>""")

    # ── components, using the page's own rules ─────────────────────────────
    files["components/buttons.html"] = card(
        "Components", "الأزرار",
        "مأخوذة من ورقة أنماط الموقع نفسها. كل زر يقيس 44 بكسل ارتفاعاً على الأقل.",
        """    <div class="ds-panel ds-row">
      <a class="btn primary" href="#">ابدأ مشروعك</a>
      <a class="btn" href="#">شاهد أعمالنا</a>
      <a class="btn ink" href="#">اطلب هذه الخدمة</a>
      <a class="btn outline" href="#">التفاصيل والأسئلة</a>
      <a class="btn danger" href="#">حذف</a>
    </div>
    <div class="ds-panel ds-row on-bar" style="background:var(--black)">
      <a class="btn primary" href="#">تواصل معنا</a>
      <a class="btn outline" href="#">خروج</a>
    </div>
    <p class="ds-note">العنبر المصمت يعني «اضغط هنا»، والحبر الأسود لنفس الطلب من
      داخل قائمة. على الشريط الأسود يُحدَّد الزر الثانوي بالأبيض، ولا أحمر هناك.</p>""",
        css_rules(".btn", ".btn.primary", ".btn.ink", ".btn.outline", ".btn:hover")
        # the danger variant lives in the admin console, not on the company
        # page — take it from where it is actually defined
        + "\n" + admin_rule(".btn.danger")
        # on the black bar the fill is dropped and the outline goes white
        + "\n.on-bar .btn.outline { --fill: transparent; --edge: #fff; color: #fff; }")

    chev = f'<svg class="ic chev" viewBox="0 0 24 24" aria-hidden="true">{ICONS["chev"]}</svg>'
    files["components/order.html"] = card(
        "Components", "بطاقة الطلب",
        "طرفية الشعار نفسها: ما يضغطه الزائر يُكتب في الجملة، وزر واحد يرسلها.",
        f"""    <div class="term" style="max-width:420px">
      <div class="say"><p><svg class="prompt" viewBox="0 0 24 24" aria-hidden="true">{ICONS["prompt"]}</svg>أريد <b>موقعاً</b> و<b>تطبيق جوال</b><i class="cur"></i></p></div>
      <div class="chips"><button class="chip" aria-pressed="true">موقع</button><button class="chip" aria-pressed="true">تطبيق جوال</button><button class="chip" aria-pressed="false">نظام خاص</button></div>
      <a class="btn primary send" href="#"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">{ICONS["whatsapp"]}</svg> أرسل عبر واتساب</a>
    </div>
    <p class="ds-note">العنبر المصمت زر واحد في الشاشة. المختار أبيض على الأسود، وغير المختار محدَّد.</p>""",
        css_rules(".card", ".term", ".say", ".say p", ".say b", ".prompt", ".cur", ".chips", ".chip", ".btn", ".btn.primary", ".send", ".ic").replace("html:not(.js) .chips", ".unused .chips"))

    files["components/drop.html"] = card(
        "Components", "ما ينفتح بضغطة",
        "الصفحة قصيرة، وما لا يُحتاج فوراً مطويّ تحت اسمه. كل صف ينفتح وحده ولا يغلق غيره.",
        f"""    <div class="card drops" style="max-width:640px">
      <details class="drop" open><summary><h3>كم السعر؟</h3>{chev}</summary>
        <div class="body"><p>يعتمد على حجم المشروع ومزاياه. أرسل لنا تفاصيله ونرجع لك بعرض واضح.</p></div></details>
      <details class="drop"><summary><h3>كم يستغرق المشروع؟</h3>{chev}</summary>
        <div class="body"><p>الموقع التعريفي من 2 إلى 4 أسابيع.</p></div></details>
    </div>
    <p class="ds-note">عنصر <code>details</code> من المتصفح نفسه: يعمل بلوحة المفاتيح ودون سكربت.</p>""",
        css_rules(".card", ".drops", ".drop", ".ic"))

    # ── the statement row: the rule the filing depends on ──────────────────
    files["components/statement.html"] = card(
        "Components", "صف المجموع",
        "المجموع المحسوب بيانٌ في القائمة، لا حقل إدخال آخر: التسمية في بداية "
        "القراءة، والمبلغ في نهايتها، وبينهما خط فاصل — والصف يملك عرضه كاملاً.",
        f"""    <div class="ds-panel" style="background:var(--bg)">
      <div style="display:flex;justify-content:space-between;padding:12px 0">
        <span>النقد وما في حكمه</span><span dir="ltr">12,000.000</span></div>
      <div style="display:flex;justify-content:space-between;padding:12px 0">
        <span>ذمم مدينة تجارية</span><span dir="ltr">3,000.000</span></div>
      <div style="display:flex;justify-content:space-between;padding:12px 0;
                  border-top:1px solid {border};font-weight:800">
        <span>إجمالي الأصول المتداولة</span><span dir="ltr">15,000.000</span></div>
      <div style="display:flex;justify-content:space-between;padding:12px 0;
                  border-top:2px solid {tint};font-weight:800">
        <span>إجمالي الأصول</span><span dir="ltr">16,348.500</span></div>
    </div>
    <p class="ds-note"><b>نظام أرقام واحد</b> في كل الصفحات: أرقام لاتينية بفاصل
      آلاف. وملف XBRL نفسه يبقى بلا فواصل — الفاصلة تُفسد ملفاً يقرؤه حاسوب.</p>""")

    # ── the index ──────────────────────────────────────────────────────────
    cards = [(p, re.search(r'group="([^"]+)"', c).group(1),
              re.search(r"<title>([^—]+)", c).group(1).strip())
             for p, c in files.items() if p.startswith("components/")]
    links = "".join(
        f'<li><a href="{p}">{t}</a> <span class="ds-note">— {g}</span></li>'
        for p, g, t in cards)
    files["index.html"] = f"""<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>نظام تصميم المهلب كود</title>
<link rel="stylesheet" href="tokens.css" />
</head>
<body>
  <header class="ds-head">
    <h1>نظام تصميم المهلب كود</h1>
    <p>مولَّد من ملفات الموقع نفسها — <code>design/design_system.py</code></p>
  </header>
  <main class="ds-body">
    <ul style="line-height:2.2">{links}</ul>
    <p class="ds-note">لا تُحرَّر هذه الملفات يدوياً: عدّل الموقع ثم أعد تشغيل
      المولِّد. كل بطاقة تحمل في سطرها الأول علامة <code>@dsCard</code>، فهي
      جاهزة للرفع إلى Claude Design متى توفّر التفويض.</p>
  </main>
</body>
</html>
"""
    return files


def main() -> None:
    check = "--check" in sys.argv
    files = build()
    stale = []
    for rel, content in files.items():
        path = OUT / rel
        if check:
            if not path.exists() or path.read_text(encoding="utf-8") != content:
                stale.append(rel)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")

    fonts = OUT / "fonts"
    if not check:
        fonts.mkdir(parents=True, exist_ok=True)
        for f in sorted((SITE / "fonts").glob("*.woff2")):
            shutil.copy2(f, fonts / f.name)
        shutil.copy2(SITE / "fonts" / "LICENSE-Alexandria.txt", fonts / "LICENSE-Alexandria.txt")
        shutil.copy2(SITE / "almuhallab-code.svg", OUT / "almuhallab-code.svg")
    else:
        # and nothing it did not write: a typeface the site had given up stayed here, whole
        ours = set(files) | {"almuhallab-code.svg", "fonts/LICENSE-Alexandria.txt"} | {f"fonts/{f.name}" for f in (SITE / "fonts").glob("*.woff2")}
        here = {f.relative_to(OUT).as_posix() for f in OUT.rglob("*") if f.is_file()}
        stale += sorted(f"{f} (not ours)" for f in here - ours) + sorted(f"{f} (missing)" for f in ours - here - set(files))

    if check:
        if stale:
            sys.exit("design-system bundle is stale: " + ", ".join(stale))
        print("the design-system bundle is current")
    else:
        print(f"{OUT.relative_to(ROOT)} — {len(files)} files + 2 font files")


if __name__ == "__main__":
    main()
