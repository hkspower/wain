"""Everything the pack ships besides the SVGs: PNG list, print pages, game atlas."""
import json, os, re, sys
from kit import *
P = os.path.dirname(os.path.abspath(__file__)); K = P + "/pack"; S = json.load(open(K + "/stickers.json"))
mode = sys.argv[1]
if mode == "png":
    L = []
    for i in S:
        os.makedirs(f"{K}/png/{i['sheet']}", exist_ok=True); k = (2048 if i["w"] / i["h"] > 3.5 and i["sheet"] != "names" else 1024) / max(i["w"], i["h"])
        L.append(dict(svg=f"{K}/svg/{i['sheet']}/{i['id']}.svg", png=f"{K}/png/{i['sheet']}/{i['id']}.png", w=round(i["w"] * k), h=round(i["h"] * k)))
    n_ = 3; [json.dump(L[j::n_], open(f"{P}/png{j}.json", "w")) for j in range(n_)]; print(len(L))
SHEETS = [("logos", "Car logos", "شعارات السيارات", "Each car has its own logo, in both languages.", 8.9), ("sides", "Side graphics", "رسومات الجوانب", "Nose to tail. Flip them for the other side.", 18.4), ("emblems", "Emblems", "شعارات", "The falcon, the demon and the club badge.", 5.8), ("kuwait", "Kuwait", "الكويت", "The flag, the towers, the boom and the desert.", 5.8), ("sayings", "Sayings", "كلمات", "Most of these are the rivals' own words in the game.", 8.9), ("icons", "Icons", "رسومات", "Cut-out drawings for laptops, helmets and toolboxes.", 5.8),
          ("crews", "Crews", "الفرق", "The seven rival crews and where they come from.", 5.8), ("sponsors", "Sponsors", "الرعاة", "Made-up brands, off the game's billboards and tyres.", 8.9), ("places", "Places", "مناطق", "Road signs from the game's streets.", 5.8), ("numbers", "Numbers", "أرقام", "The door number each car races under.", 5.8),
          ("names", "Plain names", "أسماء بسيطة", "Every car in both languages: white for dark paint, black for light paint.", 8.9), ("plates", "Plates", "لوحات", "The plates the cars carry in the game.", 8.9), ("stripes", "Stripes", "خطوط", "Full length, Kuwait colours, Sadu weave and the Gulf Road skyline.", 18.4), ("banners", "Windscreen banners", "شريط الزجاج", "For the top of the windscreen.", 18.4),
          ("race", "Race marks", "علامات السباق", "Tow points, cut-off, extinguisher, fuel and the rest.", 5.8), ("tyres", "Tyre lettering", "كتابة التاير", "Letter rings for the tyre wall.", 8.9), ("digits", "Digits", "أرقام مفردة", "Build any number you like.", 2.9)]


def shelves(boxes, W, H, gap, tall=True):
    """Rows of boxes on pages: [(page, x, y, box)]. Boxes are (w, h, tag)."""
    out, page, x, y, row = [], 0, 0.0, 0.0, 0.0
    for b in (sorted(boxes, key=lambda b: -b[1]) if tall else boxes):
        if x + b[0] > W + 1e-6:
            x, y, row = 0.0, y + row + gap, 0.0
        if y + b[1] > H + 1e-6:
            page, x, y, row = page + 1, 0.0, 0.0, 0.0
        out.append((page, x, y, b)); x += b[0] + gap; row = max(row, b[1])
    return out, page + 1


if mode == "print":
    pages = []
    for sh, en, ar_, line, cm in SHEETS:
        items = [i for i in S if i["sheet"] == sh and i["ground"] != "dark"]
        if not items:
            continue
        def size(i):
            if i["h"] > i["w"] * 1.8:      # the long bonnet stripes
                return 17.0 * i["w"] / i["h"] * .82, 17.0 * .82
            w = min(cm, 5.8) if i["w"] < i["h"] * 1.5 and sh != "digits" else cm; return w, w * i["h"] / i["w"]
        placed, k = shelves([(*size(i), i) for i in items], 18.4, 24.2, .5)
        for pg in range(k):
            b = "".join(f'<svg x="{n(1.3 + x)}cm" y="{n(3.2 + y)}cm" width="{n(w)}cm" height="{n(h)}cm" viewBox="0 0 {i["w"]} {i["h"]}">' + re.sub(r"^<svg[^>]*>|</svg>\s*$", "", open(f"{K}/svg/{sh}/{i['id']}.svg").read()).replace('id="', f'id="p{pg}').replace("url(#", f"url(#p{pg}") + "</svg>" for p, x, y, (w, h, i) in placed if p == pg)
            head = f'<svg x="1.3cm" y="1.1cm" width="18.4cm" height="1.5cm" viewBox="0 0 1840 150">' + path(text("NIGHT RACERS", "dela", 58, 0, 62, "start")[0], INK_ := "#14161a") + path(text(f"{en.upper()}{f'  {pg + 1} OF {k}' if k > 1 else ''}", "barlow", 52, 0, 132, "start", 4)[0], "#c1121f") + path(text(ar_, "cairo", 62, 1840, 74, "end")[0], INK_) + "</svg>"
            pages.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="21cm" height="29.7cm" style="display:block;page-break-after:always">{head}{b}</svg>')
    open(f"{P}/print.html", "w").write("<style>@page{size:21cm 29.7cm;margin:0}*{margin:0}body{width:21cm}</style>" + "".join(pages)); print(len(pages), "pages")
