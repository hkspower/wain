import glb,raster,numpy as np,sys
from PIL import Image,ImageDraw
R='/home/user/wain/public/models/'
cars=['mini','ford','dodge','supra','r34','porsche','bugatti','r35','demon']
W,H=480,300;S=Image.new('RGB',(W*3,H*9))
for i,c in enumerate(cars):
    parts=glb.load(R+f'whole-{c}.glb');T=np.concatenate([p[2] for p in parts]);C=[raster.COL.get(p[1].split('.')[0],(150,150,150)) for p in parts for _ in range(len(p[2]))]
    bb=T.reshape(-1,3);print(c,bb.min(0).round(3),bb.max(0).round(3))
    for k,(e,t,f,o) in enumerate([((3.2,2.3,-5.2),(0,.7,-.9),34,None),((9,.9,-.9),(0,.75,-.9),0,2.2),((0,9,-1.2),(0,0,-1.2),0,2.3)]):
        im=raster.view(T,C,e,t,f,W,H,o);ImageDraw.Draw(im).text((5,5),c,fill=(0,0,0));S.paste(im,(k*W,i*H))
S.save('sheet0.png')
