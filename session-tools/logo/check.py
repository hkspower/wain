import sys
from PIL import Image
im=Image.open(sys.argv[1]).convert("RGBA")
bg=Image.new("RGBA",im.size,(255,255,255,255)); bg.alpha_composite(im); bg.convert("RGB").save(sys.argv[2])
w,h=im.size
k=w/(120*1.4)
def px(x,y): return bg.getpixel((int(w/2+(x-60)*k), int(h/2+(y-60)*k)))[:3]
for name,(x,y),t in [("left stroke",(40,62),(255,187,51)),("left stroke top",(52,42),(255,187,51)),("right stroke",(80,62),(219,161,45)),("disc centre",(60,70),(13,13,15)),("disc upper left",(30,40),(13,13,15)),("disc lower right",(88,92),(13,13,15)),("rim top",(60,5),(231,170,47)),("underline",(60,96),(134,100,33))]:
    print(f"{name:18s}", px(x,y), "target", t)
# where the rim's outer edge falls: the leftmost and rightmost opaque gold pixels on the centre row
row=[im.getpixel((x,h//2)) for x in range(w)]
solid=[x for x,p in enumerate(row) if p[3]>250 and p[0]>120]
print("rim spans", solid[0], solid[-1], "of", w, "-> badge/frame", round((solid[-1]-solid[0]+1)/w,4), "expected", round(1/1.4,4), "centre", (solid[0]+solid[-1])/2)
sh=[im.getpixel((int(w/2+62*k*0.72), int(h/2+62*k*0.72)))]
print("shadow alpha down-right just outside", sh, "max alpha outside rim", max(im.getpixel((int(w/2+r*k*0.7071), int(h/2+r*k*0.7071)))[3] for r in range(58,76)))
