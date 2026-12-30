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

import shared_css
from css_tools import bare, cut, rules, vocabulary
from icons import symbol

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "almuhallab"
BASE = "https://www.almuhallab-code.com"
WORDS = json.loads((ROOT / "design" / "service_pages.json").read_text(encoding="utf-8"))
HOME = (SITE / "index.html").read_text(encoding="utf-8")
# what these pages have both halves of and never together (see css_tools.cut)
NEVER = [".menu .also a", ".menu small", ".work:nth-child(4n)", ".drops [id]", "h2.section[id]", ".drops .body > p + .asks"]
TYPE = {"web": "svc-web", "mobile": "svc-mobile", "ai": "svc-ai", "design": "svc-design"}
# the footer's list, in the first page's order: four have a page of their own, and the rest open there
PAGE = {q["key"]: f'/{quote(q["slug"])}/' for q in WORDS}
SERVED = [(PAGE["web"], ["تطوير المواقع", "Websites"]), (PAGE["mobile"], ["تطبيقات الجوال", "Mobile apps"]),
          ("/#svc-software", ["برمجيات مخصّصة", "Custom software"]), (PAGE["ai"], ["حلول الذكاء الاصطناعي", "AI solutions"]),
          ("/#svc-design", ["التصميم والشعارات", "Design and logos"]), (PAGE["design"], ["شعار وهوية", "Logo and identity"]), ("/#svc-cloud", ["الحلول السحابية", "Cloud solutions"]),
          ("/#svc-games", ["تطوير الألعاب", "Game development"])]

# what the company built for itself, shown on the page of the service it proves: the first page's own cards
WORK = {"sporta": ("سبورتا", "Sporta", "A sportswear shop in Kuwait that delivers within 24 hours."),
        "wain": ("وين", "Wain", "The best places in Kuwait: food, coffee, beaches and markets."),
        "q-arena": ("Q Arena", "Q Arena", "A group quiz game for phones, coming soon.")}
PROOF = {"web": (("sporta", "wain"), ["مشروعان نملكهما ونديرهما بأنفسنا.", "Two projects we own and run ourselves."]),
         "mobile": (("q-arena",), ["مشروع نملكه ونديره بأنفسنا.", "A project we own and run ourselves."])}
AGENT = re.search(r'AGENT_URL = "([^"]+)"', HOME)[1]

