#!/usr/bin/env python3
"""Write the four service pages from their words and the company page's own CSS.

    python3 design/service_pages.py           # write them
    python3 design/service_pages.py --check   # exit 1 if any has drifted

They were hand-made pages with a stylesheet of their own (`site-v200.css`), and
when the identity changed they went on wearing the old one, brown bar and all.
Now the words live in `design/service_pages.json` — the owner's copy, Arabic and
English, carried over as it was — and the look is not written here at all: every
rule comes out of `index.html`, and only the rules this markup can use. What is
the pages' own is the short block in OWN.
"""
import html
import json
import pathlib
import re
import sys
from urllib.parse import quote

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "almuhallab"
BASE = "https://www.almuhallab-code.com"
WORDS = json.loads((ROOT / "design" / "service_pages.json").read_text(encoding="utf-8"))
HOME = (SITE / "index.html").read_text(encoding="utf-8")
ICON = {"web": "globe", "mobile": "phone", "ai": "ai", "design": "pen"}
TYPE = {"web": "svc-web", "mobile": "svc-mobile", "ai": "svc-ai", "design": "svc-design"}

OWN = """
    /* two languages in one page; the button in the bar swaps them */
    html[data-lang="ar"] .en-only, html[data-lang="en"] .ar-only { display: none; }
    .bar-actions .lang { --edge: var(--on-bar-bd); --ring: var(--sand-vivid); color: var(--on-bar); }
    .menu .also button { min-height: 44px; padding: 8px 24px; border: 1px solid var(--on-bar-bd); border-radius: 999px;
      background: none; color: var(--on-bar); font: 700 14px var(--sans); cursor: pointer; }
    @media (max-width: 640px) { .bar-actions .lang { display: none; } }
    .skip { position: absolute; inset-inline-start: 16px; top: -60px; z-index: 70; padding: 12px 16px; background: var(--sand-vivid); color: var(--tint-strong); }
    .skip:focus { top: 8px; }
    .crumbs { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin: 0 0 24px; list-style: none; font-size: 14px; color: var(--muted); }
    .hero .crumbs { padding-inline-start: var(--rail); }
    .crumbs a { display: inline-block; padding: 4px 0; font-weight: 700; }
    .crumbs li + li::before { content: "/"; margin-inline-end: 12px; color: var(--code-dim); }
    .crumbs a:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
    .marks { display: flex; flex-wrap: wrap; gap: 4px 24px; margin: 16px 0 0; padding-inline-start: var(--rail); list-style: none; font-weight: 700; }
    .hero h1 { font-size: clamp(32px, 9vw, 80px); }
    .leg > .scene { margin: 16px 0 8px; }
    @media (max-width: 640px) { .dash { display: block; height: 0; overflow: hidden; } }
    /* what the service covers, and its steps: a stop each, the words beside it.
       Steps come in an order, so their stations carry the number. */
    .stops { margin: 16px 0 0; padding: 0; list-style: none; }
    .stops li { padding: 12px 0; }
    .stops h3 { margin: 0; font-size: 20px; font-weight: 800; }
    .stops p { margin: 0; max-width: 62ch; color: var(--muted); line-height: 1.75; }
    .stops li::before { top: 26px; }
    .stops .no { position: absolute; top: 10px; inset-inline-start: calc(var(--x) - var(--rail) - 16px); display: grid; place-items: center; width: 32px; height: 32px;
      border-radius: 50%; background: var(--tint-strong); color: var(--sand-vivid); font-weight: 800; font-size: 14px; }
    /* on a wide screen the drawing stands beside the stations it is about, and stays
       in sight as they go by */
    @media (min-width: 900px) {
      .what { display: grid; grid-template-columns: minmax(0, 1fr) 420px; grid-auto-flow: dense; column-gap: 56px; align-items: start; }
      .what > .section, .what > .sub { grid-column: 1 / -1; }
      .what > .stops { grid-column: 1; }
      .what > .scene, .what > .chat { grid-column: 2; position: sticky; top: 96px; margin: 24px 0 0; }
      .what > .scene { height: 300px; }
      .what .bar { stroke-width: 3.6px; }
    }
    .rows .row h3 { font-size: 18px; }
    .other { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 4px 24px; margin-top: 16px; }
    .other a { display: flex; align-items: center; gap: 12px; min-height: 56px; font-size: 18px; font-weight: 700; border-radius: 8px; }
    .other .nm { flex: 1; }
    .other a:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
    @media (hover: hover) { .other a:hover { text-decoration: underline; text-decoration-color: var(--sand-vivid); text-decoration-thickness: 3px; text-underline-offset: 8px; } }
    html[dir="ltr"] .chev.go { transform: scaleX(-1); }
    html[dir="ltr"] .hero h1, html[dir="ltr"] .stat b { text-align: left; }
    /* a conversation, as the agent would have it */
    .chat { max-width: 560px; margin: 24px 0; display: flex; flex-direction: column; gap: 8px; }
    .chat figcaption { display: flex; align-items: center; gap: 12px; font-weight: 800; margin-bottom: 8px; }
    .chat figcaption small { color: var(--muted); font-size: 14px; font-weight: 600; }
    .chat p { margin: 0; max-width: 85%; padding: 12px 16px; line-height: 1.7; font-size: 16px; border-radius: 14px; }
    .chat .in { align-self: flex-end; background: var(--panel-2); }
    .chat .out { align-self: flex-start; background: var(--tint-strong); color: var(--on-bar); }
    .chat .done { color: var(--good); font-weight: 700; font-size: 14px; }
"""


