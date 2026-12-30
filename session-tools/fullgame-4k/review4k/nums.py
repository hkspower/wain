import numpy as np, collections
from PIL import Image, ImageFilter
B = '/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/'
IM = Image.open(B+'4k-first/game-rear.png').convert('RGB')
A = np.asarray(IM).astype(np.float32)
P = np.asarray(Image.open(B+'prev12/game-rear.png').convert('RGB')).astype(np.float32)
L = A.max(axis=2)
lum = A @ np.array([0.2126, 0.7152, 0.0722], np.float32)
MED = np.asarray(Image.fromarray(L.astype(np.uint8)).filter(ImageFilter.MedianFilter(9))).astype(np.float32)
def reg(name, x0, y0, x1, y1):
    a = A[y0:y1, x0:x1]; m = a.max(axis=2)
    p = P[y0//4:max(y1//4, y0//4+1), x0//4:max(x1//4, x0//4+1)]; pm = p.max(axis=2)
    print(f"{name:34s} 4K med {np.median(m):5.1f} p95 {np.percentile(m,95):5.1f} max {m.max():3.0f} 235+ {100*(m>=235).mean():5.1f}% 250+ {100*(m>=250).mean():5.1f}% rgb {a.reshape(-1,3).mean(0).round(0)} | prev12 med {np.median(pm):5.1f} p95 {np.percentile(pm,95):5.1f} max {pm.max():3.0f} 235+ {100*(pm>=235).mean():5.1f}%")
reg('wing white bar (black car)', 895, 926, 1080, 944)
reg('wing red LED bar', 500, 924, 880, 942)
reg('zeta right fender highlight', 2700, 1240, 2736, 1300)
reg('zeta rear-window/roof highlight', 2060, 1030, 2150, 1110)
reg('zeta right quarter facet', 2580, 1150, 2700, 1290)
reg('black car deck highlight', 1010, 1148, 1165, 1166)
reg('puddle white patch', 1015, 1725, 1125, 1800)
reg('puddle red lamp reflection', 900, 1770, 975, 1835)
reg('near lane stripe (right, dry)', 2960, 1900, 3050, 2050)
reg('black car reversing lamp R', 860, 1262, 930, 1292)
reg('black plate white', 720, 1335, 800, 1375)
reg('nearest lamp head core', 2312, 146, 2372, 158)
reg('road foreground mid', 1500, 1900, 2100, 2100)
reg('road right foreground', 3200, 1700, 3700, 2000)
reg('zeta headlamp pool beside car', 2760, 1262, 2960, 1292)
reg('road just below that pool edge', 2760, 1300, 2960, 1330)
print('--- sky banding / noise: region x 100-1200, y 60-660')
s = lum[60:660, 100:1200]; sm = MED[60:660, 100:1200]
notstar = (L[60:660, 100:1200] - sm) < 6
rows = np.array([np.median(r[m]) for r, m in zip(s, notstar)])
res = (s - rows[:, None])[notstar]
print('row medians top/bottom', rows[0].round(2), rows[-1].round(2), '| residual std %.2f levels | pixels off the row median by >=1 level: %.1f%%' % (res.std(), 100*(np.abs(res) >= 1).mean()))
col = np.median(A[60:900, 300:340, 2], axis=1); ch = np.flatnonzero(np.diff(np.round(col)) != 0); runs = np.diff(ch)
print('column x300-340 blue median per row: level', col[0], '->', col[-1], '| band height px median', np.median(runs), 'max', runs.max())
# is there dither? fraction of horizontally adjacent pixel pairs that differ in the flat sky
blk = A[200:260, 300:700, 2]; print('flat sky block: adjacent-pixel difference !=0 in %.1f%% of pairs, distinct levels %d' % (100*(np.diff(blk, axis=1) != 0).mean(), np.unique(blk).size))
print('--- fireflies: single hot pixels below y=960')
low = L[960:, :]; ml = MED[960:, :]
hot = (low - ml > 60) & (low > 140)
ys, xs = np.nonzero(hot); print('hot pixels', len(xs))
grid = collections.Counter((int(x)//160*160, (int(y)+960)//120*120) for x, y in zip(xs, ys))
print('by 160x120 cell:', sorted(grid.items(), key=lambda kv: -kv[1])[:30])
print('--- stars above y=880')
up = L[:880, :]; mu = MED[:880, :]
st = (up - mu > 40) & (mu < 90)
ys, xs = np.nonzero(st); print('star pixels', len(xs), '(%.3f%% of frame)' % (100*len(xs)/L.size), 'share >=250: %.0f%%' % (100*(up[st] >= 250).mean()), 'share >=235: %.0f%%' % (100*(up[st] >= 235).mean()))
print('250+ share of frame %.3f%%; of which above y=880 and star-like %.3f%%' % (100*(L >= 250).mean(), 100*((up >= 250) & st).sum()/L.size))
print('--- cone edge profiles (lum, 7-row mean), x 2150..2700 step 10')
for y in (250, 350, 450, 560):
    r = lum[y-3:y+4, 2150:2700].mean(0); print(y, ' '.join(f'{v:.0f}' for v in r[::10]))
    k = np.convolve(r, np.ones(3)/3, mode='valid'); d = np.abs(np.diff(k)); print('   steepest 1-px step %.1f levels at x=%d' % (d.max(), 2151+int(d.argmax())))