OWN = """
    /* two languages in one page; the button in the bar swaps them */
    html[data-lang="ar"] .en-only, html[data-lang="en"] .ar-only { display: none; }
    .skip { position: absolute; inset-inline-start: 16px; top: -60px; z-index: 70; padding: 12px 16px; background: var(--amber); color: var(--black); }
    .skip:focus { top: 8px; }
    .crumbs { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin: 0 0 16px; padding: 0; list-style: none; font-size: var(--t-small); color: var(--muted); }
    .crumbs a { display: inline-flex; align-items: center; min-height: 44px; font-weight: 600; }
    .crumbs li:not(:last-child)::after { content: "/"; margin-inline-start: 12px; color: var(--hint); }      /* it stays on the line it ends */
    .duo h1 { font-size: clamp(34px, 9.2vw, 52px); }
    /* English hangs no dots under a line: set as far apart as Arabic, its headlines came to pieces */
    html[dir="ltr"] { --lh-head: 1.25; }
    html[dir="ltr"] .duo h1 { font-size: clamp(34px, 9.2vw, 48px); }      /* two lines, and no word alone on a third */
    html[dir="ltr"] :is(h1, .end h2) { line-height: var(--lh-head); }
    @media (max-width: 640px) { .dash { display: block; height: 0; overflow: hidden; } }
    .lead + .marks { margin-top: 16px; }
    #ask { margin-top: 24px; }
    @media (min-width: 641px) { #ask { display: inline-flex; padding-inline: 32px; } }
    /* what this service looks like, in one drawing (or one conversation) */
    .shot { --pic: 200px; --pad: 20px; --pen: 2.25px; overflow: hidden; }
    .shot .scene { border: 0; }
    @media (min-width: 1001px) { .shot { --pic: 340px; --pad: 40px; --pen: 2.75px; } }
    /* what it covers: cells in one card, a hairline between them */
    .cells { --fill: var(--rule); display: grid; grid-template-columns: repeat(auto-fit, minmax(min(290px, 100%), 1fr)); gap: 1px; margin: 24px 0 0; padding: 0; list-style: none; overflow: hidden; }
    .cells li { padding: 20px var(--in); background: var(--bg); }
    .cells h3 { margin: 0 0 4px; font-size: var(--t-name); }
    .cells p { margin: 0; color: var(--muted); line-height: var(--lh-text); }
    @media (max-width: 1000px) { .asked .section { margin-bottom: 24px; } }
    /* the four stages, in a card of their own */
    .steps.card { margin-top: 24px; padding: var(--in); }
    @media (min-width: 641px) { .steps.card { grid-template-rows: repeat(2, auto); } }
    @media (min-width: 1001px) {
      .steps.card { grid-template: auto / repeat(4, minmax(0, 1fr)); gap: 24px; }
      .steps.card > li { flex-direction: column; gap: 8px; }
    }
    /* the other services, as the pictures they are on the first page */
    .other { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 24px; }
    .other a { --pic: 108px; --pad: 12px; display: grid; grid-template-columns: 1fr auto; align-items: center; align-content: start; overflow: hidden; font-weight: 700; }
    .other .scene { grid-column: 1 / -1; }
    .other .nm { display: flex; align-items: center; min-height: calc(2em * var(--lh-head) + 24px); padding: 12px var(--in); padding-inline-end: 8px; line-height: var(--lh-head); }
    .other .chev { --s: 18; margin-inline-end: var(--in); color: var(--muted); }
    @media (hover: hover) { .other a:hover { --edge: var(--text); } }
    @media (max-width: 640px) { .other a:first-child { --pic: 176px; --pad: 16px; --pen: 2.25px; grid-column: 1 / -1; } }
    @media (min-width: 641px) { .other { grid-template-columns: repeat(3, minmax(0, 1fr)); } .other a { --pic: 172px; --pad: 20px; } }
    html[dir="ltr"] .chev.go { transform: scaleX(-1); }
    html[dir="ltr"] .work .dom { margin: 0 var(--in) 0 0; }      /* its own end is the other side */
    @media (max-width: 374px), (min-width: 641px) and (max-width: 760px) { html[dir="ltr"] .work .dom { margin: 0 var(--in); } }
    /* a project alone: its picture beside its words, which stand in one column in the order a phone
       shows them: the name, the address, the line about it. Spacer rows of 1fr centre the words on the
       picture, which sets the height */
    @media (min-width: 641px) {
      .work:only-child { grid-column: 1 / -1; grid-template: 1fr auto auto auto 1fr / 1fr 1fr; padding: 0; }
      .work:only-child img { grid-area: 1 / 1 / -1 / 2; margin: 0; }
      .work:only-child h3 { grid-area: 2 / 2; }
      .work:only-child .dom { grid-area: 3 / 2; }
      .work:only-child p { grid-area: 4 / 2; }
      html .work:only-child .dom { margin: 0 var(--in); justify-self: start; }   /* level with the name and the line */
    }
    /* a conversation, as the agent would have it */
    .chat { margin: 0; padding: var(--in); display: flex; flex-direction: column; gap: 8px; }
    .chat figcaption { display: flex; align-items: center; gap: 12px; font-weight: 700; margin-bottom: 8px; line-height: var(--lh-head); }
    .tile { display: grid; place-items: center; flex: none; width: 40px; height: 40px; background: var(--black); color: var(--amber); }
    .tile .ic { --s: 22; }
    .chat figcaption small { color: var(--muted); font-size: var(--t-small); font-weight: 500; }
    .chat p { margin: 0; max-width: 85%; padding: 8px 16px; line-height: var(--lh-text); border-radius: 24px; }
    .chat .in { align-self: flex-end; background: var(--grey); }
    .chat .out { align-self: flex-start; background: var(--black); color: var(--on-black); }
    .chat .done { color: var(--good); font-weight: 700; font-size: var(--t-small); }
    @media print { .tile, .chat p { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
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
    # the words beside it say the same, in the language the page is read in: read out, it was Arabic
    return re.sub(r' role="img" aria-label="[^"]*"', ' aria-hidden="true"', re.search(r'<svg class="scene".*?</svg>', row, re.S)[0])


def section(head, inner, sid="", cls="block"):
    lead = f'\n      <p class="sub">{two(head["lead"])}</p>' if "lead" in head else ""
    return (f'    <section class="{cls}"{f" id={chr(34)}{sid}{chr(34)}" if sid else ""}>\n      '
            f'<h2 class="section">{two(head["title"], title)}</h2>{lead}\n{inner}\n    </section>\n')


def proof(p):
    """What can be seen for oneself: the projects a service built, or the assistant that answers here."""
    if p["key"] == "ai":
        return section({"title": ["جرّب واحداً بنفسك", "Try one yourself"], "lead": ["البحار، مساعدنا الصوتي، يرد على زوار المهلب كود.", "Al-Bahhar, our voice assistant, answers Almuhallab Code's visitors in Arabic."]},
                       f'''      <div class="asks"><a class="btn ink" href="{AGENT}" target="_blank" rel="noopener">{ic("mic")} {two(["كلّم البحار، في نافذة جديدة", "Talk to him, in a new tab"])}</a></div>''')
    if p["key"] not in PROOF:
        return ""
    keys, lead = PROOF[p["key"]]
    cards = []
    for key in keys:
        card = re.search(rf'<a class="card work"[^>]*><img src="work/{key}\.webp".*?</a>', HOME, re.S)[0]
        name, en, what = WORK[key]
        says = re.search(r"<p>(.*?)</p>", card)[1]
        assert f"<h3>{name}</h3>" in card, f"{name} is not what the first page calls {key}"
        cards.append("        " + card.replace('src="work/', 'src="/work/').replace(f"<p>{says}</p>", f"<p>{two([says, what])}</p>")
                     .replace(f"<h3>{name}</h3>", f"<h3>{two([name, en]) if name != en else name}</h3>"))
    return section({"title": ["من أعمالنا", "Our own work"], "lead": lead}, '      <div class="works">\n' + "\n".join(cards) + "\n      </div>")


def body(p):
    ask = f'https://wa.me/96565894110?text={quote(p["ask"])}'
    others = [q for q in WORDS if q is not p]
    feats = "\n".join(f'        <li><h3>{two(h)}</h3><p>{two(t)}</p></li>' for h, t in p["what"]["items"])
    steps = "\n".join(f'        <li><div><b>{two(h)}</b><p>{two(t)}</p></div></li>' for h, t in p["how"]["items"])
    if "chat" in p:
        c = p["chat"]
        lines = "\n".join(f'          <p class="{w}">{two(t)}</p>' for w, t in c["lines"])
        done = [t.replace("✓ ", "") for t in c["done"]]
        shown = (f'      <figure class="card chat">\n        <figcaption><span class="tile">{ic("bot")}</span><span>{two(c["who"])}<br />'
                 f'<small>{two(c["status"])} · {two(["مثال", "Example"])}</small></span></figcaption>\n{lines}\n'
                 f'        <span class="done">{two(done)}</span>\n      </figure>')
    else:
        shown = f'      <div class="card shot">{drawing(p["key"])}</div>'
    facts = "".join(f'<li>{ic("check")}{two(f)}</li>' for f in p["facts"])
    faq = "\n".join(f'''        <details class="drop">
          <summary><h3>{two(q)}</h3>{ic("chev", "chev")}</summary>
          <div class="body"><p>{two(a)}</p></div>
        </details>''' for q, a in p["faq"]["items"])
    tiles = "\n".join(f'''        <a class="card" href="/{quote(q["slug"])}/">{drawing(q["key"])}
          <span class="nm">{two(q["crumb"])}</span>{ic("chev", "chev go")}</a>''' for q in others)
    channel = lambda href, icon, name, value: f'''      <a class="channel" href="{href}"{' target="_blank" rel="noopener"' if href.startswith("https") else ""}>{ic(icon)}<b>{two(name)}</b><span class="v">{value}</span></a>'''
    return f'''  <a class="skip" href="#main">{two(["تخطَّ إلى المحتوى", "Skip to content"])}</a>
  <header>
    <a class="brand" href="/">
      <img class="logo" src="/almuhallab-code.svg" width="256" height="72" alt="المهلب كود — Almuhallab Code · Software &amp; Systems" />
    </a>
    <nav class="site" aria-label="التنقل الرئيسي · Main">
      <a href="/#services" aria-current="true">{two(["خدماتنا", "Services"])}</a>
      <a href="/#work">{two(["أعمالنا", "Work"])}</a>
      <a href="#how">{two(["كيف نعمل", "Process"])}</a>
    </nav>
    <div class="bar-actions">
      <button class="btn lang" type="button" data-lang-swap>EN</button>
      <a class="btn primary" href="#contact">{two(["اطلب الآن", "Order now"])}</a>
      <details class="menu">
        <summary aria-label="القائمة · Menu">{ic("menu", "open")}{ic("close", "shut")}</summary>
        <nav aria-label="أقسام الموقع · Sections">
          <a class="go" href="/">{two(["الرئيسية", "Home"])}</a>
          <a class="go" href="/#services" aria-current="true">{two(["خدماتنا", "Services"])}</a>
          <a class="go" href="/#work">{two(["أعمالنا", "Our businesses"])}</a>
          <a class="go" href="#how">{two(["طريقة العمل", "How we work"])}</a>
          <a class="go" href="#contact">{two(["تواصل معنا", "Contact us"])}</a>
          <a class="btn primary send" href="{ask}" target="_blank" rel="noopener">{ic("whatsapp")} {two(p["ask_label"])}</a>
          <p class="also"><button class="btn" type="button" data-lang-swap>English</button></p>
        </nav>
      </details>
    </div>
  </header>
  <div class="mast-space" aria-hidden="true"></div>
  <section class="hero">
    <div class="inner duo">
      <div>
        <ol class="crumbs">
          <li><a href="/">{two(["المهلب كود", "Almuhallab Code"])}</a></li>
          <li><a href="/#services">{two(["الخدمات", "Services"])}</a></li>
          <li aria-current="page">{two(p["crumb"])}</li>
        </ol>
        <h1>{h1(p["h1"])}</h1>
        <p class="lead">{two(p["lead"])}</p>
        <ul class="marks">{facts}</ul>
        <a class="btn primary send" id="ask" href="{ask}" target="_blank" rel="noopener">{ic("whatsapp")} {two(p["ask_label"])}</a>
      </div>
{shown}
    </div>
  </section>
  <main id="main">
{section(p["what"], f'      <ul class="card cells">{chr(10)}{feats}{chr(10)}      </ul>')}
{proof(p)}
{section(p["how"], f'      <ol class="card steps">{chr(10)}{steps}{chr(10)}      </ol>', "how")}
    <section class="block asked">
      <h2 class="section">{two(p["faq"]["title"], title)}</h2>
      <div class="card drops">
{faq}
      </div>
    </section>

{section({"title": ["خدمات ثانية", "Other services"]}, f'      <div class="other">{chr(10)}{tiles}{chr(10)}      </div>')}
  </main>
  <footer>
    <section class="end" id="contact">
      <div>
        <h2><svg class="prompt" aria-hidden="true"><use href="#i-prompt"/></svg>{two(p["cta"]["title"], title)}&#8288;<i class="cur"></i></h2>
        <p class="tip">{two(p["cta"]["lead"])}</p>
      </div>
      <div>
        <a class="btn primary send" href="{ask}" target="_blank" rel="noopener">{ic("whatsapp")} {two(p["ask_label"])}</a>
        <p class="note">{two(["تفتح المحادثة برسالة جاهزة، وتعدّلها قبل الإرسال.", "Opens the chat with a message ready. Edit it before you send."])}</p>
      </div>
    </section>
    <div class="channels">
{channel(ask, "whatsapp", ["واتساب", "WhatsApp"], "+965 6589 4110")}
{channel("https://instagram.com/almuhallab.code", "instagram", ["انستغرام", "Instagram"], "@almuhallab.code")}
{channel("mailto:hello@almuhallab-code.com", "mail", ["البريد", "Email"], "hello@almuhallab-code.com")}
    </div>
    <div class="fcols">
      <div class="fbrand">
        <img class="logo" src="/almuhallab-code.svg" width="256" height="72" loading="lazy" alt="المهلب كود — Almuhallab Code · Software &amp; Systems" />
        <p>{two(["شركة برمجة وأنظمة في الكويت. نبني مشاريع عملائنا، ونشغّل مشاريعنا.",
                 "A software and systems company in Kuwait. We build for our clients, and run projects of our own."])}</p>
      </div>
      <details class="drop fmap two" open>
        <summary>{two(["الخدمات", "Services"])}{ic("chev", "chev")}</summary>
        <nav aria-label="الخدمات · Services">
{chr(10).join(f'          <a href="{href}">{two(name)}</a>' for href, name in SERVED)}
        </nav>
      </details>
      <details class="drop fmap" open>
        <summary>{two(["الشركة", "Company"])}{ic("chev", "chev")}</summary>
        <nav aria-label="الشركة · Company">
          <a href="/#work">{two(["أعمالنا", "Our businesses"])}</a>
          <a href="/#why">{two(["لماذا المهلب كود", "Why us"])}</a>
          <a href="/#process">{two(["كيف نعمل", "How we work"])}</a>
          <a href="/#tech">{two(["التقنيات", "Technology"])}</a>
        </nav>
      </details>
    </div>
    <div class="base">
      <p><span>© <span dir="ltr" id="year">2026</span> {two(["المهلب كود", "Almuhallab Code"])}</span> <span class="wide">{two(["جميع الحقوق محفوظة", "All rights reserved"])}</span> <span>{two(["صُنع في الكويت", "Made in Kuwait"])}</span></p>
      <a class="top" href="#top">{ic("chev")} {two(["إلى الأعلى", "Back to top"])}</a>
    </div>
  </footer>'''


SCRIPT = """
  (function () {
    var root = document.documentElement, header = document.querySelector("header"), space = document.querySelector(".mast-space");
    var swaps = document.querySelectorAll("[data-lang-swap]"), menu = document.querySelector(".menu"), key = "alm-lang", saved = null, named = document.title;
    try { saved = localStorage.getItem(key); } catch (e) {}
    /* and so is the first page the links go back to */
    var homes = [].map.call(document.querySelectorAll('a[href="/"], a[href^="/#"]'), function (a) { return [a, a.getAttribute("href").slice(1)]; });
    /* the message that opens in WhatsApp is in the language the page is read in */
    var ways = document.querySelectorAll('a[href^="https://wa.me/"]');
    function speak(l) {
      root.setAttribute("data-lang", l); root.lang = l; document.title = l === "ar" ? named : document.body.dataset.title; root.dir = l === "ar" ? "rtl" : "ltr";
      homes.forEach(function (h) { h[0].setAttribute("href", (l === "en" ? "/en/" : "/") + h[1]); });
      ways.forEach(function (a) { a.href = "https://wa.me/96565894110?text=" + encodeURIComponent(document.body.dataset[l]); });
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
    /* the bar compacts past 60px and grows again under 24px, as on the home page, and its
       button stands back while one of the page's own two is on the screen */
    var asks = [document.getElementById("ask"), document.querySelector("#contact .send")];
    function bar() {
      root.classList.toggle("ordering", asks.some(function (a) {
        var r = a.getBoundingClientRect();
        return r.bottom > header.offsetHeight && r.top < innerHeight;
      }));
      if (scrollY > 60) root.classList.add("scrolled"); else if (scrollY < 24) root.classList.remove("scrolled");
      if (!root.classList.contains("scrolled")) space.style.height = header.offsetHeight + "px";
    }
    addEventListener("scroll", bar, { passive: true }); addEventListener("resize", bar); bar();
    if (document.fonts) document.fonts.ready.then(bar);
    /* the footer's lists: rows that open on a phone, open columns on anything wider */
    var phone = matchMedia("(max-width: 640px)"), maps = document.querySelectorAll(".fmap");
    function lists() { maps.forEach(function (d) { d.open = !phone.matches; d.firstElementChild.tabIndex = phone.matches ? 0 : -1; }); }
    phone.addEventListener("change", lists); lists();
    var year = document.getElementById("year"), now = new Date().getFullYear();
    if (now > 2026) year.textContent = now;
    if ("serviceWorker" in navigator) addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); });
  })();
