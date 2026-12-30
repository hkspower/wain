import bpy, json, colorsys, numpy as np, sys, os
S=os.path.dirname(os.path.abspath(sys.argv[-2]))
exp=json.load(open(sys.argv[-2]))
def load(p):
    im=bpy.data.images.load(p); w,h=im.size
    return np.array(im.pixels[:],dtype=np.float32).reshape(h,w,4)[:,:,:3]
rows=[]
for e in exp:
    b=f"{S}/paint-pure/{e['id']}.png"; m=f"{S}/paint-pure/{e['id']}-mask-paint.png"
    if not (os.path.exists(b) and os.path.exists(m)): rows.append(dict(id=e["id"],name=e["name"],color=e["color"],missing=True)); continue
    beauty=load(b); mask=load(m)[:,:,0]
    sel=mask>0.97
    n=int(sel.sum())
    px=beauty[sel]
    card=np.array([int(e["color"][i:i+2],16)/255 for i in (1,3,5)])
    med=np.median(px,axis=0)
    lum=lambda c: 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
    ch=colorsys.rgb_to_hsv(*card); rh=colorsys.rgb_to_hsv(*med)
    dh=((rh[0]-ch[0]+0.5)%1-0.5)*360
    rows.append(dict(id=e["id"],name=e["name"],color=e["color"],n=n,render="#%02x%02x%02x"%tuple(round(float(x)*255) for x in med),
        dhue=round(float(dh),1),sat_card=round(float(ch[1]),2),sat_render=round(float(rh[1]),2),lum_card=round(float(lum(card)),3),lum_render=round(float(lum(med)),3),
        lum_ratio=round(float(lum(med)/max(lum(card),1e-4)),2)))
json.dump(rows,open(sys.argv[-1],"w"))