def esc(s):
    return html.escape(s, quote=True).replace("&lt;br&gt;", "<br />")


def words(s):
    """The words as the page shows them. A dash belongs to the line it ends: with a
    plain space before it, it opened the next one, in a heading as in a sentence."""
    return esc(s).replace(" — ", "\u00a0— ")


def two(p, say=words):
    return f'<span class="ar-only">{say(p[0])}</span><span class="en-only" lang="en">{say(p[1])}</span>'


def title(s):
    """A heading breaks at its dash on a phone, and there the break stands for it."""
    return words(s).replace("\u00a0— ", '<span class="dash">\u00a0— </span>')


def h1(p):
    def one(t):
        a, b = t.split("<br>")
        return f'{words(a)}<br />{words(b)}'
    return f'<span class="ar-only">{one(p[0])}</span><span class="en-only" lang="en">{one(p[1])}</span>'


def ic(name, cls=""):
    return f'<svg class="ic{" " + cls if cls else ""}" aria-hidden="true"><use href="#i-{name}"/></svg>'


def drawing(key):
    row = HOME[HOME.index(f'id="{TYPE[key]}"'):]
    return re.search(r'<svg class="scene".*?</svg>', row, re.S)[0]


def section(head, inner, sid="", cls="leg block"):
    lead = f'\n      <p class="sub">{two(head["lead"])}</p>' if "lead" in head else ""
    return (f'    <section class="{cls}"{f" id={chr(34)}{sid}{chr(34)}" if sid else ""}>\n      '
            f'<h2 class="section">{two(head["title"], title)}</h2>{lead}\n{inner}\n    </section>\n')


