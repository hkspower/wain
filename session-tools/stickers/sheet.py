"""sheet.py <out.png> <columns> <tile w> <bg> <sheet>[:prefix] ...: the stickers of some sheets on one picture, to look at."""
import json, sys, os
P = os.path.dirname(os.path.abspath(__file__)); out, cols, tw, bg = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
items = []
for a in sys.argv[5:]:
    s, _, pre = a.partition(":"); items += [i for i in json.load(open(P + "/pack/stickers.json")) if i["sheet"] == s and i["id"].startswith(pre)]
h = "".join(f'<div style="width:{tw}px;padding:10px;box-sizing:border-box;text-align:center;font:12px sans-serif;color:{"#ddd" if bg < "#8" else "#222"}">' + open(f'{P}/pack/svg/{i["sheet"]}/{i["id"]}.svg').read().replace("<svg ", '<svg style="width:100%;height:auto;max-height:300px;display:block;margin:0 auto 6px" ', 1).replace('id="k"', f'id="k{n}"').replace("#k)", f"#k{n})") + i["id"] + "</div>" for n, i in enumerate(items))
W = cols * tw; json.dump([{"html": f'<div style="display:flex;flex-wrap:wrap;align-items:center;width:{W}px">{h}</div>', "png": out, "w": W, "h": int(os.environ.get("H", 1000)), "bg": bg}], open(P + "/s.json", "w")); print(len(items))
