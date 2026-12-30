import json
b=json.load(open('acc-before.json')); a=json.load(open('acc-after.json'))
N={}
import re
src=open('repo/src/game/mods.ts').read()
for m in re.finditer(r'\n    id: "([a-z0-9-]+)",',src):
    n=re.search(r'\n    name: "([^"]+)"',src[m.end():]).group(1); N[m.group(1)]=n
A={r['id']:r for r in a}
def w(at,k,f=max): return f(abs(v[k]) for v in at.values())
print('| Car | Off the line in a long bend, wheel held steady | Lane change over in | One tap moves it | Still moving after letting go | Nose straight again | 30 against 120 fps |')
print('|---|---|---|---|---|---|---|')
for r in b:
    x=r['at']; y=A[r['id']]['at']
    taps=lambda z:(min(v['tap'] for v in z.values()),max(v['tap'] for v in z.values()))
    tx,ty=taps(x),taps(y)
    print(f"| {N[r['id']]} | {w(x,'bendErr'):.1f} / {w(y,'bendErr'):.2f} m | {w(x,'laneTime'):.2f} / {w(y,'laneTime'):.2f} s | {tx[0]:.2f}-{tx[1]:.2f} / {ty[0]:.2f}-{ty[1]:.2f} m | {w(x,'goOn'):.1f} / {w(y,'goOn'):.1f} m | {w(x,'goOnMs')/1000:.2f} / {w(y,'goOnMs')/1000:.2f} s | {max(w(x,'fps'),w(x,'tapFps')):.2f} / {max(w(y,'fps'),w(y,'tapFps')):.2f} m |")
