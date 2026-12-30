import sys, numpy as np
from PIL import Image
F='/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/'
a=np.asarray(Image.open(F+'4k-first/game-rear.png').convert('RGB')).astype(np.int32)
p=np.asarray(Image.open(F+'prev12/game-rear.png').convert('RGB')).astype(np.int32)
L=lambda x:(0.2126*x[...,0]+0.7152*x[...,1]+0.0722*x[...,2])
la=L(a); lp=L(p)
print('4k',a.shape,'prev',p.shape)
def box(x0,x1,y0,y1,img=a): return img[y0:y1,x0:x1]
# 1. paint planks: columns under the near dash lower edge
print('--- dash edge profile, x=575, y 1840..1900 (luma)')
for x in (500,575,650):
    col=la[1840:1900,x]
    print(x,' '.join(f'{v:.0f}' for v in col))
print('--- right dash near end, x=3010, y 2060..2110')
for x in (2980,3010,3050):
    print(x,' '.join(f'{v:.0f}' for v in la[2060:2110,x]))
# same in preview (x/4,y/4)
print('--- preview dash edge x=575/4 y 455..478')
for x in (125,144,162):
    print(x,' '.join(f'{v:.0f}' for v in lp[455:478,x]))
# 2. fill sun mirror region 2230-2400, 1980-2160
r=la[1980:2160,2230:2400]; rp=lp[495:540,557:600]
print('--- puddle tail 4k: mean %.1f p50 %.1f max %.1f ; prev: mean %.1f p50 %.1f max %.1f'%(r.mean(),np.median(r),r.max(),rp.mean(),np.median(rp),rp.max()))
# bottom band full width compare 4k vs prev: where prev is > 4k by 60+
import PIL
a4=np.asarray(Image.open(F+'4k-first/game-rear.png').convert('RGB').resize((960,540),Image.BOX)).astype(np.int32)
d=L(p)-L(a4)
ys,xs=np.where(d>60)
print('prev brighter than 4k by >60: n=%d'%len(ys))
if len(ys):
    # cluster by coarse grid
    import collections
    c=collections.Counter(((y//20)*20*4,(x//20)*20*4) for y,x in zip(ys,xs))
    for k,v in sorted(c.items(), key=lambda kv:-kv[1])[:25]: print('  4k y,x block',k,'n',v)
ys,xs=np.where(d<-60)
print('prev darker than 4k by >60: n=%d'%len(ys))
if len(ys):
    c=collections.Counter(((y//20)*20*4,(x//20)*20*4) for y,x in zip(ys,xs))
    for k,v in sorted(c.items(), key=lambda kv:-kv[1])[:25]: print('  4k y,x block',k,'n',v)