if mode == "atlas":
    from PIL import Image
    px = {"logos": 800, "sides": 1360, "names": 640, "stripes": 2048, "banners": 1536, "tyres": 1024, "digits": 200, "sponsors": 768, "sayings": 768, "plates": 512, "places": 512, "race": 384}; boxes = []
    for i in S:
        w = px.get(i["sheet"], 512); h = w * i["h"] / i["w"]; z = min(1, 1024 / h); boxes.append((round(w * z), round(h * z), i))
    placed, k = shelves(boxes, 4096 - 16, 4096 - 16, 16); os.makedirs(K + "/game", exist_ok=True); sheets = [Image.new("RGBA", (4096, 4096), (0, 0, 0, 0)) for _ in range(k)]; meta = {}
    for p, x, y, (w, h, i) in placed:
        im = Image.open(f"{K}/png/{i['sheet']}/{i['id']}.png").convert("RGBA").resize((w, h), Image.LANCZOS); X, Y = int(x) + 8, int(y) + 8; sheets[p].paste(im, (X, Y))
        meta[i["id"]] = {"sheet": i["sheet"], "atlas": p, "x": X, "y": Y, "w": w, "h": h, "uv": [round(X / 4096, 6), round(1 - (Y + h) / 4096, 6), round((X + w) / 4096, 6), round(1 - Y / 4096, 6)], "metres": [round(i["cm"][0] / 100, 3), round(i["cm"][1] / 100, 3)]}
    for j, a in enumerate(sheets):
        a.save(f"{K}/game/atlas-{j}.webp", lossless=True, quality=60, method=3)
    json.dump({"size": 4096, "count": len(meta), "note": "uv is [u0, v0, u1, v1] with v up, as three.js reads it. metres is width, height on the car.", "stickers": meta}, open(K + "/game/atlas.json", "w"), ensure_ascii=False, indent=0); print(k, "atlases", [round(os.path.getsize(f"{K}/game/atlas-{j}.webp") / 1e6, 1) for j in range(k)], "MB")

if mode == "page":
    from gen import CARS, PLATES
    dark = lambda c: sum(k * (int(c[j:j + 2], 16) / 255) ** 2.2 for k, j in ((.2126, 1), (.7152, 3), (.0722, 5)))
    cars = [[c, en, a, num, PLATES[c], col] for c, en, a, num, col in CARS]
    items = [[i["id"], i["sheet"], i["name"], i["ar"], i["w"], i["h"], i["cm"][0], i["cm"][1], i["place"]] for i in S]
    from PIL import Image
    im = Image.open(P + "/site/car.webp"); zmb = os.path.getsize(P + "/site/night-racers-stickers.zip") / 1e6; npg = open(P + "/print.html").read().count("page-break-after")
    h = open(P + "/page.html").read()
    for k, v in {"CARS": json.dumps(cars, ensure_ascii=False, separators=(",", ":")), "ITEMS": json.dumps(items, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c"), "SHEETS": json.dumps([list(x[:4]) for x in SHEETS], ensure_ascii=False, separators=(",", ":")), "COUNT": str(len(S)), "MB": f"{zmb:.0f}", "PAGES": str(npg), "CW": str(im.width), "CH": str(im.height), "NSHEETS": str(len(SHEETS)), "ATLAS": str(len([f for f in os.listdir(K + "/game") if f.endswith(".webp")]))}.items():
        h = h.replace("%%" + k + "%%", v)
    assert "%%" not in h, h[h.index("%%"):][:40]; open(P + "/site/index.html", "w").write(h); print(round(len(h) / 1e3), "KB page,", len(items), "stickers, zip", round(zmb, 1), "MB,", npg, "print pages")