def body(p):
    ask = f'https://wa.me/96565894110?text={quote(p["ask"])}'
    others = [q for q in WORDS if q is not p]
    feats = "\n".join(f'        <li class="stop"><h3>{two(h)}</h3><p>{two(t)}</p></li>' for h, t in p["what"]["items"])
    steps = "\n".join(f'        <li class="stop"><span class="no">{i}</span><h3>{two(h)}</h3><p>{two(t)}</p></li>'
                      for i, (h, t) in enumerate(p["how"]["items"], 1))
    if "chat" in p:
        c = p["chat"]
        lines = "\n".join(f'        <p class="{w}">{two(t)}</p>' for w, t in c["lines"])
        done = [t.replace("✓ ", "") for t in c["done"]]
        shown = (f'      <figure class="chat">\n        <figcaption><span class="tile">{ic("ai")}</span><span>{two(c["who"])}<br />'
                 f'<small>{two(c["status"])} · {two(["مثال", "Example"])}</small></span></figcaption>\n{lines}\n'
                 f'        <span class="done">{two(done)}</span>\n      </figure>')
    else:
        shown = "      " + drawing(p["key"])
    faq = "\n".join(f'''        <details class="card row" name="faq">
          <summary class="stop"><h3>{two(q)}</h3>{ic("chev", "chev")}</summary>
          <div class="body"><p>{two(a)}</p></div>
        </details>''' for q, a in p["faq"]["items"])
    tiles = "\n".join(f'''        <a href="/{quote(q["slug"])}/"><span class="tile">{ic(ICON[q["key"]])}</span><span class="nm">{two(q["crumb"])}</span>{ic("chev", "chev go")}</a>'''
                      for q in others)
    last = f'''      <a class="btn primary end" href="{ask}" target="_blank" rel="noopener">{ic("whatsapp")} {two(p["ask_label"])}</a>'''
    channel = lambda href, icon, name, value: f'''        <a class="channel" href="{href}"><span class="tile">{ic(icon)}</span><span class="t"><b>{two(name)}</b><span class="v">{value}</span></span></a>'''
    return f'''  <a class="skip" href="#main">{two(["تخطَّ إلى المحتوى", "Skip to content"])}</a>
  <header>
    <a class="brand" href="/">
      <img class="logo" src="/logo-header.png" width="754" height="207" alt="المهلب كود — Almuhallab Code · Software &amp; Systems" />
      <small>{two(["شركة برمجة وأنظمة", "Software and systems company"])}</small>
    </a>
    <nav class="site" aria-label="التنقل الرئيسي">
      <a href="/#services" aria-current="true">{two(["خدماتنا", "Services"])}</a>
      <a href="/#process">{two(["كيف نعمل", "Process"])}</a>
      <a href="/#work">{two(["أعمالنا", "Work"])}</a>
    </nav>
    <div class="bar-actions">
      <button class="btn lang" type="button" data-lang-swap>EN</button>
      <a class="btn primary" href="#contact">{two(["اطلب عرض", "Get a quote"])}</a>
      <details class="menu">
        <summary aria-label="القائمة · Menu">{ic("menu-s", "open")}{ic("close-s", "shut")}</summary>
        <nav aria-label="أقسام الموقع">
          <div class="leg last">
            <a class="stop" href="/">{two(["الرئيسية", "Home"])}</a>
            <a class="stop" href="/#services" aria-current="true">{two(["خدماتنا", "Services"])}</a>
            <a class="stop" href="/#work">{two(["أعمالنا", "Work"])}</a>
            <a class="stop" href="#how">{two(["طريقة العمل", "How we work"])}</a>
            <a class="stop" href="#contact">{two(["تواصل معنا", "Contact us"])}</a>
            <a class="btn primary end" href="{ask}" target="_blank" rel="noopener">{ic("whatsapp")} {two(p["ask_label"])}</a>
          </div>
          <p class="also"><button type="button" data-lang-swap>English</button></p>
        </nav>
      </details>
    </div>
  </header>
  <div class="mast-space" aria-hidden="true"></div>
  <section class="hero">
    <div class="inner">
      <ol class="crumbs">
        <li><a href="/">{two(["الرئيسية", "Home"])}</a></li>
        <li><a href="/#services">{two(["الخدمات", "Services"])}</a></li>
        <li aria-current="page">{two(p["crumb"])}</li>
      </ol>
      <h1>{h1(p["h1"])}</h1>
      <p class="lead">{two(p["lead"])}</p>
      <ul class="marks">{"".join(f"<li>{two(f)}</li>" for f in p["facts"])}</ul>
      <div class="leg first start"><b class="stop">{two(["فكرتك", "Your idea"])}</b></div>
    </div>
  </section>
  <main id="main">
{section(p["what"], shown + chr(10) + f'      <ul class="stops">{chr(10)}{feats}{chr(10)}      </ul>', cls="leg what")}
{section(p["how"], f'      <ol class="stops">{chr(10)}{steps}{chr(10)}      </ol>', "how")}
{section(p["faq"], f'      <div class="rows">{chr(10)}{faq}{chr(10)}      </div>')}
{section(p["cta"], last, "contact", "leg last block")}
    <div class="channels">
{channel(ask, "whatsapp", ["واتساب", "WhatsApp"], "+965 6589 4110")}
{channel("https://instagram.com/almuhallab.code", "instagram", ["انستغرام", "Instagram"], "@almuhallab.code")}
{channel("mailto:hello@almuhallab-code.com", "mail", ["البريد", "Email"], "hello@almuhallab-code.com")}
    </div>
{section({"title": ["خدمات ثانية", "Other services"]}, f'      <div class="other">{chr(10)}{tiles}{chr(10)}      </div>', cls="block")}  </main>
  <footer>
    <div class="fcols">
      <div class="fbrand">
        <img class="logo" src="/logo-header.png" width="754" height="207" loading="lazy" alt="Almuhallab Code — Software &amp; Systems" />
        <b class="name">{two(["المهلب كود", "Almuhallab Code"])}</b>
        <p>{two(["شركة برمجة وأنظمة من الكويت. نبني المواقع وتطبيقات الجوال والبرمجيات المخصّصة وحلول الذكاء الاصطناعي.",
                 "A software and systems company in Kuwait. We build websites, mobile apps, custom software and AI solutions."])}</p>
      </div>
      <div>
        <b class="fh">{two(["الخدمات", "Services"])}</b>
        <nav aria-label="الخدمات">
{chr(10).join(f'          <a href="/{quote(q["slug"])}/">{two(q["crumb"])}</a>' for q in WORDS)}
        </nav>
      </div>
      <div>
        <b class="fh">{two(["الشركة", "Company"])}</b>
        <nav aria-label="الشركة">
          <a href="/#work">{two(["أعمالنا", "Work"])}</a>
          <a href="/#process">{two(["طريقة العمل", "How we work"])}</a>
          <a href="/#contact">{two(["تواصل معنا", "Contact us"])}</a>
        </nav>
      </div>
      <div>
        <b class="fh">{two(["تواصل", "Contact"])}</b>
        <div class="fcontact">
          <a href="https://wa.me/96565894110">{ic("whatsapp-s")} <span class="v">+965 6589 4110</span></a>
          <a href="mailto:hello@almuhallab-code.com">{ic("mail-s")} <span class="v">hello@almuhallab-code.com</span></a>
          <a href="https://instagram.com/almuhallab.code">{ic("instagram-s")} <span class="v">@almuhallab.code</span></a>
        </div>
      </div>
    </div>
    <div class="base"><span>© <span dir="ltr" id="year">2026</span> {two(["المهلب كود — جميع الحقوق محفوظة", "Almuhallab Code — All rights reserved"])}</span></div>
  </footer>'''


