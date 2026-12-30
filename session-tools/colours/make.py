"""One million different colours as a data sheet: python3.13 make.py <out dir>
100 levels each of red, green and blue (0 to 255, evenly) = 1,000,000, no two alike. Sorted by colour family, then light to dark.
Sheets: Summary, Families (with a swatch of each), Game paints (the paints the game has, from paints.ts), Colours (the million)."""
import re, sys, time, csv, zipfile, os
import numpy as np, xlsxwriter
from PIL import Image
out = sys.argv[1]; t0 = time.time(); GAME = "/home/user/wain/src/game/"
lv = np.round(np.arange(100) * 255 / 99).astype(np.int64); assert len(set(lv.tolist())) == 100
r, g, b = (a.ravel() for a in np.meshgrid(lv, lv, lv, indexing="ij")); N = r.size; assert N == 1_000_000
rgb = np.stack([r, g, b], 1)
def oklab(c):
    c = c / 255.0; l = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    m = np.cbrt(l @ np.array([[.4122214708, .2119034982, .0883024619], [.5363325363, .6806995451, .2817188376], [.0514459929, .1073969566, .6299787005]]))
    return m @ np.array([[.2104542553, 1.9779984951, .0259040371], [.7936177850, -2.4285922050, .7827717662], [-.0040720468, .4505937099, -.8086757660]])
