import re, subprocess, sys, concurrent.futures as cf
L = {"lalezar": "Lalezar", "rakkas": "Rakkas", "changa": "Changa:wght@800", "jomhuria": "Jomhuria", "blaka": "Blaka", "aref": "Aref+Ruqaa:wght@700", "kufam": "Kufam:wght@900", "messiri": "El+Messiri:wght@700", "baloo": "Baloo+Bhaijaan+2:wght@800", "marhey": "Marhey:wght@700", "handjet": "Handjet:wght@900", "lemonada": "Lemonada:wght@700", "tajawal": "Tajawal:wght@900", "vazir": "Vazirmatn:wght@900",
     "racing": "Racing+Sans+One", "russo": "Russo+One", "bungee": "Bungee", "blackops": "Black+Ops+One", "anton": "Anton", "saira": "Saira+Extra+Condensed:wght@900", "rocker": "New+Rocker", "metal": "Metal+Mania", "marker": "Permanent+Marker", "bangers": "Bangers", "krona": "Krona+One", "audiowide": "Audiowide", "yellowtail": "Yellowtail", "kaushan": "Kaushan+Script", "michroma": "Michroma", "teko": "Teko:wght@700", "lilita": "Lilita+One", "pirata": "Pirata+One", "faster": "Faster+One", "monoton": "Monoton", "rye": "Rye", "squada": "Squada+One", "exo": "Exo+2:ital,wght@1,900", "barlowx": "Barlow+Condensed:ital,wght@1,900"}
def one(kv):
    k, fam = kv; css = subprocess.run(["curl", "-s", "-m", "20", f"https://fonts.googleapis.com/css2?family={fam}"], capture_output=True, text=True).stdout
    u = re.findall(r"url\((https://fonts\.gstatic\.com/[^)]+)\)", css)
    if not u: return k, "NO CSS " + css[:60]
    r = subprocess.run(["curl", "-s", "-m", "40", "-o", f"{k}.ttf", u[-1]], capture_output=True); return k, len(u)
with cf.ThreadPoolExecutor(8) as ex:
    for k, r in ex.map(one, L.items()): print(k, r, end="; ")
# the two Japanese words, only their own letters
for k, t in (("kanji", "改怪獣"),):
    css = subprocess.run(["curl", "-s", "-m", "20", f"https://fonts.googleapis.com/css2?family=Dela+Gothic+One&text=" + "".join("%%%02X" % b for b in t.encode())], capture_output=True, text=True).stdout; u = re.findall(r"url\((https://[^)]+)\)", css); print(k, len(u)); subprocess.run(["curl", "-s", "-m", "40", "-o", k + ".ttf", u[-1]])
