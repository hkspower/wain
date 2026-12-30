from PIL import Image, ImageDraw
import glob,os
Image.MAX_IMAGE_PIXELS=None
O="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/live-map/chk/"
def sheet(fs,out,cols,w):
    ims=[]
    for f in fs:
        im=Image.open(f); im.draft("RGB",(w*2,w*2)); im=im.convert("RGB"); im.thumbnail((w,w)); ims.append((f,im))
    if not ims: print("none",out); return
    h=max(i.height for _,i in ims)+16
    rows=-(-len(ims)//cols)
    S=Image.new("RGB",(cols*w,rows*h),(40,40,40)); d=ImageDraw.Draw(S)
    for k,(f,im) in enumerate(ims):
        x,y=(k%cols)*w,(k//cols)*h; S.paste(im,(x,y+14)); d.text((x+2,y+1),"/".join(f.split("/")[-2:]),fill=(255,255,0))
    S.save(O+out,quality=88); print(out,S.size,len(ims))
P="/home/user/wain/public/images/"; Q="/home/user/wain/press/"
sheet(sorted(f for f in glob.glob(P+"shots/*.webp") if "@" not in f),"shots.jpg",3,640)
sheet(sorted(glob.glob(P+"cars/*.webp")),"cars.jpg",5,380)
sheet(sorted(glob.glob(P+"parts/*.webp")+glob.glob(P+"og/*")),"parts.jpg",7,280)
sheet(sorted(glob.glob(Q+"decals/black-demon*"))+[Q+"cars/black-demon.png",Q+"rear/black-demon-rear.png"]+sorted(glob.glob(Q+"views/black-demon*")),"pdemon.jpg",3,640)
sheet(sorted(glob.glob(Q+"menu/*.png")+glob.glob(Q+"menus/*.png")+[Q+"menu-corniche.png"]+glob.glob(Q+"hud/*.png")+glob.glob(Q+"intro/*.png")),"pmenus.jpg",3,640)
sheet(sorted(glob.glob(Q+"ik/4k/*")+glob.glob(Q+"social/*.png")),"psocial.jpg",5,400)
sheet(sorted(glob.glob(Q+"shots/*.*g")),"pshots.jpg",5,400)