lab = oklab(rgb); L, C = lab[:, 0], np.hypot(lab[:, 1], lab[:, 2]); H = np.degrees(np.arctan2(lab[:, 2], lab[:, 1])) % 360
# HSL, what a colour picker shows
mx, mn = rgb.max(1) / 255, rgb.min(1) / 255; d = mx - mn; li = (mx + mn) / 2
sat = np.where(d == 0, 0, d / np.where(d == 0, 1, 1 - np.abs(2 * li - 1) + 1e-12)); R, G, B = (rgb[:, i] / 255 for i in range(3)); dd = np.where(d == 0, 1, d)
hue = np.where(d == 0, 0, np.where(mx == R, ((G - B) / dd) % 6, np.where(mx == G, (B - R) / dd + 2, (R - G) / dd + 4))) * 60
FAM = [("Red", "أحمر"), ("Coral", "مرجاني"), ("Orange", "برتقالي"), ("Amber", "كهرماني"), ("Yellow", "أصفر"), ("Lime", "ليموني"), ("Green", "أخضر"), ("Emerald", "زمردي"), ("Teal", "تركوازي غامق"), ("Turquoise", "فيروزي"), ("Sky", "سماوي"), ("Blue", "أزرق"), ("Indigo", "نيلي"), ("Violet", "بنفسجي"), ("Purple", "أرجواني"), ("Magenta", "فوشيا"), ("Pink", "وردي"), ("Rose", "وردي محمر"), ("Grey", "رمادي")]
edge = np.array([18, 38, 58, 78, 100, 122, 142, 160, 180, 200, 235, 262, 280, 298, 315, 335, 352, 366]); fam = np.searchsorted(edge, np.where(H < 6, H + 360, H) % 366 if False else H, side="right"); fam = np.where(H >= 352, 17, np.minimum(fam, 16)); fam = np.where(C < .022, 18, fam)
TONE = [("Night", "ليلي", 0, .22), ("Deep", "عميق", .22, .40), ("Rich", "غني", .40, .56), ("Vivid", "زاهي", .56, .72), ("Light", "فاتح", .72, .86), ("Pearl", "لؤلؤي", .86, 1.01)]
tone = np.searchsorted([t[3] for t in TONE], L, side="right").clip(0, 5)
order = np.lexsort((-C, -L, fam)); rgb, L, C, H, hue, sat, li, fam, tone, lab = (a[order] for a in (rgb, L, C, H, hue, sat, li, fam, tone, lab))
# a number inside each family and tone, so every name is one of a kind
key = fam * 10 + tone; idx = np.zeros(N, np.int64)
for k in np.unique(key): w = np.where(key == k)[0]; idx[w] = np.arange(1, w.size + 1)
hexs = [f"#{(x << 16 | y << 8 | z):06X}" for x, y, z in rgb.tolist()]; assert len(set(hexs)) == N
names = [f"{TONE[t][0]} {FAM[f][0]} {i:05d}" for f, t, i in zip(fam.tolist(), tone.tolist(), idx.tolist())]; assert len(set(names)) == N
# nearest paint of the game's own
s = open(GAME + "paints.ts").read(); blk = s[s.index("export const PAINTS"):s.index("];", s.index("export const PAINTS"))]; m = open(GAME + "mods.ts").read()
P = [(i, int(h, 16)) for i, h in re.findall(r'id: "([a-z0-9-]+)"[^}]*?hex: (0x[0-9a-fA-F]+)', blk, re.S)]; nm = dict((a, (n, ar)) for a, n, ar in re.findall(r'id: "(paint-[a-z0-9-]+)", cat: "paint", name: "([^"]+)", ar: "([^"]+)"', m)); P = [(i, h, *nm.get(i, (i, ""))) for i, h in P]; print(len(P), "paints from the game")
pl = oklab(np.array([[h >> 16, h >> 8 & 255, h & 255] for _, h, *_ in P])); near = np.empty(N, np.int64)
for a in range(0, N, 50000): near[a:a + 50000] = ((lab[a:a + 50000, None] - pl[None]) ** 2).sum(2).argmin(1)
print(f"worked out in {time.time() - t0:.0f} s")
wb = xlsxwriter.Workbook(out + "/night-racers-1-million-colours.xlsx", {"constant_memory": True, "strings_to_numbers": False}); head = wb.add_format({"bold": 1, "font_color": "#FFFFFF", "bg_color": "#14161A", "bottom": 2, "bottom_color": "#FFB020", "valign": "vcenter"}); big = wb.add_format({"bold": 1, "font_size": 20}); num = wb.add_format({"num_format": "#,##0"}); bold = wb.add_format({"bold": 1})
w = wb.add_worksheet("Summary"); w.hide_gridlines(2); w.set_column(0, 0, 34); w.set_column(1, 1, 60); w.write(0, 0, "Night Racers: 1,000,000 colours", big)
for i, (a, v) in enumerate([("Colours", N), ("All different", "Yes, checked: no HEX code and no name appears twice"), ("How they are spaced", "100 even steps each of red, green and blue"), ("Families", len(FAM)), ("Tones", ", ".join(t[0] for t in TONE)), ("Paints already in the game", len(P)), ("Names", "Made from tone, family and a number; not paints in the game"), ("Sheets", "Families, Game paints, Colours (the million, with filters)")]): w.write(i + 2, 0, a, bold); w.write(i + 2, 1, v, num)
w = wb.add_worksheet("Families"); w.freeze_panes(1, 0); w.set_column(0, 1, 18); w.set_column(2, 2, 12); w.set_column(3, 8, 11)
for c, x in enumerate(["Family", "العائلة", "Colours"] + [t[0] for t in TONE]): w.write(0, c, x, head)
for f, (e, a) in enumerate(FAM):
    w.write(f + 1, 0, e, bold); w.write(f + 1, 1, a); w.write(f + 1, 2, int((fam == f).sum()), num)
    for t in range(6):
        q = np.where((fam == f) & (tone == t))[0]
        if q.size: h = hexs[q[np.argsort(-C[q])[q.size // 4]]]; w.write(f + 1, 3 + t, h, wb.add_format({"bg_color": h, "font_color": "#FFFFFF" if t < 3 else "#000000", "align": "center"}))
w.write(len(FAM) + 1, 0, "Total", bold); w.write_formula(len(FAM) + 1, 2, f"=SUM(C2:C{len(FAM) + 1})", num, N)
w = wb.add_worksheet("Game paints"); w.freeze_panes(1, 0); w.set_column(0, 3, 22)
for c, x in enumerate(["Paint", "الاسم", "HEX", "Id in the game"]): w.write(0, c, x, head)
for i, (pid, h, n, a) in enumerate(P): hx = f"#{h:06X}"; w.write(i + 1, 0, n); w.write(i + 1, 1, a); w.write(i + 1, 2, hx, wb.add_format({"bg_color": hx, "font_color": "#FFFFFF" if pl[i, 0] < .6 else "#000000"})); w.write(i + 1, 3, pid)
w = wb.add_worksheet("Colours"); w.freeze_panes(1, 2); COL = ["No.", "HEX", "Name", "Family", "العائلة", "Tone", "R", "G", "B", "Hue", "Saturation %", "Lightness %", "Nearest game paint"]; w.set_column(0, 0, 10); w.set_column(1, 1, 10); w.set_column(2, 2, 24); w.set_column(3, 5, 13); w.set_column(6, 11, 9); w.set_column(12, 12, 24)
for c, x in enumerate(COL): w.write_string(0, c, x, head)
f1 = open(out + "/night-racers-1-million-colours.csv", "w", newline="", encoding="utf-8-sig"); cw = csv.writer(f1); cw.writerow(COL); hu, sa, lg = hue.round().astype(int).tolist(), (sat * 100).round().astype(int).tolist(), (li * 100).round().astype(int).tolist(); R = rgb.tolist(); F, T, Q = fam.tolist(), tone.tolist(), near.tolist(); ws, wn = w.write_string, w.write_number
for i in range(N):
    e, a = FAM[F[i]]; row = (i + 1, hexs[i], names[i], e, a, TONE[T[i]][0], *R[i], hu[i] % 360, min(100, sa[i]), lg[i], P[Q[i]][2]); cw.writerow(row); k = i + 1
    for c, x in enumerate(row): (ws if type(x) is str else wn)(k, c, x)
w.autofilter(0, 0, N, len(COL) - 1); f1.close(); print(f"rows written in {time.time() - t0:.0f} s"); wb.close(); Image.fromarray(rgb.astype(np.uint8).reshape(1000, 1000, 3).transpose(1, 0, 2)).resize((1600, 1600), Image.NEAREST).save(out + "/all.png")
with zipfile.ZipFile(out + "/night-racers-1-million-colours-csv.zip", "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z: z.write(out + "/night-racers-1-million-colours.csv", "night-racers-1-million-colours.csv")
print("done", {n: round(os.path.getsize(out + "/" + n) / 1e6, 1) for n in os.listdir(out) if n.startswith("night")}, f"{time.time() - t0:.0f} s"); print([(FAM[f][0], int((fam == f).sum())) for f in range(19)])