"""


# ── the company page's stylesheet, cut down to what this markup can use ──────
def still(css):
    """These pages hold still: no keyframes, no glides, and nothing that would start one."""
    out = []
    for head, block in rules(css):
        if head.startswith("@media"):
            block = still(block)
        elif head.startswith(("@keyframes", "::view-transition")):
            continue
        elif not head.startswith("@font-face"):
            block = re.sub(r"(?<![\w-])animation(?:-[\w-]+)?:[^;}]*;?", "", block)
        if block.strip():
            out.append(f"{head} {{ {block} }}")
    return "\n".join(out)


def page(p):
    b = body(p)
    seen = vocabulary(b + "<script>'scrolled ordering'</script>")      # and the two classes its script puts on the page
    css = bare(shared_css.whole() + HOME[HOME.index(shared_css.CLOSE):HOME.index("</style>")])
    for larger in (" font-size: clamp(36px, 11.4vw, 60px);", ".duo h1 { font-size: clamp(46px, 5.3vw, 58px); }"):
        assert css.count(larger) == 1, f"the first page's title says its size another way now: {larger}"
        css = css.replace(larger, "")      # these pages' own title is smaller, and OWN says so
    css = still(css)
    style = cut(css, *seen, NEVER).replace('url("fonts/', 'url("/fonts/')
    own = cut(bare(OWN), *seen)
    used = sorted(set(re.findall(r'href="#i-([\w-]+)"', b)))
    sprite = "\n    ".join(map(symbol, used))
    url = f'{BASE}/{quote(p["slug"])}/'
    csp = re.search(r'<meta http-equiv="Content-Security-Policy"[^>]*>', HOME)[0]
    upgrade = re.search(r"<script>\s*/\* Scheme upgrade\..*?</script>", HOME, re.S)[0]
    fonts = "\n".join(f'  <link rel="preload" as="font" type="font/woff2" href="/fonts/alexandria-{w}.woff2" crossorigin />'
                      for w in ("arabic", "latin"))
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
  <link rel="icon" href="/favicon.ico" sizes="32x32" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <script type="application/ld+json">
{json.dumps(ld, ensure_ascii=False, indent=1)}
  </script>
  <style>
{style}
{own}
  </style>
  <noscript><style>[data-lang-swap] {{ display: none; }}</style></noscript>
{upgrade}
<script>
  /* the language chosen before, set before the page is read: on a slow line it came up in Arabic first */
  try {{ if (localStorage.getItem("alm-lang") === "en") (function (r) {{ r.lang = "en"; r.dir = "ltr"; r.setAttribute("data-lang", "en"); }})(document.documentElement); }} catch (e) {{}}
</script>
</head>
<body id="top" data-ar="{esc(p["ask"])}" data-en="{esc(p["ask_en"])}" data-title="{esc(p["service"]["name"])} | Almuhallab Code">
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