SCRIPT = """
  (function () {
    var root = document.documentElement, header = document.querySelector("header"), space = document.querySelector(".mast-space");
    var swaps = document.querySelectorAll("[data-lang-swap]"), menu = document.querySelector(".menu"), key = "alm-lang", saved = null;
    try { saved = localStorage.getItem(key); } catch (e) {}
    function speak(l) {
      root.setAttribute("data-lang", l); root.lang = l; root.dir = l === "ar" ? "rtl" : "ltr";
      swaps.forEach(function (b) {
        var full = b.closest(".menu");
        b.textContent = l === "ar" ? (full ? "English" : "EN") : (full ? "العربية" : "AR");
        b.lang = l === "ar" ? "en" : "ar";
        b.setAttribute("aria-label", l === "ar" ? "Show this page in English" : "اعرض الصفحة بالعربية");
      });
    }
    speak(saved === "en" ? "en" : "ar");
    swaps.forEach(function (b) {
      b.addEventListener("click", function () {
        var l = root.getAttribute("data-lang") === "ar" ? "en" : "ar";
        speak(l); menu.open = false;
        try { localStorage.setItem(key, l); } catch (e) {}
      });
    });
    document.addEventListener("click", function (ev) {
      if (menu.open && (ev.target.closest("a[href]") || !menu.contains(ev.target))) menu.open = false;
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); }
    });
    /* the bar compacts past 60px and grows again under 24px, as on the home page */
    function bar() {
      if (scrollY > 60) root.classList.add("scrolled"); else if (scrollY < 24) root.classList.remove("scrolled");
      if (!root.classList.contains("scrolled")) space.style.height = header.offsetHeight + "px";
    }
    addEventListener("scroll", bar, { passive: true }); addEventListener("resize", bar); bar();
    if (document.fonts) document.fonts.ready.then(bar);
    var year = document.getElementById("year"), now = new Date().getFullYear();
    if (now > 2026) year.textContent = now;
    if ("serviceWorker" in navigator) addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); });
  })();
"""


# ── the company page's stylesheet, cut down to what this markup can use ──────
def rules(css):
    i = 0
    while True:
        m = re.compile(r"\s*([^{}]+?)\s*\{").match(css, i)
        if not m:
            return
        depth, j = 1, m.end()
        while depth:
            depth += {"{": 1, "}": -1}.get(css[j], 0)
            j += 1
        yield re.sub(r"\s+", " ", m[1]), css[m.end():j - 1].strip()
        i = j


