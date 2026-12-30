import bpy, json, colorsys, numpy as np, sys
exp=json.load(open(sys.argv[-2]))
rows=[]
def s2l(c): return np.where(c<=0.04045,c/12.92,((c+0.055)/1.055)**2.4)
for e in exp:
    im=bpy.data.images.load(f"/home/user/wain/press/renders/{e['id']}.png")
    w,h=im.size; a=np.array(im.pixels[:],dtype=np.float32).reshape(h,w,4)[:,:,:3]  # sRGB display values 0-1
    a=a.reshape(-1,3)
    lum=(0.2126*a[:,0]+0.7152*a[:,1]+0.0722*a[:,2])
    car=a[lum>0.03]
    card=np.array([int(e["color"][i:i+2],16)/255 for i in (1,3,5)])
    ch,cl,cs=colorsys.rgb_to_hls(*card)[0],colorsys.rgb_to_hls(*card)[1],colorsys.rgb_to_hls(*card)[2]
    hsv=np.array([colorsys.rgb_to_hsv(*p) for p in car[::7]])
    chsv=colorsys.rgb_to_hsv(*card)
    if chsv[1]>0.18:
        dh=np.abs(((hsv[:,0]-chsv[0]+0.5)%1)-0.5)
        sel=(dh<0.06)&(hsv[:,1]>0.12)&(hsv[:,2]>0.08)
        kind="chromatic"
    else:
        # neutral card: car pixels that are low saturation and not the darkest (tyres/glass)
        sel=(hsv[:,1]<0.15)&(hsv[:,2]>(0.35 if chsv[2]>0.5 else 0.03))
        kind="neutral"
    n=int(sel.sum())
    if n<200: rows.append(dict(id=e["id"],name=e["name"],color=e["color"],kind=kind,n=n)); continue
    m=np.median(hsv[sel],axis=0)
    rows.append(dict(id=e["id"],name=e["name"],color=e["color"],kind=kind,n=n,hue_card=round(chsv[0]*360),hue_render=round(float(m[0])*360),
        sat_card=round(chsv[1],2),sat_render=round(float(m[1]),2),val_card=round(chsv[2],2),val_render=round(float(m[2]),2),
        render_hex="#%02x%02x%02x"%tuple(round(x*255) for x in colorsys.hsv_to_rgb(*m))))
json.dump(rows,open(sys.argv[-1],"w"))