def purge(css, markup, indent="    "):
    names = set(re.findall(r'class="([^"]*)"', markup)) | {"scrolled"}
    names = {w for n in names for w in n.split()}
    ids, tags = set(re.findall(r'\bid="([^"]+)"', markup)), set(re.findall(r"<([a-z][a-z0-9]*)", markup)) | {"html", "body"}
    out = []
    for head, block in rules(css):
        if head.startswith("@media"):
            inner = purge(block, markup, indent + "  ")
            if inner:
                out.append(f"{indent}{head} {{\n{inner}\n{indent}}}")
            continue
        if head.startswith("@font-face") or head == ":root":
            out.append(f"{indent}{head} {{ {block} }}")
            continue
        if head.startswith("@"):
            continue                       # keyframes: nothing on these pages moves
        keep = []
        for sel in re.split(r",\s*(?![^(]*\))", head):
            core = re.sub(r":not\([^()]*(?:\([^()]*\)[^()]*)*\)|::?[\w-]+", " ", sel)
            core = re.sub(r"\[[^\]]*\]", " ", core)
            if all(c in names for c in re.findall(r"\.([\w-]+)", core)) and all(c in ids for c in re.findall(r"#([\w-]+)", core)) \
               and all(t in tags for t in re.findall(r"(?:^|[\s>+~(])([a-z][a-z0-9]*)", core)):
                keep.append(sel)
        block = "; ".join(d.strip() for d in re.split(r";(?![^(]*\))", block) if d.strip() and not d.strip().startswith("animation"))
        if keep and block:
            out.append(f"{indent}{', '.join(keep)} {{ {block}; }}")
    return "\n".join(out)


def page(p):
    b = body(p)
    css = re.sub(r"/\*.*?\*/", "", "\n".join(re.findall(r"<style>(.*?)</style>", HOME, re.S)), flags=re.S)
    style = purge(css, b).replace('url("fonts/', 'url("/fonts/')
    own = purge(re.sub(r"/\*.*?\*/", "", OWN, flags=re.S), b)
    used = sorted(set(re.findall(r'href="#i-([\w-]+)"', b)))
    sprite = "\n    ".join(re.search(rf'<symbol id="i-{n}" .*?</symbol>', HOME, re.S)[0] for n in used)
    url = f'{BASE}/{quote(p["slug"])}/'
    csp = re.search(r'<meta http-equiv="Content-Security-Policy"[^>]*>', HOME)[0]
    upgrade = re.search(r"<script>\s*/\* Scheme upgrade\..*?</script>", HOME, re.S)[0]
    fonts = "\n".join(f'  <link rel="preload" as="font" type="font/woff2" href="/fonts/cairo-{w}.woff2" crossorigin />' for w in (400, 700, 800))
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "Service", "name": p["service"]["name"], "serviceType": p["service"]["name"], "description": p["service"]["description"],
         "url": url, "areaServed": {"@type": "Country", "name": "الكويت"}, "provider": {"@id": f"{BASE}/#organization"}},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "الرئيسية", "item": f"{BASE}/"},
            {"@type": "ListItem", "position": 2, "name": p["crumb"][0], "item": url}]},
        {"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q[0], "acceptedAnswer": {"@type": "Answer", "text": a[0]}} for q, a in p["faq"]["items"]]}]}
    t, d = esc(p["title"]), esc(p["description"])
    return f'''<!doctype html>
<!-- Generated by design/service_pages.py from design/service_pages.json and index.html — edit those, not this. -->
<html lang="ar" dir="rtl" data-lang="ar">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  {csp}
  <meta name="referrer" content="no-referrer" />
  <meta name="theme-color" content="#000000" />
{fonts}
  <title>{t}</title>
  <meta name="description" content="{d}" />
  <link rel="canonical" href="{url}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="المهلب كود — Almuhallab Code" />
  <meta property="og:locale" content="ar_KW" />
  <meta property="og:url" content="{url}" />
  <meta property="og:title" content="{t}" />
  <meta property="og:description" content="{d}" />
  <meta property="og:image" content="{BASE}/og.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="{esc(p["image_alt"])}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{t}" />
  <meta name="twitter:description" content="{d}" />
  <meta name="twitter:image" content="{BASE}/og.png" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="apple-touch-icon" href="/favicon.svg" />
  <script type="application/ld+json">
{json.dumps(ld, ensure_ascii=False, indent=1)}
  </script>
  <style>
{style}
{own}
  </style>
{upgrade}
</head>
<body>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
    {sprite}
  </svg>
{b}
  <script>{SCRIPT}  </script>
</body>
</html>
'''


if __name__ == "__main__":
    stale = []
    for p in WORDS:
        f, want = SITE / p["slug"] / "index.html", page(p)
        if not f.is_file() or f.read_text(encoding="utf-8") != want:
            stale.append(p["slug"])
            if "--check" not in sys.argv:
                f.parent.mkdir(exist_ok=True)
                f.write_text(want, encoding="utf-8")
    if "--check" in sys.argv:
        print("differs from design/service_pages.py: " + ", ".join(stale) if stale else "the service pages are current")
        sys.exit(1 if stale else 0)
    print("service pages written" + (f": {', '.join(stale)}" if stale else " — nothing changed"))
